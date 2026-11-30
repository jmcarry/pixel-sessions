export function paneIds(pane, space, terminal, coreId) {
  if (!pane) return [];
  const shortId = pane.terminal?.split("/").at(-1);
  const rows = [
    ["terminal", "HC terminal ID", shortId],
    ["address", "HC address", pane.terminal !== shortId ? pane.terminal : null],
    ["parent", "HC parent", terminal?.parent],
    ["pane", "Pane ID", pane.pane],
    ["tab", "Tab ID", pane.tab],
    ["space", "Space ID", space?.id],
  ];
  const tabLabel = terminal?.labels?.["herdr.tab"];
  const spaceLabel = terminal?.labels?.["herdr.space"];
  if (tabLabel !== pane.tab) rows.push(["tab-label", "HC tab label", tabLabel]);
  if (spaceLabel !== space?.id) rows.push(["space-label", "HC space label", spaceLabel]);
  rows.push(["machine", "Machine", space?.machine], ["core", "Core ID", coreId]);
  return rows.filter(([, , value]) => typeof value === "string" && value.length > 0);
}

export async function paneCoreId(hc, machine) {
  const result = await hc(machine ? ["machine", "ls", "--json"] : ["server", "status", "--json"]);
  if (result.code !== 0) return null;
  const data = JSON.parse(result.stdout);
  return (machine ? data.machines?.find(row => row.name === machine)?.id : data.core?.id) ?? null;
}
