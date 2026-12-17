# Claude Desktop ASCII Shark

[**简体中文**](./README.md) · [**English**](./README.en.md)

A full-window ASCII ocean and customizable shark school overlay tailored for **Claude Desktop** on Windows (including the built-in Claude Code workspace).

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../../assets/screenshots/claude-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="../../assets/screenshots/claude-light.png" />
    <img src="../../assets/screenshots/claude-light.png" width="100%" alt="Claude Desktop ASCII Shark Preview" />
  </picture>
</p>

> Note: Independent community derivative licensed under `GPL-3.0-only`. Not affiliated with Anthropic or the upstream authors. Previews are rendered from an offline synthetic page with no real chat content.

## Highlights

- **Zero-ASAR & No CDP Required**: Runs as a click-through transparent Electron overlay bound to the Claude Desktop window via Win32 APIs (`koffi`). Never modifies `app.asar` (safe across Electron ASAR integrity validation and auto-updates) and never exposes `--remote-debugging-port`.
- **Smart Target Tracking & On-Demand Lifecycle**: Automatically attaches to `AnthropicClaude\app-*\claude.exe` main windows while ignoring headless `claude-code` CLI child processes, syncing position, resize, minimize, Z-order, and DWM light/dark theme. When Claude Desktop exits, the overlay and tray icon cleanly shut down after ~5 seconds and re-attach automatically within ~2 seconds when Claude reopens.
- **In-Window Quick Controls**: Attaches a subtle, low-opacity floating shark button inside Claude Desktop's bottom-right corner (brightens on hover, right-click to pause/resume, movable to bottom-left or hideable in settings). Clicking it opens a frameless rounded settings modal centered right over Claude Desktop with live preview across 0–8 sharks (8 species), individual size (50–160%) & tone, fish density, opacity, ink picker, speed, glyph scale, theme mode, and optional click ripples.
- **3 Ready-to-Use Presets**:
  - **Warm Amber Ink (default)**: 24% opacity, 5 warm-amber sharks (Thresher, Classic, Hammerhead, Zebra, Mako), 55% fish density, 75% relaxed speed, ripples off by default;
  - **Warm Terracotta**: 24% opacity, `#d97757` terracotta ink tint, 4 warm-toned sharks;
  - **Classic Original**: upstream default 5 neutral-ink sharks with 100% fish density and click ripples enabled.

<p align="center">
  <img src="../../assets/screenshots/claude-settings-light.png" width="440" alt="Claude Desktop ASCII Shark Settings Window" />
</p>

## Install & Run

Requires Windows 10/11 x64 and Node.js 22.12+:

```powershell
pwsh -File .\Install.ps1
```

Optional flags:
- `-ChinaMirror`: fetch npm dependencies and Electron binaries via `npmmirror`;
- `-NoAutoStart`: install and start immediately without registering a Windows logon task;
- `-SkipStart`: install, build, and test only.

> Without PowerShell 7, run `powershell -ExecutionPolicy Bypass -File .\Install.ps1`.

## Controls

- **Open Settings**: Click the in-window shark button in Claude Desktop's bottom-right corner, press `Ctrl+Alt+Shift+S`, click the tray icon, or run `自定义设置.cmd`
- **Pause / Resume**: Right-click the in-window shark button, press `Ctrl+Alt+Shift+O`, use the tray menu, or run `暂停或继续.cmd`
- **Start / Stop Manually**: `启动鲨鱼.cmd` or `退出鲨鱼.cmd` (stopping does not affect Claude Desktop)
- **Check Status**: `pwsh -File .\scripts\control.ps1 -Action Status`
- **Uninstall & Remove Autostart**: `pwsh -File .\Uninstall.ps1` or `移除自动启动并退出.cmd`

## Development Checks

```powershell
npm run build   # Bundle dist/ocean.js and dist/settings-window.js
npm run check   # Syntax check all main/preload/native scripts
npm test        # Run unit tests
```

## License & Credits

Licensed under **GPL-3.0-only**. Adapted from [CryingCamel/Ascii-Shark](https://github.com/CryingCamel/Ascii-Shark); ocean & shark engine from [stackedlol/ascii-sharks](https://github.com/stackedlol/ascii-sharks) (MIT, Copyright © 2026 drewdi); click-ripple engine from [RMvdesi/obsidian-prism](https://github.com/RMvdesi/obsidian-prism) 1.0.7 (GPL-3.0-only + Section 7, Copyright © 2026 RMvdesi). Full notices in [`LICENSE`](./LICENSE), [`NOTICE`](./NOTICE), and [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md).
