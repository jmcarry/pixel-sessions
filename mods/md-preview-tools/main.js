// Modified for Pixel Sessions; pinned upstream provenance and licensing are in THIRD_PARTY_NOTICES.md.
// A file preview pane. Open it beside a terminal:
//   herdr-app do pane.split --direction right --mod md-preview-tools --props '{"file":"/abs/README.md"}'
// props: { file: absolute path, on?: machine name (null: this computer) }.
// The preview follows saves (folder watch here, a gentle poll on other machines),
// toggles to the source, and follows relative file links inside the pane.
import { View, div, image } from "gpui-kit";
import { v_flex, h_flex, TextView, Editor, EditorState } from "gpui-base";
import { appHome, watchFolder, theme, settings, exec, window, props, checking, shared, closeOverlay, focused } from "herdr";

import { isImagePath, prepareImage } from "./images.js";
import { isMarkdown, readPreviewFile, sourceLanguage } from "./files.js";
import { isHTML, prepareHTML, releaseHTML } from "./html.js";
import { requestTranslation, takeTranslation } from "./selection.js";
import { Translation } from "./translation-view.js";

const dirname = (p) => p.replace(/[\\/][^\\/]*$/, "") || "/";
const basename = (p) => p.split(/[\\/]/).pop();
const fileSize = (n) => n < 1024 ? `${n} B` : n < 1024 * 1024
  ? `${(n / 1024).toFixed(1)} KiB` : `${(n / (1024 * 1024)).toFixed(1)} MiB`;

// Resolves a link inside the document against the shown file's folder.
function resolve(file, href) {
  let target;
  try { target = decodeURI(href.split("#")[0]).replace(/\\/g, "/"); } catch { return null; }
  if (!target) return null;
  const base = file.replace(/\\/g, "/");
  const drive = base.match(/^[A-Za-z]:/)?.[0] ?? "";
  const path = /^[A-Za-z]:\//.test(target) || target.startsWith("//") ? target
    : target.startsWith("/") ? drive + target : `${dirname(base)}/${target}`;
  const pathDrive = path.match(/^[A-Za-z]:/)?.[0] ?? "";
  const unc = path.startsWith("//");
  const prefix = pathDrive ? pathDrive + "/" : unc ? "//" : "/";
  const parts = (pathDrive ? path.slice(2) : path).split("/"), out = [];
  for (const part of parts) {
    if (part === "..") { if (out.length > (unc ? 2 : 0)) out.pop(); }
    else if (part !== "." && part !== "") out.push(part);
  }
  return prefix + out.join("/");
}

export default class MarkdownPreview extends View {
  init(_props, cx) {
    const p = props() ?? {};
    if (p.translate) {
      // A transient overlay hands the selection to this mod before a terminal
      // split can reflow the cells. Only the ticket travels with the pane.
      this.transfer = p;
      if (!checking() && !p.translate.menu) cx.timer.after(0, () => this.submitTranslation());
      return;
    }
    this.closed = false;
    this.loadToken = 0; this.pendingLoad = null; this.loading = false;
    this.watchGeneration = 0;
    this.tab = p.tab;
    this.translations = new Map();
    this.showingTranslation = false;
    this.selectionKey = p.selectionKey ?? null;
    const selected = this.selectionKey ? shared(this.selectionKey) : null;
    this.selectionVersion = selected?.version;
    this.on = selected?.file ? (selected.on ?? null) : (p.on ?? null);
    this.history = [];
    this.mode = "preview";
    this.htmlData = null;
    this.file = selected?.file ?? p.file ?? p.props?.file ?? null;
    this.text = null; this.imageData = null; this.fileInfo = null; this.notice = null; this.error = null; this.sourceError = null;
    if (checking()) return;
    const ticket = selected ? selected.translation : p.translation;
    if (ticket) this.showTranslation(ticket, cx);
    else this.open(this.file, cx);
    // Other machines use a gentle poll; failed local watches get the same fallback.
    cx.timer.every(3000, (cx) => { if (this.file && !this.loading && (this.on || !this.watched)) this.load(cx); });
  }

  submitTranslation() {
    const { overlay, translate } = this.transfer;
    closeOverlay(overlay);
    requestTranslation(translate);
  }

