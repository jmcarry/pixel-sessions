import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { parseTailnet, peerConnection, readTailnet } from "../mods/pixel-machine-add/tailscale.js";

const nodes = {
  local: { TailscaleIPs: ["100.64.0.1"], Online: true },
  studio: { DNSName: "Studio.example.ts.net.", TailscaleIPs: ["fd7a:115c:a1e0::2", "100.64.0.2"], Online: true },
  lab: { HostName: "lab", TailscaleIPs: ["fd7a:115c:a1e0::3"], Online: false },
};
const status = { BackendState: "Running", Self: nodes.local, Peer: { ...nodes, duplicate: nodes.studio } };
const pickerSource = readFileSync(new URL("../mods/pixel-machine-add/main.js", import.meta.url), "utf8")
  .replace(/^import .*;$/gm, "").replace("export default class", "class") + "\nMachineAdd";

test("tailnet list omits self and duplicates and orders online peers first", () => {
  const { peers } = parseTailnet(status);
  assert.deepEqual(peers.map(({ name, ip, online }) => [name, ip, online]), [
    ["studio", "100.64.0.2", true], ["lab", "fd7a:115c:a1e0::3", false],
  ]);
  assert.deepEqual(parseTailnet({ BackendState: "Running" }).peers, []);
  assert.equal(parseTailnet({ BackendState: "Running" }).connected, true);
  assert.match(parseTailnet({ ...status, BackendState: "Stopped" }).error, /disconnected/);
});

test("Mullvad's public exits do not count as machines, while tailnet exits and shared devices stay visible", () => {
  const own = Object.fromEntries(Array.from({ length: 28 }, (_, index) => [
    `device-${index}`,
    {
      DNSName: `device-${index}.${index === 27 ? "shared" : "example"}.ts.net.`,
      TailscaleIPs: [`100.64.0.${index + 2}`],
      ExitNodeOption: index < 18,
      Online: index < 24,
      ShareeNode: index === 27,
    },
  ]));
  const mullvad = Object.fromEntries(Array.from({ length: 493 }, (_, index) => [
    `exit-${index}`,
    {
      DNSName: `region-wg-${index}.Mullvad.ts.net.`,
      TailscaleIPs: [`100.65.${Math.floor(index / 250)}.${index % 250 + 1}`],
      ExitNodeOption: true,
      Online: true,
    },
  ]));
  const live = { BackendState: "Running", Self: nodes.local, Peer: { ...mullvad, ...own } };
  const result = parseTailnet(live);
  assert.equal(result.peers.length, 28);
  assert.equal(result.peers.filter(p => p.online).length, 24);
  assert.ok(result.peers.some(p => p.name === "device-0"));
  assert.ok(result.peers.some(p => p.name === "device-27"));
  assert.deepEqual(parseTailnet({ ...live, BackendState: "Stopped" }).peers, []);
  assert.deepEqual(parseTailnet({ ...live, Peer: mullvad }), { peers: [], connected: true });
});

test("Add uses matching SSH settings and recognizes an existing connection across target formats", () => {
  const [studio, lab] = parseTailnet(status).peers;
  const aliases = [{ alias: "my-studio", aliases: ["studio-local"], hostname: "studio.example.ts.net" }];
  assert.deepEqual(peerConnection(studio, aliases, []), { target: "my-studio", name: null, added: false });
  for (const target of ["100.64.0.2", "alice@100.64.0.2:2222", "ssh://100.64.0.2:2222", "alice@studio.example.ts.net.:2222", "studio-local", "alice@[fd7a:115c:a1e0::2]:2222"]) {
    assert.equal(peerConnection(studio, aliases, [{ target }]).added, true, target);
  }
  assert.deepEqual(peerConnection(studio, [], []), { target: "100.64.0.2", name: "studio", added: false });
  assert.deepEqual(peerConnection(studio, [], [{ name: "studio", target: "different-host" }]),
    { target: "100.64.0.2", name: null, added: false });
  assert.equal(peerConnection(lab, [], []).target, "[fd7a:115c:a1e0::3]");
});

test("discovery uses local status only and can find the packaged macOS CLI", async () => {
  const calls = [];
  const result = await readTailnet(async (command, args, options) => {
    calls.push([command, args, options]);
    if (command === "tailscale") throw Error("not found");
    return { code: 0, stdout: JSON.stringify(status) };
  }, "macos");
  assert.equal(result.peers.length, 2);
  assert.deepEqual(calls, [
    ["tailscale", ["status", "--json"], { timeout: 4000 }],
    ["/Applications/Tailscale.app/Contents/MacOS/Tailscale", ["status", "--json"], { timeout: 4000 }],
  ]);
  const unavailable = await readTailnet(async () => { throw Error("not found"); }, "linux");
  assert.match(unavailable.error, /CLI unavailable/);
});

