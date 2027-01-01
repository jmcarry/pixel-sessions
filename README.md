# Pixel Sessions for Herdr Desktop

[English](README.md) · [简体中文](README.zh-CN.md) · [Install](#install) · [Translate](#translate-terminal-text) · [Herdr Gallery](https://herdr.dev/layouts/jmcarry/pixel-sessions/)

Translate selected text in **Codex** and **Claude Code** without leaving your terminal. This Herdr layout puts the translation beside the conversation, previews HTML and Markdown files, and lets you search and resume coding sessions across SSH hosts.

![Pixel Sessions in Herdr Desktop with an English Codex selection, a Simplified Chinese translation and session history](preview.png)

*In this demo, the developer selects a checkout fix in Codex. The translation keeps the numbered steps, timings and report path visible beside the original.*

## What it adds

| In Herdr | What you can do |
| --- | --- |
| [Translate](#translate-terminal-text) | Select terminal output or a History passage and press **⌘⌥Y**. Read a streaming translation from DeepSeek, OpenAI, OpenRouter, Ollama or another OpenAI-compatible endpoint. |
| [Files and Preview](#using-preview) | Right-click a path in a conversation, or browse Files with **↑ / ↓**. The same split opens HTML reports, Markdown, images and source code. Saving a file refreshes its preview. |
| [New Files](#new-files-panes) | Press **⌘⌥O** to open a separate file browser pinned to a directory on the current host. |
| [Session history](#file-actions-and-remote-history) | Search Claude Code, Codex, Antigravity CLI and Pi sessions. Jump to a prompt with the turn markers and resume on the original machine. |
| Tailscale and SSH | **Add machine** shows your tailnet devices alongside SSH hosts when connected. Each list scrolls independently. |
| Pixel spaces and agents | Press **⌘P** to find a space. Option-click to cycle through 15 sprites. Claude agents keep one of 39 Clawd icons across the sidebar, tabs and pane headers. |
| Pane IDs | Click a pane icon to copy the short `hc` terminal ID, a remote address such as `machine/t7`, or the pane, tab, space and core IDs. |

<details>
<summary>See Claude Code, Markdown preview and the History sidebar</summary>

![Claude Code in a pixel-themed Herdr workspace with a Markdown README open beside the terminal](preview-workspace.png)

The bell highlights agents waiting for input. The status bar keeps Herdr’s standard controls.

</details>

<details>
<summary>Connect a Tailscale machine</summary>

Open **Add machine** at the bottom left. Choose a device to use its matching SSH alias or Tailscale IP. For a different user or port, enter `user@host:port`. The picker includes your tailnet exit nodes and filters out Mullvad’s public exit-node catalog. The lists stack in narrow windows. When Tailscale is unavailable or disconnected, Herdr opens its built-in SSH picker.

</details>

## Requirements and limits

- The current layout was tested on Herdr Desktop **0.1.21**. Terminal path previews use its `terminalRows` API. The Tailscale picker uses the local Tailscale CLI.
- Translation needs Python 3 on the desktop and an OpenAI-compatible Chat Completions endpoint. No model or API key is bundled.
- On macOS, HTML rendering uses WebKit and the Swift compiler from the Command Line Tools. The renderer runs on the desktop Mac, including for remote reports.
- `python3` on the owning machine for History, file previews, rename and delete; `git` for repository state.
- Image preparation currently targets **macOS** and uses its built-in `sips`. Rich image previews require local files. On connected machines, Python 3 enables the same bounded text and hex previews. Herdr can still preview small UTF-8 files if remote Python is unavailable.
- The matching `claude`, `codex`, `agy`, or `pi` executable must be installed to Resume that agent.

JPG, PNG, SVG, GIF, BMP, TIFF, HEIC, HEIF, AVIF, ICNS, JP2, PSD, and WebP have been checked with sample files. GIF previews are still images. Additional ImageIO/RAW formats are best effort.

Image previews keep original files unchanged. Large previews are reduced to a longest edge of **2048 pixels**. Disk previews use a **256 MiB / 128-file** least-recently-used budget. Each preview runs at most one preparation job and keeps only the newest pending request. Source files are limited to 64 MiB and 80 million pixels. These are preview limits, not a guarantee about the whole app's memory usage; active images and Herdr's shared image cache also use memory.

## Install

Give your coding agent this instruction.

> Read `~/.config/herdr-app/AGENTS.md`, then add the layout from https://github.com/jmcarry/pixel-sessions. Keep existing layouts and settings. Rename incoming components and their references if a name is already in use.

### Manual installation

1. Clone this repository. Inspect `RECIPE.md` and the files before installing trusted mod code.
2. Copy `layouts/pixel-sessions.json`, each folder under `mods/`, and `pixel-icons/` into the matching locations under `~/.config/herdr-app/`. If a name is taken, reuse the component only when it is identical. Otherwise rename the incoming component and its references. Do not replace a shipped or personal mod.
3. Merge the layout-specific section from `keys.json` into your key file. It maps ⌘P to the pixel picker, ⌘⌥O to a new Files pane, ⌘⌥Y to Translate and ⌘⌥W to closing the focused pane. Merge the two icon fields from `programs.json` if you want the supplied pixel program icons, preserving any existing program settings.
4. Check the copied mods with `herdr-app check ~/.config/herdr-app/mods/<name>`, then switch layouts.

   ```sh
   herdr-app do layout.switch '{"name":"pixel-sessions"}'
   ```

Keep your other layouts. ⌘⇧L cycles through them. If you renamed this layout, update its key section to `layout:<your-name>` too.

### Updating an existing installation

Back up your installed Pixel Sessions folders. Update `terminal-menu-tools`, `tabs-tools`, `history-tools`, `files-md-tools` and `md-preview-tools` together from the same revision, including their helpers. Merge the layout's key bindings and local changes. Preserve any renamed references. The layout's `terminal_menu` should point to `terminal-menu-tools`. Run `herdr-app check` on each updated folder. If you used the earlier translation preview, replace its `cmd-shift-y` entry with `cmd-alt-y` for `tabs-tools.translate`.

## Translate terminal text

Select a passage in Codex, Claude Code or a saved **History** message. Press **⌘⌥Y** (Command + Option + Y) or right-click and choose **Translate**. In History, you can also expand **Thinking** and select a visible summary or saved text.

![Herdr right-click menu with Translate highlighted and an English Codex answer translated to Simplified Chinese in the Preview pane](preview-translate.png)

*Both translation screenshots use a sample Codex thread and a local demo endpoint. The English passage stays selected while the Preview pane shows the Chinese response.*

### Connect a translation model

1. Choose **DeepSeek**, **OpenAI**, **OpenRouter** or **Ollama**, or enter an OpenAI-compatible Chat Completions base URL. Remote providers require HTTPS. A loopback server such as `http://127.0.0.1:11434/v1` can use HTTP without a key.
2. Enter the API key in the masked field and choose [where to keep it](#api-key-storage). Enter a model ID or click **List models**. If your provider has no model list, the manual field still works.
3. Choose a target language. The dropdown starts with **简体中文** (Simplified Chinese), offers ten languages and accepts a custom name under **Other…**. Your choice is saved.
4. Click **Save & Translate**. The original selection stays in place during setup. The provider and model appear above the result.

Change the language above the result to translate the same passage again. Expand **Original** to compare it with the translation. **Copy** copies the result. **Stop** keeps partial output and **Retry** starts a new request. If your server only supports complete responses, turn off **Stream translation** in settings.

If a file was already open, switch between **Preview** and **Translate** in that split. The pane keeps the last result for up to six sessions in memory. Closing it clears those results.

### Selection and clipboard behavior

- **Direct selection** works in local and remote terminals. Hold **Shift** while dragging to select through Herdr. Use **Shift + right-click** if the terminal application handles right-clicks.
- **Codex copy mode on macOS** uses **⌘C** when Codex shows its selection controls. This replaces the clipboard. Pixel Sessions checks the copy receipt, character count and visible text before sending. Repeated clipboard text or an overlapping receipt requires confirmation.
- **Missing selection** opens a prompt. Use **Enter text** or **Preview clipboard text** to review a passage before sending. Common credential patterns also trigger a review.
- **Long selections** above 10,000 characters offer **First 5,000**, **Translate all** or **Cancel**. The maximum is 32,000 characters and 512 terminal rows.

### API key storage

| Choice | What happens when you save |
| --- | --- |
| **Plugin folder** | Writes the key in plaintext to `~/.config/herdr-app/data/md-preview-tools/translation/api-key.json` on the desktop machine. The directory uses mode `0700` and the file uses `0600`. Leave the field blank to reuse the saved key for the same API URL. |
| **This session** | Keeps the key in memory until Herdr exits or the plugin reloads. |

Open the gear and confirm **Forget provider and key** to remove the current profile and key. The data directory is separate from the plugin package. Keep it out of shared backups.

Translation runs through local Python 3. The configured provider receives the selected text and a translation instruction via `POST /v1/chat/completions`. Only **List models** requests `GET /models` relative to the base URL. A private Unix pipe carries input to the helper. Stream updates use a temporary loopback connection with a one-time token. A remote terminal needs no translation plugin.

On Linux, bind a shortcut such as `ctrl-shift-y` to `tabs-tools.translate` in the layout’s key section. The translation helper currently supports macOS and Linux desktops.

## New Files panes

Press **⌘⌥O** or right-click a terminal and select **New Files**. Enter an absolute path, a path relative to the terminal's directory, or `~`, then press **Enter** or **Open**. After opening a directory, relative paths start from that directory. The path stays pinned in its own split while you work elsewhere. It uses the same tree, previews, and file actions as the Files sidebar. On remote spaces the path is resolved on that machine using Python 3. **Shift+right-click** opens the menu when an app inside the terminal handles right-clicks.

## File actions and remote History

Right-click a file or click its **⋯** in **Files** to copy its full path, rename it, or delete it. On this Mac, **Reveal in Finder** selects the file and **Delete** moves it to Trash after confirmation. Remote delete permanently removes the selected file after confirmation. Rename refuses to replace an existing entry. Folders offer Copy Path and local Finder reveal.

In **History**, **Current space** follows the host of the active space. Choose **Local** or a machine name to show its sessions across all folders. **This folder** uses the active folder on that host, and **All** shows its sessions across folders. Use an existing Herdr connection with Python 3 available on the remote host. The helper reads transcripts as the connected OS user, using `CODEX_HOME` and `CLAUDE_CONFIG_DIR` when set. Claude profiles under `~/.claude-profiles/*/projects` and separate Codex homes under `~/.codex-*/sessions` are discovered automatically. Antigravity CLI entries use its read-only local summary index. **Resume** starts the native CLI on the same machine in the recorded working directory. It sets `CLAUDE_CONFIG_DIR` or `CODEX_HOME` for a named profile. On this Mac, an optional `history-launchers.json` in the Herdr app directory can map a Claude profile path or all local AGY sessions to existing zsh aliases. For example, `{"claude": {"/absolute/profile/path": "myclaude"}, "agy": "myagy"}`. The shell loads the alias; pass gateway credentials through the existing wrapper rather than the JSON file.

Right-click a Codex or Claude session or use its **⋯** menu to copy the original transcript path. The session details show the path with the same copy action. For a remote session, that path is on the owning host. Codex sessions also offer **Copy thread link** in the list and **Copy link** in the details. The `codex://threads/<thread-id>` link opens the chat in the desktop app when it can access that thread. On macOS, **Copy JSONL file** puts the Claude transcript on the local clipboard as a file you can paste in Finder. Remote files are staged in a private temporary directory.

Right-click a Claude, Codex, or Pi session in the History list or open its details, then choose **Delete** to move its transcript to Session Trash on the owning host. Close the session first. The confirmation shows the session and its host. Use **Copy path** after the move to locate the transcript in the hidden `.pixel-sessions-trash` folder inside the transcript’s original directory. Restore it by moving the transcript back to its original folder and refreshing History. Delete Antigravity conversations from its native `/resume` picker.

## Using Preview

Click a file in **Files** to open a preview in the current tab. The tree stays visible. Use **↑ / ↓** to move the selection and update Preview. Use **← / →** to navigate folders, **Enter** to open a file or toggle a folder and **Esc** to return to the terminal.

![Terminal Preview action and an HTML checkout report in a right split, using demo data](preview-html.png)

Select a file path in a terminal, then right-click and choose **Preview**. Hold **Shift** while dragging to select through Herdr when a program captures the mouse. When a full-screen Codex or Claude Code session manages the selection itself, the menu checks up to eight visible file links and shows the filename or a list to choose from. An explicit Herdr selection takes priority.

The menu checks for a readable regular file using Python 3 on the terminal's machine. Relative paths use the terminal's working directory. Only the Mac running Herdr needs the mods. Files and the terminal menu reuse the same preview split.

On macOS, **Preview** renders HTML and CSS as a scrollable WebKit snapshot. **Source** opens the document in the read-only editor. Local pages up to 2 MiB can load styles, images and fonts from their own folder. Remote previews support self-contained HTML up to 96 KiB. WebKit blocks page scripts and network requests. The snapshot shows the first 2400 layout pixels. Interactive controls appear in their initial state.

The first render compiles a small helper with the macOS Command Line Tools. Remote HTML is staged in a private local directory and removed after rendering. WebKit exits after capture. Switching files or closing Preview releases the snapshot. For an unchanged remote file, the Python helper returns a short status.

To close just Preview, click it and press **⌘⌥W** (Herdr 0.1.16 consumes ⌘⇧W before pane bindings), or hover its pane header and click **×**. **⌘W closes the entire tab.** Markdown renders with a Source option, and supported images display inline. Text and source code open in a read-only editor. Other binary formats, such as PDF and archives, display the file size and a hex/ASCII sample. Preview reads at most 256 KiB of text and displays at most 512 bytes of binary data. Relative file links open in Preview. External links open only when clicked.

Closing a preview cancels its file watch and discards its script references and pending selection. Herdr controls decoded image and GPU cache retirement; process memory need not fall immediately after closing a pane.

![Files and image preview with demo data](preview-files.png)

## Data and processes

Mods are trusted local code. Files reads the selected project, runs directory-listing and read-only Git commands, and watches local files. Pixel spaces queries `git` and `hc`, including machines you already connected to Herdr. The machine picker reads local `tailscale status --json` and SSH config. It attempts an SSH connection only when you select a machine to add. History runs Python on the selected host, reads that account’s agent transcripts, and caches the index in `~/.cache/herdr-history-tools/` there. File previews read bounded file prefixes with Python. Image preparation also runs `sips` and writes only its preview cache under Herdr's app folder. Resume starts the selected agent's CLI only when clicked.

Translation runs on request. Shared settings contain the base URL, model, language and storage preference. Enter API keys only in the masked field. A remembered key is scoped to its endpoint and Herdr app home. A failed request can be retried manually.

## Validation

All twelve mods passed `herdr-app check` on 0.1.21. Both right-click Translate and ⌘⌥Y were tested with a synthetic Codex conversation and DeepSeek. Native checks also covered Markdown, HEIC, SVG, generic files, save refresh and a remote Codex report rendered in the right split. Synthetic tests cover keyboard and focus routing, lifecycle cleanup, parser edge cases and Resume arguments. Real-agent Resume still needs end-to-end verification. Run `node --test tests/*.test.mjs` for the generated fixtures and performance checks. See [the test baseline](tests/BASELINE.md).

## Credits and licensing

This is a combined and modified layout, not a claim that every component was created here. It builds on [Herdr](https://github.com/herdrdev/herdr-app), [Pixel Spaces](https://github.com/pilmokim/herdr-pixel-spaces), [Clawd Icons](https://github.com/Agmat/herdr-clawd-icons), and the Markdown/History features of [Herdr Main + Usage](https://github.com/plutotw/herdr-main-usage).

See [LICENSE.md](LICENSE.md) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for per-component notices and the upstream components that do not declare a license. Claude Code and Clawd are Anthropic's names/character; Codex is OpenAI's. This project is not affiliated with those companies or Herdr.