  renderTransfer(t) {
    if (!this.transfer.translate.menu) return div();
    const row = (id, label, shortcut, callback) =>
      h_flex().id(id).h(31).items_center().px(8).rounded(6).cursor_pointer()
        .hover(s => s.bg(t.hover)).on_click((_e, cx) => callback(cx))
        .child(div().flex_1().child(label)).child(div().text_color(t.dim).text_size(11).child(shortcut));
    return v_flex().w_full().p(6).gap(2).bg(t.popover).text_color(t.foreground).text_size(13)
      .child(row("tr-copy-selection", "Copy", "⌘C", cx => {
        cx.write_to_clipboard(this.transfer.translate.text);
        closeOverlay(this.transfer.overlay);
      }))
      .child(row("tr-history", "Translate", "⌘⌥Y", () => this.submitTranslation()));
  }

  showTranslation(ticket, cx) {
    const selection = takeTranslation(ticket, this.tab);
    this.lastTerminal = focused()?.terminal;
    this.lastHistory = shared("md-preview-tools.history-context")?.session;
    // A second drag during setup should replace the passage, not discard
    // unsaved settings or the masked input for this same session.
    if (this.showingTranslation && this.translation?.phase === "settings" &&
        this.translations.get(selection.session) === this.translation && !this.translation.job) {
      if (selection.text) {
        this.translation.setSource(selection.text, selection.reviewClipboard);
        this.translation.expanded = false;
        this.translation.started = false;
        this.translation.output = null;
        this.translation.model = this.translation.provider = null;
      }
      this.translation.error = selection.error;
      return;
    }
    this.activateTranslation(selection.session, selection, cx);
    this.showTranslationView();
  }

  activateTranslation(session, selection, cx) {
    this.translation?.pause();
    const old = this.translations.get(session);
    if (selection) old?.close();
    this.translations.delete(session);
    this.translation = !selection && old ? old : new Translation(selection ?? { text: "" }, cx);
    this.translations.set(session, this.translation);
    if (this.translations.size > 6) {
      const oldest = this.translations.keys().next().value;
      this.translations.get(oldest).close();
      this.translations.delete(oldest);
    }
  }

  showTranslationView() {
    if (this.file) {
      // Retain the path, source mode and link history, but release expensive
      // assets and stop watching a file while the translation is displayed.
      this.previousFile = this.file;
      this.clearFile();
    }
    this.showingTranslation = true;
  }

  showFile(cx) {
    if (!this.previousFile) return;
    this.open(this.previousFile, cx);
    cx.notify();
  }

  syncSession(cx) {
    if (!this.translation || !this.showingTranslation) return;
    const current = focused();
    if (current?.tab !== this.tab) return;
    const history = shared("md-preview-tools.history-context");
    let session;
    if (history?.tab === this.tab && history.session !== this.lastHistory) {
      this.lastHistory = history.session;
      session = history.session;
    } else if (current.terminal && current.terminal !== this.lastTerminal) {
      this.lastTerminal = current.terminal;
      session = current.terminal;
    }
    if (!session || this.translation === this.translations.get(session)) return;
    // Changing sessions restores a result in memory. It never sends a request.
    this.activateTranslation(session, null, cx);
  }

  syncSelection(cx) {
    if (!this.selectionKey) return;
    const next = shared(this.selectionKey);
    if (!next || next.version === this.selectionVersion) return;
    this.selectionVersion = next.version;
    if (next.translation) { this.showTranslation(next.translation, cx); return; }
    if (next.file === this.file && (next.on ?? null) === this.on) return;
    this.history = []; this.mode = "preview";
    this.on = next.on ?? null;
    this.open(next.file, cx);
  }

  open(file, cx) {
    this.showingTranslation = false;
    this.previousFile = null;
    this.translation?.pause();
    this.clearFile();
    this.htmlAttempted = false;
    this.file = file; this.text = null; this.imageData = null; this.fileInfo = null; this.notice = null; this.error = null; this.sourceError = null;
    this.load(cx);
    this.watch(cx);
  }

