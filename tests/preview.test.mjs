import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, truncateSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import vm from "node:vm";

const previewDir = new URL("../mods/md-preview-tools/", import.meta.url);
const source = (name) => readFileSync(new URL(name, previewDir), "utf8");
const fileHelper = fileURLToPath(new URL("file_preview.py", previewDir));

function loadView(code, className, globals) {
  return vm.runInNewContext(
    code.replace(/^import .*;$/gm, "").replace("export default class", "class") + "\n" + className,
    { View: class {}, ...globals },
  );
}

function fileBrowser() {
  const state = new Map(), commands = [], jobs = [];
  const panes = [{ tab: "tab", pane: "terminal", terminal: "t", focused: true, cwd: "/demo" }];
  const focus = { tab: "tab", pane: "terminal", cwd: "/demo" };
  const cx = {
    focus_handle: () => ({ focus() {}, is_focused: () => true }), notify() {},
    timer: { after: (_, callback) => jobs.push(callback) }, spawn() {},
  };
  const globals = {
    panes: () => panes, shared: (key) => state.get(key), setShared: (key, value) => state.set(key, value),
    run: (name, args) => commands.push({ name, args }),
  };
  const consume = vm.runInNewContext(
    readFileSync(new URL("../mods/tabs-tools/preview-pane.js", import.meta.url), "utf8")
      .replace(/^import .*;$/gm, "").replace(/^export /gm, "") + "\nconsumePreviewRequests",
    globals,
  );
  const Files = loadView(readFileSync(new URL("../mods/files-md-tools/main.js", import.meta.url), "utf8"), "Files", {
    ...globals,
    checking: () => true, props: () => ({}), FILE_CHANGE: "files-change",
    ScrollHandle: { new: () => ({}) }, panes: () => panes, focused: () => focus,
    spaces: () => [{ active: true, id: "space" }], shared: (key) => state.get(key),
    run: (name, args) => name === "tabs-tools.preview-file" ? consume() : commands.push({ name, args }),
  });
  const view = new Files();
  view.init({}, cx);
  view.root = "/demo";
  view.context = {};
  return { view, state, commands, jobs, panes, cx };
}

test("Markdown and images reuse the same right split during rapid selection", () => {
  const { view, state, commands, panes, cx } = fileBrowser();
  for (const path of ["readme.md", "photo.jpg"]) view.choose({ path, entry: {} }, cx);
  assert.equal(commands.length, 1);
  assert.equal(commands[0].name, "pane.split");
  assert.equal(commands[0].args.direction, "right");
  assert.equal(commands[0].args.pane, "terminal");
  panes.push({ tab: "tab", pane: "preview", mod: "md-preview-tools" });
  view.choose({ path: "next.png", entry: {} }, cx);
  assert.equal(commands.length, 1);
  assert.equal(state.get("md-preview-tools.selection:tab").file, "/demo/next.png");
});

test("click and keyboard selection route plain text, code, and binary files to Preview", () => {
  const { view, state, commands, jobs, cx } = fileBrowser();
  view.choose({ path: ".env.example", entry: {} }, cx);
  assert.equal(commands[0]?.name, "pane.split", "click opens the split, even for an unknown extension");
  view.entries.set("", [{ name: ".env.example" }, { name: "script.js" }, { name: "archive.bin" }]);
  const down = { key: "down", modifiers: {} };
  cx.stop_propagation = () => {};
  view.keyDown(down, cx);
  view.keyDown(down, cx);
  for (const callback of jobs) callback(cx);
  assert.equal(state.get("md-preview-tools.selection:tab").file, "/demo/archive.bin");
  assert.equal(commands.length, 1);
  assert.ok(!view.file, "the Files tree stays visible");
});

test("preview load burst stays serial, skips superseded files, and discards results on close", async () => {
  const starts = [], completions = [], workers = [];
  let active = 0, peak = 0;
  const pending = (file) => {
    starts.push(file);
    peak = Math.max(peak, ++active);
    return new Promise((resolve) => completions.push(() => {
      --active;
      resolve({ path: file, width: 1, height: 1 });
    }));
  };
  const Preview = loadView(source("main.js"), "MarkdownPreview", {
    props: () => ({}), checking: () => true, isImagePath: () => true, prepareImage: pending, isHTML: () => false,
  });
  const cx = { spawn: (task) => workers.push(task(cx)), notify() {}, timer: {} };
  const view = new Preview();
  view.init({}, cx);
  const started = performance.now();
  for (let i = 0; i < 500; i++) {
    view.file = `image-${i}.png`;
    view.load(cx);
  }
  const queuedMs = performance.now() - started;
  assert.ok(queuedMs < 1500, `500 selections took ${queuedMs.toFixed(1)} ms`);
  assert.deepEqual(starts, ["image-0.png"]);
  completions.shift()();
  await new Promise(setImmediate);
  assert.deepEqual(starts, ["image-0.png", "image-499.png"]);
  view.close();
  completions.shift()();
  await Promise.all(workers);
  assert.equal(peak, 1);
  assert.equal(view.pendingLoad, null);
  assert.equal(view.imageData, null);
  console.log(`# queued 500 selections in ${queuedMs.toFixed(1)} ms, ${starts.length} loads, peak concurrency ${peak}`);
});

