# Pixel Sessions

Translate selected text in Codex and Claude Code beside the original conversation in Herdr Desktop. Preview HTML, Markdown and images in the same pane, search session history and connect to SSH hosts on your Tailscale network.

![Pixel Sessions showing Codex, a Chinese translation and searchable Herdr session history](preview.png)

## What you see

- A **268 px sidebar**, `chrome` background, minimum 44 px and maximum 480 px. Its **46 px header** reserves room for macOS traffic lights, shows an attention bell/count only when agents wait, and has search and sidebar controls. Spaces and agents share the middle height with minimum 90 px each. The footer is 69 px.
- Space rows use **15 kinds of 8×8 sprite**, drawn in the space's stable colour, at 16×16 inside an 18 px area. Worktree rows retain branch markers. Machines stay grouped and spaces preserve Herdr's repository, branch, order and recovery behaviour.
- Claude agents use one of **39 Clawd pictures**, consistently in the agent list, tab and pane header. Other programs use their normal icon; `programs.json` optionally supplies the two pixel program glyphs.
- A **42 px tab bar** above the work area. Agent tabs keep native status marks and live titles. On the right are **Files**, **Changes**, **History** buttons; clicking the active panel button hides the panel.
- A work area with 8 px padding and gaps. Terminal panes have a 30 px top header, radius 10, one-pixel border, and accent focus border. A preview opens as a right-hand split in the same tab.
- A **368 px right panel**, adjustable from 280 to 900 px, containing a `panel-body` stack of Files / Changes / History. Files has a 42 px header and a lazy file tree. History has search, scope and agent filters, session rows, then the selected transcript.
- In **Translate**, show the target language and settings in the header, followed by the provider and model. Keep the original passage in a collapsible card above the streaming translation.
- A **28 px stock status bar**. No quota display, tokens, personal hardware bridge or e-ink integration is included.

## How it behaves

**Agents and spaces.** `blocked` and unread `done` agents appear in the header's bell count. Blocked takes priority; clicking the bell focuses the most urgent agent. Working uses a native spinner and idle is quiet. The same terminal keeps its mascot across status changes. A new space receives a least-used sprite and keeps it by space id. Option-click changes that sprite without changing the selected space. Plain click, right-click menus, drag order, worktree grouping and machine controls retain Herdr's behaviour. The search button and this layout's ⌘P open the pixel picker; arrows and Enter select a tab and Esc closes it.

**Files by Path.** The layout shortcut asks the tab bar to split the focused pane. The terminal context menu splits the clicked pane. Both open `files-md-tools` with `{ browse: true, base, on, space }`. Focus the path field at startup. Enter or Open validates the directory on the owning machine and pins the resulting root to that Files pane. The regular sidebar continues to follow the terminal. Close the split with ⌘⌥W. Use Shift+right-click when the terminal program captures the mouse.

**Files and preview.** Selecting any file creates a preview to the right of an explicit terminal pane. The file tree remains visible. Right-click a file for Copy Path, Rename, and Delete. Local macOS adds Reveal in Finder and moves deleted files to Trash. Remote delete requires explicit confirmation and removes only the selected file. Rename is exclusive and refuses existing targets. Further selections in that tab update the existing managed preview, including fast successive selections while the host is applying the first split. A separately opened manual preview remains independent. Preview shows the filename/folder and, for images, the original dimensions; images fit with their aspect ratio preserved. Markdown and SVG have Preview / Source controls. Text and code use a read-only editor. Other binary formats show the file size and a hex/ASCII sample. Relative file links stay in Preview. External links open only on click.

Click Files to give it keyboard focus. ↑/↓ selects visible rows, highlights them, and scrolls them into view. Previews follow the selected file after a short 90 ms selection delay, discarding intermediate requests during rapid navigation. The file tree stays visible while reading text or binary files. → expands a folder or selects its first child, ← collapses it or selects its parent, Enter toggles a folder, and Esc returns to the terminal. Modified arrow shortcuts keep their existing meaning. Preview updates leave focus in Files so the next arrow still works there.

**Terminal paths.** Right-click a selection to see **Preview** and the verified filename. Holding Shift while dragging selects text through Herdr. If a full-screen Codex or Claude Code session draws its own highlight, check up to eight visible file links in that terminal. Offer a picker when several files are readable. An explicit Herdr selection takes priority, including when it is invalid. Resolve relative paths in the clicked terminal's working directory on its own machine.

