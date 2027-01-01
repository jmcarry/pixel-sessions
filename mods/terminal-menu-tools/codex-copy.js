import * as herdr from "herdr";

// Codex paints its own highlight in the alternate screen. Herdr has no cell
// range for it. Only use macOS Copy when the focused Codex UI advertises a
// selection. Never send Ctrl+C, Enter, or input to a generic terminal.
// With History and Preview both open, Codex shortens both status lines.
const COPY_MODE = /^(?:⌃c copy(?:\s*·\s*enter copy & follow)?|enter copy & follow)\s*·\s*esc clear$/i;
const RECEIPT = /^Copied ([0-9]+) chars?(?: to (?:host )?clipboard)?[.!]?$/i;
const LIMIT = 32000;

function rowsAt(address, from, count, total) {
  const result = herdr.terminalRows(address, from, count);
  if (result?.total !== total || result.rows.length !== count) return null;
  return result.rows.map(row => row.cells.map(c => c.text || " ").join("").trim());
}

function sameFocus({ pane, tab, terminal }) {
  const f = herdr.focused();
  return f?.tab === tab && f.pane === pane && f.terminal === terminal;
}

export function copyCodexSelection(request, cx, done) {
  if (herdr.window()?.platform !== "macos" || !herdr.terminalRows || !sameFocus(request)) return false;
  const { terminal: address } = request;
  const pane = herdr.panes().find(p => p.pane === request.pane && p.terminal === address);
  const terminal = herdr.terminals().find(t => t.address === address);
  if (!pane || pane.scroll || (pane.app ?? pane.program?.key) !== "codex" || !terminal || terminal.selection) return false;
  if (terminal.foreground?.name && !/^codex(?:$|[-.])/.test(terminal.foreground.name)) return false;
  const { rows, cols } = terminal;
  if (!(rows >= 3 && rows <= 512 && cols > 0 && cols * rows <= 262144)) return false;
  const count = Math.min(rows, 12);
  const footer = () => rowsAt(address, rows - count, count, rows);
  const before = footer();
  if (!before || !COPY_MODE.test(before.at(-1))) return false;

  // Keep the visible rows only in this callback, before a split can rewrap
  // them. They corroborate a copy, never serve as a source for translation.
  const visible = [];
  for (let start = 0; start < rows; start += 128) {
    const lines = rowsAt(address, start, Math.min(128, rows - start), rows);
    if (!lines) return false;
    visible.push(...lines);
  }
  const screen = visible.slice(0, -1).join(" ").replace(/\s+/g, " ");
  const prior = cx.read_from_clipboard()?.slice(0, LIMIT * 2 + 1);
  const started = Date.now();
  const retry = () => done({ error: "Could not verify the Codex selection. Hold Shift and drag to select directly." });
  const poll = cx => {
    if (!sameFocus(request)) { done(null); return; }
    const lines = footer();
    if (!lines) { retry(); return; }
    const receipt = !COPY_MODE.test(lines.at(-1)) && lines.find(line => RECEIPT.test(line));
    if (receipt) {
      const size = Number(receipt.match(RECEIPT)[1]);
      if (size > LIMIT) { done({ error: "Select up to 32,000 characters." }); return; }
      const value = cx.read_from_clipboard();
      if (value && value.length <= LIMIT * 2 && Array.from(value).length === size) {
        const text = value.trim();
        if (text && screen.includes(text.replace(/\s+/g, " ")) &&
            (prior !== value || Date.now() - started >= 220)) {
          // Give the clipboard a moment to catch up. A repeat copy may
          // overlap a previous notification or leave the same value.
          done({ text, reviewClipboard: prior === value || before.includes(receipt) });
          return;
        }
      }
    }
    if (Date.now() - started >= 1500) retry();
    else cx.timer.after(65, poll);
  };
  herdr.run("terminal.send_key", { terminal: address, keys: "cmd-c" });
  cx.timer.after(40, poll);
  return true;
}
