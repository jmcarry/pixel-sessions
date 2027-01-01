import { panes, run, setShared, shared } from "herdr";

const PANE_REGISTRY = "md-preview-tools.panes";
const PREVIEW_MOD = "md-preview-tools";
const PREVIEW_REQUESTS = "md-preview-tools.requests";

export function syncPreviewPane(tab, current = panes()) {
  const registry = shared(PANE_REGISTRY) ?? {};
  const pending = registry[tab];
  if (!pending?.before) return pending;
  const found = current.find(p => p.tab === tab && p.mod === PREVIEW_MOD && !pending.before.includes(p.pane));
  if (!found) return pending;
  const entry = { pane: found.pane };
  setShared(PANE_REGISTRY, { ...registry, [tab]: entry });
  return entry;
}

function openPreviewPane({ source, file, on = null, translation, keepTerminalFocus }, cx) {
  if (!source?.tab || (!file && !translation)) return;
  const { tab } = source;
  const current = panes().filter(p => p.tab === tab);
  const selectionKey = `md-preview-tools.selection:${tab}`;
  const previous = shared(selectionKey);
  // Shared state and split props survive a restart. A translation ticket is
  // consumed by the preview in memory and contains no selected text.
  const content = translation ? { translation } : { file, on };
  setShared(selectionKey, { ...content, version: (previous?.version ?? 0) + 1 });
  const entry = syncPreviewPane(tab, current);
  // The selection has already been captured. Reveal the split if a zoomed
  // terminal would otherwise hide it while translation runs.
  if (translation && source.zoomed) run("pane.zoom", { pane: source.pane });
  if (current.some(p => p.mod === PREVIEW_MOD && p.pane === entry?.pane)) return;
  if (entry?.before && Date.now() - entry.requestedAt < 1500) return;

  // A pending split consumes the latest selection when it becomes visible.
  setShared(PANE_REGISTRY, { ...(shared(PANE_REGISTRY) ?? {}),
    [tab]: { before: current.map(p => p.pane), requestedAt: Date.now() } });
  run("pane.split", { pane: source.pane, direction: "right", mod: PREVIEW_MOD,
    props: { ...content, tab, selectionKey } });
  // Remember the new ID even if the user closes and reopens the split before
  // another request arrives. Never adopt a standalone preview in this tab.
  cx?.timer.after(0, () => {
    const current = panes();
    const opened = syncPreviewPane(tab, current);
    if (translation && keepTerminalFocus && opened?.pane && source.focused &&
        current.some(p => p.focused && p.tab === tab && p.pane === opened.pane) &&
        current.some(p => p.tab === tab && p.pane === source.pane && p.terminal === source.terminal)) {
      run("pane.focus", { pane: source.pane });
    }
  });
}

export function consumePreviewRequests(cx) {
  const requests = shared(PREVIEW_REQUESTS) ?? {};
  if (!Object.keys(requests).length) return;
  setShared(PREVIEW_REQUESTS, {});
  for (const request of Object.values(requests)) {
    const source = panes().find(p => p.pane === request.pane && p.tab === request.tab);
    if (source) openPreviewPane({ ...request, source }, cx);
  }
}