**Translation.** Select text in a terminal or a History message, including visible text in an expanded **Thinking** section. Press ⌘⌥Y or right-click and choose **Translate**. Keep focus in the source terminal and reuse the tab’s Preview split. Support switching back to the previous file. Keep the last translation for each of up to six sessions in memory until the pane closes.

![Translate highlighted in the Herdr terminal menu with the selected Codex response and translated test results side by side](preview-translate.png)

On first use, retain the selection while the user sets an OpenAI-compatible URL, masked key, model ID and language. Offer DeepSeek, OpenAI, OpenRouter and Ollama presets. Support manual IDs and list models only on request. Use the same dropdown in setup and results. Default to Simplified Chinese and preserve custom choices. Offer **Plugin folder** and **This session** with a description of the storage lifetime. Confirm removal with **Keep** and **Forget**.

Preserve partial output on Stop or interruption. Allow retry, copying the result, changing the language and disabling streaming. Prompt locally for common credential patterns. Above 10,000 characters offer the first 5,000 or the full passage up to 32,000.

Capture Herdr’s selected cells before the menu or a new split can reflow the terminal. For a macOS Codex highlight, issue ⌘C only when the focused Codex pane advertises copy mode. This replaces the clipboard. Check that copy mode ended and the receipt, character count and visible text match. Require confirmation for repeated content or an overlapping receipt. If verification fails, explain Shift-drag and offer **Enter text** and **Preview clipboard text** without sending anything.

**HTML reports.** On macOS, display HTML and CSS as a scrollable WebKit snapshot in the same split. Offer **Source** for a read-only view. Render local styles, fonts and images within the document folder. Remote reports must be self-contained. Keep page scripts and network requests disabled. Show a clipping notice for long pages and fall back to source when rendering fails.

![Right-click Preview beside an HTML report with synthetic test results](preview-html.png)

Local preview panes watch the selected file's folder. Saving refreshes the content. Remote previews poll every three seconds when idle. A matching file revision returns a short status. Cancel watches and discard superseded renders. Release snapshots on replacement, switching to Source or closing the pane. Close only Preview with its pane-header × or by focusing it and pressing ⌘⌥W.

**Images.** Native JPG / PNG / SVG are used where suitable. macOS `sips` prepares other supported formats and downsamples large images to a longest edge of 2048 px, keeping source files unchanged. Cache paths include source identity and version information, so a save cannot reuse a stale decoded image. Disk cache uses a 256 MiB / 128-file least-recently-used budget. One preparation job runs per preview, with only the latest pending selection retained. Closing discards pending work and script references; Herdr controls native decoded-image and GPU cache retirement.

**History.** Current space follows its machine. Local and the connected machine chips override the selection. Run the transcript reader with Python 3 on the selected machine and show its 100 most recent matching conversations. Scan Claude and Codex’s default, environment-selected and named profile directories. For local sessions, optional Herdr `history-launchers.json` maps a Claude profile or all AGY sessions to existing zsh aliases. Read Antigravity’s local SQLite summary index and match its workspace URIs to the folder filter. “This folder” resolves the repository root on the active host, and “All” shows every folder on the selected host. Read a transcript on its owning host and show up to 400 entries. Resume starts `claude --resume <id>`, `codex resume <id>`, `agy --conversation <id>`, or `pi --session <file>` on that host in the recorded directory. Results from an earlier host must not replace the selected host’s list.

With two or more user turns, the transcript has a right-edge dot rail. Hover a dot for its turn number and prompt. Clicking restarts the lazy transcript list at that turn; “Show N earlier entries” returns to the complete retained transcript. This implements a jump without depending on an unavailable lazy-list scrolling API.

For Claude, Codex and Pi, the list row’s context menu and the session detail offer **Delete**. Require confirmation with the session title and original host. The helper validates the selected transcript and its revision, then moves it to a private `.pixel-sessions-trash` recovery folder on the same volume. Return the recovery path for copying and refresh the list. Antigravity deletion is handled by its native picker.

## Built from

`layouts/pixel-sessions.json` is a personal clone of Herdr `main` 0.1.16. The root has a sidebar column and work column. Work contains the tabs block, a row of the active tab and right panel, then the stock status bar. Keep the `panel-body` stack and its distinct `files`, `changes`, `history` child ids.

