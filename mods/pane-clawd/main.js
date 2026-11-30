// Modified for Pixel Sessions; pinned upstream provenance and licensing are in THIRD_PARTY_NOTICES.md.
// A pane's header, for layouts that frame their panes:
//   { "tab": "active", "pane": { "header": { "content": { "mod": "pane" } } } }
// Shows the program's icon (the app's program table), the agent's name or
// the terminal's title, the folder, and the agent's status; buttons split, zoom and close
// this pane. Click the title to focus the pane, or its icon to inspect IDs.

import { View, div, svg, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { panes, spaces, terminals, props, run, theme, home, layout, openOverlay, checking, hc } from "herdr";
import { paneIds, paneCoreId } from "./ids.js";

// Match the first visible tab frame, including the active child of a stack.
function paneFrame(node) {
  if (!node || node.hidden) return null;
  if (node.content?.tab && node.content.pane) return node.content.pane;
  let children = node.children ?? [];
  if (node.type === "stack") {
    const visible = children.filter(child => !child.hidden);
    children = [visible.find(child => child.id === node.active) ?? visible[0]];
  }
  for (const child of children) {
    const frame = paneFrame(child);
    if (frame) return frame;
  }
  return null;
}

function icon(p, size, color, address) {
  if (p?.key === "claude" && address) {
    const n = [...address].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 0) % 39;
    return image(`mods/clawd-icons/${n}.svg`).w(size).h(size).flex_none();
  }
  if (!p?.icon) return null;
  return p.tint ? svg(p.icon).size(size).flex_none().text_color(color) : image(p.icon).w(size).h(size).flex_none();
}

function folder(cwd) {
  if (!cwd) return "";
  const h = home();
  return cwd === h ? "~" : cwd.startsWith(h + "/") ? "~" + cwd.slice(h.length) : cwd;
}

export default class Pane extends View {
  init(_props, cx) {
    this.hovered = false;
    this.copied = null;
    this.showDetails = false;
    if (checking() || !props()?.paneIds) return;
    const space = this.spaceFor(this.me());
    if (!space) return;
    cx.spawn(async (cx) => {
      this.coreId = await paneCoreId(hc, space.machine).catch(() => null);
      cx.notify();
    });
  }

  me() {
    return panes().find((p) => p.pane === props()?.pane);
  }

  spaceFor(pane) {
    return pane && spaces().find(space => space.tabs.some(tab => tab.id === pane.tab));
  }

  showIds(pane, cx) {
    cx.stop_propagation();
    openOverlay({ mod: "pane-clawd", kind: "popup", at: "pointer", width: 480, height: 420,
      props: { paneIds: true, pane } });
  }

  copyIds(key, value, cx) {
    cx.write_to_clipboard(value);
    this.copied = key;
    cx.notify();
  }

  renderIds(t, pane) {
    const terminal = pane?.terminal ? terminals().find(t => t.address === pane.terminal) : null;
    const rows = paneIds(pane, this.spaceFor(pane), terminal, this.coreId);
    const card = v_flex().w_full().p(8).gap(2).bg(t.popover).text_color(t.foreground).text_size(12);
    if (!rows.length) return card.child(div().p(8).text_color(t.muted).child("This pane is closed."));
    const detailStart = rows.findIndex(([key]) => key === "pane");
    const visible = this.showDetails || !pane.terminal ? rows : rows.slice(0, detailStart);
    return card
      .child(h_flex().px(8).pb(4).items_center().justify_between()
        .child(div().font_semibold().child("Pane IDs"))
        .child(div().id("pane-ids-copy-all").px(7).py(4).rounded(4).text_color(t.muted).cursor_pointer()
          .hover(s => s.bg(t.hover).text_color(t.foreground))
          .on_click((_e, cx) => this.copyIds("all", rows.map(([, label, value]) => `${label}: ${value}`).join("\n"), cx))
          .child(this.copied === "all" ? "Copied" : "Copy all")))
      .children(visible.map(([key, label, value]) => h_flex().id(`pane-id-${key}`).px(8).py(5).gap(8).rounded(4)
        .items_center().cursor_pointer().tooltip(`Copy ${label}: ${value}`)
        .hover(s => s.bg(t.hover)).on_click((_e, cx) => this.copyIds(key, value, cx))
        .child(div().w(94).flex_none().text_color(t.muted).child(label))
        .child(div().flex_1().min_w(0).truncate().child(value))
        .when(this.copied === key, el => el.child(div().flex_none().text_color(t.accent).child("Copied")))))
      .when(Boolean(pane.terminal), el => el.child(div().id("pane-ids-toggle-details").px(8).py(5).rounded(4)
        .text_color(t.muted).cursor_pointer().hover(s => s.bg(t.hover).text_color(t.foreground))
        .on_click((_e, cx) => { this.showDetails = !this.showDetails; cx.notify(); })
        .child(this.showDetails ? "Hide Herdr IDs" : "Show Herdr IDs")));
  }

