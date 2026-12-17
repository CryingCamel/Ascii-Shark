# Claude Desktop ASCII Shark

[**简体中文**](./README.md) · [**English**](./README.en.md)

专为 Windows 版 **Claude Desktop**（含内置 Claude Code 任务界面）打造的整窗 ASCII 海洋与鲨鱼群插件。

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../../assets/screenshots/claude-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="../../assets/screenshots/claude-light.png" />
    <img src="../../assets/screenshots/claude-light.png" width="100%" alt="Claude Desktop ASCII Shark 效果预览" />
  </picture>
</p>

> 说明：独立社区衍生项目（`GPL-3.0-only`），与 Anthropic 以及上游作者无任何官方关联。预览图由离线合成页面直接渲染，不包含真实对话内容。

## 特性

- **零侵入、免 CDP**：基于透明点击穿透 Electron 浮窗 + Win32 窗口绑定（`koffi`），不修改 `app.asar`（不受 Electron ASAR 完整性校验或客户端自动更新影响），无需开启 `--remote-debugging-port`。
- **精准识别与按需启停**：自动贴合 `AnthropicClaude\app-*\claude.exe` 等桌面端主窗口（自动排除无头 `claude-code` CLI 子进程），跟随移动、缩放、最小化与 DWM 深浅主题；Claude Desktop 退出约 5 秒后浮窗与托盘图标自动退出释放内存，下次重新打开 Claude 时 2 秒内自动重新挂上。
- **局内直接改设置**：在 Claude Desktop 窗口右下角自动贴合一颗半透明鲨鱼小按钮（悬停亮起、不挡正文、右键一键暂停/继续，可在设置里切到左下角或隐藏）；点击即可在 Claude 局内正中弹出无边框圆角设置面板，实时调节 0–8 条鲨鱼（8 种自由增删）、体型（50–160%）、配色、鱼群密度、不透明度、墨色取色器、速度、字符大小、主题覆盖与左键点击水波。
- **开箱即用的 3 套预设**：
  - **暖琥珀水墨（默认）**：24% 不透明度、5 条全暖琥珀鲨鱼（长尾鲨 / 经典鲨 / 锤头鲨 / 斑马鲨 / 尖吻鲭鲨）、55% 鱼群密度、75% 舒缓速度、默认关闭点击水波；
  - **暖陶土手绘**：24% 不透明度、Claude 暖陶土墨色（`#d97757`）、4 条暖色鲨鱼编队；
  - **经典原色**：上游默认 5 条原色水墨鲨鱼 + 100% 鱼群 + 点击水波。

<p align="center">
  <img src="../../assets/screenshots/claude-settings-light.png" width="440" alt="Claude Desktop ASCII Shark 图形设置面板" />
</p>

## 安装与启动

需要 Windows 10/11 x64 与 Node.js 22.12+：

```powershell
pwsh -File .\Install.ps1
```

可选参数：
- `-ChinaMirror`：使用国内镜像源（`npmmirror`）下载 npm 依赖与 Electron 二进制；
- `-NoAutoStart`：仅安装并立即启动，不注册 Windows 登录自启任务；
- `-SkipStart`：仅安装依赖、构建并运行单元测试。

> 未安装 PowerShell 7 时，可使用 `powershell -ExecutionPolicy Bypass -File .\Install.ps1`。

## 日常操作

- **打开图形设置面板**：直接点 Claude 窗口右下角鲨鱼小按钮、按 `Ctrl+Alt+Shift+S`、左键点托盘图标，或双击 `自定义设置.cmd`
- **暂停 / 恢复动画**：右键点局内鲨鱼按钮、按 `Ctrl+Alt+Shift+O`、托盘右键菜单，或双击 `暂停或继续.cmd`
- **手动启动 / 退出**：双击 `启动鲨鱼.cmd` 或 `退出鲨鱼.cmd`（退出不影响 Claude Desktop）
- **查看运行状态**：`pwsh -File .\scripts\control.ps1 -Action Status`
- **卸载并取消自启**：运行 `pwsh -File .\Uninstall.ps1` 或双击 `移除自动启动并退出.cmd`

## 开发与校验

```powershell
npm run build   # 构建 dist/ocean.js 与 dist/settings-window.js
npm run check   # 语法检查
npm test        # 运行单元测试
```

## 许可与致谢

基于 **GPL-3.0-only** 开源。改编自 [CryingCamel/Ascii-Shark](https://github.com/CryingCamel/Ascii-Shark)；海洋与鲨鱼引擎来自 [stackedlol/ascii-sharks](https://github.com/stackedlol/ascii-sharks)（MIT，Copyright © 2026 drewdi）；点击水波引擎来自 [RMvdesi/obsidian-prism](https://github.com/RMvdesi/obsidian-prism) 1.0.7（GPL-3.0-only + Section 7，Copyright © 2026 RMvdesi）。完整声明见 [`LICENSE`](./LICENSE)、[`NOTICE`](./NOTICE) 和 [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md)。
