import * as herdr from "herdr";

// Only copies of this mod share the module's memory. Herdr persists shared()
// and pane props, so they only carry a short-lived ticket.
const pending = new Map();
const REQUESTS = "md-preview-tools.requests";
export const MAX_TEXT = 32000;

export function requestTranslation(request) {
  const { pane, tab, terminal } = request;
  const source = herdr.panes().find(p => p.tab === tab && p.pane === pane);
  if (!source || herdr.focused()?.tab !== tab || (terminal && source.terminal !== terminal)) {
    herdr.notify({ title: "Select text in an open session to translate.", level: "warning" });
    return;
  }
  const ticket = String(Date.now()) + "-" + Math.random();
  let content;
  try {
    const text = (request.text ?? "").trim();
    if (Array.from(text).length > MAX_TEXT) throw new Error("Select up to 32,000 characters.");
    content = { text, error: request.error, session: request.session ?? terminal,
      reviewClipboard: Boolean(request.reviewClipboard) };
  } catch (error) {
    content = { text: "", error: error.message, session: request.session ?? terminal };
  }
  // A split can be pending while another selection arrives. Only the latest
  // selection in that tab can be claimed, never one from a different tab.
  for (const [key, entry] of pending) {
    if (entry.tab === tab || entry.expires <= Date.now()) pending.delete(key);
  }
  if (pending.size >= 8) pending.delete(pending.keys().next().value);
  pending.set(ticket, { tab, content, expires: Date.now() + 10000 });
  herdr.setShared(REQUESTS, { ...herdr.shared(REQUESTS),
    [tab]: { pane, tab, translation: ticket, keepTerminalFocus: Boolean(terminal) } });
  herdr.run("tabs-tools.preview-file");
}

export function takeTranslation(ticket, tab) {
  const entry = pending.get(ticket);
  if (!entry || entry.tab !== tab) return { text: "" };
  pending.delete(ticket);
  return entry.expires > Date.now() ? entry.content : { text: "" };
}