  watch(cx) {
    if (this.on || !this.file) return;
    const dir = dirname(this.file), generation = this.watchGeneration;
    if (this.watched === dir) return;
    this.watchRequest?.cancel();
    this.watched = dir;
    cx.spawn(async (cx) => {
      try {
        while (!this.closed && this.watched === dir && this.watchGeneration === generation) {
          const request = watchFolder(dir);
          this.watchRequest = request;
          const changed = await request;
          if (this.watchRequest === request) this.watchRequest = null;
          if (this.closed || this.watchGeneration !== generation) return;
          const file = this.file;
          const html = isHTML(file);
          const cache = html ? `${appHome()}/data/md-preview-tools/` : null;
          if (this.watched === dir && changed.some((p) => p === dir || p === file || basename(p) === basename(file)
            || (html && !p.startsWith(cache) && (/\.(?:css|woff2?|ttf|otf)$/i.test(p) || isImagePath(p))))) {
            this.load(cx, html);
          }
        }
      } catch { if (this.watchGeneration === generation && this.watched === dir) this.watched = null; }
    });
  }

  clearFile() {
    this.loadToken++; this.pendingLoad = null;
    this.watchGeneration++; this.watched = null;
    this.watchRequest?.cancel(); this.watchRequest = null;
    this.source?.release(); this.source = null;
    this.imageData = null; this.text = null; this.file = null; this.fileInfo = null; this.notice = null; this.sourceError = null;
    this.imageBounds = null;
    return this.replaceHTML(null);
  }

  async close() {
    if (this.transfer) { this.transfer = null; return; }
    this.closed = true;
    this.history = [];
    const jobs = [...this.translations.values()].map(view => view.close());
    this.translations.clear();
    this.translation = null;
    await Promise.all([this.clearFile(), ...jobs]);
  }

  replaceHTML(picture) {
    const previous = this.htmlData;
    this.htmlData = picture;
    if (previous && previous !== picture) return releaseHTML(previous);
  }

  load(cx, forceHTML = false) {
    if (this.closed) return;
    const file = this.file, on = this.on, token = ++this.loadToken;
    if (!file) { this.error = "No file given (props.file)"; cx.notify(); return; }
    // One helper per preview at a time. A burst of saves or arrow presses keeps
    // only its newest pending selection; superseded results never reach the UI.
    this.pendingLoad = { file, on, token, forceHTML: forceHTML || this.pendingLoad?.forceHTML };
    if (this.loading) return;
    this.loading = true;
    cx.spawn(async (cx) => {
      try {
        while (!this.closed && this.pendingLoad) {
          const { file, on, token, forceHTML } = this.pendingLoad;
          this.pendingLoad = null;
          try {
            let picture = null, data = null, notice = null, sourceError = null;
            if (isImagePath(file)) {
              try { picture = await prepareImage(file, { on }); }
              catch (error) { notice = `Image preview unavailable. ${error?.message ?? error}`; }
            }
            if (this.closed || this.loadToken !== token) continue;
            if (picture) {
              if (/\.svg$/i.test(file)) {
                try {
                  const svgSource = await readPreviewFile(file, on);
                  if (svgSource.kind === "text") data = svgSource;
                  else sourceError = "SVG source cannot be read.";
                } catch { sourceError = "SVG source cannot be read."; }
              }
            } else {
              // A remote poll usually needs only a stat, even for a large report.
              data = await readPreviewFile(file, on, forceHTML ? null : this.fileInfo?.revision);
              if (data.kind === "unchanged") continue;
              if (data.kind === "error") throw new Error(data.message);
            }
            if (this.closed || this.loadToken !== token || this.file !== file || this.on !== on) continue;
            if (data?.kind === "text" && isHTML(file) && this.mode !== "source") {
              if (!forceHTML && this.htmlAttempted && data.text === this.text && data.revision === this.fileInfo?.revision) {
                notice = this.notice;
              } else {
                let html = null;
                try {
                  html = await prepareHTML(file, on, data);
                  if (html.clipped) notice = "Showing the first 2400 pixels of this page.";
                } catch (error) { notice = `HTML preview unavailable. ${error?.message ?? error}`; }
                if (this.closed || this.loadToken !== token || this.mode === "source") {
                  await releaseHTML(html);
                  continue;
                }
                this.replaceHTML(html);
                this.htmlAttempted = true;
              }
            } else this.replaceHTML(null);
            this.error = null; this.sourceError = sourceError;
            this.imageData = picture;
            this.notice = notice;
            const oldKind = this.fileInfo?.kind;
            this.fileInfo = data ? { kind: data.kind, size: data.size, truncated: data.truncated, revision: data.revision } : null;
            const content = data?.hex ?? data?.text ?? null;
            if (content !== this.text || oldKind !== data?.kind) {
              this.text = content; this.version = (this.version ?? 0) + 1;
              this.source?.release(); this.source = null;
            }
            this.ensureSource();
          } catch (e) {
            if (!this.closed && this.loadToken === token && this.file === file && this.on === on) {
              this.error = `Cannot preview this file: ${e?.message ?? e}`;
              this.text = null; this.imageData = null; this.fileInfo = null; this.notice = null;
              this.replaceHTML(null);
              this.source?.release(); this.source = null;
            }
          }
          if (!this.closed && this.loadToken === token) cx.notify();
        }
      } finally { this.loading = false; }
    });
  }

