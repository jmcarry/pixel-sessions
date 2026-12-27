# Pixel Sessions

[English](README.md) · [简体中文](README.zh-CN.md)

在 Codex 或 Claude Code 对话旁预览本机和远端的 HTML 报告。这个 [Herdr 桌面布局](https://herdr.dev/layouts/jmcarry/pixel-sessions/) 还提供独立 Files 窗格、Tailscale 设备发现、会话历史和像素头像。

![Pixel Sessions](preview.png)

预览图使用发布布局的实际结构，空间、代理、文件和会话历史均为演示数据；终端内容为静态演示，并非真实代理。

## 功能

- **像素空间：**15 种彩色像素精灵，空间选择器使用相同头像；有代理需要处理时，标题栏显示铃铛。Option 点击空间头像可切换精灵。
- **Clawd 图标：**39 个 Claude 吉祥物变体，用于代理侧栏、标签和窗格标题。按终端地址稳定分配，同一个代理在这些位置显示一致。
- **窗格 ID：**点击窗格标题图标，首先看到在终端所属机器上用 `hc` 的短 ID（如 `t7`）。远程窗格也会显示可从当前机器使用的完整地址 `machine/t7`。展开 **Show Herdr IDs** 可查看 Pane、Tab、Space 和 Core ID。点任意一行复制单项，或点 **Copy all** 复制完整列表。
- **Files 与 Preview** 支持在终端右键预览文件路径，也可以在 Files 中点击文件。两种入口共用右侧分屏。macOS 支持渲染 HTML 和 CSS，保存后自动刷新。
- **按路径打开 Files：**按 **⌘⌥O**，或右键终端选 **New Files**，再输入目录路径。
- **键盘浏览：**先点击 Files，用 ↑／↓ 选择可见行，预览跟随选中的文件；选中项有高亮并自动滚动到视野内。←／→ 导航文件夹，Enter 打开文件或展开／折叠文件夹，Esc 返回终端。
- **History：**搜索和浏览本机及已连接主机上的 Claude Code、Codex、Antigravity CLI、Pi 会话，查看转录，并在会话所属主机的新标签中 Resume。转录右侧每轮用户提问对应一个点，悬停查看提问，点击跳到该轮。
- **Tailscale 设备：**打开左下角 **Add machine**。本机连接 Tailscale 时，设备列表与 SSH 列表并排、等高且各自滚动，窗口较窄时上下排列。列表保留组网里自己的出口节点，排除 Mullvad 公共出口节点。点 **Add** 时优先复用匹配的 SSH 别名，否则使用 Tailscale IP。需指定 SSH 用户或端口时，在弹窗底部输入 `user@host:port`。Tailscale 不可用或未连接时，打开 Herdr 自带的弹窗。

状态栏保留 Herdr 原版。本项目不包含额度查询、凭证读取或 Quote/0 功能。

## 要求与限制

- 当前布局已在 Herdr 桌面版 **0.1.21** 上验证。终端路径预览使用其 `terminalRows` API。Tailscale 选择器使用本机的 Tailscale CLI。
- HTML 渲染使用 macOS WebKit 和命令行开发工具中的 Swift 编译器。远端报告也在运行 Herdr 的 Mac 上渲染。
- History、文件预览、重命名和删除需要在文件所属主机上安装 `python3`；仓库状态需要 `git`。
- 图片预览目前面向 **macOS**，使用系统自带的 `sips`；图像渲染需要本机文件。远端有 Python 3 时也可以预览文本和十六进制内容。没有远端 Python 时，可通过 Herdr 读取较小的 UTF-8 文件。
- Resume 对应代理前，需要安装 `claude`、`codex`、`agy` 或 `pi` 命令。

已用样例检查 JPG、PNG、SVG、GIF、BMP、TIFF、HEIC、HEIF、AVIF、ICNS、JP2、PSD、WebP。GIF 显示静态帧，其他 ImageIO／RAW 格式按系统支持尽力处理。

预览不修改原图。大图预览最长边降到 **2048 像素**；磁盘缓存采用 **256 MiB／128 个文件**的最近使用预算。每个预览最多运行一个图片准备任务，只保留最新的待处理请求。原文件限制为 64 MiB、8000 万像素。这些是预览限制，不代表整个 Herdr 进程的内存上限；活跃图片和 Herdr 自身的共享图片缓存也会占用内存。

## 安装

建议直接给编码代理这段指令：

> 读取 `~/.config/herdr-app/AGENTS.md`，然后安装 https://github.com/jmcarry/pixel-sessions 中的布局。保留已有布局与设置；遇到同名布局或 mod 时，重命名新安装的组件及其引用，不要覆盖。

手动安装：

1. 克隆仓库，阅读 `RECIPE.md` 和待安装的文件；mod 是可信本地代码。
2. 把 `layouts/pixel-sessions.json`、`mods/` 下各文件夹、`pixel-icons/` 复制到 `~/.config/herdr-app/` 的对应位置。**目的位置已有同名文件时先停止：**只有完全相同的依赖可以复用，否则应重命名新组件和全部引用。不要覆盖 Herdr 自带或个人 mod。
3. 将 `keys.json` 的布局专属段合并到个人按键配置；它只在此布局中用 ⌘P 打开像素选择器、用 ⌘⌥O 打开独立 Files、用 ⌘⌥W 关闭当前窗格，不改全局按键。需要像素程序图标时，合并 `programs.json` 中两个图标字段，并保留已有程序设置。
4. 对复制后的 mod 分别执行 `herdr-app check ~/.config/herdr-app/mods/<名称>`，然后切换：

   ```sh
   herdr-app do layout.switch '{"name":"pixel-sessions"}'
   ```

保留其他布局，⌘⇧L 可循环切换。如果重命名了布局，按键段也要改为 `layout:<新名称>`。

### 更新已安装的布局

先备份已安装的 Pixel Sessions 目录。将同一版本的 `terminal-menu-tools`、`tabs-tools`、`files-md-tools` 和 `md-preview-tools` 一起更新，包含其中的 Python 和 Swift 文件。合并个人修改，保留曾经重命名的引用。确认布局的 `terminal_menu` 指向 `terminal-menu-tools`，对四个目录分别运行 `herdr-app check`。远端只需 Python 3 来验证路径和读取文件。

## 按路径打开 Files

按 **⌘⌥O**，或在终端区右键选择 **New Files**。输入绝对路径、相对路径或 `~`，按 **Enter** 或点 **Open**。首次使用相对路径时以来源终端的目录为基准，之后以该 Files 窗格打开的目录为基准。目录固定在独立右侧窗格，支持和原 Files 一样的文件树、预览和文件操作。远程空间的路径在对应主机解析，需要 Python 3。终端内程序接管鼠标时，用 **Shift+右键** 打开 Herdr 菜单。

## 文件操作与远程 History

在 **Files** 中右键文件或点该行的 **⋯**，可以复制完整路径、重命名或删除。本机 macOS 还可用 **Reveal in Finder** 定位文件。删除前会要求确认，本机文件移到废纸篓，远程文件执行永久删除。重命名遇到同名目标会报错。文件夹也可复制路径，本机文件夹还可在 Finder 中定位。

在 **History** 中，**Current space** 自动跟随当前空间的主机，也可以点 **Local** 或主机名，直接看到所选主机的全部目录。**This folder** 筛选当前主机上的工作目录，**All** 查看所选主机上的全部目录。远程主机需要已经连接 Herdr，并有 Python 3。模块以连接用户身份读取会话，也识别该主机环境中的 `CODEX_HOME` 和 `CLAUDE_CONFIG_DIR`。模块也自动发现 `~/.claude-profiles/*/projects` 中的 Claude 会话和 `~/.codex-*/sessions` 中的独立 Codex 会话，并以只读方式查询 Antigravity CLI 摘要索引。**Resume** 在原主机、原目录启动 CLI，并为具名 profile 设置 `CLAUDE_CONFIG_DIR` 或 `CODEX_HOME`。本机可在 Herdr 配置目录用 `history-launchers.json` 把 Claude profile 路径或本机 AGY 映射到现有 zsh 别名，例如 `{"claude": {"/absolute/profile/path": "myclaude"}, "agy": "myagy"}`。别名由 shell 加载，网关凭证继续由原包装脚本管理。

右键点击 Codex 或 Claude 会话，或打开该行的 **⋯** 菜单，即可用 **Copy path** 复制原始转录路径。详情页头部也显示路径并可复制。远程会话显示的是原主机上的路径。Codex 列表还提供 **Copy thread link**，详情页提供 **Copy link**，可复制 `codex://threads/<thread-id>`。桌面端能访问原会话时，可以用链接打开它。在 macOS 上，**Copy JSONL file** 还可以把 Claude 转录作为文件放进本机剪贴板，再粘贴到 Finder。远程文件会先写入本机私有临时目录。

右键点击 History 列表中的 Claude、Codex 或 Pi 会话，或者打开会话详情，然后点 **Delete**。先关闭会话，确认框会显示会话和所在主机。确认后，转录文件移到原目录下的隐藏 `.pixel-sessions-trash` 中。用 **Copy path** 找到文件，移回原目录并刷新 History 即可恢复。Antigravity 会话可以在它自己的 `/resume` 列表中删除。

## 使用预览

![终端右键 Preview 和右侧的 HTML 报告，使用演示数据](preview-html.png)

打开 **Files**，点击任意文件。文件树保留，Preview 以当前标签页中的普通分屏形式打开。要用上下键继续浏览，先点击 Files。

在终端中选中文件路径，右键选择 **Preview**。当程序接管鼠标时，按住 **Shift** 拖选可让 Herdr 直接选中路径。全屏 Codex 或 Claude Code 自行高亮文字时，菜单会检查当前屏幕上最多 8 个文件链接，显示文件名或可供选择的列表。Herdr 的原生选区优先。

终端所在主机需要 Python 3，用于验证文件存在、可读且为普通文件。相对路径以终端工作目录为准。只需在运行 Herdr 的 Mac 上安装这些 mod。终端菜单和 Files 复用同一个预览分屏。

macOS 上的 **Preview** 使用 WebKit 将 HTML 和 CSS 渲染为可滚动的快照。用 **Source** 查看源码。本机 HTML 文件上限 2 MiB，可加载同目录内的样式、图片和字体。远端支持 96 KiB 以内的独立 HTML。渲染时禁用页面脚本和网络请求。快照最多显示页面前 2400 个布局像素，交互控件显示初始状态。

首次渲染需要用 macOS 命令行开发工具编译轻量助手。远端 HTML 暂存于本机私有目录，渲染结束后自动删除。WebKit 在截图后退出，切换文件或关闭预览时释放快照。远端文件没有变化时，Python 助手只返回简短状态。

单独关闭 Preview：点击预览窗格后按 **⌘⌥W**（Herdr 0.1.16 会在窗格按键前截走 ⌘⇧W），或悬停窗格标题栏再点 **×**。**⌘W 会关闭整个标签页。** Markdown 可切换 Source，支持的图片可直接显示；文本和代码以只读编辑器展示。PDF、压缩包等二进制文件显示大小和十六进制／ASCII 摘要。文本最多读取 256 KiB，二进制最多展示前 512 字节。相对文件链接在预览中打开，外部链接只在点击时交给浏览器。

关闭预览会撤销文件监听，并清除该副本的脚本引用与待处理选择。解码后的图片和 GPU 缓存由 Herdr 管理，关闭窗格后进程内存不一定立即下降。

![Files 与图片预览，使用演示数据](preview-files.png)

## 数据与本地程序

Files 读取选定项目，运行目录列举及只读 Git 命令，并监听本地文件。像素空间通过 `git`、`hc` 查询状态，也包括已经连接到 Herdr 的机器。History 在所选主机运行 Python，读取该账号的代理转录，并在该主机的 `~/.cache/herdr-history-tools/` 缓存索引。文件预览通过 Python 限量读取内容。图片处理还会调用 `sips`，只在 Herdr 目录中的预览缓存写入文件。只有点击 Resume 时才启动对应代理命令。

本项目没有自主 HTTP 请求或凭证读取，也不打包个人会话、机器地址、应用状态或预览缓存。

## 验证范围

全部 12 个 mod 均通过 Herdr 0.1.21 的 `herdr-app check`。已在应用中验证 Markdown、HEIC、SVG、普通文件、保存刷新，以及在右侧分屏渲染远端 Codex 报告。模拟测试覆盖键盘与焦点路由、资源释放、路径解析和 Resume 参数。真实代理 Resume 仍待端到端验证。运行 `node --test tests/*.test.mjs` 可用生成的样例检查功能与性能，见[测试基线](tests/BASELINE.md)。

## 来源与许可

这是组合并修改后的布局，并非声称全部组件均由本项目原创。来源包括 [Herdr](https://github.com/herdrdev/herdr-app)、[Pixel Spaces](https://github.com/pilmokim/herdr-pixel-spaces)、[Clawd Icons](https://github.com/Agmat/herdr-clawd-icons)，以及 [Herdr Main + Usage](https://github.com/plutotw/herdr-main-usage) 的 Markdown／History 功能。

各组件声明与未明确许可的上游组件见 [LICENSE.md](LICENSE.md) 和 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。Claude Code／Clawd 为 Anthropic 的名称／角色，Codex 为 OpenAI 的名称；本项目与上述公司及 Herdr 均无隶属关系。