test("HTML replacements and pane close release render files, including a superseded result", async () => {
  const workers = [], released = [], jobs = [], started = [];
  const Preview = loadView(source("main.js"), "MarkdownPreview", {
    props: () => ({}), checking: () => true, isImagePath: () => false, isMarkdown: () => false, isHTML: () => true,
    readPreviewFile: async file => ({ kind: "text", text: file, size: file.length }),
    prepareHTML: file => { started.push(file); return new Promise(resolve => jobs.push(resolve)); },
    releaseHTML: picture => { if (picture) released.push(picture.path); },
  });
  const cx = { spawn: task => workers.push(task(cx)), notify() {} };
  const view = new Preview();
  view.init({}, cx);
  view.file = "old.html";
  view.load(cx);
  await new Promise(setImmediate);
  jobs.shift()({ path: "old.png" });
  await Promise.all(workers);
  assert.equal(view.htmlData.path, "old.png");
  view.file = "stale.html";
  view.load(cx);
  await new Promise(setImmediate);
  view.file = "new.html";
  view.load(cx);
  jobs.shift()({ path: "stale.png" });
  await new Promise(setImmediate);
  jobs.shift()({ path: "new.png" });
  await Promise.all(workers);
  assert.deepEqual(started, ["old.html", "stale.html", "new.html"]);
  assert.deepEqual(released, ["stale.png", "old.png"]);
  await view.close();
  assert.deepEqual(released, ["stale.png", "old.png", "new.png"]);
  assert.equal(view.htmlData, null);
});

test("remote HTML bypasses process arguments and a failed handoff releases the input", async () => {
  const content = "<h1>Private fixture</h1>";
  const stage = "data/md-preview-tools/html/remote-00000000000000000000000000000000.html";
  const calls = [], writes = [];
  const prepare = vm.runInNewContext(
    source("html.js").replace(/^import .*;$/gm, "").replace(/^export /gm, "") + "\nprepareHTML",
    {
      window: () => ({ platform: "macos" }), appHome: () => "/app",
      writeTextFile: async (...args) => writes.push(args),
      exec: async (program, args) => {
        calls.push(args);
        if (args[2] === "stage") return { code: 0, stdout: JSON.stringify({ path: stage }) };
        if (args[2] === "remote") throw new Error("renderer unavailable");
        return { code: 0, stdout: "" };
      },
    },
  );
  await assert.rejects(prepare("/report.html", "remote", { text: content }), /renderer unavailable/);
  assert.deepEqual(writes, [["/app/" + stage, content, null]]);
  assert.deepEqual(calls.map(args => args[2]), ["stage", "remote", "release"]);
  assert.equal(calls.at(-1)[3], stage);
  assert.ok(calls.every(args => !args.includes(content)));
});

