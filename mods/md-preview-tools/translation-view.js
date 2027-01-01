import { div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, TextView, Popover, TextareaState, Textarea } from "gpui-base";
import { appHome } from "herdr";
import { MAX_TEXT } from "./selection.js";
import { changeTarget, configure, forget, listModels, needsKey, profile, translate } from "./translation-client.js";

const LANGUAGES = ["简体中文", "繁體中文", "English", "日本語", "한국어", "Deutsch", "Español", "Français", "Português", "Русский"];
const DEFAULT_LANGUAGE = LANGUAGES[0];
const ICONS = "mods/workspace-chrome/";
const PROVIDERS = [
  ["OpenAI", "https://api.openai.com/v1"],
  ["OpenRouter", "https://openrouter.ai/api/v1"],
  ["DeepSeek", "https://api.deepseek.com/v1"],
  ["Ollama", "http://127.0.0.1:11434/v1"],
];
const AUTO_LIMIT = 10000;
const PREFIX_LENGTH = 5000;

function mayContainCredential(text) {
  return /\b(?:sk-[\w-]{12,}|gh[pousr]_[\w-]{16,}|github_pat_[\w-]{16,}|(?:AKIA|ASIA)[0-9A-Z]{16})\b/.test(text)
    || /-----BEGIN [\w ]*PRIVATE KEY-----|\bBearer\s+\S{6,}/i.test(text)
    || /\b(?:\w+_)?(?:api[_-]?key|access[_-]?token|auth[_-]?token|password|secret|token)["']?\s*[:=]\s*["']?\S{4,}/i.test(text);
}

function button(id, text, t, action, primary = false) {
  return h_flex().id(id).items_center().justify_center().h(30).px(11).rounded(7).flex_none().text_size(12)
    .bg(primary ? t.solid : t.raised).text_color(primary ? t.solid_foreground : t.foreground)
    .cursor_pointer().hover(s => primary ? s.opacity(0.86) : s.bg(t.hover))
    .on_click((_e, cx) => action(cx)).child(text);
}

function field(id, name, state, t, action) {
  return v_flex().gap(6).flex_none().w_full()
    .child(div().text_size(12).font_medium().child(name))
    .child(h_flex().items_center().gap(6)
      .child(div().id(id).flex_1().min_w(0).child(Input.new(state).w_full().h(34).px(10).rounded(7)
        .text_size(13).bg(t.background).border_1().border_color(t.border).text_color(t.foreground)))
      .when(Boolean(action), el => el.child(action)));
}

function toggle(id, label, checked, t, action) {
  return h_flex().id(id).items_center().gap(7).cursor_pointer()
    .on_click((_e, cx) => { action(); cx.notify(); })
    .child(h_flex().items_center().justify_center().size(15).rounded(4).bg(checked ? t.solid : t.background)
      .border_1().border_color(checked ? t.solid : t.border)
      .when(checked, box => box.child(svg(ICONS + "check.svg").size(12).text_color(t.solid_foreground))))
    .child(div().text_size(12).text_color(t.muted).child(label));
}

function plainText(id, value) {
  const escaped = value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll("\n", "<br>");
  return TextView.html(id, "<p>" + escaped + "</p>").selectable();
}

export class Translation {
  constructor(selection, cx) {
    this.setSource(selection.text, selection.reviewClipboard);
    this.error = selection.error;
    this.expanded = false;
    this.target = profile()?.target ?? DEFAULT_LANGUAGE;
    this.phase = "initial";
    this.id = 0;
    this.closed = false;
    // The same pane can receive a request during render. Allocate inputs and
    // start work in a fresh host callback, before the next user interaction.
    cx.timer.after(0, cx => {
      if (this.closed || this.phase !== "initial") return;
      const saved = profile();
      if (!saved || needsKey(saved)) this.settings(cx, selection.error);
      else if (this.source) this.send(cx);
      else { this.phase = "ready"; cx.notify(); }
    });
  }

  setSource(text, fromClipboard = false) {
    this.fromClipboard = fromClipboard;
    this.source = text;
    this.count = Array.from(text).length;
    this.sensitive = mayContainCredential(text);
    this.review = fromClipboard || this.sensitive || this.count > AUTO_LIMIT;
    this.snippet = this.sensitive ? "Possible credential · expand to inspect" : text.slice(0, 260).replace(/\s+/g, " ");
  }

  stop() {
    const active = this.job;
    if (active && this.phase === "ready" && this.output) this.interrupted = true;
    this.job = null;
    return active?.cancel();
  }

  pause() {
    this.stop();
    this.releaseInputs();
    this.phase = "ready";
  }

  releaseInputs() {
    for (const input of Object.values(this.fields ?? {})) input.release();
    this.fields = null;
    this.languageOpen = false;
    this.customTarget = false;
    this.models = null;
    this.fetchingModels = false;
    this.listError = null;
  }

  close() {
    this.closed = true;
    this.releaseInputs();
    this.snippet = this.source = this.output = this.error = null;
    return this.stop();
  }

  run(job, cx, done) {
    this.stop();
    this.job = job;
    this.error = null;
    cx.notify();
    cx.spawn(async cx => {
      job.onProgress = delta => {
        if (this.closed || this.job !== job) return;
        this.output = (this.output ?? "") + delta;
        cx.notify();
      };
      try {
        const response = await job.result;
        if (this.closed || this.job !== job) return;
        this.job = null;
        if (!response.cancelled) done(response, cx);
      } catch (error) {
        if (this.closed || this.job !== job) return;
        this.job = null;
        if (this.output && this.phase === "ready") this.interrupted = true;
        this.error = error.message ?? "Translation failed. Check the connection and retry.";
      }
      if (!this.closed) cx.notify();
    });
  }

  settings(cx, error = null) {
    this.stop();
    this.releaseInputs();
    const saved = profile();
    this.error = error;
    this.phase = "settings";
    this.confirmForget = false;
    this.stream = saved?.stream !== false;
    this.expired = Boolean(saved && needsKey(saved));
    // The old unchecked box declined Keychain. Once the old in-memory key
    // expires, offer the new default on re-entry. Never migrate a key here.
    const legacyOptOut = this.expired && !saved.version;
    this.storage = !legacyOptOut && ["keychain", "session"].includes(saved?.storage) ? saved.storage : "file";
    this.fields = {
      base: InputState.new({ value: saved?.base ?? "https://api.openai.com/v1", placeholder: "https://api.example.com/v1" }),
      model: InputState.new({ value: saved?.model ?? "", placeholder: "Model ID from your provider" }),
      key: InputState.new({ placeholder: "API key" }),
      target: InputState.new({ value: this.target, placeholder: "Language name" }),
    };
    const fields = this.fields;
    fields.key.set_masked(true);
    fields.base.on("change", (_e, cx) => {
      this.models = this.listError = null;
      if (this.storage === "keychain") this.storage = "file";
      if (fields.key.value()) fields.key.set_value("");
      if (this.fetchingModels) this.stop();
      this.fetchingModels = false;
      cx.notify();
    });
    fields.model.on("change", (_e, cx) => cx.notify());
    fields.base.on("submit", () => fields.key.focus());
    fields.key.on("submit", () => fields.model.focus());
    fields.model.on("submit", (_e, cx) => this.openLanguages(true, cx));
    fields.target.on("submit", (_e, cx) => this.save(cx));
    cx.notify();
  }

  draft() {
    const f = this.fields;
    return { base: f.base.value(), model: f.model.value(), key: f.key.value(), stream: this.stream,
      target: f.target.value(), storage: this.storage };
  }

  checkPublicFields(cx) {
    const fields = this.fields;
    if (![fields.base, fields.model, fields.target].some(f => mayContainCredential(f.value()))) return true;
    this.error = "A setting looks like a credential. Put your key in the API key field only.";
    cx.notify();
    return false;
  }

  loadModels(cx) {
    if (this.job || !this.checkPublicFields(cx)) return;
    if (this.models) { this.models = null; cx.notify(); return; }
    const job = this.job = listModels(this.draft());
    this.fetchingModels = true;
    this.listError = null;
    cx.notify();
    cx.spawn(async cx => {
      try {
        const result = await job.result;
        if (this.job === job) this.models = result.models;
      } catch {
        if (this.job === job) this.listError = "Could not load models. Enter the model ID manually.";
      } finally {
        if (this.job === job) {
          this.job = null;
          this.fetchingModels = false;
          cx.notify();
        }
      }
    });
  }

  save(cx) {
    if (this.fetchingModels) { this.stop(); this.fetchingModels = false; }
    if (this.job || !this.fields?.base || !this.checkPublicFields(cx)) return;
    this.run(configure(this.draft()), cx, ({ profile: saved }, cx) => {
      this.releaseInputs();
      this.target = saved.target;
      this.phase = "ready";
      if (this.source) this.send(cx);
    });
  }

  sendPrefix(cx) {
    const wasSensitive = this.sensitive;
    this.setSource(Array.from(this.source).slice(0, PREFIX_LENGTH).join(""));
    // A credential can straddle the cut. Never let the prefix bypass review.
    if (wasSensitive) {
      this.review = this.sensitive = true;
      this.snippet = "Possible credential · expand to inspect";
    }
    this.expanded = false;
    this.send(cx);
  }

  send(cx, confirmed = false) {
    const saved = profile();
    if (!saved || needsKey(saved)) { this.settings(cx); return; }
    if (!this.source) return;
    this.releaseInputs();
    this.phase = "ready";
    this.provider = saved.base.replace(/^https?:\/\//i, "").split("/")[0];
    this.model = saved.model;
    if (this.review && !confirmed) {
      this.stop();
      this.error = null;
      this.output = null;
      this.started = false;
      cx.notify();
      return;
    }
    if (confirmed && this.fromClipboard) this.review = this.sensitive || this.count > AUTO_LIMIT;
    this.output = null;
    this.started = true;
    this.copied = this.interrupted = this.truncated = false;
    this.id++;
    this.run(translate(this.source, this.target), cx, response => {
      this.output = response.text;
      this.truncated = response.truncated;
      this.interrupted = response.interrupted;
    });
  }

  openLanguages(open, cx) {
    this.languageOpen = open;
    if (open) {
      const value = this.phase === "settings" ? this.fields.target.value() : this.target;
      this.languageIndex = LANGUAGES.includes(value) ? LANGUAGES.indexOf(value) : LANGUAGES.length;
      this.listFocus ??= cx.focus_handle();
      this.listFocus.focus();
    }
    cx.notify();
  }

  pickLanguage(name, cx) {
    this.languageOpen = false;
    if (this.phase === "settings") {
      this.customTarget = !name;
      if (name) this.fields.target.set_value(name);
      else {
        if (LANGUAGES.includes(this.fields.target.value())) this.fields.target.set_value("");
        this.fields.target.focus();
      }
      cx.notify();
    } else if (name) this.setTarget(name, cx);
    else {
      this.releaseInputs();
      this.phase = "language";
      this.fields = { target: InputState.new({ value: LANGUAGES.includes(this.target) ? "" : this.target, placeholder: "Language name" }) };
      this.fields.target.on("submit", (_e, cx) => this.setTarget(this.fields.target.value(), cx));
      this.fields.target.focus();
      cx.notify();
    }
  }

  setTarget(value, cx) {
    const language = value.trim();
    if (!language || language.length > 64 || /[\x00-\x1f\x7f]/.test(language) || mayContainCredential(language)) {
      this.error = "Enter a target language.";
      cx.notify();
      return;
    }
    const changed = this.target !== language;
    this.releaseInputs();
    this.target = language;
    this.phase = "ready";
    this.error = null;
    changeTarget(language);
    if (changed && this.started && this.source) this.send(cx);
    else cx.notify();
  }

  useClipboard(cx) {
    const text = cx.read_from_clipboard()?.trim();
    if (!text || Array.from(text).length > MAX_TEXT) {
      this.error = text ? "Select up to 32,000 characters." : "The clipboard contains no text.";
    } else {
      this.error = null;
      this.setSource(text, true);
      this.expanded = false;
      if (!this.sensitive && this.count > 30) this.snippet = Array.from(text).slice(0, 30).join("") + "…";
    }
    cx.notify();
  }

  compose(cx) {
    this.releaseInputs();
    this.phase = "compose";
    this.error = null;
    const input = TextareaState.new({ placeholder: "Paste or type text to translate", rows: 5 });
    this.fields = { input };
    input.focus();
    cx.notify();
  }

  submitText(cx) {
    const text = this.fields.input.value().trim();
    if (!text || Array.from(text).length > MAX_TEXT) {
      this.error = text ? "Enter up to 32,000 characters." : "Enter text to translate.";
      cx.notify();
      return;
    }
    this.setSource(text);
    this.send(cx);
  }

  original(t) {
    const text = this.source;
    if (!text) return v_flex().flex_none().p(14).gap(10).rounded(9).bg(t.surface).border_1().border_color(t.border)
      .child(div().font_medium().child("Select text to translate"))
      .child(div().text_size(12).text_color(t.muted).child("Hold Shift while dragging in a terminal, then press ⌘⌥Y. You can also select a passage in History."))
      .child(h_flex().gap(6).flex_wrap()
        .child(button("tr-paste", "Preview clipboard text", t, cx => this.useClipboard(cx)))
        .child(button("tr-type", "Enter text", t, cx => this.compose(cx))));
    const label = this.fromClipboard ? "Clipboard" : "Original";
    return v_flex().w_full().flex_none().gap(8).rounded(9).p(12).bg(t.surface).border_1().border_color(t.border)
      .child(h_flex().id("tr-original").items_center().gap(6).cursor_pointer()
        .on_click((_e,cx) => { this.expanded = !this.expanded; cx.notify(); })
        .child(svg(ICONS + (this.expanded ? "chevron-down.svg" : "chevron-right.svg")).size(13).text_color(t.muted))
        .child(div().font_medium().flex_1().text_size(12).child(label))
        .child(div().text_size(11).text_color(t.dim).child(this.count + " characters")))
      .child(this.expanded ? div().id("tr-source-text").max_h(180).overflow_y_scrollbar().text_size(13).child(plainText("tr-original-text", text))
        : div().text_size(12.5).text_color(t.muted).line_height("18px").max_h(36)
          .overflow_hidden().whitespace_normal().child(this.snippet));
  }

  renderSettings(t) {
    const saved = profile(), f = this.fields;
    const saving = this.job && !this.fetchingModels;
    const same = saved && saved.base === f.base.value().trim().replace(/\/+$/, "");
    const stored = same && !this.expired && saved.storage !== "none";
    const legacy = same && saved.storage === "keychain";
    const reenter = stored && saved.storage !== this.storage && saved.storage !== "session";
    const storageLabel = this.storage === "session" ? "Memory only. Cleared when Herdr closes or reloads."
      : this.storage === "keychain" ? "Keep using the existing Keychain item."
      : "Private plaintext file (0600), outside the plugin package.";
    const keyHint = reenter ? "Re-enter the key. Saving removes the previous copy."
      : stored ? (saved.storage === "session" ? "In memory. " : "Saved. ") + "Leave blank to keep the key for this URL."
      : same && this.expired ? (this.storage === "file" ? "Re-enter your key to save it on this device."
        : "The session key expired. Choose Plugin folder to keep the new key.") : "";
    const label = this.source ? (this.review ? "Save & Review" : "Save & Translate") : "Save";
    const query = f.model.value().trim().toLowerCase();
    const filtered = this.models?.filter(name => name.toLowerCase().includes(query));
    const models = filtered?.length ? filtered : this.models;
    const listLabel = this.fetchingModels ? "Loading…" : this.models ? "Hide" : "List models";
    return v_flex().gap(9).w_full().flex_none()
      .child(div().font_semibold().text_size(18).child(saved ? "Translation settings" : "Set up translation"))
      .when(!saved, el => el.child(div().text_color(t.muted).text_size(12.5)
        .child("Select text and press ⌘⌥Y or right-click Translate. Hold Shift while dragging for a direct terminal selection.")))
      .child(field("tr-provider", "OpenAI-compatible API base URL", f.base, t))
      .child(h_flex().flex_wrap().gap(5)
        .children(PROVIDERS.map(([name, url], index) => div().id("tr-provider-" + index).px(8).py(4)
          .text_size(11).rounded(6).cursor_pointer().text_color(f.base.value() === url ? t.accent : t.muted)
          .bg(f.base.value() === url ? t.selected : t.raised).hover(s => s.bg(t.hover))
          .on_click((_e, cx) => {
            if (f.base.value() !== url) {
              f.base.set_value(url);
              f.key.set_value("");
              f.model.set_value("");
              this.models = this.listError = null;
            }
            cx.notify();
          }).child(name))))
      .child(field("tr-key", "API key", f.key, t))
      .child(h_flex().items_center().flex_wrap().gap(6)
        .child(div().text_size(12).text_color(t.muted).child("Keep key"))
        .children([["file", "Plugin folder"], ["session", "This session"], ...(legacy ? [["keychain", "Keychain"]] : [])]
          .map(([mode, name]) => h_flex().id("tr-storage-" + mode).items_center().gap(4).px(9).h(26).rounded(6)
            .cursor_pointer().text_size(12).text_color(this.storage === mode ? t.accent : t.muted)
            .bg(this.storage === mode ? t.selected : t.raised).hover(s => s.bg(t.hover))
            .on_click((_e, cx) => { this.storage = mode; cx.notify(); })
            .when(this.storage === mode, el => el.child(svg(ICONS + "check.svg").size(12)))
            .child(name))))
      .child(v_flex().gap(3).text_size(11.5).text_color(t.muted)
        .child(div().id("tr-storage-note")
          .when(this.storage === "file", row => row.tooltip(appHome() + "/data/md-preview-tools/translation/api-key.json"))
          .child(storageLabel))
        .when(Boolean(keyHint), el => el.child(div().text_color(reenter || this.expired ? t.foreground : t.muted).child(keyHint))))
      .child(field("tr-model", "Model", f.model, t, button("tr-models", listLabel, t, cx => this.loadModels(cx))))
      .when(Boolean(models), el => el.child(v_flex().id("tr-model-list").max_h(135).overflow_y_scrollbar().p(4)
        .rounded(7).border_1().border_color(t.border)
        .children(models.map((model, i) => div().id("tr-model-" + i).px(8).py(5).rounded(5).truncate()
          .cursor_pointer().hover(s => s.bg(t.hover)).on_click((_e, cx) => {
            f.model.set_value(model);
            this.models = null;
            cx.notify();
          }).child(model)))))
      .when(Boolean(this.listError), el => el.child(div().text_color(t.muted).text_size(12).child(this.listError)))
      .child(v_flex().gap(6).flex_none()
        .child(div().text_size(12).font_medium().child("Target language"))
        .child(this.languagePicker(t, true)))
      .when(this.customTarget, el => el.child(field("tr-custom", "Custom language", f.target, t)))
      .child(toggle("tr-stream", "Stream translation", this.stream, t, () => { this.stream = !this.stream; }))
      .when(!this.confirmForget, el => el.child(h_flex().gap(8).items_center().flex_wrap()
        .child(button("tr-save", saving ? "Saving…" : label, t, cx => this.save(cx), true))
        .when(Boolean(saved && !saving), el => el.child(button("tr-cancel", "Cancel", t, cx => {
          this.pause(); this.error = null; cx.notify();
        })))
        .child(div().flex_1())
        .when(Boolean(saved && !this.job), row => row.child(div().id("tr-forget").text_size(12).text_color(t.muted)
          .cursor_pointer().hover(s => s.text_color(t.ansi1))
          .on_click((_e, cx) => { this.confirmForget = true; cx.notify(); })
          .child("Forget provider and key")))))
      .when(this.confirmForget, el => el.child(h_flex().items_center().flex_wrap().gap(8)
        .child(div().font_medium().text_size(12).child("Forget this provider and key?"))
        .child(h_flex().gap(8).flex_none()
          .child(button("tr-keep", "Keep", t, cx => { this.confirmForget = false; cx.notify(); }))
          .child(button("tr-remove", "Forget", t, cx => {
            if (this.job) return;
            this.confirmForget = false;
            this.run(forget(), cx, (_r, cx) => {
              this.started = false;
              this.output = null;
              this.model = this.provider = null;
              this.target = DEFAULT_LANGUAGE;
              this.settings(cx);
            });
          }).text_color(t.ansi1)))));
  }

  languagePicker(t, form = false) {
    const id = form ? "tr-target" : "tr-pick";
    const value = form ? this.fields.target.value() : this.target;
    const options = [...LANGUAGES, null];
    const trigger = h_flex().id(id).items_center().gap(6).px(10).h(form ? 34 : 27).rounded(7).cursor_pointer()
      .when(form, el => el.w_full().border_1().border_color(this.languageOpen ? t.accent : t.border).bg(t.background))
      .when(!form, el => el.max_w(166).bg(t.raised))
      .hover(s => s.bg(t.hover))
      .child(div().when(form, el => el.flex_1()).min_w(0).truncate().text_size(form ? 13 : 12)
        .child(form && this.customTarget ? "Other…" : value))
      .child(svg(ICONS + "chevron-down.svg").size(12).text_color(t.muted));
    const list = !this.languageOpen ? div() : v_flex().id(id + "-options").w(195).p(5).rounded(8).bg(t.popover).border_1().border_color(t.border)
      .text_size(13).text_color(t.foreground).shadow_md()
      .when(Boolean(this.listFocus), el => el.track_focus(this.listFocus))
      .on_key_down((e, cx) => {
        if (e.key === "escape") this.openLanguages(false, cx);
        else if (e.key === "enter") this.pickLanguage(options[this.languageIndex], cx);
        else if (e.key === "up" || e.key === "down") {
          this.languageIndex = (this.languageIndex + (e.key === "up" ? -1 : 1) + options.length) % options.length;
          cx.notify();
        } else return;
        cx.stop_propagation();
      })
      .children(options.map((name, i) =>
        h_flex().id(id + "-language-" + i).items_center().rounded(5).px(9).h(27).flex_none().cursor_pointer()
          .bg(i === this.languageIndex ? t.selected : t.popover).hover(s => s.bg(t.hover))
          .on_click((_e, cx) => this.pickLanguage(name, cx))
          .child(div().flex_1().child(name ?? "Other…"))
          .when(name === value || (!name && !LANGUAGES.includes(value)), row =>
            row.child(svg(ICONS + "check.svg").size(13).text_color(t.accent)))));
    return Popover.new(id + "-dropdown").anchor(form ? "bottom_left" : "top_right")
      .open(Boolean(this.languageOpen)).on_open_change((open, cx) => this.openLanguages(open, cx))
      .trigger(trigger).content(list);
  }

  renderEditor(t) {
    const custom = this.phase === "language";
    return v_flex().gap(10).w_full().flex_none()
      .child(custom ? field("tr-other", "Custom language", this.fields.target, t)
        : Textarea.new(this.fields.input).w_full().h(134).p(10).rounded(7).bg(t.background).border_1().border_color(t.border))
      .child(h_flex().gap(8)
        .child(button("tr-apply", custom ? "Apply" : "Translate", t, cx => {
          if (custom) this.setTarget(this.fields.target.value(), cx);
          else this.submitText(cx);
        }, true))
        .child(button("tr-cancel-edit", "Cancel", t, cx => {
          this.releaseInputs(); this.phase = "ready"; this.error = null; cx.notify();
        })));
  }

  reviewPassage(t) {
    const long = this.count > AUTO_LIMIT;
    const warning = this.sensitive
      ? "This passage may contain a key or password. Review it before sending."
      : long ? "Choose how much of this selection to send."
      : "Check the copied text before sending it to your provider.";
    return v_flex().gap(10).flex_none()
      .child(div().font_semibold().text_color(this.sensitive ? t.ansi1 : t.foreground)
        .child(this.sensitive ? "Possible credential" : long ? "Long selection" : "Review clipboard text"))
      .child(div().text_size(12.5).text_color(t.muted).child(warning))
      .child(h_flex().gap(6).flex_wrap()
        .child(button("tr-discard", "Cancel", t, cx => {
          this.setSource("");
          this.started = this.expanded = false;
          this.provider = this.model = null;
          cx.notify();
        }))
        .when(long, el => el.child(button("tr-prefix", "First 5,000", t, cx => this.sendPrefix(cx))))
        .child(button("tr-confirm", this.sensitive ? "Send anyway" : long ? "Translate all" : "Translate", t, cx => this.send(cx, true), !this.sensitive)));
  }

  renderResult(t) {
    if (!this.source) return div();
    if (this.review && !this.started) return this.reviewPassage(t);
    const active = Boolean(this.job);
    const retry = this.started || this.error;
    const action = active ? "Stop" : retry ? "Retry" : "Translate";
    return v_flex().gap(12).flex_none()
      .child(h_flex().items_center().gap(6)
        .when(active, el => el.child(svg(ICONS + "spinner.svg").size(15).flex_none().text_color(t.working).spin(900)))
        .child(div().font_semibold().flex_1().min_w(0).truncate()
          .child(active ? "Translating…" : this.interrupted ? "Interrupted" : "Translation"))
        .when(Boolean(this.output), el => el.child(button("tr-copy", this.copied ? "Copied" : "Copy", t, cx => {
          cx.write_to_clipboard(this.output);
          this.copied = true; cx.notify();
          cx.timer.after(1400, cx => { if (!this.closed) { this.copied = false; cx.notify(); } });
        })))
        .child(button("tr-action", action, t, cx => {
          if (active) { this.stop(); cx.notify(); }
          else this.send(cx);
        }, !active && !this.output)))
      .when(Boolean(this.error), el => el.child(h_flex().child(button("tr-edit", "Edit settings", t, cx => this.settings(cx)))))
      .when(Boolean(this.output), el => el.child(div().text_size(14).child(active
        ? plainText("tr-partial-" + this.id, this.output)
        : TextView.markdown("tr-output-" + this.id, this.output.replace(/!\[/g, "\\!["))
          .raw_html(false).selectable().on_link_click(() => {}))))
      .when(Boolean(this.interrupted || this.truncated), el => el.child(div().text_color(t.muted).text_size(12)
        .child(this.interrupted ? "Partial translation. Retry to start again." : "Output limit reached. Select a shorter passage.")));
  }

  render(t, showFile) {
    const active = this.phase === "ready";
    const saved = profile();
    const host = this.provider || saved?.base?.replace(/^https?:\/\//i, "").split("/")[0];
    const destination = host && host + " · " + (this.model || saved?.model);
    const showDestination = destination && this.phase !== "initial" && this.phase !== "settings";
    return v_flex().size_full().min_h(0).bg(t.background).text_color(t.foreground).text_size(13)
      .child(h_flex().h(41).flex_none().gap(8).px(12).items_center().border_b(1).border_color(t.border)
        .when(Boolean(showFile), el => el.child(button("tr-file", "‹ Preview", t, showFile)))
        .when(!showFile, el => el.child(svg("mods/md-preview-tools/translate.svg").size(16).text_color(t.muted)))
        .child(div().font_semibold().flex_1().min_w(0).truncate().child("Translate"))
        .when(active, el => el.child(this.languagePicker(t)))
        .when(active, el => el.child(div().id("tr-settings").p(6).rounded(6).cursor_pointer().tooltip("Translation settings")
          .hover(s=>s.bg(t.hover)).on_click((_e,cx)=>this.settings(cx))
          .child(svg(ICONS+"settings.svg").size(15).text_color(t.muted)))))
      .when(Boolean(showDestination), el => el.child(div().id("tr-destination").px(15).py(6).flex_none()
        .border_b(1).border_color(t.border).text_size(11.5).text_color(t.muted).truncate()
        .tooltip(destination).child(destination)))
      .child(v_flex().id("tr-body-" + this.phase).flex_1().min_h(0).overflow_y_scrollbar().p(16).gap(16)
        .when(active || (["initial", "settings"].includes(this.phase) && Boolean(this.source)), el => el.child(this.original(t)))
        .when(this.phase === "initial", el => el.child(div().text_size(12).text_color(t.muted).child("Preparing translation…")))
        .when(Boolean(this.error), el => el.child(div().text_color(t.ansi1).text_size(12.5).child(this.error)))
        .when(this.phase === "settings", el => el.child(this.renderSettings(t)))
        .when(this.phase === "language" || this.phase === "compose", el => el.child(this.renderEditor(t)))
        .when(this.phase === "ready", el => el.child(this.renderResult(t))));
  }
}
