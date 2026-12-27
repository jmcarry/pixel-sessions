import { appHome, exec, window, writeTextFile } from "herdr";

export const isHTML = (file) => /\.html?$/i.test(file ?? "");

const helper = () => `${appHome()}/mods/md-preview-tools/html_preview.py`;

async function invoke(mode, path = "") {
  const result = await exec("python3", [helper(), appHome(), mode, path], { timeout: 45000 });
  if (result.code !== 0) throw new Error(result.stderr.trim().slice(0, 270) || "The HTML renderer timed out.");
  return JSON.parse(result.stdout);
}

export async function prepareHTML(file, on, data) {
  if (window()?.platform !== "macos") throw new Error("HTML rendering requires macOS WebKit.");
  if (!on) return invoke("local", file);
  if (data.truncated || data.text.length > 96 * 1024 || (data.size ?? 0) > 96 * 1024) {
    throw new Error("Remote HTML preview supports up to 96 KiB of self-contained HTML.");
  }
  // Keep remote document contents out of the process list. The helper owns
  // the private staging directory and removes the input after rendering.
  const input = await invoke("stage");
  try {
    await writeTextFile(`${appHome()}/${input.path}`, data.text, null);
    return await invoke("remote", input.path);
  } catch (error) {
    await releaseHTML(input);
    throw error;
  }
}

export function releaseHTML(picture) {
  if (!picture?.path) return;
  return exec("python3", [helper(), appHome(), "release", picture.path], { timeout: 5000 }).catch(() => null);
}
