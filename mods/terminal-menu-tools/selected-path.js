import * as herdr from "herdr";

const MAX_PATH = 4096;
const MAX_LINKS = 8;

export function selectedText(terminal) {
  let { start, end } = terminal?.selection ?? {};
  if (!start || !end) return null;
  if (start.row > end.row || (start.row === end.row && start.col > end.col)) [start, end] = [end, start];
  const count = end.row - start.row + 1;
  if (count > 32) return null;
  const rows = herdr.terminalRows(terminal.address, start.row, count)?.rows;
  if (rows?.length !== count || rows.slice(0, -1).some(row => !row.wrapped)) return null;
  let text = "";
  for (const [i, row] of rows.entries()) {
    const left = i === 0 ? start.col : 0, right = i === count - 1 ? end.col : Infinity;
    let col = 0, line = "";
    for (const cell of row.cells) {
      const width = cell.wide ? 2 : 1;
      if (col > right) break;
      if (col + width > left) line += cell.text || " ";
      col += width;
    }
    text += line;
  }
  text = text.trim();
  return text && text.length <= MAX_PATH && !/[\x00-\x1f\x7f]/.test(text) ? text : null;
}

// A mouse-aware TUI can paint a selection without giving Herdr a cell range.
// In that case only offer file links visible in the clicked agent's screen.
// Never use the clipboard or send the surrounding conversation to a host.
export function previewCandidates(terminal, pane) {
  if (!terminal || typeof herdr.terminalRows !== "function") return [];
  if (terminal.selection) {
    const selected = selectedText(terminal);
    return selected ? [selected] : [];
  }
  const app = pane.app ?? pane.program?.key;
  if (pane.scroll || !["codex", "claude-code", "claude"].includes(app) || !terminal.rows) return [];
  const screen = herdr.terminalRows(terminal.address, 0, Math.min(terminal.rows, 128));
  if (!screen || screen.total > terminal.rows) return [];

  const links = new Set();
  let line = "";
  for (const row of screen.rows) {
    const part = row.cells.map(cell => cell.text || " ").join("").trimEnd();
    line += line ? part.trimStart() : part;
    // Codex may lay out a long Markdown link on several physical rows itself.
    if (line.length < MAX_PATH && (row.wrapped || /\((?:[~./]|file:)[^()]*$/.test(line))) continue;
    const pattern = /\(([^()\n]+)\)|[\x60"']([^\x60"'\n]+)[\x60"']|(?:^|\s)((?:\.{1,2}\/|~\/|\/)[^\s()]+)/g;
    for (const match of line.matchAll(pattern)) {
      const path = (match[1] ?? match[2] ?? match[3]).trim();
      if (path.length > MAX_PATH || /[\x00-\x1f\x7f]/.test(path)) continue;
      if (/^[a-z][a-z\d+.-]*:/i.test(path) && !/^(?:file:|[A-Za-z]:[\\/])/i.test(path)) continue;
      if (!/\.[a-z][a-z\d]{0,15}(?::\d+(?::\d+)?)?$/i.test(path)) continue;
      links.add(path);
      if (links.size === MAX_LINKS) return [...links];
    }
    line = "";
  }
  return [...links];
}

// Validate candidates in one process on the terminal's machine. Resolve the
// literal form first, including spaces, before a source location suffix.
const RESOLVE = String.raw`
import json, os, re, stat, sys
from pathlib import Path
from urllib.parse import unquote, urlsplit

def resolve(value, cwd):
    if len(value) > 4096 or re.search(r"[\x00-\x1f\x7f]", value):
        return
    if len(value) > 1 and value[0] == value[-1] and value[0] in "'\"\x60":
        value = value[1:-1]
    if value.lower().startswith("file:"):
        uri = urlsplit(value)
        if uri.netloc.lower() not in ("", "localhost") or uri.query:
            return
        value = unquote(uri.path, errors="strict")
        if os.name == "nt" and re.match(r"^/[A-Za-z]:/", value):
            value = value[1:]
    elif re.match(r"^[A-Za-z][A-Za-z\d+.-]*://", value):
        return
    if not value or re.search(r"[\x00-\x1f\x7f]", value):
        return
    for candidate in dict.fromkeys((value, re.sub(r":\d+(?::\d+)?$", "", value))):
        try:
            path = Path(candidate).expanduser()
            if not path.is_absolute():
                if not cwd or not Path(cwd).is_absolute():
                    continue
                path = Path(cwd) / path
            path = path.resolve(strict=True)
            if stat.S_ISREG(path.stat().st_mode) and os.access(path, os.R_OK):
                return str(path)
        except (OSError, RuntimeError, ValueError):
            continue

files = []
for value in sys.argv[2:]:
    try:
        file = resolve(value, sys.argv[1])
        if file and file not in files:
            files.append(file)
    except ValueError:
        continue
print(json.dumps(files))
`;

export async function resolvePreviewFiles(values, cwd, on) {
  if (!values.length) return [];
  const result = await herdr.exec("python3", ["-c", RESOLVE, cwd ?? "", ...values], { on, timeout: 3000 });
  return result.code === 0 ? JSON.parse(result.stdout) : [];
}
