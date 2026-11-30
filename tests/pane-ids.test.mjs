import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { paneCoreId, paneIds } from "../mods/pane-clawd/ids.js";

const paneSource = readFileSync(new URL("../mods/pane-clawd/main.js", import.meta.url), "utf8")
  .replace(/^import .*;$/gm, "").replace("export default class", "class") + "\nPane";

test("pane IDs put the short terminal ID first and preserve the exact remote HC address", () => {
  const pane = { pane: "build/p1", tab: "build/tb1", terminal: "build/t7" };
  const space = { id: "build/sp1", machine: "build" };
  const terminal = { parent: "build/t3", labels: { "herdr.tab": "tb1", "herdr.space": "sp1" } };
  assert.deepEqual(paneIds(pane, space, terminal, "core-1").map(([key, , value]) => [key, value]), [
    ["terminal", "t7"], ["address", "build/t7"], ["parent", "build/t3"], ["pane", "build/p1"],
    ["tab", "build/tb1"], ["space", "build/sp1"], ["tab-label", "tb1"], ["space-label", "sp1"],
    ["machine", "build"], ["core", "core-1"],
  ]);
});

test("local terminal panes avoid duplicate labels and non-terminal panes show only available IDs", () => {
  const pane = { pane: "p1", tab: "tb1", terminal: "t7" };
  const space = { id: "sp1", machine: null };
  const terminal = { identity: "ghostty", labels: { "herdr.tab": "tb1", "herdr.space": "sp1" } };
  assert.deepEqual(paneIds(pane, space, terminal).map(([key]) => key), ["terminal", "pane", "tab", "space"]);
  assert.deepEqual(paneIds({ ...pane, terminal: null }, space, null).map(([key]) => key), ["pane", "tab", "space"]);
  assert.deepEqual(paneIds(null, space, terminal), []);
});

test("core lookup uses local status or the exact matching remote machine entry", async () => {
  const calls = [];
  const hc = async (args) => {
    calls.push(args);
    const body = args[0] === "server" ? { core: { id: "local-core" } }
      : { machines: [{ name: "unrelated", id: "other-core" }, { name: "build", id: "build-core" }] };
    return { code: 0, stdout: JSON.stringify(body) };
  };
  assert.equal(await paneCoreId(hc, null), "local-core");
  assert.equal(await paneCoreId(hc, "build"), "build-core");
  assert.equal(await paneCoreId(hc, "missing"), null);
  assert.deepEqual(calls, [["server", "status", "--json"], ["machine", "ls", "--json"], ["machine", "ls", "--json"]]);
});

test("the title icon opens the clicked pane's popup and copies the selected ID", () => {
  let overlay, stopped = false, clipboard;
  const Pane = vm.runInNewContext(paneSource, { View: class {}, openOverlay: spec => { overlay = spec; } });
  const view = new Pane();
  const cx = { stop_propagation() { stopped = true; }, write_to_clipboard(value) { clipboard = value; }, notify() {} };
  view.showIds("build/p2", cx);
  assert.equal(overlay.mod, "pane-clawd");
  assert.equal(overlay.props.pane, "build/p2");
  assert.equal(stopped, true);
  view.copyIds("terminal", "build/t7", cx);
  assert.equal(view.copied, "terminal");
  assert.equal(clipboard, "build/t7");
});

test("the popup shows the short ID first, with expandable Herdr IDs and a full copy", () => {
  const elements = new Map();
  function element() {
    const node = {};
    const builder = new Proxy({}, {
      get(_target, key) {
        if (key === "when") return (condition, render) => condition ? render(builder) : builder;
        return (value) => {
          if (key === "id") elements.set(value, node);
          if (key === "on_click") node.click = value;
          return builder;
        };
      },
    });
    return builder;
  }
  const Pane = vm.runInNewContext(paneSource, {
    View: class {}, div: element, v_flex: element, h_flex: element, paneIds, terminals: () => [],
    spaces: () => [{ id: "build/sp1", machine: "build", tabs: [{ id: "build/tb1" }] }],
  });
  const pane = { pane: "build/p1", tab: "build/tb1", terminal: "build/t7" };
  const view = new Pane();
  let copied;
  const cx = { write_to_clipboard(text) { copied = text; }, notify() {} };
  view.renderIds({}, pane);
  assert.ok(elements.has("pane-id-terminal") && elements.has("pane-id-address"));
  assert.ok(!elements.has("pane-id-pane"));
  elements.get("pane-id-terminal").click(null, cx);
  assert.equal(copied, "t7");
  elements.get("pane-ids-copy-all").click(null, cx);
  assert.match(copied, /HC address: build\/t7\nPane ID: build\/p1/);
  elements.get("pane-ids-toggle-details").click(null, cx);
  elements.clear();
  view.renderIds({}, pane);
  assert.ok(elements.has("pane-id-pane"));
});
