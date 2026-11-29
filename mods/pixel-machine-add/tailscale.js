const cleanHost = (value) => typeof value === "string" ? value.trim().toLowerCase().replace(/\.$/, "") : "";

function sshHost(target) {
  const host = cleanHost(target).replace(/^ssh:\/\//, "").split("@").pop();
  const bracketed = host.match(/^\[([^\]]+)\](?::\d+)?$/);
  if (bracketed) return bracketed[1];
  return host.split(":").length === 2 ? cleanHost(host.replace(/:\d+$/, "")) : host;
}

function ipv4(value) {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(value) && value.split(".").every(part => +part <= 255);
}

function addresses(node) {
  return Array.isArray(node?.TailscaleIPs) ? node.TailscaleIPs.map(cleanHost)
    .filter(ip => ipv4(ip) || /^[a-f\d]+(?::[a-f\d]*){2,7}$/.test(ip)) : [];
}

export function parseTailnet(status) {
  if (status?.BackendState !== "Running") {
    return { error: "Tailscale is disconnected. Connect it and click Refresh.", peers: [] };
  }
  const seen = new Set(addresses(status.Self));
  const peers = [];
  for (const node of Object.values(status.Peer ?? {})) {
    const dns = cleanHost(node?.DNSName);
    // Tailscale includes the public Mullvad catalog in Peer alongside devices.
    if (dns.endsWith(".mullvad.ts.net")) continue;
    const ips = addresses(node);
    if (!ips.length || ips.some(ip => seen.has(ip))) continue;
    for (const ip of ips) seen.add(ip);
    const ip = ips.find(ipv4) ?? ips[0];
    const name = dns.split(".")[0] || cleanHost(node.HostName) || ip;
    peers.push({ ip, ips, dns, name, online: node.Online === true });
  }
  peers.sort((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name) || a.ip.localeCompare(b.ip));
  return { peers, connected: true };
}

export function peerConnection(peer, hosts, machines) {
  const matches = host => peer.ips.includes(host) || Boolean(peer.dns && host === peer.dns);
  const aliases = hosts.filter(h => matches(sshHost(h.hostname || h.alias)))
    .flatMap(h => [h.alias, ...h.aliases]).filter(alias => /^[a-z0-9_][a-z0-9_.-]*$/i.test(alias));
  const aliasNames = new Set(aliases.map(cleanHost));
  const added = machines.some(m => [m.target, m.host].some(value => {
    const host = sshHost(value);
    return matches(host) || aliasNames.has(host);
  }));
  const target = aliases[0] ?? (peer.ip.includes(":") ? `[${peer.ip}]` : peer.ip);
  const name = !aliases.length && /^[a-z0-9][a-z0-9_.-]{0,31}$/.test(peer.name)
    && !machines.some(m => m.name === peer.name) ? peer.name : null;
  return { target, name, added };
}

export async function readTailnet(exec, platform) {
  const commands = platform === "macos"
    ? ["tailscale", "/Applications/Tailscale.app/Contents/MacOS/Tailscale", "/opt/homebrew/bin/tailscale", "/usr/local/bin/tailscale"]
    : ["tailscale"];
  let started = false;
  for (const command of commands) {
    const result = await exec(command, ["status", "--json"], { timeout: 4000 }).catch(() => null);
    if (!result) continue;
    started = true;
    try {
      const status = JSON.parse(result.stdout);
      if (typeof status?.BackendState === "string") return parseTailnet(status);
    } catch { /* Try the next local CLI. */ }
  }
  return { peers: [], error: started ? "Couldn’t read Tailscale status. Check that Tailscale is running."
    : "Tailscale CLI unavailable. Open Tailscale or make its CLI available, then click Refresh." };
}
