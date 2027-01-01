import * as herdr from "herdr";

const MAX_PATH = 4096;
const MAX_LINKS = 8;

const MAX_ROWS = 512;
const MAX_TEXT = 32000;

export function captureTerminal(address, selection) {
  if (!selection) return "";
  if (!herdr.terminalRows) throw new Error("Update Herdr to enable terminal selection.");
  let { start, end } = selection;
  if (start.row > end.row || (start.row === end.row && start.col > end.col)) [start, end] = [end, start];
  if (end.row - start.row >= MAX_ROWS) throw new Error("Select a shorter passage (up to 512 rows).");
  let result = "";
  for (let from = start.row; from <= end.row; from += 128) {
    const count = Math.min(128, end.row - from + 1);
    const rows = herdr.terminalRows(address, from, count)?.rows;
    if (rows?.length !== count) throw new Error("The terminal changed. Select the passage again.");
    for (const [index, row] of rows.entries()) {
      const number = from + index;
      const left = number === start.row ? start.col : 0;
      const right = number === end.row ? end.col : Infinity;
      let col = 0, line = "";
      for (const cell of row.cells) {
        if (col > right) break;
        const width = cell.wide ? 2 : 1;
        if (col + width > left) line += cell.text || " ";
        col += width;
      }
      result += row.wrapped ? line : line.trimEnd() + "\n";
      if (result.length > MAX_TEXT * 2 + 1) throw new Error("Select up to 32,000 characters.");
    }
  }
  const text = result.trim();
  if (Array.from(text).length > MAX_TEXT) throw new Error("Select up to 32,000 characters.");
  return text;
}

export function selectedText(terminal, captured) {
  if (!terminal?.selection) return null;
  const text = captured ?? captureTerminal(terminal.address, terminal.selection);
  if (!text || text.length > MAX_PATH || /[\x00-\x1f\x7f]/.test(text)) return null;
  // Do not run the optional file lookup on arbitrary sentences or credentials.
  if (/\bsk-[\w-]{12,}|\bgh[pousr]_|github_pat_|\b(?:AKIA|ASIA)[A-Z0-9]{16}|\bBearer\s+\S+|PRIVATE KEY-----/i.test(text)
      || /\b(?:[\w.-]*key|password|[\w.-]*token|[\w.-]*secret)["']?\s*[:=]/i.test(text)
      || /^(?:export\s+)?[\w.-]+\s*=/.test(text)) return null;
  if (/\s/.test(text) && !/[\\/]|\.[A-Za-z\d]{1,16}(?:['"\x60]|:\d+){0,2}$/.test(text)) return null;
  return text;
}

// A mouse-aware TUI can paint a selection without giving Herdr a cell range.
// In that case only offer file links visible in the clicked agent's screen.
// Never use the clipboard or send the surrounding conversation to a host.
export function previewCandidates(terminal, pane, captured) {
  if (!terminal || typeof herdr.terminalRows !== "function") return [];
  if (terminal.selection) {
    const selected = selectedText(terminal, captured);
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