| Folder | Role |
| --- | --- |
| `pixel-spaces` | Current Herdr spaces plus sprites and Option-click cycling; queries Git and core machine state |
| `pixel-picker` | Current picker plus the same sprite drawings; opened by the header or layout-specific key |
| `pixel-chrome` | Sidebar header with waiting bell, search and collapse controls, and the footer that opens the machine picker |
| `pixel-machine-add` | Herdr’s SSH machine picker plus an independently scrolling Tailscale column of the same height. Stack the two lists in narrow windows and open the shipped machine picker when Tailscale is unavailable or disconnected. Read local `tailscale status --json` on open or refresh, prefer an SSH alias matching the device IP or full DNS name, and use `hc machine add` when selected |
| `agents-clawd` | Current agent list and subagents with address-based Claude mascots |
| `pane-clawd` | Pane header with matching mascots and Files and Preview titles. The title icon opens a copyable popup with the short `hc` terminal ID, the full remote address when applicable, and expandable Herdr IDs |
| `clawd-icons` | 39 SVG mascot assets and an empty `place: none` mod |
| `tabs-tools` | Tabs, History button, mascots, remembered panels and New Files. `preview-pane.js` routes file previews and translations to one managed split per tab |
| `terminal-menu-tools` | New Files, Preview, Translate and standard pane actions. `selected-path.js` uses `terminalRows` to read cell ranges and validates candidate files in a single Python call on the owning host. `codex-copy.js` handles macOS Codex copy mode |
| `files-md-tools` | Path entry, lazy Files tree, selected-row state, keyboard focus, preview requests, file context menu and `file_actions.py` |
| `md-preview-tools` | Markdown, static HTML, images, read-only text and hex. `file_preview.py` reads bounded prefixes and revisions. `images.py` prepares images. `html.js`, `html_preview.py` and `html_preview.swift` render and release report snapshots. `translation-view.js` and `translation-client.js` manage Translate. `translate.py` and its helpers handle Chat Completions, key storage and streaming |
| `history-tools` | History UI and per-machine transcript reader. Keep selectable messages in retained child views so the virtual list can render them with selection and context menu handlers |

The layout also uses shipped `workspace-status`, `changes`, and other Herdr menus/icons. Bind `cmd-p`, `cmd-alt-w`, `cmd-alt-o` and `cmd-alt-y` in `layout:pixel-sessions`. The last binding calls `tabs-tools.translate`. The two program icon overrides are optional.

Preview props are `{ file, on?, tab?, selectionKey? }`. The managed file selection is shared by tab, while a standalone preview can use `{ file, on }`. Source and image generation are bounded and asynchronous. Herdr APIs include `spaces`, `panes`, `focused`, `agents`, `machines`, `shared` / `setShared`, `run`, `nextCommand`, `exec`, `hc`, `readTextFile`, `watchFolder`, `theme`, `settings`, `props`, and `checking`. GPUI provides focus handles, `ScrollHandle`, native controls, Markdown, images and editors.

The file browser uses `git` and directory-listing commands. Machine discovery uses `hc` and the local Tailscale CLI. History and file previews use `python3`. On macOS, `sips` prepares images and `swiftc` compiles a WebKit helper on first use. Serialize HTML renders across panes, cache the compiled helper by source digest and exit WebKit after capture. Resume launches the original agent CLI.

## Watch out

- Use the clicked terminal for a menu action and the focused selection for a shortcut. Scope History selections to the current tab, session and message. Read only visible selections and provider-supplied summaries or plaintext thinking blocks. Leave redacted and encrypted data out.
- In `md-preview-tools`, hand off selected text in memory using one-shot tickets. Keep the text, result and key out of shared settings, split props and command arguments. The local Python helper receives a private FIFO and contacts the configured Chat Completions endpoint only on request. Keep the endpoint-bound key in a private file in the plugin data folder (0700 directory, 0600 file), outside the package, or in process memory for this session. Exclude runtime data from source archives. Drop late responses when a request is replaced or a pane closes.

