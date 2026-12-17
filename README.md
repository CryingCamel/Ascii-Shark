<div align="center">

<img src="assets/logo.svg" width="88" height="88" alt="ASCII Shark Logo" />

# ASCII Shark

在 AI 桌面客户端里养一群 ASCII 鲨鱼，支持 Antigravity、DeepSeek Harness、Claude Desktop 和 Codex。

[**简体中文**](./README.md) · [**English**](./README.en.md) · [**日本語**](./README.ja.md) · [**Français**](./README.fr.md)

<p>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-GPL--3.0--only-2563eb?style=flat-square" alt="License: GPL-3.0-only" /></a>
  <img src="https://img.shields.io/badge/Clients-Antigravity%20%7C%20DSH%20%7C%20Claude%20%7C%20Codex-0f172a?style=flat-square" alt="Supported Clients" />
  <img src="https://img.shields.io/badge/Platform-Windows%2010%2F11%20x64-1e293b?style=flat-square" alt="Platform: Windows" />
  <a href="./NOTICE"><img src="https://img.shields.io/badge/Attribution-NOTICE-7c3aed?style=flat-square" alt="Attribution Notice" /></a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/hero-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="assets/screenshots/hero-light.png" />
  <img src="assets/screenshots/hero-dark.png" width="100%" alt="ASCII Shark 效果预览" />
</picture>

<sub>预览图由仓库里的离线页面直接渲染，不包含真实聊天记录。</sub>

</div>

> 说明：这是基于 GPL-3.0-only 开源的社区衍生项目，和 Anthropic、Google、OpenAI、DeepSeek 以及上游 `ascii-sharks`、`Obsidian Prism` 原作者都没有官方关系。

---

## 简介

