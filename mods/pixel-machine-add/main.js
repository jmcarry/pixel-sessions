// Adapted from Herdr Desktop 0.1.17's machine-add mod (Apache-2.0).
// Pixel Sessions adds local Tailscale discovery to the existing SSH picker.

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, Scrollbar, TextView } from "gpui-base";
import { hc, exec, home, readTextFile, theme, props, run, closeOverlay, checking, settings, window } from "herdr";
import { peerConnection, readTailnet } from "./tailscale.js";

const I = (name) => `mods/workspace-chrome/${name}.svg`;
const shellArg = (target) => /^[a-z0-9_@%+=:,./-]+$/i.test(target) ? target : "'" + target.replace(/'/g, "'\\''") + "'";
const machineArgs = (target, name) => [...(name ? ["--name", name] : []), "--", target];

// An Include's files, as ssh finds them: ~ is home, a relative path is
// under ~/.ssh, and a pattern matches files (through sh; none where there's no sh).
async function includeFiles(value) {
  const paths = (value.match(/"[^"]*"|\S+/g) ?? [])
    .map((p) => p.replace(/^"|"$/g, ""))
    .map((p) => (p.startsWith("~/") ? `${home()}/${p.slice(2)}` : p.startsWith("/") || /^[a-z]:[\\/]/i.test(p) ? p : `${home()}/.ssh/${p}`));
  const files = [];
  for (const p of paths) {
    if (!/[*?[]/.test(p)) {
      files.push(p);
      continue;
    }
    // From a Windows program, Git's sh gets the pattern already expanded, one
    // argument per file, unless a space made it quoted: then sh expands it, and
    // takes a backslash as an escape. So read every argument, never split one
    // at its spaces, and give sh slashes.
    const glob = /^[a-z]:/i.test(p) ? p.replace(/\\/g, "/") : p;
    const r = await exec("sh", ["-c", 'IFS=; for p in "$@"; do for f in $p; do [ -f "$f" ] && printf "%s\\n" "$f"; done; done', "sh", glob]).catch(() => null);
    files.push(...(r?.stdout ?? "").split("\n").filter(Boolean));
  }
  return files;
}

// Host entries people can pick: named ones, not patterns, from the file
// and the files it includes (ssh stops 16 deep).
async function parseConfig(text, hosts = [], depth = 0) {
  let cur = null;
  for (const raw of (text ?? "").split("\n")) {
    const m = raw.trim().match(/^([^\s#=]+)\s*=?\s*(.*)$/);
    if (!m) continue;
    const [key, value] = [m[1].toLowerCase(), m[2].replace(/\s+#.*$/, "").trim()];
    if (key === "host" || key === "match") {
      const names = key === "host" ? value.split(/\s+/).filter((h) => h && !/[*?!]/.test(h) && !hosts.some((x) => x.alias === h || x.aliases.includes(h))) : [];
      cur = names.length ? { alias: names[0], aliases: names.slice(1), hostname: null, user: null } : null;
      if (cur) hosts.push(cur);
    } else if (key === "include" && depth < 16) {
      for (const f of await includeFiles(value)) await parseConfig(await readTextFile(f).catch(() => null), hosts, depth + 1);
    } else if (cur && key === "hostname") cur.hostname = value;
    else if (cur && key === "user") cur.user = value;
  }
  return hosts;
}

export default class MachineAdd extends View {
  init(_props, cx) {
    this.hosts = null;
    this.added = [];
    this.state = Object.create(null); // target -> "adding" | error text
    this.names = Object.create(null);
    this.tailnet = null;
    this.loadingTailnet = false;
    this.pending = new Set();
    this.refreshing = false;
    this.typed = "";
    this.input = InputState.new({ placeholder: "user@host" });
    this.input.on("change", (_e, cx) => { this.typed = this.input.value(); cx.notify(); });
    this.input.on("submit", (_e, cx) => this.add(this.typed, cx));
    this.inputFocused = false;
    this.input.on("focus", (_e, cx) => { this.inputFocused = true; cx.notify(); });
    this.input.on("blur", (_e, cx) => { this.inputFocused = false; cx.notify(); });
    this.macs = Object.create(null); // target -> { name, core } for an added Mac
    this.opened = Object.create(null);
    this.handle = cx.focus_handle();
    if (checking()) return;
    cx.spawn(async (cx) => {
      const [hosts] = await Promise.all([
        readTextFile(`${home()}/.ssh/config`).catch(() => null).then(text => parseConfig(text)),
        this.refresh(),
      ]);
      this.hosts = hosts;
      cx.notify();
    });
    this.refreshTailnet(cx);
    cx.timer.every(3000, (cx) => {
      if ((!this.pending.size && !this.added.length) || this.refreshing) return;
      this.refreshing = true;
      cx.spawn(async (cx) => {
        try {
          await this.refresh();
          cx.notify();
        } finally {
          this.refreshing = false;
        }
      });
    });
  }

  refreshTailnet(cx) {
    if (this.loadingTailnet) return;
    this.loadingTailnet = true;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const tailnet = await readTailnet(exec, window()?.platform);
        if (!tailnet.connected) {
          this.dismiss();
          run("mod.open", { name: "machine-add" });
          return;
        }
        this.tailnet = tailnet;
      } finally {
        this.loadingTailnet = false;
        cx.notify();
      }
    });
  }

  async refresh() {
    const r = await hc(["machine", "ls", "--json"]).catch(() => null);
    try {
      this.added = r?.code === 0 ? (JSON.parse(r.stdout).machines ?? []).filter((m) => !m.temporary) : [];
    } catch {
      this.added = [];
    }
    for (const target of this.pending) {
      if (!this.isAdded(target)) continue;
      this.pending.delete(target);
      delete this.state[target];
      if (this.typed.trim() === target) {
        this.input.set_value("");
        this.typed = "";
      }
      await this.checkMac(target);
    }
  }

  isAdded(target) {
    return this.added.some((m) => m.target === target || m.name === target || m.host === target);
  }

  add(target, cx, name = null) {
    target = target.trim();
    if (!target || this.isAdded(target) || this.state[target] === "adding") return;
    this.pending.delete(target);
    this.names[target] = name;
    this.state[target] = "adding";
    cx.notify();
    cx.spawn(async (cx) => {
      const r = await hc(["machine", "add", "--json", ...machineArgs(target, name)]).catch((e) => ({ code: 1, stderr: String(e), stdout: "" }));
      let why = null;
      try {
        why = r.code === 0 ? null : (JSON.parse(r.stdout || r.stderr).error ?? { message: (r.stderr || r.stdout).trim() });
      } catch {
        why = { message: (r.stderr || r.stdout || "it didn't answer").trim() };
      }
      if (!why) {
        delete this.state[target];
        this.input.set_value("");
        this.typed = "";
        await this.refresh();
        await this.checkMac(target);
      } else if (["hc_missing", "incompatible", "login_needed", "auth_failed", "host_key"].includes(why.kind) || /password|passphrase|host key|permission denied|login/i.test(why.message ?? "")) {
        const command = this.addCommand(target);
        this.pending.add(target);
        this.state[target] = `Couldn't add ${target} here: it needs you to answer something (a password, a new host key, or installing herdr-core there). Run \`${command}\` in a terminal. \`hc machine --help\` shows the options.`;
      } else this.state[target] = why.message || "it didn't work";
      await this.refresh();
      cx.notify();
    });
  }

  // macOS asks on its own screen before anything reads Desktop, Documents
  // or Downloads, and the asking program waits: say so once, with the way
  // to allow it for good.
  async checkMac(target) {
    const m = this.added.find((x) => x.target === target || x.name === target);
    if (!m) return;
    const r = await exec("sh", ["-c", 'uname; command -v herdr-core || echo "$HOME/.local/bin/herdr-core"'], { on: m.name }).catch(() => null);
    const [os, core] = (r?.stdout ?? "").trim().split("\n");
    if (os === "Darwin") this.macs[target] = { name: m.name, core: core ?? "~/.local/bin/herdr-core" };
  }

  logoutCard(t, m) {
    const command = `sudo loginctl enable-linger -- ${shellArg(m.logout_linger_user ?? "<user>")}`;
    return v_flex().id(`ma-logout-${m.name}`).mx(10).mb(8).p(12).gap(8).rounded(10)
      .bg(t.blocked + "14").border_1().border_color(t.blocked + "40")
      .child(div().text_size(12.8).font_semibold().text_color(t.foreground).child(`Agents on ${m.name} stop when you disconnect`))
      .child(div().text_size(12.5).line_height("18px").text_color(t.muted)
        .child("The server ends your programs when your last login closes, for example when your laptop sleeps."))
      .child(div().text_size(12.5).text_color(t.muted).child(`Run this on ${m.name} once:`))
      .child(h_flex().gap(8).items_center()
        .child(div().flex_1().min_w(0).text_size(12).text_color(t.foreground).child(command))
        .child(div().id(`ma-logout-copy-${m.name}`).px(10).py(4).rounded(6).bg(t.raised).text_color(t.foreground)
          .text_size(12).cursor_pointer().hover(s => s.bg(t.hover))
          .on_click((_e, cx) => { cx.write_to_clipboard(command); this.copiedCommand = command; cx.notify(); })
          .child(this.copiedCommand === command ? "Copied" : "Copy")));
  }

  macCard(t, target) {
    const mac = this.macs[target];
    return v_flex()
      .mx(10)
      .mb(8)
      .p(12)
      .gap(8)
      .rounded(10)
      .bg(t.blocked + "14")
      .border_1()
      .border_color(t.blocked + "40")
      .child(div().text_size(12.8).font_semibold().text_color(t.foreground).child(`${mac.name} is a Mac: allow its folders once`))
      .child(
        div()
          .text_size(12.5)
          .line_height("18px")
          .text_color(t.muted)
          .child("macOS asks on the Mac's own screen before an agent reads Desktop, Documents or Downloads, and waits until someone answers. Give herdr-core Full Disk Access there and it never asks again: in the list, press + and pick this file:"),
      )
      .child(div().px(8).py(4).rounded(6).bg(t.background).border_1().border_color(t.border).text_size(12).text_color(t.foreground).child(mac.core))
      .child(
        h_flex()
          .gap(8)
          .items_center()
          .child(
            div()
              .id(`ma-mac-${target}`)
              .h(28)
              .px(12)
              .flex()
              .items_center()
              .rounded(7)
              .bg(t.solid)
              .text_color(t.solid_foreground)
              .text_size(12)
              .font_medium()
              .cursor_pointer()
              .hover((s) => s.opacity(0.88))
              .on_click((_e, cx) => {
                exec("open", ["x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles"], { on: mac.name }).catch(() => null);
                this.opened[target] = true;
                cx.notify();
              })
              .child(`Open the setting on ${mac.name}`),
          )
          .when(Boolean(this.opened[target]), (el) => el.child(div().text_size(12).text_color(t.dim).child("It's open on the Mac's screen."))),
      );
  }

  dismiss() {
    closeOverlay(props().overlay);
  }

  key(e, cx) {
    if (e.key === "escape") { this.dismiss(); cx.stop_propagation(); }
  }

  addCommand(target) {
    return `hc machine add ${machineArgs(target, this.names[target]).map(shellArg).join(" ")}`;
  }

  message(t, target, id) {
    const text = String(this.state[target]).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const command = this.addCommand(target);
    return v_flex().gap(5)
      .child(div().text_size(12).text_color(t.blocked).child(TextView.html(`ma-message-${id}`, `<span>${text}</span>`).selectable(true)))
      .when(this.pending.has(target), (el) => el.child(h_flex().child(div()
        .id(`ma-copy-${id}`).px(10).py(4).rounded(6).bg(t.raised).text_color(t.foreground)
        .text_size(12).cursor_pointer().hover(s => s.bg(t.hover))
        .on_click((_e, cx) => { cx.write_to_clipboard(command); this.copiedCommand = command; cx.notify(); })
        .child(this.copiedCommand === command ? "Copied" : "Copy"))));
  }

  row(t, target, label, sub, peer = null) {
    const id = peer ? `tail-${peer.ip}` : target;
    const st = this.state[target];
    const done = peer?.added || this.isAdded(target);
    const machine = peer ? null : this.added.find(m => m.target === target || m.name === target || m.host === target);
    const add = (_e, cx) => {
      if (!peer || !this.loadingTailnet) this.add(target, cx, peer?.name);
    };
    const right = done
      ? h_flex().gap(5).items_center().text_size(12).text_color(t.ansi2).child(svg(I("circle-check")).size(13)).child("Added")
      : st === "adding"
        ? h_flex().gap(5).items_center().text_size(12).text_color(t.muted).child(svg(I("spinner")).size(12).text_color(t.working).spin(900)).child("Adding…")
        : div()
              .id(`ma-add-${id}`)
              .px(10)
              .h(26)
              .flex()
              .items_center()
              .rounded(7)
              .border_1()
              .border_color(t.input)
              .bg(t.raised)
              .text_size(12)
              .font_medium()
              .when(!peer || !this.loadingTailnet, el => el.cursor_pointer())
              .when(Boolean(peer && this.loadingTailnet), el => el.opacity(0.5))
              .hover((s) => s.bg(t.hover))
              .on_click(add)
              .child("Add");
    const idle = !done && !st && (!peer || !this.loadingTailnet);
    return v_flex()
      .flex_none()
      .child(
        h_flex()
          .id(`ma-row-${id}`)
          .h(44)
          .px(8)
          .gap(8)
          .items_center()
          .rounded(8)
          .hover((s) => s.bg(t.hover))
          .when(idle, (el) => el.cursor_pointer().on_click(add))
          .child(svg(I("server")).size(15).flex_none().text_color(t.muted))
          .child(v_flex().flex_1().min_w(0).gap(2)
            .child(div().truncate().text_size(13).line_height("16px").text_color(t.foreground).child(label))
            .when(Boolean(sub), el => el.child(div().truncate().text_size(11).line_height("14px").text_color(t.muted).child(sub))))
          .when(Boolean(peer), el => el.child(h_flex().flex_none().w(58).gap(5).items_center()
            .child(div().size(5).rounded_full().bg(peer.online ? t.ansi2 : t.dim))
            .child(div().text_size(11).text_color(t.muted).child(peer.online ? "Online" : "Offline"))))
          .child(h_flex().flex_none().w(72).justify_end().items_center().child(right)),
      )
      .when(!done && typeof st === "string" && st !== "adding", (el) => el.child(div().px(35).pb(6).child(this.message(t, target, id))))
      .when(!peer && Boolean(this.macs[target]), (el) => el.child(this.macCard(t, target)))
      .when(machine?.keeps_running_after_logout === false, el => el.child(this.logoutCard(t, machine)));
  }

  listViewport(id, height, fixedHeight, rows) {
    const list = v_flex().id(id).min_h(0).max_h(height).overflow_y_scroll().children(rows);
    if (!fixedHeight) return list;
    return v_flex().h(height).flex_none().relative()
      .child(list.size_full().pr(9))
      .child(div().absolute().top(0).right(0).bottom(0).w(8)
        .child(Scrollbar.vertical(id).size_full().mode("always")));
  }

  tailscaleSection(t, hosts, listHeight, fixedHeight) {
    const peers = this.tailnet?.peers ?? [];
    const ready = this.hosts !== null && Boolean(this.tailnet);
    const hint = !ready ? "Reading local Tailscale devices…"
      : this.tailnet?.error ?? "No other devices in this tailnet.";
    const rows = ready && peers.length ? peers.map(peer => {
      const connection = peerConnection(peer, hosts, this.added);
      return this.row(t, connection.target, peer.name, peer.ip, { ...connection, ip: peer.ip, online: peer.online });
    }) : [div().px(8).py(8).text_size(12.5).text_color(t.muted).child(hint)];
    return v_flex().id("ma-tailnet").min_w(0).min_h(0)
      .child(h_flex().h(34).px(8).flex_none().items_center().justify_between()
        .child(div().text_size(12).font_semibold().text_color(t.foreground).child(`Tailscale · ${peers.length}`))
        .child(div().id("ma-tailscale-refresh").px(8).py(3).rounded(5).text_size(11.5).text_color(t.muted)
          .when(!this.loadingTailnet, el => el.cursor_pointer().hover(s => s.bg(t.hover)))
          .on_click((_e, cx) => this.refreshTailnet(cx))
          .child(this.loadingTailnet ? "Refreshing…" : "Refresh")))
      .child(this.listViewport("ma-tailnet-peers", listHeight, fixedHeight, rows));
  }

  sshSection(t, hosts, listHeight, fixedHeight) {
    const candidates = hosts.filter(h => !this.isAdded(h.alias));
    const count = candidates.length + this.added.length;
    const rows = count ? [
      ...candidates.map(h => this.row(t, h.alias, h.alias, [h.user, h.hostname].filter(Boolean).join("@") || (h.aliases.length ? `Also ${h.aliases.join(", ")}` : ""))),
      ...this.added.map(m => this.row(t, m.target, m.name, m.target)),
    ] : [div().px(8).py(8).text_size(12.5).text_color(t.muted)
      .child(this.hosts === null ? "Reading ~/.ssh/config…" : "Your SSH config lists no hosts.")];
    return v_flex().id("ma-ssh").min_w(0).min_h(0)
      .child(h_flex().h(34).px(8).flex_none().items_center()
        .child(div().text_size(12).font_semibold().text_color(t.foreground)
          .child(this.hosts === null ? "SSH machines" : `SSH machines · ${count}`)))
      .child(this.listViewport("ma-hosts", listHeight, fixedHeight, rows));
  }

  manualEntry(t) {
    const target = this.typed.trim();
    const error = target && this.state[target] && this.state[target] !== "adding";
    return v_flex().id("ma-manual-entry").w_full().flex_none().items_center().gap(6)
      .pt(10).border_t(1).border_color(t.border)
      .child(div().text_size(11.5).font_medium().text_color(t.dim).child("Or enter an SSH alias or user@host[:port]"))
      .child(
        h_flex()
          .w_full()
          .max_w(480)
          .gap(8)
          .child(
            Input.new(this.input)
              .flex_1()
              .h(34)
              .px(10)
              .gap(6)
              .items_center()
              .rounded(8)
              .border_1()
              .border_color(this.inputFocused ? t.accent : t.input)
              .bg(t.background)
              .text_size(13)
              .text_color(t.foreground),
          )
          .child(
            div()
              .id("ma-add-typed")
              .h(34)
              .px(14)
              .flex()
              .items_center()
              .rounded(8)
              .bg(t.solid)
              .text_color(t.solid_foreground)
              .text_size(12.5)
              .font_medium()
              .when(!target, (el) => el.opacity(0.4))
              .cursor_pointer()
              .on_click((_e, cx) => this.add(this.typed, cx))
              .child("Add"),
          ),
      )
      .when(Boolean(error), el => el.child(div().w_full().max_w(480).child(this.message(t, target, "typed"))));
  }

  render() {
    const t = theme();
    const hosts = this.hosts ?? [];
    const viewport = globalThis.window.viewport_size();
    const zoom = settings().zoom ?? 1;
    const available = viewport.width * 0.94 / zoom;
    const connected = this.tailnet?.connected === true;
    const split = connected && available >= 730;
    const stacked = connected && !split;
    const width = Math.min(available, split ? 920 : 560);
    const room = 0.85 * viewport.height / zoom - (stacked ? 230 : 180);
    const listHeight = Math.max(70, Math.min(400, stacked ? room / 2 : room));
    const ssh = this.sshSection(t, hosts, split ? listHeight : Math.min(listHeight, 280), split);
    const columns = split
      ? h_flex().gap(18).items_start()
        .child(ssh.flex_1())
        .child(this.tailscaleSection(t, hosts, listHeight, true).flex_1().pl(18).border_l(1).border_color(t.border))
      : v_flex().gap(8).child(ssh)
        .when(stacked, el => el.child(this.tailscaleSection(t, hosts, listHeight, false).border_t(1).border_color(t.border).pt(8)));

    return h_flex().id("ma-dialog-area").w_full().justify_center()
      .on_mouse_down("left", () => this.dismiss())
      .child(v_flex().id("machine-add").w(width).min_h(0).p(18).gap(8)
        .bg(t.popover).text_color(t.foreground).border_1().border_color(t.border).rounded(8).shadow_lg()
        .track_focus(this.handle)
        .on_key_down((e, cx) => this.key(e, cx))
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .child(h_flex().items_center()
          .child(div().flex_1().text_size(15).font_semibold().child("Add a machine"))
          .child(div().id("ma-esc").px(6).py(2).rounded(5).text_size(11).text_color(t.dim).cursor_pointer()
            .hover(s => s.bg(t.hover).text_color(t.foreground)).on_click(() => this.dismiss()).child("Esc")))
        .child(div().text_size(12.8).line_height("19px").text_color(t.muted)
          .child("A VPS, a Mac mini, a box at home: Herdr reaches it over ssh, and agents there keep running while your laptop sleeps."))
        .when(connected, el => el.child(columns).child(this.manualEntry(t)))
        .when(!connected, el => el.child(div().py(8).text_size(12).text_color(t.muted).child("Checking for Tailscale…"))));
  }
}