  follow(href, cx) {
    if (/^(https?|mailto):/i.test(href)) {
      const w = window()?.platform;
      exec(w === "windows" ? "explorer" : w === "macos" ? "open" : "xdg-open", [href]).catch(() => null);
      return;
    }
    if (/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(href)) return;
    const target = resolve(this.file, href);
    if (target) {
      this.history.push(this.file); this.mode = "preview"; this.open(target, cx);
    }
  }

  // Build the read-only editor outside render, including the hex fallback.
  ensureSource() {
    const htmlFallback = isHTML(this.file) && this.notice && !this.htmlData;
    if (this.source || this.text === null || (this.richPreview() && this.mode !== "source" && !htmlFallback)) return;
    const t = theme();
    const language = this.fileInfo?.kind === "binary" ? "txt" : sourceLanguage(this.file);
    this.source = EditorState.new({ language, readonly: true, value: this.text,
      font_family: settings().font_family, font_size: 12,
      syntax: { keyword: t.ansi5, string: t.ansi2, comment: t.dim, function: t.ansi4, type: t.ansi3, number: t.ansi1, constant: t.ansi6 } });
  }

  richPreview() {
    return Boolean(this.imageData || (this.fileInfo?.kind === "text" && (isMarkdown(this.file) || isHTML(this.file))));
  }

  htmlView() {
    const picture = this.htmlData;
    const scale = Math.min(1, (this.htmlWidth ?? 380) / picture.width);
    const width = picture.width * scale, height = picture.height * scale;
    const canvas = image(picture.path).id(picture.path).w(width).h(height).flex_none();
    return div().id("html-scroll").flex_1().min_h(0).w_full().overflow_y_scrollbar()
      .on_size_change((size, cx) => {
        const width = size.width - 12;
        if (width >= 40 && Math.abs(width - (this.htmlWidth ?? 0)) > 1) { this.htmlWidth = width; cx.notify(); }
      })
      .child(h_flex().w_full().justify_center().child(canvas));
  }

  sourceView(t) {
    return this.source ? Editor.new(this.source).flex_1().min_h(0) : div().p(16).text_color(t.dim).child(this.sourceError ?? "Loading…");
  }

  imageView() {
    const picture = this.imageData;
    const box = this.imageBounds ?? { width: 640, height: 480 };
    const width = Math.max(1, picture.width || 640), height = Math.max(1, picture.height || 480);
    const scale = Math.max(0.001, Math.min(Math.max(1, box.width - 32) / width, Math.max(1, box.height - 32) / height));
    return div().id("image-preview").flex_1().min_h(0).w_full().overflow_hidden().flex().items_center().justify_center().p(16)
      .on_size_change((size, cx) => {
        if (!this.imageBounds || Math.abs(this.imageBounds.width - size.width) > 1 || Math.abs(this.imageBounds.height - size.height) > 1) {
          this.imageBounds = size; cx.notify();
        }
      })
      .child(image(picture.path).w(width * scale).h(height * scale).flex_none());
  }