test("the dialog requests one native add and keeps the SSH fallback command when interaction is needed", async () => {
  const calls = [], tasks = [];
  const MachineAdd = vm.runInNewContext(pickerSource, {
    View: class {},
    hc: async (args) => {
      calls.push([...args]);
      return args[1] === "add" ? { code: 1, stdout: '{"error":{"kind":"host_key"}}' }
        : { code: 0, stdout: '{"machines":[]}' };
    },
  });
  const view = new MachineAdd();
  Object.assign(view, { added: [], state: Object.create(null), names: Object.create(null), pending: new Set() });
  const cx = { notify() {}, spawn(task) { tasks.push(task(cx)); } };
  const { target, name } = peerConnection(parseTailnet(status).peers[0], [], []);
  view.add(target, cx, name);
  view.add(target, cx, name);
  await Promise.all(tasks);
  assert.deepEqual(calls.filter(args => args[1] === "add"), [["machine", "add", "--json", "--name", "studio", "--", "100.64.0.2"]]);
  assert.equal(view.pending.has(target), true);
  assert.equal(view.addCommand(target), "hc machine add --name studio -- 100.64.0.2");
});

test("an unavailable tailnet opens the shipped Add Machine picker", async () => {
  const calls = [], tasks = [];
  const MachineAdd = vm.runInNewContext(pickerSource, {
    View: class {}, window: () => ({ platform: "macos" }), exec: () => {},
    readTailnet: async () => ({ peers: [], error: "disconnected" }),
    props: () => ({ overlay: "pixel-machine-add" }),
    closeOverlay: id => calls.push(["close", id]),
    run: (command, { name }) => calls.push([command, name]),
  });
  const cx = { notify() {}, spawn(task) { tasks.push(task(cx)); } };
  new MachineAdd().refreshTailnet(cx);
  await Promise.all(tasks);
  assert.deepEqual(calls, [["close", "pixel-machine-add"], ["mod.open", "machine-add"]]);
});

test("the dialog keeps the two scroll viewports the same height and the manual entry below both", () => {
  function element(type) {
    const node = { type, items: [] };
    const proxy = new Proxy(node, {
      get(target, key) {
        if (key in target) return target[key];
        if (key === "when") return (condition, draw) => condition ? draw(proxy) : proxy;
        return value => {
          if (key === "child") node.items.push(value);
          if (key === "children") node.items.push(...value);
          if (key === "id") node.elementId = value;
          if (key === "h") node.height = value;
          if (key === "overflow_y_scrollbar" || key === "overflow_y_scroll") node.scrollable = true;
          return proxy;
        };
      },
    });
    return proxy;
  }
  let width = 1100;
  const MachineAdd = vm.runInNewContext(pickerSource, {
    View: class {}, div: () => element("div"), h_flex: () => element("row"), v_flex: () => element("column"),
    Scrollbar: { vertical: id => element("scrollbar").id(id) },
    theme: () => ({}), settings: () => ({}), window: { viewport_size: () => ({ width, height: 720 }) },
  });
  const view = new MachineAdd();
  view.sshSection = (_t, _hosts, height, fixed) => element("ssh").child(view.listViewport("ssh", height, fixed, []));
  view.tailscaleSection = (_t, _hosts, height, fixed) => element("tailscale").child(view.listViewport("tailnet", height, fixed, []));
  view.manualEntry = () => element("manual-entry");
  const assertLayout = (direction, sections) => {
    const children = view.render().items[0].items;
    const [content, footer] = children.slice(-2);
    assert.equal(content.type, direction);
    assert.deepEqual(content.items.map(child => child.type), sections);
    assert.equal(footer.type, "manual-entry");
    return content.items.map(section => section.items[0]);
  };
  const card = () => view.render().items[0].items;
  assert.equal(card().at(-1).items[0], "Checking for Tailscale…");
  view.tailnet = parseTailnet(status);
  const [sshList, tailnetList] = assertLayout("row", ["ssh", "tailscale"]);
  assert.equal(sshList.height, tailnetList.height);
  assert.ok(sshList.height > 0);
  for (const viewport of [sshList, tailnetList]) {
    const [scroll, bar] = viewport.items;
    assert.ok(scroll.scrollable);
    assert.equal(bar.items[0].elementId, scroll.elementId);
  }
  assert.notEqual(sshList.items[0].elementId, tailnetList.items[0].elementId);
  width = 640;
  assertLayout("column", ["ssh", "tailscale"]);
});