原本是把 [stackedlol/ascii-sharks](https://github.com/stackedlol/ascii-sharks) 里的字符海洋搬进常用的 AI 桌面客户端，顺手借用了 [Obsidian Prism](https://github.com/RMvdesi/obsidian-prism) 的点击字符水波，做成了覆盖整个窗口的透明背景层。画面不会拦鼠标和键盘输入，深浅主题也会跟着客户端自动切。

仓库里放了四个客户端的版本：

- **Google Antigravity**（[`packages/antigravity`](./packages/antigravity)）：完整版，有自定义面板，直接通过 Sidecar 热注入，不改客户端安装包。
- **DeepSeek Harness (DSH)**（[`packages/dsh`](./packages/dsh)）：完整版，原生接入「设置 → ASCII海洋」。
- **Claude Desktop**（[`packages/claude`](./packages/claude)）：**完整版**（含内置 Claude Code 任务界面），基于透明 Electron 浮窗 + Win32 窗口绑定，**零改动 `app.asar`、无需开 CDP 端口**，带独立图形设置面板、托盘菜单与暖琥珀水墨预设。
- **Codex 桌面端**（[`packages/codex`](./packages/codex)）：**目前还是早期版本，功能不完整**（下面单独说明）。

### 先说清楚 Codex 版的现状

Codex 版现在只做到了“能跑、能跟窗”：有默认的 5 条鲨鱼、深浅主题跟随、左键点击水波，按 `Ctrl+Alt+Shift+O` 可以暂停或继续。但它**还没有图形化的配置入口**，也没法在界面里加减鲨鱼、改单条体型和配色。想微调透明度、速度或开关水波，目前只能手动改 `data/settings.json` 或传命令行参数；另外我只在 Windows 单屏上测过，多屏不同缩放暂时没测。

如果想直接体验完整的自定义功能，建议用 Antigravity 版、DSH 版或 Claude Desktop 版。

---

## 四端对比

| 项目 | Google Antigravity (`packages/antigravity`) | DeepSeek Harness (`packages/dsh`) | Claude Desktop (`packages/claude`) | Codex Desktop (`packages/codex`) |
| :--- | :--- | :--- | :--- | :--- |
| 当前状态 | 完整可用 | 完整可用 | 完整可用 | 早期版本（缺少设置界面） |
| 实现方式 | Sidecar 守护进程 + CDP 热注入 | DSH 原生客户端插件（`client.js`） | 透明 Electron 浮窗 + Win32 窗口绑定 | 透明 Electron 浮窗 + Win32 窗口绑定 |
| 鲨鱼编队 | 最多 8 条，8 种随便添删，单条独立改体型和配色 | 同左 | 同左（默认 5 条暖琥珀编队） | 固定默认 5 条 |
| 外观与水波 | 鱼群密度、不透明度、墨色（含取色器）、速度、字符大小、点击水波 | 同左 | 同左（另附 3 套快速预设、主题切换与局内按钮位置） | 仅支持改 `data/settings.json` 或命令行参数 |
| 设置入口 | `Ctrl+Alt+Shift+S` 弹窗，或「设置 → 外观」底部入口 | 「设置 → ASCII海洋」 | Claude 窗口右下角鲨鱼按钮 / `Ctrl+Alt+Shift+S` / 托盘图标 | 无图形入口（`Ctrl+Alt+Shift+O` 暂停/继续） |
| 配置位置 | `~/.gemini/config/ascii-shark.json`（多窗口同步） | `localStorage`（`dsh-ascii-shark.settings.v1`） | `packages/claude/data/settings.json` | `packages/codex/data/settings.json` |
| 环境要求 | Windows（兼容 macOS/Linux）、Node.js 22.12+，运行零 npm 依赖 | DSH 桌面端 / Web 端，内置产物直接装 | Windows 10/11 x64、Node.js 22.12+（装依赖需联网） | Windows 10/11 x64、Node.js 22.12+（装依赖需联网） |

---

## Claude Desktop 效果预览

针对 Claude Desktop 极简暖白（`#FCFCFB`）与深色主题分别校准了浅色颜料直出着色（避免浅色背景下彩色鲨鱼发灰），默认提供 5 条暖琥珀鲨鱼编队与独立设置面板：

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/claude-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="assets/screenshots/claude-light.png" />
    <img src="assets/screenshots/claude-light.png" width="100%" alt="Claude Desktop ASCII Shark 效果预览" />
  </picture>
</p>

<p align="center">
  <img src="assets/screenshots/claude-settings-light.png" width="460" alt="Claude Desktop ASCII Shark 图形设置面板" />
</p>

---

## 可以自定义什么（Antigravity、DSH & Claude Desktop）

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/settings-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="assets/screenshots/settings-light.png" />
    <img src="assets/screenshots/settings-dark.png" width="100%" alt="ASCII Shark 自定义设置面板" />
  </picture>
</p>

所有选项改完马上生效，不需要重载窗口：

- **鲨鱼列表**：默认是 5 条（锤头鲨 100%、经典鲨 86%、经典鲨 77%、护士鲨 84%、尖吻鲭鲨 70%）。点「添加鲨鱼」可以从经典鲨、锤头鲨、双髻鲨、虎鲨、斑马鲨、尖吻鲭鲨、长尾鲨、护士鲨这 8 种里随便加，最多 8 条。每一条展开后都能单独调体型（50–160%）和配色（原色、青碧、靛蓝、紫、琥珀、珊瑚），也可以直接删掉。
- **鱼群与外观**：鱼群密度 0–200%；不透明度默认 24%，浅色底压暗、深色底提亮，尽量不挡文字；墨色可以跟随主题、选五种预设或自己取色；速度 40–200%；字符大小 75–140%（只改绘制格，不改鲨鱼体长和鱼群模拟）。
- **点击水波**：默认开启、强度 40%，带阅读区衰减，也能单独关掉。Antigravity 版如果检测到你同时开了 Obsidian Prism 自带的水波，会在面板里提醒一句，方便你按需关掉其中一层。
- **省电与透传**：整个画布设置了 `pointer-events: none`，不抢点击和选字；窗口切到后台自动停帧，系统开了“减少动态效果”也会自动静止。

### 八种鲨鱼图鉴

添加鲨鱼时可以在下面 8 种里任意搭配（每条的体型和配色都能单独改），图里均为本仓库渲染引擎直接生成的原色样式：

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/species-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="assets/screenshots/species-light.png" />
    <img src="assets/screenshots/species-dark.png" width="100%" alt="八种 ASCII 鲨鱼样式一览" />
  </picture>
</p>

- `classic`（经典鲨）与 `mako`（尖吻鲭鲨）都是偏流线型的经典轮廓，`mako` 吻部更尖、色调偏亮蓝；
- `hammerhead`（锤头鲨）与 `greathammer`（双髻鲨）带 T 形头，`greathammer` 的锤头更宽；
- `tiger`（虎鲨）身上带竖向条纹，`zebra`（斑马鲨）体型更纤长偏暖棕，`nurse`（护士鲨）吻部和胸鳍更圆钝，`thresher`（长尾鲨）有一条标志性的长鞭尾。

---

## 安装与卸载

可以直接去 [GitHub Releases](https://github.com/CryingCamel/Ascii-Shark/releases) 下对应客户端的压缩包，也可以克隆仓库后进相应目录操作。

### 1. Google Antigravity（`packages/antigravity`）

```powershell
cd packages\antigravity
pwsh -File .\Install.ps1
```

没有 PowerShell 7 的话，用系统自带的 `powershell -ExecutionPolicy Bypass -File .\Install.ps1` 也行。

- 插件会装到 `%USERPROFILE%\.gemini\config\plugins\ascii-shark`，配置文件在 `%USERPROFILE%\.gemini\config\ascii-shark.json`（覆盖更新会保留你的配置，想恢复默认加 `-ResetConfig`）。
- 依赖 Antigravity 的 CDP 调试端口。如果你之前装过 Obsidian Prism，端口通常已经开了；没开的话，右键 Antigravity 快捷方式 → 属性 → 在“目标”末尾加上 `--remote-debugging-port=0`，完全退出重开一次就行。
- 打开设置：按 `Ctrl+Alt+Shift+S`，或者打开 **设置 → 外观** 拉到最下面点「自定义设置…」。按 `Ctrl+Alt+Shift+O` 随时暂停或恢复。
- 卸载：在 Antigravity 插件页关掉/卸载，或者运行 `pwsh -File .\Uninstall.ps1`（加 `-RemoveConfig` 会顺便删配置文件）。

### 2. DeepSeek Harness（`packages/dsh` / npm 包 `dsh-ascii-shark`）

- **插件市场（推荐）**：打开 DeepSeek Harness → **设置 → 插件 / 插件市场**，搜 **`dsh-ascii-shark`** 安装并启用，按 `Ctrl+R` 刷新窗口。
- **Web 版**：
  ```bash
  dsh plugin --profile web add dsh-ascii-shark
  ```
- **本地目录安装（离线或改源码用）**：把 `packages\dsh` 放到固定位置，运行一次 `pwsh -File .\Install.ps1` 做自检，然后在 DSH **设置 → 插件 → 从本地目录安装** 里选中这个文件夹并启用。
- 卸载：在 DSH「设置 → 插件」里停用并移除即可（想查残留可以跑 `pwsh -File .\Uninstall.ps1 -Verify`）。

### 3. Claude Desktop（`packages/claude`）

```powershell
cd packages\claude
pwsh -File .\Install.ps1
```

> 国内网络可加 `-ChinaMirror`（使用 `npmmirror` 安装 npm 依赖与 Electron 二进制）；不想注册登录自启可加 `-NoAutoStart`。没有 PowerShell 7 时用 `powershell -ExecutionPolicy Bypass -File .\Install.ps1`。

- 不修改 Claude Desktop 的 `app.asar`（兼容 Electron ASAR 完整性校验与自动更新），也不需要开启 `--remote-debugging-port`；自动绑定 Claude Desktop 主窗口（含内置 Claude Code 任务界面）并排除无头 CLI 进程。
- 打开设置：直接点 Claude 窗口右下角半透明鲨鱼小按钮（可在设置里改左下角或隐藏；右键一键暂停/恢复），或按 `Ctrl+Alt+Shift+S` / 点击系统托盘图标；按 `Ctrl+Alt+Shift+O` 随时暂停或恢复。
- 卸载：运行 `pwsh -File .\Uninstall.ps1`（或双击 `移除自动启动并退出.cmd`），再删目录。

### 4. Codex 桌面端（`packages/codex`）

```powershell
cd packages\codex
pwsh -File .\Install.ps1
```

- 会跑 `npm ci` 装依赖、构建脚本，并注册当前用户的 `CodexAsciiOcean` 开机自启任务（不需要管理员权限）。
- 提醒：这个版本现在没有设置界面，只能用 `Ctrl+Alt+Shift+O` 暂停/继续，或者手动编辑 `data/settings.json`。
- 卸载：运行 `pwsh -File .\Uninstall.ps1`（或双击 `移除自动启动并退出.cmd`），再删目录。

---

## 让 AI 帮你装

懒得手动敲命令的话，可以把仓库地址 `https://github.com/CryingCamel/Ascii-Shark`（或者下载好的压缩包路径）直接发给正在用的 AI，附上下面这段话：

```text
帮我装一下 ASCII Shark（https://github.com/CryingCamel/Ascii-Shark ，如果我给了本地文件夹或压缩包就直接用本地的）。

按你现在所在的客户端选对应的包：
1. Antigravity：用 packages/antigravity 跑 Install.ps1，顺便帮我确认 Node.js 22+ 和 DevToolsActivePort 端口状态；
2. DeepSeek Harness：桌面端直接教我在插件市场搜 dsh-ascii-shark（走本地目录就先帮我跑 packages/dsh 的 Install.ps1），Web 版直接执行 `dsh plugin --profile web add dsh-ascii-shark`；
3. Claude Desktop：用 packages/claude 跑 Install.ps1（国内网络加 -ChinaMirror），按 Ctrl+Alt+Shift+S 可打开图形设置面板；
4. Codex 桌面端：用 packages/codex 跑 Install.ps1（已知目前没有设置界面）。

装完帮我复查一下状态，还有需要我手动点的步骤直接列出来就行。
```

---

## 目录结构

```text
Ascii-Shark/
├── README.md                  # 简体中文
├── README.en.md               # English
├── README.ja.md               # 日本語
├── README.fr.md               # Français
├── LICENSE                    # GNU GPL v3.0
├── NOTICE                     # 上游署名与修改记录
├── THIRD_PARTY_NOTICES.md     # 第三方 MIT 许可原文
├── assets/
│   ├── logo.svg
│   └── screenshots/
└── packages/
    ├── core/                  # 四端共享海洋、鲨鱼、水波与配置核心
    ├── antigravity/           # Antigravity Sidecar 插件
    ├── dsh/                   # DeepSeek Harness 插件 (dsh-ascii-shark)
    ├── claude/                # Claude Desktop 透明浮窗完整版（含设置面板与托盘）
    └── codex/                 # Codex 透明浮窗版（早期版本）
```

---

## 协议与上游致谢

虽然鲨鱼和海洋的核心算法来自 MIT 协议的 `stackedlol/ascii-sharks`，但三个客户端都用到了 **Obsidian Prism 1.0.7** 的点击水波模块（`ripple-core.js`，协议为 **GPL-3.0-only + Section 7**）。按 GPL 要求，整个仓库和三端包都统一以 **GPL-3.0-only** 开源，并附带完整源码。具体声明见 [`LICENSE`](./LICENSE)、[`NOTICE`](./NOTICE) 和 [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md)。

- **[stackedlol/ascii-sharks](https://github.com/stackedlol/ascii-sharks)**（MIT，Copyright © 2026 drewdi，commit `a0074c16`）：8 种 ASCII 鲨鱼造型、鱼群模拟与字符光栅化基础。
- **[RMvdesi/obsidian-prism](https://github.com/RMvdesi/obsidian-prism)**（`GPL-3.0-only` + Section 7，v1.0.7，Copyright © 2026 RMvdesi）：点击字符波纹核心 `ripple-core.js`（以及它原本致谢的 `0DNANCY/agy-claude-style` 等 MIT 上游组件）。

有 bug、多屏适配经验，或者想给 Codex 版补设置界面的话，欢迎直接提 [Issue](https://github.com/CryingCamel/Ascii-Shark/issues) 或 [PR](https://github.com/CryingCamel/Ascii-Shark/pulls)。
