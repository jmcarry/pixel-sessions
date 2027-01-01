# Pixel Sessions · Herdr 桌面布局

[English](README.md) · [简体中文](README.zh-CN.md) · [安装](#安装) · [划词翻译](#终端划词翻译) · [Herdr 官方画廊](https://herdr.dev/layouts/jmcarry/pixel-sessions/)

在 **Codex** 或 **Claude Code** 里选中一段话，译文就能显示在对话右侧。Pixel Sessions 为 Herdr 增加了终端划词翻译、HTML 和 Markdown 文件预览，还能搜索本机与 SSH 远端主机的历史会话，在原机器上接着聊。

![Herdr 的 Pixel Sessions 布局，左侧选中 Codex 英文回复，中间显示简体中文译文，右侧为会话历史](preview.png)

*演示中选中的是 Codex 对结账流程修复的说明。右侧译文保留了步骤编号、耗时数据和报告路径，方便对照原文。*

## 功能

| 功能 | 使用效果 |
| --- | --- |
| [划词翻译](#终端划词翻译) | 选中终端或 History 的文字，按 **⌘⌥Y**，在右侧查看流式译文。可选 DeepSeek、OpenAI、OpenRouter、Ollama 或其他 OpenAI 兼容接口。 |
| [Files 与 Preview](#使用预览) | 右键对话里的文件路径，或在 Files 中用 **↑ / ↓** 切换文件。HTML 报告、Markdown、图片和源码共用一个预览窗格，保存后自动刷新。 |
| [New Files](#按路径打开-files) | 按 **⌘⌥O**，输入当前主机的目录路径，打开独立的文件浏览窗格。 |
| [会话历史](#文件操作与远程-history) | 搜索 Claude Code、Codex、Antigravity CLI、Pi 的会话。点击轮次标记跳到指定提问，选择 Resume 在原主机上继续。 |
| Tailscale 与 SSH | 已连接 Tailscale 时，**Add machine** 会在 SSH 主机旁列出组网设备，两栏可以独立滚动。 |
| 像素空间和头像 | 按 **⌘P** 查找空间，按住 Option 点击图标可切换 15 种像素精灵。Claude 代理从 39 个 Clawd 头像中选用一个，侧栏、标签和窗格标题保持一致。 |
| 窗格 ID | 点击标题图标可复制 `hc` 短 ID、远端地址（如 `machine/t7`），还可以复制 Pane、Tab、Space 和 Core ID。 |

<details>
<summary>查看 Claude Code、Markdown 预览和 History 侧栏</summary>

![Herdr 像素空间中的 Claude Code 终端，旁边是渲染后的 Markdown 文档和历史会话列表](preview-workspace.png)

有代理等待你处理时，标题栏会显示铃铛。底部保留 Herdr 原生状态栏。

</details>

<details>
<summary>通过 Tailscale 添加远端主机</summary>

从左下角打开 **Add machine**。选择设备后，插件会优先使用匹配的 SSH 别名，否则使用 Tailscale IP。也可输入 `user@host:port` 指定用户和端口。列表保留自己的出口节点，过滤 Mullvad 公共出口节点。窄窗口会改为上下排列。未安装或未连接 Tailscale 时，沿用 Herdr 原生 SSH 列表。

</details>

## 要求与限制

- 当前布局已在 Herdr 桌面版 **0.1.21** 上验证。终端路径预览使用其 `terminalRows` API。Tailscale 选择器使用本机的 Tailscale CLI。
- 翻译功能需要本机 Python 3 和兼容 OpenAI Chat Completions 的接口。插件包不含模型或 API Key。
- HTML 渲染使用 macOS WebKit 和命令行开发工具中的 Swift 编译器。远端报告也在运行 Herdr 的 Mac 上渲染。
- History、文件预览、重命名和删除需要在文件所属主机上安装 `python3`；仓库状态需要 `git`。
- 图片预览目前面向 **macOS**，使用系统自带的 `sips`；图像渲染需要本机文件。远端有 Python 3 时也可以预览文本和十六进制内容。没有远端 Python 时，可通过 Herdr 读取较小的 UTF-8 文件。
- Resume 对应代理前，需要安装 `claude`、`codex`、`agy` 或 `pi` 命令。

已用样例检查 JPG、PNG、SVG、GIF、BMP、TIFF、HEIC、HEIF、AVIF、ICNS、JP2、PSD、WebP。GIF 显示静态帧，其他 ImageIO／RAW 格式按系统支持尽力处理。

预览不修改原图。大图预览最长边降到 **2048 像素**；磁盘缓存采用 **256 MiB／128 个文件**的最近使用预算。每个预览最多运行一个图片准备任务，只保留最新的待处理请求。原文件限制为 64 MiB、8000 万像素。这些是预览限制，不代表整个 Herdr 进程的内存上限；活跃图片和 Herdr 自身的共享图片缓存也会占用内存。

## 安装

可以把下面这段指令发给编码代理。

> 读取 `~/.config/herdr-app/AGENTS.md`，然后安装 https://github.com/jmcarry/pixel-sessions 中的布局。保留已有布局与设置；遇到同名布局或 mod 时，重命名新安装的组件及其引用，不要覆盖。

### 手动安装

1. 克隆仓库，阅读 `RECIPE.md` 和待安装的文件；mod 是可信本地代码。
2. 把 `layouts/pixel-sessions.json`、`mods/` 下各文件夹、`pixel-icons/` 复制到 `~/.config/herdr-app/` 的对应位置。遇到同名组件时，只有完全相同的依赖可以复用，其他情况请重命名新组件及其全部引用。不要覆盖 Herdr 自带或个人 mod。
3. 将 `keys.json` 的布局专属段合并到个人按键配置。本布局用 ⌘P 打开像素选择器、⌘⌥O 打开独立 Files、⌘⌥Y 翻译选区、⌘⌥W 关闭当前窗格。需要像素程序图标时，合并 `programs.json` 中两个图标字段，并保留已有程序设置。
4. 对复制后的 mod 分别执行 `herdr-app check ~/.config/herdr-app/mods/<名称>`，然后切换到新布局。

   ```sh
   herdr-app do layout.switch '{"name":"pixel-sessions"}'
   ```

保留其他布局，⌘⇧L 可循环切换。如果重命名了布局，按键段也要改为 `layout:<新名称>`。

### 更新已安装的布局

先备份已安装的 Pixel Sessions 目录。将同一版本的 `terminal-menu-tools`、`tabs-tools`、`history-tools`、`files-md-tools` 和 `md-preview-tools` 一起更新，包含其中的辅助程序。合并布局按键和个人修改，保留曾经重命名的引用。确认布局的 `terminal_menu` 指向 `terminal-menu-tools`，对更新的目录分别运行 `herdr-app check`。用过早期翻译版本的用户，请把 `tabs-tools.translate` 的按键从 `cmd-shift-y` 改为 `cmd-alt-y`。

## 终端划词翻译

在 Codex、Claude Code 或 **History** 的会话消息里选中文字，按 **⌘⌥Y**（Command + Option + Y），或右键选择 **Translate**。也可以在 History 里展开 **Thinking**，选中会话记录中可见的思考摘要或文字。

![Herdr 右键菜单中高亮的 Translate 和快捷键，右侧 Preview 窗格显示选中英文的简体中文译文](preview-translate.png)

*两张翻译截图使用示例 Codex 会话和本地演示接口。原文选区留在终端里，右侧窗格显示中文译文。*

### 接入翻译模型

1. 选择 **DeepSeek**、**OpenAI**、**OpenRouter** 或 **Ollama**，也可以填写兼容 OpenAI Chat Completions 的 API 地址。远端接口要求 HTTPS。本机回环地址（如 `http://127.0.0.1:11434/v1`）支持 HTTP，允许留空 Key。
2. 在掩码输入框中填写 API Key，选择[保存位置](#api-key-的保存位置)。输入模型 ID 或点 **List models**。如果接口没有提供模型列表，直接手填即可。
3. 选择目标语言。新配置默认使用**简体中文**，下拉框提供十种语言，还可以选 **Other…** 输入自定义名称。保存后会记住选择。
4. 点 **Save & Translate**。配置过程中会保留刚才的选区，译文上方会标明服务地址和模型。

从顶部切换语言可重译同一段文字。展开 **Original** 可以对照原文，点 **Copy** 复制译文。点 **Stop** 保留已生成的内容，点 **Retry** 重新请求。如果服务只支持整段返回，可在设置里关闭 **Stream translation**。

如果已经打开文件预览，可在同一窗格内切换 **Preview** 和 **Translate**。每个窗格在内存中保留最近六个会话各自的最新译文，关闭窗格即清空。

### 选区和剪贴板

- **直接选择**适用于本机和远端终端。按住 **Shift** 拖选，Herdr 会直接读取选区。终端程序接管右键时，用 **Shift + 右键** 打开菜单。
- **macOS 上的 Codex 复制模式**会在 Codex 显示选区复制提示时使用 **⌘C**，这会替换系统剪贴板的内容。插件先核对复制回执、字符数和当前可见文字。剪贴板内容重复或上一次回执仍然可见时，需要确认后再发送。
- **无法确认选区时**，可点 **Enter text** 手动输入，或点 **Preview clipboard text** 核对已复制的文字，再主动发送。识别到常见密钥格式时也会要求确认。
- **长文本**超过 10,000 个字符时，可选 **First 5,000** 只译前 5,000 字、**Translate all** 翻译全部或 **Cancel** 取消。每次最多 32,000 个字符、512 行终端文字。

### API Key 的保存位置

| 选项 | 保存后的行为 |
| --- | --- |
| **Plugin folder** | Key 以明文保存在运行 Herdr 的电脑上，路径为 `~/.config/herdr-app/data/md-preview-tools/translation/api-key.json`。目录权限为 `0700`，文件权限为 `0600`。再次编辑同一 API 地址时，Key 留空即可沿用原值。 |
| **This session** | Key 仅保存在内存里，退出 Herdr 或热重载插件后失效。 |

点齿轮，选择 **Forget provider and key** 并确认，可移除当前配置和密钥。数据目录独立于插件安装包，分享配置或备份时请排除该目录。

翻译由本机 Python 3 助手发起。选中的文字和翻译指令通过 `POST /v1/chat/completions` 发送给配置的服务。仅点击 **List models** 时才会向 API 地址请求 `GET /models`。输入通过私有 Unix 命名管道传给助手，流式译文经带一次性令牌的本机回环连接返回。远端终端无需安装翻译插件。

Linux 用户可以在布局按键段中把 `ctrl-shift-y` 绑定到 `tabs-tools.translate`。翻译助手目前支持 macOS 和 Linux 桌面端。

## 按路径打开 Files

按 **⌘⌥O**，或在终端区右键选择 **New Files**。输入绝对路径、相对路径或 `~`，按 **Enter** 或点 **Open**。首次使用相对路径时以来源终端的目录为基准，之后以该 Files 窗格打开的目录为基准。目录固定在独立右侧窗格，支持和原 Files 一样的文件树、预览和文件操作。远程空间的路径在对应主机解析，需要 Python 3。终端内程序接管鼠标时，用 **Shift+右键** 打开 Herdr 菜单。

## 文件操作与远程 History

在 **Files** 中右键文件或点该行的 **⋯**，可以复制完整路径、重命名或删除。本机 macOS 还可用 **Reveal in Finder** 定位文件。删除前会要求确认，本机文件移到废纸篓，远程文件执行永久删除。重命名遇到同名目标会报错。文件夹也可复制路径，本机文件夹还可在 Finder 中定位。

在 **History** 中，**Current space** 自动跟随当前空间的主机，也可以点 **Local** 或主机名，直接看到所选主机的全部目录。**This folder** 筛选当前主机上的工作目录，**All** 查看所选主机上的全部目录。远程主机需要已经连接 Herdr，并有 Python 3。模块以连接用户身份读取会话，也识别该主机环境中的 `CODEX_HOME` 和 `CLAUDE_CONFIG_DIR`。模块也自动发现 `~/.claude-profiles/*/projects` 中的 Claude 会话和 `~/.codex-*/sessions` 中的独立 Codex 会话，并以只读方式查询 Antigravity CLI 摘要索引。**Resume** 在原主机、原目录启动 CLI，并为具名 profile 设置 `CLAUDE_CONFIG_DIR` 或 `CODEX_HOME`。本机可在 Herdr 配置目录用 `history-launchers.json` 把 Claude profile 路径或本机 AGY 映射到现有 zsh 别名，例如 `{"claude": {"/absolute/profile/path": "myclaude"}, "agy": "myagy"}`。别名由 shell 加载，网关凭证继续由原包装脚本管理。

右键点击 Codex 或 Claude 会话，或打开该行的 **⋯** 菜单，即可用 **Copy path** 复制原始转录路径。详情页头部也显示路径并可复制。远程会话显示的是原主机上的路径。Codex 列表还提供 **Copy thread link**，详情页提供 **Copy link**，可复制 `codex://threads/<thread-id>`。桌面端能访问原会话时，可以用链接打开它。在 macOS 上，**Copy JSONL file** 还可以把 Claude 转录作为文件放进本机剪贴板，再粘贴到 Finder。远程文件会先写入本机私有临时目录。

右键点击 History 列表中的 Claude、Codex 或 Pi 会话，或者打开会话详情，然后点 **Delete**。先关闭会话，确认框会显示会话和所在主机。确认后，转录文件移到原目录下的隐藏 `.pixel-sessions-trash` 中。用 **Copy path** 找到文件，移回原目录并刷新 History 即可恢复。Antigravity 会话可以在它自己的 `/resume` 列表中删除。

## 使用预览

在 **Files** 中点击文件，预览就会在同一标签页分屏打开，文件树保持可见。用 **↑ / ↓** 逐行浏览，预览随选区更新。用 **← / →** 导航文件夹，按 **Enter** 打开文件或展开、折叠目录，按 **Esc** 回到终端。

![终端右键 Preview 和右侧的 HTML 报告，使用演示数据](preview-html.png)

在终端中选中文件路径，右键选择 **Preview**。当程序接管鼠标时，按住 **Shift** 拖选可让 Herdr 直接选中路径。全屏 Codex 或 Claude Code 自行高亮文字时，菜单会检查当前屏幕上最多 8 个文件链接，显示文件名或可供选择的列表。Herdr 的原生选区优先。

终端所在主机需要 Python 3，用于验证文件存在、可读且为普通文件。相对路径以终端工作目录为准。只需在运行 Herdr 的 Mac 上安装这些 mod。终端菜单和 Files 复用同一个预览分屏。

macOS 上的 **Preview** 使用 WebKit 将 HTML 和 CSS 渲染为可滚动的快照。用 **Source** 查看源码。本机 HTML 文件上限 2 MiB，可加载同目录内的样式、图片和字体。远端支持 96 KiB 以内的独立 HTML。渲染时禁用页面脚本和网络请求。快照最多显示页面前 2400 个布局像素，交互控件显示初始状态。

首次渲染需要用 macOS 命令行开发工具编译轻量助手。远端 HTML 暂存于本机私有目录，渲染结束后自动删除。WebKit 在截图后退出，切换文件或关闭预览时释放快照。远端文件没有变化时，Python 助手只返回简短状态。

单独关闭 Preview：点击预览窗格后按 **⌘⌥W**（Herdr 0.1.16 会在窗格按键前截走 ⌘⇧W），或悬停窗格标题栏再点 **×**。**⌘W 会关闭整个标签页。** Markdown 可切换 Source，支持的图片可直接显示；文本和代码以只读编辑器展示。PDF、压缩包等二进制文件显示大小和十六进制／ASCII 摘要。文本最多读取 256 KiB，二进制最多展示前 512 字节。相对文件链接在预览中打开，外部链接只在点击时交给浏览器。

关闭预览会撤销文件监听，并清除该副本的脚本引用与待处理选择。解码后的图片和 GPU 缓存由 Herdr 管理，关闭窗格后进程内存不一定立即下降。

![Files 与图片预览，使用演示数据](preview-files.png)

## 数据与本地程序

Files 读取选定项目，运行目录列举及只读 Git 命令，并监听本地文件。像素空间通过 `git`、`hc` 查询状态，也包括已经连接到 Herdr 的机器。History 在所选主机运行 Python，读取该账号的代理转录，并在该主机的 `~/.cache/herdr-history-tools/` 缓存索引。文件预览通过 Python 限量读取内容。图片处理还会调用 `sips`，只在 Herdr 目录中的预览缓存写入文件。只有点击 Resume 时才启动对应代理命令。

翻译仅在用户触发时请求接口。共享设置中保存 API 地址、模型、语言和密钥保存偏好。密钥在掩码输入框中填写，按接口地址和 Herdr 配置目录隔离。请求失败可手动重试。

## 验证范围

全部 12 个 mod 均通过 Herdr 0.1.21 的 `herdr-app check`。已用合成 Codex 会话和 DeepSeek 实测右键翻译与 ⌘⌥Y。还在应用中验证了 Markdown、HEIC、SVG、普通文件、保存刷新，以及在右侧分屏渲染远端 Codex 报告。模拟测试覆盖键盘与焦点路由、资源释放、路径解析和 Resume 参数。真实代理 Resume 仍待端到端验证。运行 `node --test tests/*.test.mjs` 可用生成的样例检查功能与性能，见[测试基线](tests/BASELINE.md)。

## 来源与许可

这是组合并修改后的布局，并非声称全部组件均由本项目原创。来源包括 [Herdr](https://github.com/herdrdev/herdr-app)、[Pixel Spaces](https://github.com/pilmokim/herdr-pixel-spaces)、[Clawd Icons](https://github.com/Agmat/herdr-clawd-icons)，以及 [Herdr Main + Usage](https://github.com/plutotw/herdr-main-usage) 的 Markdown／History 功能。

各组件声明与未明确许可的上游组件见 [LICENSE.md](LICENSE.md) 和 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。Claude Code／Clawd 为 Anthropic 的名称／角色，Codex 为 OpenAI 的名称；本项目与上述公司及 Herdr 均无隶属关系。
