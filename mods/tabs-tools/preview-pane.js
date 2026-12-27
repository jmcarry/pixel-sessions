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

function openPreviewPane({ source, file, on = null }) {
  if (!source?.tab || !file) return false;
  const { tab } = source;
  const current = panes().filter(p => p.tab === tab);
  const selectionKey = `md-preview-tools.selection:${tab}`;
  const previous = shared(selectionKey);
  setShared(selectionKey, { file, on, version: (previous?.version ?? 0) + 1 });
  const entry = syncPreviewPane(tab, current);
  if (current.some(p => p.mod === PREVIEW_MOD && p.pane === entry?.pane)) return false;
  if (entry?.before && Date.now() - entry.requestedAt < 1500) return false;

  // A pending split consumes the latest selection when it becomes visible.
  setShared(PANE_REGISTRY, { ...(shared(PANE_REGISTRY) ?? {}),
    [tab]: { before: current.map(p => p.pane), requestedAt: Date.now() } });
  run("pane.split", { pane: source.pane, direction: "right", mod: PREVIEW_MOD,
    props: { file, on, tab, selectionKey } });
  return true;
}

export function consumePreviewRequests() {
  const requests = shared(PREVIEW_REQUESTS) ?? {};
  if (!Object.keys(requests).length) return;
  setShared(PREVIEW_REQUESTS, {});
  for (const request of Object.values(requests)) {
    const source = panes().find(p => p.pane === request.pane && p.tab === request.tab);
    if (source) openPreviewPane({ ...request, source });
  }
}