  button(t, id, icon, command, args) {
    return div()
      .id(id)
      .p(3)
      .rounded(4)
      .text_color(t.dim)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click((_e, cx) => {
        cx.stop_propagation();
        run(command, args);
      })
      .child(svg(`mods/pane-clawd/${icon}.svg`).size(14));
  }

  render(cx) {
    const t = theme();
    const p = this.me();
    if (props()?.paneIds) return this.renderIds(t, p);
    if (!p) return div();
    const name = p.mod === "md-preview-tools" ? "Preview"
      : p.mod === "files-md-tools" ? "Files"
      : ((p.program?.agent || p.program?.shell) && p.program.name) || p.title || p.program?.name || "shell";
    const pic = icon(p.program, 14, t.dim, p.terminal) ?? div().font_semibold().text_color(t.dim).child("#");
    const st = p.status;
    const pane = p.pane;
    const bottom = paneFrame(layout())?.header?.position === "bottom";
    return h_flex()
      .id(`pane-head-${pane}`)
      .size_full()
      .px(10)
      .gap(8)
      .items_center()
      .bg(t.background)
      .when(bottom, el => el.border_t(1))
      .when(!bottom, el => el.border_b(1))
      .border_color(t.border)
      .text_size(12)
      .on_hover((hovered, cx) => { this.hovered = hovered; cx.notify(); })
      .on_click(() => run("pane.focus", { pane }))
      .child(div().id(`ph-ids-${pane}`).size(20).flex_none().flex().items_center().justify_center().rounded(4)
        .cursor_pointer().tooltip("Show pane IDs").accessibility_label("Show pane IDs")
        .hover(s => s.bg(t.hover)).on_click((_e, cx) => this.showIds(pane, cx)).child(pic))
      .child(div().flex_none().truncate().max_w(260).font_medium().text_color(t.foreground).child(name))
      .child(div().flex_1().truncate().text_color(t.dim).child(folder(p.cwd)))
      .when(st === "working", el => el.child(svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(t.working).spin(900)))
      .when(st === "blocked", el => el.child(div().flex_none().px(6).h(18).flex().items_center().rounded(5).bg(t.blocked + "26").text_size(10.5).font_semibold().text_color(t.blocked).child("Needs you")))
      .when(st === "done", el => el.child(div().size(7).flex_none().rounded(4).bg(t.done)))
      .when(this.hovered, el => el
        .child(this.button(t, `ph-r-${pane}`, "split-right", "pane.split", { direction: "right", pane }))
        .child(this.button(t, `ph-d-${pane}`, "split-down", "pane.split", { direction: "down", pane }))
        .child(this.button(t, `ph-z-${pane}`, p.zoomed ? "unzoom" : "zoom", "pane.zoom", { pane }))
        .child(this.button(t, `ph-x-${pane}`, "close", "pane.close", { pane })));
  }
}