- Read the target Herdr home's `AGENTS.md` and check against its generated type declarations. Shipped mods are replaced on app start; these custom folders and layout must remain separate. If a name exists, rename the incoming copy and every self-reference rather than overwriting it. This includes helper script paths, shared selection/registry keys and private cache paths when renaming the preview or history mods.
- Keep the two `sprites.js` copies identical; mods cannot import from another mod's folder. Keep the Clawd hash and `% 39` count consistent in the agent list, pane header and tabs.
- Space colour/sprite assignment changes nothing when no spaces are present. `checking()` guards helper processes during checks. A passing initial check alone does not test later async states or lazy transcript rows.
- Files keyboard events belong to its focus handle. Updating Preview must not leave keyboard focus there. Preserve selection through list refreshes and expand/collapse changes; keep the tree visible while every file type opens in Preview.
- Explicitly target a source terminal when splitting. Do not use a composition terminal or guess ownership of an old manual preview. A pending first split must not create duplicate previews.
- Update `tabs-tools`, `terminal-menu-tools`, `files-md-tools` and `md-preview-tools` together. The menu and Files share a request channel. Use `tabs-tools.preview-file` to wake the tab bar and `pane.split` with an explicit pane and direction. Preserve wide characters, soft wraps, quoted paths and file locations such as `src/app.js:42:7`. On versions without `terminalRows`, keep the other menu commands usable.
- Stage remote HTML with `writeTextFile` in a private folder under the app home. Pass the generated filename to the renderer and delete the temporary input after the render, including on error.
- Local HTML is limited to 2 MiB. Resolve local resources inside the document folder after following symlinks, with 5 MiB per asset and 12 MiB in total. Remote HTML is limited to 96 KiB. Cap the snapshot at 640 × 2400 layout pixels and the bitmap at 1280 × 2400 pixels. Interactive controls show their initial state.
- Image support currently requires local macOS files, `python3` and `/usr/bin/sips`. Remote files use bounded text or hex previews when Python 3 is available. Small UTF-8 files can use Herdr’s native reader when it is unavailable. GIF previews are static; RAW formats are best effort. Source images are capped at 64 MiB and 80 million pixels; preview output must also fit Herdr's native asset limit. These do not constitute a hard process-RAM limit.
- Herdr 0.1.16 has a shared idle native image cache budget of 128 MiB / 128 entries, separate from this module's disk cache ([host implementation](https://github.com/herdrdev/herdr-app/blob/v0.1.16/vendor/gpui-pre/src/app.rs#L2910)). Active pictures are outside that idle budget, and RSS need not drop immediately after closing a pane. Do not claim immediate GPU/RAM release.
- History indexes personal files at runtime; never distribute an index or transcript with this package. Claude / Codex / Pi command availability is separate from transcript discovery. An absent agent executable can prevent Resume.
- The layout reads local project files and connected-machine status. Publish only code/assets and a preview with synthetic names and content. Do not include `shared.json`, `view.json`, `data/`, caches, settings, credentials or generated type declarations.
- Preserve the component-specific license notices in `THIRD_PARTY_NOTICES.md`; some upstream original additions do not declare a license.

## Done when

1. All twelve `herdr-app check` calls pass against the target Herdr version and `herdr-app status` reports no mod or configuration errors.
2. The sidebar shows sprites, Option-click cycles one, and ⌘P opens the matching picker without replacing the global key.
3. A Claude terminal has the same mascot in sidebar, tab and pane header; a shell keeps its normal icon.
4. Clicking any file opens a right-hand split, later selections reuse it, and Files stays visible. Saving refreshes it. ⌘⌥O and the terminal menu each open a separate Files pane with a path field. Valid local and remote paths list their directories, and invalid paths leave the last listing in place.
5. Repeated ↑/↓ in Files changes the selected file and preview without focus leaving Files or extra panes appearing. Folder navigation works and the tree remains visible for ordinary files.
6. A large local image produces a bounded preview without changing the source; HEIC / TIFF and native PNG / SVG samples render. Failed conversions show a bounded text or hex fallback and explain why the image is unavailable. Closing cancels watches and pending selections.
7. History lists conversations from the selected machine, transcript dots jump to their turns, and Resume opens a new tab on the original host with the correct agent arguments and directory.
8. `preview.png` shows synthetic content, the default README is English with a Chinese link, and the public repository has topic `herdr-layout` for the official Gallery's Community indexing.
9. Select a file path and choose Preview. Check a local HTML report with a stylesheet, a remote report that wraps across two rows and an invalid path. Repeat from Files and verify that the tab still has one managed preview. Closing the split removes its snapshot.
10. Verify Translate with a local test API. Check first use, a terminal selection, a History Thinking selection, target changes, error recovery and cancellation. An empty selection or restored tab must cause zero model requests.
11. Verify ⌘⌥Y and right-click Translate with full and compact Codex copy notices. Check that a second identical copy requires confirmation and the terminal keeps focus. Test the language dropdown and ensure a restart retains a saved choice.
12. With a placeholder key, verify private file permissions, endpoint isolation, session-only expiry and confirmed deletion. Check that Git archives exclude runtime data and key files.
