import AppKit
import UniformTypeIdentifiers
import WebKit

private let scheme = "pixel-preview"
private let viewportWidth = 640.0
private let maxHeight = 2400.0

private func fail(_ message: String) -> Never {
    FileHandle.standardError.write(Data((message + "\n").utf8))
    exit(1)
}

private func readRegularFile(_ url: URL, limit: Int) -> Data? {
    let fd = open(url.path, O_RDONLY | O_NONBLOCK)
    guard fd >= 0 else { return nil }
    let stream = FileHandle(fileDescriptor: fd, closeOnDealloc: true)
    var info = stat()
    guard fstat(fd, &info) == 0, (info.st_mode & S_IFMT) == S_IFREG, info.st_size <= limit else { return nil }
    do {
        let data = try stream.read(upToCount: limit + 1) ?? Data()
        return data.count <= limit ? data : nil
    } catch { return nil }
}

// Cap the backing bitmap independently of the screen's scale. A 2x display
// would otherwise allocate a 4800-pixel-tall texture for a long document.
private func saveSnapshot(_ image: CGImage, to url: URL) throws {
    let scale = min(1.0, maxHeight / Double(image.height), 2 * viewportWidth / Double(image.width))
    let width = max(1, Int((Double(image.width) * scale).rounded()))
    let height = max(1, Int((Double(image.height) * scale).rounded()))
    guard let context = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8,
                                  bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!,
                                  bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else {
        throw CocoaError(.fileWriteUnknown)
    }
    let rect = CGRect(x: 0, y: 0, width: width, height: height)
    context.setFillColor(NSColor.white.cgColor)
    context.fill(rect)
    context.interpolationQuality = .high
    context.draw(image, in: rect)
    guard let rendered = context.makeImage(),
          let png = NSBitmapImageRep(cgImage: rendered).representation(using: .png, properties: [:]) else {
        throw CocoaError(.fileWriteUnknown)
    }
    try png.write(to: url, options: .atomic)
}

@MainActor
private final class Document: NSObject, WKURLSchemeHandler, WKNavigationDelegate {
    let page: URL
    private let contents: Data
    private let root: URL?
    private let output: URL
    private var assetBudget = 12 * 1024 * 1024
    private var view: WKWebView?
    private var window: NSWindow?

    init(name: String, contents: Data, root: URL?, output: URL) {
        var address = URLComponents()
        address.scheme = scheme
        address.host = "document"
        address.path = "/" + name
        self.page = address.url!
        self.contents = contents
        self.root = root
        self.output = output
    }

    func start() {
        // This rule also blocks speculative requests, independently of the page's CSP.
        let rules = "[" + ["http", "https", "ws", "wss", "ftp", "file"].map {
            "{\"trigger\":{\"url-filter\":\"^\($0):\"},\"action\":{\"type\":\"block\"}}"
        }.joined(separator: ",") + "]"
        WKContentRuleListStore.default().compileContentRuleList(forIdentifier: "pixel-sessions-offline-v1", encodedContentRuleList: rules) { list, _ in
            guard let list else { fail("WebKit could not initialize offline HTML preview.") }
            self.load(list)
        }
    }

