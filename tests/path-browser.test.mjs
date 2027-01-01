import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { realpathSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import vm from "node:vm";

function evalMod(name, file, result, globals) {
  const code = readFileSync(new URL(`../mods/${name}/${file}`, import.meta.url), "utf8");
  return vm.runInNewContext(code.replace(/^import .*;$/gm, "").replace(/^export (default )?/gm, "") + "\n" + result,
    { View: class {}, herdr: globals, ...globals });
}

test("path resolver uses host argv, accepts literal Unicode paths and rejects files", async () => {
  const root = mkdtempSync(join(tmpdir(), "pixel-folder-"));
  const child = "目录 'literal'";
  const calls = [];
  const resolve = evalMod("files-md-tools", "browse-path.js", "resolveDirectory", {
    exec: (program, argv, options) => {
      calls.push({ program, argv, options });
      const r = spawnSync(program, argv, { encoding: "utf8", env: { ...process.env, HOME: root, USERPROFILE: root } });
      return { code: r.status, stdout: r.stdout, stderr: r.stderr };
    },
  });
  try {
    mkdirSync(join(root, child));
    writeFileSync(join(root, "not a directory"), "fixture");
    assert.equal(await resolve(child, root, "owning-host"), realpathSync(join(root, child)));
    assert.equal(calls[0].options.on, "owning-host");
    assert.equal(calls[0].argv.at(-2), child);
    assert.equal(await resolve("~", null, null), realpathSync(root));
    await assert.rejects(resolve("not a directory", root, null));
    await assert.rejects(resolve("  ", root, null), /Enter a folder path/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("shortcut splits the focused pane, terminal menu splits the clicked pane", () => {
  const panes = () => [{ pane: "local-pane", cwd: "/local", tab: "t1" }, { pane: "remote-pane", cwd: "/remote", tab: "t2" }];
  const spaces = () => [{ id: "local", tabs: [{ id: "t1" }] }, { id: "remote", machine: "host", tabs: [{ id: "t2" }] }];
  const calls = [];
  const Tabs = evalMod("tabs-tools", "main.js", "Tabs", {
    panes, spaces, focused: () => ({ pane: "local-pane", space: "local" }), run: (...args) => calls.push(args),
  });
  new Tabs().openFilesPath();
  assert.equal(calls[0][0], "pane.split");
  assert.equal(calls[0][1].pane, "local-pane");
  assert.equal(calls[0][1].props.base, "/local");
  assert.equal(calls[0][1].props.on, null);
  const menu = evalMod("terminal-menu-tools", "main.js", "items", { panes, spaces, terminals: () => [] });
  const rows = menu({ pane: "remote-pane", terminal: "term" });
  assert.equal(rows[0][0], "New Files");
  assert.equal(rows[0][3].pane, "remote-pane");
  assert.equal(rows[0][3].mod, "files-md-tools");
  assert.equal(rows[0][3].props.on, "host");
  assert.equal(rows[0][3].props.base, "/remote");
  assert.ok(rows.some(row => row[2] === "pane.close"));
});

test("terminal path selection respects wide cells, soft wraps and literal file names", async () => {
  const cell = (text, wide = false) => ({ text, wide });
  const term = { address: "remote/t3", selection: { start: { row: 4, col: 8 }, end: { row: 3, col: 2 } } };
  const rows = [
    { wrapped: true, cells: [cell("x"), cell(" "), cell("目", true), cell("录", true), cell("/")] },
    { wrapped: false, cells: [..."test.html"].map(c => cell(c)) },
  ];
  const read = evalMod("terminal-menu-tools", "selected-path.js", "selectedText", {
    terminalRows: (terminal, from, count) => {
      assert.deepEqual([terminal, from, count], ["remote/t3", 3, 2]);
      return { rows };
    },
  });
  assert.equal(read(term), "目录/test.html");
  rows[0].wrapped = false;
  assert.equal(read(term), null);

  const dir = mkdtempSync(join(tmpdir(), "pixel-selection-"));
  try {
    const file = join(dir, "a $literal.html");
    writeFileSync(file, "fixture");
    const resolve = evalMod("terminal-menu-tools", "selected-path.js", "resolvePreviewFiles", {
      exec: (program, args, opts) => {
        assert.equal(opts.on, "remote");
        const result = spawnSync(program, args, { encoding: "utf8" });
        return { code: result.status, stdout: result.stdout };
      },
    });
    assert.deepEqual([...await resolve(["`a $literal.html:12:3`"], dir, "remote")], [realpathSync(file)]);
    assert.deepEqual([...await resolve([`file://${encodeURI(file)}`], dir, "remote")], [realpathSync(file)]);
    for (const invalid of [dir, "missing.html", "a $literal.html\nother", "https://example.test", "file://other/tmp/x"]) {
      assert.equal((await resolve([invalid], dir, "remote")).length, 0);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("older Herdr versions without terminalRows keep the standard menu usable", () => {
  const candidates = evalMod("terminal-menu-tools", "selected-path.js", "previewCandidates", {});
  assert.equal(candidates({ address: "t1", rows: 40 }, { app: "codex", scroll: null }).length, 0);
});

test("a Codex-owned selection can preview a visible report on the clicked remote host", async () => {
  const dir = mkdtempSync(join(tmpdir(), "pixel-agent-menu-"));
  const report = join(dir, "index.html");
  const term = { address: "host/t1", selection: null, rows: 3, cols: 140 };
  const pane = { pane: "host/p", terminal: term.address, tab: "host/tab", app: "codex", cwd: dir, scroll: null };
  const spaces = () => [{ machine: "host", tabs: [{ id: pane.tab }] }];
  const state = new Map(), calls = [], jobs = [], actions = [];
  const row = line => ({ cells: [...line].map(text => ({ text, wide: text.charCodeAt(0) > 255 })), wrapped: false });
  const rows = [row("  查看逐条验收报告 (" + report + ")，可展开查看。"), row("  (missing.html)"), row("  (https://example.org/fake.html)")];
  const cx = { focus_handle: () => ({ focus() {} }), notify() {}, spawn: fn => jobs.push(fn(cx)) };
  const globals = {
    panes: () => [pane], spaces, terminals: () => [term], checking: () => false, props: () => ({ target: pane }),
    shared: key => state.get(key), setShared: (key, value) => state.set(key, value), closeOverlay() {},
    terminalRows: (address, from, count) => {
      assert.equal(address, term.address);
      assert.ok(count <= 128);
      return { total: rows.length, rows: rows.slice(from, from + count) };
    },
    exec: (program, args, options) => {
      calls.push({ on: options.on, args });
      const result = spawnSync(program, args, { encoding: "utf8" });
      return { code: result.status, stdout: result.stdout };
    },
    run: (command, args) => actions.push({ command, args }),
  };
  const helpers = evalMod("terminal-menu-tools", "selected-path.js",
    "({ previewCandidates, resolvePreviewFiles, captureTerminal })", globals);
  const { TerminalMenu, items } = evalMod("terminal-menu-tools", "main.js", "({ TerminalMenu, items })",
    { ...globals, ...helpers });
  async function open() {
    const menu = new TerminalMenu();
    menu.init({}, cx);
    await Promise.all(jobs.splice(0));
    return { menu, preview: items(pane, menu.preview).find(item => item[0] === "Preview") };
  }
  try {
    writeFileSync(report, "<h1>Remote report</h1>");
    const { menu, preview } = await open();
    assert.ok(preview, "Codex highlights the link but Herdr reports selection=null");
    assert.equal(calls.length, 1);
    assert.equal(calls[0].on, "host");
    assert.ok(!calls[0].args.some(arg => arg.includes("查看逐条") || arg.includes("example.org")));
    menu.choose(preview, cx);
    assert.equal(actions[0].command, "tabs-tools.preview-file");
    const consume = evalMod("tabs-tools", "preview-pane.js", "consumePreviewRequests", globals);
    consume();
    assert.equal(actions[1].command, "pane.split");
    assert.equal(actions[1].args.pane, pane.pane);
    assert.equal(actions[1].args.props.file, realpathSync(report));
    assert.equal(actions[1].args.props.on, "host");
    // A split forces the TUI to reflow this link at the last slash.
    rows[0] = row("  查看逐条验收报告 (" + dir + "/");
    rows[1] = row("  index.html)，可展开查看。");
    assert.equal((await open()).preview[3].file, realpathSync(report));
    const second = join(dir, "details page.htm");
    writeFileSync(second, "Page 2");
    rows[2] = row("  (details page.htm) (index.html:2)");
    pane.app = "claude-code";
    const multi = await open();
    assert.equal(multi.preview[2], "preview-list");
    assert.deepEqual([...multi.menu.preview.files], [realpathSync(report), realpathSync(second)]);
    multi.menu.choose(multi.preview, cx);
    assert.equal(multi.menu.listing, true);
    assert.equal(actions.length, 2, "the menu waits for a choice before opening any of several files");
    rows[1] = row("  (missing.html)");
    term.selection = { start: { row: 1, col: 3 }, end: { row: 1, col: 14 } };
    assert.equal((await open()).preview, undefined, "invalid native selections never choose a different visible file");
    term.selection = null;
    pane.app = "shell";
    assert.equal((await open()).preview, undefined);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("independent Files panes keep their selected root across terminal cwd changes and bad submissions", async () => {
  const Files = evalMod("files-md-tools", "main.js", "Files", {
    checking: () => false,
    resolveDirectory: async (path, base) => {
      if (path === "missing") throw Error("Folder not found");
      return base + "/" + path;
    },
  });
  const jobs = [];
  const cx = { spawn: task => jobs.push(task(cx)), notify() {} };
  let value = "new";
  const pane = new Files();
  pane.browser = { cwd: "/original", base: "/original", on: "remote", space: "space" };
  pane.pathInput = { value: () => value, set_value: v => { value = v; } };
  pane.handle = { focus() {} };
  pane.refresh = () => {};
  pane.goToPath(cx);
  await jobs.shift();
  assert.equal(pane.location().cwd, "/original/new");
  assert.equal(pane.location().on, "remote");
  value = "missing";
  pane.goToPath(cx);
  await jobs.shift();
  assert.equal(pane.location().cwd, "/original/new");
  assert.match(pane.pathError, /Folder not found/);
});
