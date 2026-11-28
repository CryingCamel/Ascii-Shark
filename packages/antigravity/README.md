# Antigravity ASCII Shark

Google Antigravity 原生 Sidecar 整窗 ASCII 海洋插件：可逐条自定义种类的鲨鱼群、鱼群、尾流，以及可选的 Obsidian Prism 点击水波。效果层完全透传鼠标与键盘事件，实时跟随客户端亮/暗主题。

## 安装

```powershell
pwsh -File .\Install.ps1
```

> 若未安装 PowerShell 7，可使用 `powershell -ExecutionPolicy Bypass -File .\Install.ps1`。

- 运行时零外部 npm 依赖，仅需 Node.js 22.12+（使用内置 `fetch` 与 `WebSocket`）。
- 插件部署至 `%USERPROFILE%\.gemini\config\plugins\ascii-shark`，个人配置保存在 `%USERPROFILE%\.gemini\config\ascii-shark.json`（多窗口实时同步；重复运行 `Install.ps1` 自动保留个人配置，传入 `-ResetConfig` 恢复默认）。
- 需要 Antigravity 开启 CDP 调试端口（已安装 Obsidian Prism 时通常已开启；否则在 Antigravity 快捷方式目标末尾追加 `--remote-debugging-port=0` 并重启一次客户端）。

## 自定义设置与快捷键

提供两种打开设置的方式，所有改动即时生效：

1. **快捷键**：在任意页面按 `Ctrl+Alt+Shift+S` 打开/关闭「ASCII 海洋」自定义面板；按 `Ctrl+Alt+Shift+O` 一键暂停或恢复海洋动画。
2. **原生设置页入口**：打开 Antigravity **设置 → 外观 (Appearance)**，底部会自动挂载「ASCII 海洋」卡片，可直接切换总开关或点击「自定义设置…」展开完整面板。

完整可调项（与 DSH 版对齐）：

- **海洋生物**：总开关；鱼群密度 `0–200%`。
- **鲨鱼群（最多 8 条）**：默认 5 条（锤头鲨 100%、经典鲨 86%、经典鲨 77%、护士鲨 84%、尖吻鲭鲨 70%）；支持从 8 种鲨鱼中任意添加，逐条展开独立调节 **体型（50–160%）** 与 **配色（原色 / 青碧 / 靛蓝 / 紫 / 琥珀 / 珊瑚）** 或单独删除。
- **外观**：不透明度（默认 `24%`）、墨色（跟随主题 / 5 种预设 / 自定义取色器）、模拟速度（`40–200%`）、字符大小（`75–140%`）。
- **点击水波**：独立开关与水波强度（默认 `40%`）；如同时开启了 Obsidian Prism 内置点击水波，面板会显示共存提示，可按需关闭其中一层。

## 从源码重建

```powershell
npm install        # 仅安装 esbuild
npm run build      # 生成 runtime/ocean-runtime.js
npm run check      # 语法校验
```

## 卸载

在 Antigravity 插件管理页禁用或卸载，或在目录内运行：

```powershell
pwsh -File .\Uninstall.ps1
```

传入 `-RemoveConfig` 可一并删除 `%USERPROFILE%\.gemini\config\ascii-shark.json`。

## 许可与致谢

本插件基于 **GPL-3.0-only** 开源。核心海洋与鲨鱼引擎来自 [stackedlol/ascii-sharks](https://github.com/stackedlol/ascii-sharks)（MIT，Copyright (c) 2026 drewdi），点击水波引擎来自 [RMvdesi/obsidian-prism](https://github.com/RMvdesi/obsidian-prism) 1.0.7（GPL-3.0-only + Section 7，Copyright (C) 2026 RMvdesi）。完整版权、许可与修改声明见 `LICENSE`、`NOTICE` 和 `THIRD_PARTY_NOTICES.md`。