    private func load(_ rules: WKContentRuleList) {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.defaultWebpagePreferences.allowsContentJavaScript = false
        config.userContentController.add(rules)
        config.setURLSchemeHandler(self, forURLScheme: scheme)
        let frame = NSRect(x: 0, y: 0, width: viewportWidth, height: 640)
        let view = WKWebView(frame: frame, configuration: config)
        view.navigationDelegate = self
        let window = NSWindow(contentRect: frame, styleMask: .borderless, backing: .buffered, defer: false)
        window.isReleasedWhenClosed = false
        window.contentView = view
        self.window = window
        self.view = view
        view.load(URLRequest(url: page))
    }

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url, url.host == page.host else {
            task.didFailWithError(URLError(.unsupportedURL))
            return
        }
        let isPage = url.path == page.path
        let resource = isPage ? (contents, "text/html; charset=utf-8") : asset(url)
        guard let (data, mime) = resource else {
            task.didFailWithError(URLError(.fileDoesNotExist))
            return
        }
        let policy = "default-src 'none'; img-src pixel-preview: data:; style-src 'unsafe-inline' pixel-preview:; " +
            "font-src pixel-preview: data:; form-action 'none'; base-uri 'none'"
        let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil,
                                       headerFields: ["Content-Type": mime, "Content-Security-Policy": policy])!
        task.didReceive(response)
        task.didReceive(data)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}

    private func asset(_ url: URL) -> (Data, String)? {
        guard let root else { return nil }
        let file = root.appendingPathComponent(String(url.path.dropFirst())).resolvingSymlinksInPath().standardizedFileURL
        guard file.path.hasPrefix(root.path.hasSuffix("/") ? root.path : root.path + "/"),
              let mime = UTType(filenameExtension: file.pathExtension)?.preferredMIMEType,
              mime == "text/css" || mime.hasPrefix("image/") || mime.hasPrefix("font/"),
              let data = readRegularFile(file, limit: min(assetBudget, 5 * 1024 * 1024)) else { return nil }
        assetBudget -= data.count
        return (data, mime)
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(action.request.url == page && action.targetFrame?.isMainFrame == true ? .allow : .cancel)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        fail("WebKit could not load this HTML document.")
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        webView.evaluateJavaScript("Math.max(document.body?.scrollHeight ?? 0, document.documentElement.scrollHeight)") { value, _ in
            let measured = (value as? NSNumber)?.doubleValue ?? 640
            let height = min(maxHeight, max(640, measured.isFinite ? ceil(measured) : 640))
            let bounds = NSRect(x: 0, y: 0, width: viewportWidth, height: height)
            self.window?.setContentSize(bounds.size)
            webView.frame = bounds
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) {
                self.snapshot(webView, bounds: bounds, clipped: measured > maxHeight)
            }
        }
    }

    private func snapshot(_ webView: WKWebView, bounds: NSRect, clipped: Bool) {
        let config = WKSnapshotConfiguration()
        config.rect = bounds
        config.snapshotWidth = NSNumber(value: viewportWidth)
        webView.takeSnapshot(with: config) { image, _ in
            guard let image, let pixels = image.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
                fail("WebKit could not capture a bounded HTML preview.")
            }
            do {
                let width = Int(bounds.width), height = Int(bounds.height)
                try saveSnapshot(pixels, to: self.output)
                let result: [String: Any] = ["width": width, "height": height, "clipped": clipped]
                FileHandle.standardOutput.write(try JSONSerialization.data(withJSONObject: result))
            } catch { fail("Cannot save the HTML preview.") }
            self.view?.stopLoading()
            self.window?.close()
            exit(0)
        }
    }
}

@main
private struct Preview {
    @MainActor static func main() {
        let args = CommandLine.arguments
        guard args.count == 4 else { fail("Expected an HTML source, output, and asset mode.") }
        let source = URL(fileURLWithPath: args[1])
        guard let data = readRegularFile(source, limit: 2 * 1024 * 1024) else {
            fail("HTML preview supports documents up to 2 MiB.")
        }
        let contents: Data
        if data.starts(with: [0xff, 0xfe]) || data.starts(with: [0xfe, 0xff]),
           let utf16 = String(data: data, encoding: .utf16) {
            contents = Data(utf16.utf8)
        } else { contents = data }
        let root = args[3] == "local" ? source.deletingLastPathComponent().resolvingSymlinksInPath() : nil
        let app = NSApplication.shared
        app.setActivationPolicy(.prohibited)
        let doc = Document(name: source.lastPathComponent, contents: contents, root: root,
                           output: URL(fileURLWithPath: args[2]))
        DispatchQueue.main.asyncAfter(deadline: .now() + 10) { fail("HTML rendering timed out.") }
        withExtendedLifetime(doc) {
            doc.start()
            app.run()
        }
    }
}