  button(id, label, on, t, action) {
    return div().id(id).h(24).px(9).flex().flex_none().items_center().rounded(6).cursor_pointer().text_size(11.5)
      .bg(on ? t.selected : t.background).text_color(on ? t.foreground : t.muted).hover((s) => s.bg(t.hover)).on_click(action).child(label);
  }

  render(cx) {
    if (this.transfer) return this.renderTransfer(theme());
    if (!checking()) this.syncSelection(cx);
    this.syncSession(cx);
    if (this.showingTranslation) return this.translation.render(theme(), this.previousFile ? cx => this.showFile(cx) : null);
    const t = theme(), picture = Boolean(this.imageData);
    const rich = this.richPreview(), canSource = rich && (!picture || /\.svg$/i.test(this.file));
    const preview = rich && (this.mode !== "source" || !canSource);
    const ready = picture || this.text !== null;
    const info = this.fileInfo;
    const binary = info?.kind === "binary";
    const html = ready && isHTML(this.file) && info?.kind === "text";
    return v_flex().id("md-preview").size_full().min_h(0).bg(t.background).text_color(t.foreground).text_size(13)
      .child(h_flex().h(38).flex_none().px(12).gap(6).items_center().border_b(1).border_color(t.border)
        .when(Boolean(this.translation), el => el.child(this.button("md-translate", "Translate", false, t, (_e, cx) => {
          this.showTranslationView(); cx.notify();
        })))
        .when(this.history.length > 0, (el) => el.child(this.button("md-back", "←", false, t, (_e, cx) => { this.mode = "preview"; this.open(this.history.pop(), cx); })))
        .child(div().font_semibold().min_w(0).max_w(260).truncate().child(this.file ? basename(this.file) : "Preview"))
        .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim).child(this.file ? dirname(this.file) : ""))
        .when(Boolean(picture && this.imageData), el => el.child(div().flex_none().text_size(10).text_color(t.dim)
          .tooltip(this.imageData.resized ? `Preview: ${this.imageData.width}×${this.imageData.height} · original unchanged` : "Original dimensions")
          .child(`${this.imageData.format} · ${this.imageData.originalWidth ?? this.imageData.width}×${this.imageData.originalHeight ?? this.imageData.height}`)))
        .when(rich, el => el.child(this.button("md-mode-preview", "Preview", preview, t, (_e, cx) => {
          this.mode = "preview";
          if (html && !this.htmlData) this.load(cx, true);
          cx.notify();
        })))
        .when(canSource, el => el.child(this.button("md-mode-source", "Source", !preview, t, (_e, cx) => {
          this.mode = "source";
          this.htmlAttempted = false;
          this.replaceHTML(null);
          this.ensureSource(); cx.notify();
        })))
        .when(Boolean(info && !rich), el => el.child(div().flex_none().text_size(11).text_color(t.dim)
          .child([binary ? "Hex" : "Text", Number.isFinite(info.size) ? fileSize(info.size) : null].filter(Boolean).join(" · ")))))
      .when(!ready, (el) => el.child(div().p(16).text_color(this.error ? t.ansi1 : t.dim).child(this.error ?? "Loading…")))
      .when(Boolean(this.notice), el => el.child(div().px(12).py(6).text_size(11).text_color(t.dim).child(this.notice)))
      .when(Boolean(info?.truncated && (!picture || !preview) && (!html || !preview || !this.htmlData)), el => el.child(div().px(12).py(6).text_size(11).text_color(t.dim)
        .child(binary ? "Showing the first 512 bytes." : "Showing the first 256 KiB of text.")))
      .when(ready && !preview, (el) => el.child(this.sourceView(t)))
      .when(ready && preview && picture, (el) => el.child(this.imageView()))
      .when(html && preview, el => el.child(this.htmlData ? this.htmlView() : this.sourceView(t)))
      .when(ready && preview && !picture && !html, (el) => el.child(
        div().id("md-scroll").flex_1().min_h(0).overflow_y_scrollbar()
          .child(h_flex().w_full().justify_center().px(24).py(18)
            .child(div().w_full().max_w(880).text_size(14)
              .child(TextView.markdown(`md-${this.version}`, this.text).selectable()
                .on_link_click((url, cx) => this.follow(url, cx)))))));
  }
}
