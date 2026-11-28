# Codex 全界面 ASCII 鲨鱼（预览版 / Preview）

> **当前完成度说明**：Codex 桌面端版本目前处于**基础预览阶段**。它已实现贴合 Windows 版 Codex 窗口的 5 条默认鲨鱼（锤头鲨、经典鲨 ×2、护士鲨、尖吻鲭鲨）、鱼群尾流、DWM 深浅主题跟随以及左键点击水波，但**尚未提供图形化配置面板或逐条鲨鱼自定义入口**（例如无法在界面内增删鲨鱼种类、调整单条体型/配色或自由换墨色）。如需完整自定义体验，推荐使用仓库内的 **Antigravity** 或 **DeepSeek Harness** 版本。

## 安装与启动

需要 Windows 10/11 x64 与 Node.js 22.12+：

```powershell
pwsh -File .\Install.ps1
```

> 若未安装 PowerShell 7，可使用 `powershell -ExecutionPolicy Bypass -File .\Install.ps1`。

脚本会安装依赖（Electron + Koffi）、构建渲染产物并注册当前用户的 `CodexAsciiOcean` 登录任务（无需管理员权限）。

## 日常使用与手动配置

- **暂停 / 继续**：按 `Ctrl+Alt+Shift+O`，或双击 `暂停或继续.cmd`。
- **手动启动 / 退出**：双击 `启动鲨鱼.cmd` 或 `退出鲨鱼.cmd`（关闭鲨鱼不影响 Codex）。
- **手动修改基础参数**：编辑运行后生成的 `data/settings.json`（支持 `theme`、`strength`、`speed`、`paused`、`pointer`、`ripple`、`rippleStrength`），重启鲨鱼后生效；也可通过命令行传入 `--ripple=off`、`--ripple=on`、`--ripple-strength=0.5`、`--strength=0.24`、`--theme=dark`。
- **卸载**：运行 `pwsh -File .\Uninstall.ps1` 或双击 `移除自动启动并退出.cmd`，再删除本目录。

## 已知局限

- 暂无可视化设置界面与逐条鲨鱼管理（固定默认 5 条组合）。
- 仅在 Windows 单显示器环境实测，混合 DPI 多显示器尚未验证。
- 若未来商店版 Codex 修改了进程名或 DWM 窗口主题机制，可能需要同步调整 `app/native.cjs`。

## 维护检查

```powershell
npm run build   # 构建 dist/ocean.js
npm run check   # 检查主进程/原生绑定/守护脚本语法
npm test        # 运行单元测试
```

## 许可与致谢

基于 **GPL-3.0-only** 开源。海洋与鲨鱼引擎来自 [stackedlol/ascii-sharks](https://github.com/stackedlol/ascii-sharks)（MIT，Copyright (c) 2026 drewdi），点击水波引擎来自 [RMvdesi/obsidian-prism](https://github.com/RMvdesi/obsidian-prism) 1.0.7（GPL-3.0-only + Section 7，Copyright (C) 2026 RMvdesi）。完整声明见 `LICENSE`、`NOTICE` 和 `THIRD_PARTY_NOTICES.md`。
