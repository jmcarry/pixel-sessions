import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { checking, closeOverlay, panes, props, run, setShared, shared, spaces, terminals, theme } from "herdr";
import { previewCandidates, resolvePreviewFiles } from "./selected-path.js";

function previewItem(preview) {
  const { files } = preview;
  if (files.length > 1) return ["Preview", "file-text", "preview-list", null, `${files.length} files  ›`];
  return ["Preview", "file-text", "preview-file", { ...preview, file: files[0] }, files[0].split(/[\\/]/).pop()];
}

function items(target = {}, preview = null) {
  const pane = panes().find(p => p.pane === target.pane);
  const all = terminals();
  const terminal = all.find(t => t.address === target.terminal);
  const parent = terminal?.parent && all.find(t => t.address === terminal.parent);
  const toProgram = terminal?.labels?.["herdr.right-click"] === "program";
  const options = [];
  if (pane) {
    const space = spaces().find(s => s.tabs?.some(tab => tab.id === pane.tab));
    options.push(
      ["New Files", "folder", "pane.split", {
        pane: pane.pane, direction: "right", mod: "files-md-tools",
        props: { browse: true, base: pane.cwd ?? space?.folder ?? null,
          on: space?.machine ?? null, space: space?.id ?? null },
      }],
      ...(preview ? [previewItem(preview)] : []),
      ["Split right", "panel-right", "pane.split", { pane: pane.pane, direction: "right" }],
      ["Split down", "panel-right", "pane.split", { pane: pane.pane, direction: "down" }],
      ["Zoom", "square", "pane.zoom", { pane: pane.pane }],
    );
  }
  if (terminal) {
    options.push([toProgram ? "Use Herdr right-click menu" : "Send right-clicks to pane",
      "terminal", "terminal.right_click", { terminal: terminal.address, to: toProgram ? "menu" : "program" }]);
  }
  if (parent) options.push([`Send back to ${parent.name || parent.address}`, "terminal", "terminal.park", { terminal: terminal.address }]);
  if (pane) options.push(["Close pane", "x", "pane.close", { pane: pane.pane }]);
  return options;
}

export default class TerminalMenu extends View {
  init(_props, cx) {
    this.selected = 0;
    this.handle = cx.focus_handle();
    this.handle.focus();
    if (checking()) return;
    const target = props()?.target;
    const source = panes().find(p => p.pane === target?.pane && p.terminal === target.terminal);
    if (!source) return;
    const terminal = terminals().find(t => t.address === target.terminal);
    const candidates = previewCandidates(terminal, source);
    if (!candidates.length) return;
    const space = spaces().find(s => s.tabs?.some(tab => tab.id === source.tab));
    if (!space) return;
    const on = space.machine ?? null;
    cx.spawn(async cx => {
      try {
        const files = await resolvePreviewFiles(candidates, source.cwd ?? space.folder, on);
        if (files.length) {
          this.preview = { source, files, on };
          if (this.selected > 0) this.selected++;
          cx.notify();
        }
      } catch { /* An unreachable host or missing helper leaves the menu usable. */ }
    });
  }

  choose(item, cx) {
    if (!item) return;
    if (item[2] === "preview-list" || item[2] === "back") {
      this.listing = item[2] === "preview-list";
      this.selected = 1;
      cx.notify();
      return;
    }
    closeOverlay(props()?.overlay);
    if (item[2] === "preview-file") {
      const { source, file, on } = item[3];
      const key = "md-preview-tools.requests";
      setShared(key, { ...shared(key), [source.tab]: { tab: source.tab, pane: source.pane, file, on } });
      run("tabs-tools.preview-file");
    } else run(item[2], item[3]);
  }

  render() {
    const t = theme();
    const options = this.listing
      ? [["Back", "chevron-left", "back"], ...this.preview.files.map(file => [
          file.split(/[\\/]/).slice(-2).join("/"), "file-text", "preview-file", { ...this.preview, file },
        ])]
      : items(props()?.target, this.preview);
    return v_flex().id("pixel-terminal-menu").track_focus(this.handle).w_full().p(5).bg(t.popover).text_size(13)
      .on_key_down((e, cx) => {
        if (this.listing && (e.key === "escape" || e.key === "left")) this.choose(options[0], cx);
        else if (e.key === "escape") closeOverlay(props()?.overlay);
        else if (e.key === "enter" || (e.key === "right" && options[this.selected]?.[2] === "preview-list")) this.choose(options[this.selected], cx);
        else if (options.length && (e.key === "up" || e.key === "down")) {
          this.selected = (this.selected + options.length + (e.key === "up" ? -1 : 1)) % options.length;
        } else return;
        cx.stop_propagation();
        cx.notify();
      })
      .children(options.map((item, i) => {
        const icon = item[1] === "folder" ? "mods/files-md-tools/folder.svg" : `mods/workspace-chrome/${item[1]}.svg`;
        return h_flex().id(`pixel-terminal-action-${i}`).h(31).px(8).gap(8).rounded(6).items_center().text_color(t.foreground)
          .when(i === this.selected, el => el.bg(t.selected))
          .hover(s => s.bg(t.hover)).on_click((_e, cx) => this.choose(item, cx))
          .when(item[2] === "preview-file", el => el.tooltip(item[3].file))
          .child(svg(icon).size(14).flex_none().text_color(t.muted))
          .child(div().min_w(0).truncate().child(item[0]))
          .when(Boolean(item[4]), el => el.child(div().flex_1().min_w(0).text_right().truncate().text_size(11).text_color(t.muted).child(item[4])));
      }));
  }
}
