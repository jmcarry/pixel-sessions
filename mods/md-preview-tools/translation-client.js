import { appHome, exec, shared, setShared, window, readTextFile } from "herdr";
import { writeFile, unlink } from "fs/promises";
import { Buffer } from "buffer";
import { connect } from "net";
import { randomUUID } from "crypto";

const SETTINGS = "md-preview-tools.translation-profile";
// Module memory is shared across preview copies, never serialized to Herdr.
let temporaryKey = null;

export function profile() {
  const saved = shared(SETTINGS);
  if (!saved?.base || !saved.model || !saved.target) return null;
  return saved;
}

export function needsKey(saved) {
  return saved?.storage === "session" && temporaryKey?.base !== saved.base;
}

export function changeTarget(target) {
  const saved = profile();
  if (saved && saved.target !== target) setShared(SETTINGS, { ...saved, target });
}

async function helper(action, pipe) {
  // Bytecode written inside mods/ makes Herdr reload the pane during first use.
  const args = ["-B", appHome() + "/mods/md-preview-tools/translate.py", appHome(), action];
  if (pipe) args.push(pipe);
  const result = await exec("python3", args, { timeout: action === "stage" ? 5000 : 52000 });
  if (result.code !== 0) throw new Error("Translation helper stopped. Check Python 3 and retry.");
  let response;
  try { response = JSON.parse(result.stdout); }
  catch { throw new Error("The translation helper returned an unreadable response."); }
  if (response.error) throw new Error(response.error);
  return response;
}

// Herdr's exec resolves only when the process exits. During a streaming request
// the helper also offers newline-framed deltas to this view on loopback. The
// port file holds a number only. The per-request nonce travels in the FIFO.
async function readUpdates(pipe, nonce, job) {
  const port = Number(await readTextFile(pipe.replace(/\.fifo$/, ".port")));
  if (!Number.isInteger(port) || port < 1 || port > 65535 || job.finished) return;
  const socket = await connect("127.0.0.1", port);
  if (job.finished) { socket.close(); return; }
  job.socket = socket;
  try {
    await socket.write(nonce);
    let buffer = "";
    while (!job.finished) {
      const bytes = await socket.read(16384);
      if (!bytes?.length || job.finished) break;
      const records = (buffer + Buffer.from(bytes).toString("utf8")).split("\n");
      buffer = records.pop();
      if (buffer.length > 1024 * 1024) break;
      const delta = records.map(record => JSON.parse(record)).join("");
      if (delta) job.onProgress?.(delta);
    }
  } finally {
    if (job.socket === socket) { socket.close(); job.socket = null; }
  }
}

// The helper reads the request once from a private FIFO.
export function startJob(data) {
  let pipe = null, sent = false;
  const remove = () => pipe ? unlink(pipe).catch(() => {}) : undefined;
  const job = {
    finished: false,
    cancel() {
      job.finished = true;
      job.socket?.close();
      job.socket = null;
      if (sent) return remove();
    },
  };
  job.result = (async () => {
    if (window()?.platform === "windows") throw new Error("Translation needs a local macOS or Linux desktop.");
    const stage = await helper("stage");
    if (!/^data\/md-preview-tools\/translation\/[a-f0-9]{32}\.fifo$/.test(stage.pipe)) {
      throw new Error("Cannot open a private translation channel.");
    }
    pipe = appHome() + "/" + stage.pipe;
    if (job.finished) {
      await remove();
      return { cancelled: true };
    }
    try {
      const streaming = data.action === "translate" && data.stream && typeof connect === "function";
      const nonce = streaming ? randomUUID() : undefined;
      const worker = helper(streaming ? "stream" : "run", stage.pipe);
      const transfer = writeFile(pipe, JSON.stringify({ ...data, nonce })).then(() => {
        sent = true;
        if (job.finished) return remove();
        // A failed progress connection still leaves the complete response on stdout.
        if (streaming) readUpdates(pipe, nonce, job).catch(() => {});
      });
      const [response] = await Promise.all([worker, transfer]);
      return job.finished ? { cancelled: true } : response;
    } finally {
      job.finished = true;
      job.socket?.close();
      job.socket = null;
      await remove();
    }
  })();
  return job;
}

function providerInput(draft) {
  const saved = profile();
  const sameBase = saved && saved.base === draft.base.trim().replace(/\/+$/, "");
  const key = draft.key.trim() || (sameBase && temporaryKey?.base === saved.base ? temporaryKey.key : "");
  const previous = sameBase && ["file", "keychain"].includes(saved.storage) ? saved.storage : null;
  return { ...draft, key,
    useSaved: previous === draft.storage,
    removeSaved: previous !== draft.storage ? previous : null,
    previousFileBase: !sameBase && saved?.storage === "file" ? saved.base : null };
}

export function listModels(draft) {
  return startJob({ ...providerInput(draft), action: "models" });
}

export function configure(draft) {
  const input = providerInput(draft);
  const job = startJob({ ...input, action: "configure" });
  return { cancel: job.cancel, result: job.result.then(response => {
    if (response.cancelled) return response;
    const { base, model, target, storage } = response.profile;
    temporaryKey = storage === "session" ? { base, key: input.key } : null;
    setShared(SETTINGS, { version: 2, base, model, target, storage, stream: draft.stream !== false });
    return response;
  }) };
}

export function translate(text, target) {
  const saved = profile();
  const key = saved.storage === "session" && temporaryKey?.base === saved.base ? temporaryKey.key : "";
  return startJob({ action: "translate", base: saved.base, model: saved.model, storage: saved.storage,
    target, key, text, stream: saved.stream !== false });
}

export function forget() {
  const saved = profile();
  const job = ["file", "keychain"].includes(saved?.storage)
    ? startJob({ action: "forget", base: saved.base, storage: saved.storage }) : null;
  return { cancel: () => job?.cancel(), result: (job?.result ?? Promise.resolve({})).then(response => {
    if (!response.cancelled) {
      temporaryKey = null;
      setShared(SETTINGS, null);
    }
    return response;
  }) };
}