test("macOS HTML snapshot is bounded, reusable across renders, and released explicitly", {
  skip: process.platform !== "darwin" || spawnSync("xcrun", ["--find", "swiftc"]).status !== 0,
}, () => {
  const dir = mkdtempSync(join(tmpdir(), "pixel-html-baseline-"));
  const helper = fileURLToPath(new URL("html_preview.py", previewDir));
  const invoke = (mode, value) => spawnSync("python3", [helper, dir, mode, value], { encoding: "utf8", timeout: 45000 });
  try {
    const file = join(dir, "test.html");
    writeFileSync(file, '<!doctype html><link rel="stylesheet" href="layout.css"><h1>Rendered HTML</h1>');
    writeFileSync(join(dir, "layout.css"), "body { min-height: 3300px; background: #20804a }");
    const start = performance.now();
    const local = invoke("local", file);
    assert.equal(local.status, 0, local.stderr);
    const elapsed = performance.now() - start;
    const picture = JSON.parse(local.stdout);
    assert.equal(picture.clipped, true, "local CSS influences the WebKit layout");
    assert.ok(picture.width <= 640 && picture.height <= 2400);
    assert.match(picture.path, /\.png$/);
    const png = readFileSync(join(dir, picture.path));
    const pixelWidth = png.readUInt32BE(16), pixelHeight = png.readUInt32BE(20);
    assert.ok(pixelWidth <= 1280 && pixelHeight <= 2400);
    assert.ok(pixelWidth * pixelHeight * 4 <= 12 * 1024 * 1024);
    const warmStart = performance.now();
    const staged = JSON.parse(invoke("stage", "").stdout).path;
    writeFileSync(join(dir, staged), '<h1 style="color: teal">Self-contained HTML</h1>', { flag: "wx" });
    const remote = invoke("remote", staged);
    assert.equal(remote.status, 0, remote.stderr);
    assert.ok(!existsSync(join(dir, staged)));
    const warm = performance.now() - warmStart;
    const remotePicture = JSON.parse(remote.stdout);
    assert.equal(remotePicture.clipped, false);
    for (const item of [picture, remotePicture]) {
      assert.equal(invoke("release", item.path).status, 0);
      assert.ok(!existsSync(join(dir, item.path)));
    }
    truncateSync(file, 2 * 1024 * 1024 + 1);
    assert.match(invoke("local", file).stderr, /2 MiB/);
    const large = JSON.parse(invoke("stage", "").stdout).path;
    writeFileSync(join(dir, large), "x".repeat(96 * 1024 + 1));
    assert.match(invoke("remote", large).stderr, /96 KiB/);
    assert.ok(!existsSync(join(dir, large)));
    assert.notEqual(invoke("remote", file).status, 0);
    assert.ok(existsSync(file), "the cleanup path must be a generated input");
    console.log(`# WebKit cold ${elapsed.toFixed(0)} ms, warm ${warm.toFixed(0)} ms`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("remote HTML polling skips unchanged content and catches a same-size edit", () => {
  const dir = mkdtempSync(join(tmpdir(), "pixel-report-"));
  try {
    const report = join(dir, "index.html");
    const read = (revision = "") => execFileSync("python3", [fileHelper, report, revision], { encoding: "utf8" });
    writeFileSync(report, "<h1>Report A</h1>" + " ".repeat(77000));
    const first = JSON.parse(read());
    assert.ok(first.revision);
    const unchanged = read(first.revision);
    assert.deepEqual(JSON.parse(unchanged), { kind: "unchanged" });
    assert.ok(Buffer.byteLength(unchanged) < 64);
    writeFileSync(report, "<h1>Report B</h1>" + " ".repeat(77000));
    assert.match(JSON.parse(read(first.revision)).text, /^<h1>Report B/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("large JPG preparation scales to 2048px and reuses its cache", {
  skip: process.platform !== "darwin",
}, () => {
  const dir = mkdtempSync(join(tmpdir(), "pixel-image-baseline-"));
  try {
    const ppm = join(dir, "test.ppm"), jpg = join(dir, "test.jpg");
    writeFileSync(ppm, Buffer.concat([Buffer.from("P6\n32 24\n255\n"), Buffer.alloc(32 * 24 * 3, 125)]));
    execFileSync("/usr/bin/sips", ["-s", "format", "jpeg", "-z", "6000", "8000", ppm, "--out", jpg], { stdio: "pipe" });
    const original = readFileSync(jpg);
    const prepare = () => {
      const start = performance.now();
      const value = JSON.parse(execFileSync("python3", [fileURLToPath(new URL("images.py", previewDir)), jpg, dir], { timeout: 15000 }));
      return { value, elapsed: performance.now() - start };
    };
    const cold = prepare(), warm = prepare();
    assert.equal(cold.value.width, 2048);
    assert.equal(cold.value.height, 1536);
    assert.equal(warm.value.path, cold.value.path);
    assert.ok(cold.elapsed < 10000 && warm.elapsed < 3000);
    assert.ok(statSync(join(dir, cold.value.path)).size < 15 * 1024 * 1024);
    assert.deepEqual(readFileSync(jpg), original);
    console.log(`# 48 MP JPG helper cold ${cold.elapsed.toFixed(1)} ms, warm ${warm.elapsed.toFixed(1)} ms`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("generic preview identifies text encodings, bounded binary payloads, and unavailable paths", () => {
  assert.ok(existsSync(fileHelper), "the generic preview reader is missing");
  const dir = mkdtempSync(join(tmpdir(), "pixel-file-baseline-"));
  const read = (path) => JSON.parse(execFileSync("python3", [fileHelper, path], { timeout: 5000 }));
  try {
    const plain = join(dir, "设置 'sample'.unknown");
    writeFileSync(plain, "hello 世界\n");
    assert.equal(read(plain).text, "hello 世界\n");
    const utf16 = join(dir, "unicode");
    writeFileSync(utf16, Buffer.concat([Buffer.from([255, 254]), Buffer.from("雪", "utf16le")]));
    assert.equal(read(utf16).text, "雪");
    const empty = join(dir, "empty");
    writeFileSync(empty, "");
    assert.equal(read(empty).text, "");
    const binary = join(dir, "sample.pdf");
    writeFileSync(binary, Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(1024, 0)]));
    const info = read(binary);
    assert.equal(info.kind, "binary");
    assert.equal(info.size, 1033);
    assert.match(info.hex, /25 50 44 46/);
    assert.equal(info.truncated, true);
    if (process.platform !== "win32") {
      const fifo = join(dir, "pipe");
      execFileSync("mkfifo", [fifo]);
      assert.equal(read(fifo).kind, "error");
    }
    assert.equal(read(dir).kind, "error");
    assert.equal(read(join(dir, "missing")).kind, "error");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("plain files use a read-only editor and image failures retain a hex preview", async () => {
  const workers = [], states = [];
  const Preview = loadView(source("main.js"), "MarkdownPreview", {
    props: () => ({}), checking: () => true, isImagePath: (file) => file.endsWith(".png"),
    isHTML: () => false,
    isMarkdown: (file) => file.endsWith(".md"), sourceLanguage: (file) => file.endsWith(".js") ? "js" : "txt",
    prepareImage: async () => { throw new Error("Invalid PNG"); },
    readPreviewFile: async (file) => file.endsWith(".png")
      ? { kind: "binary", hex: "00 ff", size: 2 }
      : { kind: "text", text: "const x = 1;", size: 12 },
    EditorState: { new(options) {
      const state = { options, released: false, release() { this.released = true; } };
      states.push(state);
      return state;
    } },
    theme: () => ({}), settings: () => ({}),
  });
  const cx = { spawn: (task) => workers.push(task(cx)), notify() {} };
  const view = new Preview();
  view.init({}, cx);
  view.file = "code.js";
  view.load(cx);
  await workers.shift();
  assert.equal(view.source.options.language, "js");
  assert.equal(view.source.options.readonly, true);
  view.file = "broken.png";
  view.load(cx);
  await workers.shift();
  assert.equal(view.fileInfo.kind, "binary");
  assert.equal(view.source.options.value, "00 ff");
  assert.equal(view.imageData, null);
  assert.match(view.notice, /Invalid PNG/);
  assert.equal(states[0].released, true);
  view.close();
  assert.equal(states[1].released, true);
});

test("large text and binary files stay within preview payload and latency budgets", () => {
  assert.ok(existsSync(fileHelper), "the generic preview reader is missing");
  const dir = mkdtempSync(join(tmpdir(), "pixel-file-performance-"));
  try {
    for (const [name, prefix, kind] of [
      ["large.log", Buffer.alloc(256 * 1024, 65), "text"], ["large.bin", Buffer.alloc(512), "binary"],
    ]) {
      const path = join(dir, name);
      writeFileSync(path, prefix);
      truncateSync(path, 512 * 1024 * 1024);
      const start = performance.now();
      const options = { timeout: 5000, maxBuffer: 1024 * 1024 };
      const measured = process.platform === "darwin"
        ? spawnSync("/usr/bin/time", ["-l", "python3", fileHelper, path], options)
        : spawnSync("python3", [fileHelper, path], options);
      assert.ifError(measured.error);
      assert.equal(measured.status, 0, measured.stderr.toString());
      const bytes = measured.stdout;
      const elapsed = performance.now() - start;
      const value = JSON.parse(bytes);
      assert.equal(value.kind, kind);
      assert.equal(value.size, 512 * 1024 * 1024);
      assert.equal(value.truncated, true);
      if (kind === "text") assert.equal(value.text.length, 256 * 1024);
      assert.ok(bytes.length < (kind === "text" ? 300 * 1024 : 4096));
      assert.ok(elapsed < 3000, `${name} took ${elapsed.toFixed(1)} ms`);
      const rss = Number(measured.stderr.toString().match(/(\d+)\s+maximum resident set size/)?.[1]);
      if (rss) assert.ok(rss < 64 * 1024 * 1024, "helper peak RSS exceeds 64 MiB");
      console.log(`# ${name}: 512 MiB source, ${bytes.length} serialized bytes, ${elapsed.toFixed(1)} ms`
        + (rss ? `, ${(rss / 1024 / 1024).toFixed(1)} MiB helper peak RSS` : ""));
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
