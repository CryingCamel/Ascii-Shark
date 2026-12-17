<div align="center">

<img src="assets/logo.svg" width="88" height="88" alt="ASCII Shark Logo" />

# ASCII Shark

An ASCII ocean with swimming sharks and click ripples for Antigravity, DeepSeek Harness, Claude Desktop, and Codex.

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
  <img src="assets/screenshots/hero-dark.png" width="100%" alt="ASCII Shark Preview" />
</picture>

<sub>Rendered offline from the stage code in this repo — no real chat content.</sub>

</div>

> Note: Independent community project under `GPL-3.0-only`. Not affiliated with Anthropic, Google, OpenAI, DeepSeek, or the upstream authors of `ascii-sharks` and `Obsidian Prism`.

---

## Overview

This brings the ASCII ocean from [stackedlol/ascii-sharks](https://github.com/stackedlol/ascii-sharks) into four desktop AI clients, paired with optional pointer-click character ripples from [Obsidian Prism](https://github.com/RMvdesi/obsidian-prism). The canvas sits across the window with `pointer-events: none` so clicks and text selection pass right through, and ink contrast switches automatically with your client's light/dark theme.

Four client packages live in this repository:

- **Google Antigravity** ([`packages/antigravity`](./packages/antigravity)): full version with a live settings panel, loaded via Sidecar + CDP without touching ASAR files.
- **DeepSeek Harness (DSH)** ([`packages/dsh`](./packages/dsh)): full version with a native page under Settings → ASCII ocean.
- **Claude Desktop** ([`packages/claude`](./packages/claude)): **full version** (including Claude Desktop's built-in Claude Code workspace), implemented as a zero-ASAR transparent Electron overlay bound via Win32 APIs (`koffi`) — no CDP port required — with a live graphical settings window, system tray controls, and Claude-tuned warm-amber presets.
- **Codex Desktop** ([`packages/codex`](./packages/codex)): **early preview, incomplete** (details below).

### About the Codex version

The Codex package works as a basic overlay right now: 5 default sharks, DWM light/dark sync, click ripples, and `Ctrl+Alt+Shift+O` to pause or resume. However, **it does not have a settings UI or per-shark editor yet** — changing opacity, speed, or ripples requires editing `data/settings.json` manually or passing CLI flags. It has also only been tested on a single Windows monitor. If you want full customization, use the Antigravity, DSH, or Claude Desktop edition instead.

---

## Comparison

| | Google Antigravity (`packages/antigravity`) | DeepSeek Harness (`packages/dsh`) | Claude Desktop (`packages/claude`) | Codex Desktop (`packages/codex`) |
| :--- | :--- | :--- | :--- | :--- |
| Status | Complete | Complete | Complete | Early preview (no settings UI) |
| How it runs | Sidecar daemon + CDP injection | Native Cordis plugin (`client.js`) | Transparent Electron window + Win32 binding | Transparent Electron window + Win32 binding |
| Shark roster | Up to 8 sharks across 8 species; per-shark size & tone | Same | Same (defaults to 5 warm-amber sharks) | Fixed 5-shark default |
| Look & ripples | Fish density, opacity, ink presets/picker, speed, glyph scale, click ripples | Same | Same (plus 3 quick presets, theme override & in-window button position) | Manual `data/settings.json` or CLI flags only |
| Settings entry | `Ctrl+Alt+Shift+S` modal or Settings → Appearance card | Settings → ASCII ocean | In-window shark button / `Ctrl+Alt+Shift+S` / system tray icon | None (`Ctrl+Alt+Shift+O` pauses/resumes) |
| Config file | `~/.gemini/config/ascii-shark.json` (synced across windows) | `localStorage` (`dsh-ascii-shark.settings.v1`) | `packages/claude/data/settings.json` | `packages/codex/data/settings.json` |
| Requirements | Windows (macOS/Linux compatible), Node.js 22.12+, zero runtime npm deps | DSH Desktop or Web | Windows 10/11 x64, Node.js 22.12+ | Windows 10/11 x64, Node.js 22.12+ |

---

## Claude Desktop Preview

Calibrated light-mode pigments keep colored shark tones (amber, coral, teal, indigo, violet) vivid against Claude Desktop's warm-white (`#FCFCFB`) canvas instead of washing out to gray, paired with a standalone live settings window:

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/claude-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="assets/screenshots/claude-light.png" />
    <img src="assets/screenshots/claude-light.png" width="100%" alt="Claude Desktop ASCII Shark Preview" />
  </picture>
</p>

<p align="center">
  <img src="assets/screenshots/claude-settings-light.png" width="460" alt="Claude Desktop ASCII Shark Settings Window" />
</p>

---

## Customization (Antigravity, DSH & Claude Desktop)

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/settings-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="assets/screenshots/settings-light.png" />
    <img src="assets/screenshots/settings-dark.png" width="100%" alt="ASCII Shark Settings Panel" />
  </picture>
</p>

Changes apply immediately without reloading:

- **Sharks**: Starts with 5 sharks (Hammerhead 100%, Classic 86%, Classic 77%, Nurse 84%, Mako 70%). Add or remove up to 8 sharks from 8 species (Classic, Hammerhead, Great Hammerhead, Tiger, Zebra, Shortfin Mako, Thresher, Nurse). Expand any row to adjust its body size (50–160%) and skin tone (Original, Teal, Indigo, Violet, Amber, Coral) independently.
- **Fish & look**: Fish density 0–200%; opacity 0–100% (default 24%); ink tint (follow theme, 5 swatches, or color picker); simulation speed 40–200%; glyph scale 75–140% (changes drawing cells without changing shark lengths or schooling physics).
- **Click ripples**: On by default at 40% intensity with reading-area attenuation, and can be switched off independently. In Antigravity, if Obsidian Prism's own ripple is also active, the panel shows a short note so you don't end up stacking two ripple layers by accident.
- **Idle behavior**: Pauses when the window is hidden and stops motion when `prefers-reduced-motion` is enabled.

### All 8 Shark Species

Rendered directly by the built-in ASCII engine (default skin tones) so you can see each species before picking your roster:

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/species-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="assets/screenshots/species-light.png" />
    <img src="assets/screenshots/species-dark.png" width="100%" alt="All 8 ASCII Shark Species" />
  </picture>
</p>

- `classic` and `mako` share a sleek requiem outline, with `mako` slightly sharper-nosed and brighter blue;
- `hammerhead` and `greathammer` have T-shaped heads (`greathammer` is wider);
- `tiger` carries dark vertical bands, `zebra` is slender with a warm sandy tone, `nurse` has broad rounded fins, and `thresher` sports a long whip tail.

---

## Install & Uninstall

Grab a zip from [GitHub Releases](https://github.com/CryingCamel/Ascii-Shark/releases) or clone the repo.

### 1. Google Antigravity (`packages/antigravity`)

```powershell
cd packages\antigravity
pwsh -File .\Install.ps1
```

Without PowerShell 7, use `powershell -ExecutionPolicy Bypass -File .\Install.ps1`.

- Copies the plugin to `%USERPROFILE%\.gemini\config\plugins\ascii-shark` and saves settings to `%USERPROFILE%\.gemini\config\ascii-shark.json` (updates keep your config unless you pass `-ResetConfig`).
- Needs Antigravity's CDP debugging port. If you already run Obsidian Prism it is usually enabled; otherwise append `--remote-debugging-port=0` to your Antigravity shortcut target and restart once.
- Open settings with `Ctrl+Alt+Shift+S` or via **Settings → Appearance**. Pause/resume anytime with `Ctrl+Alt+Shift+O`.
- Uninstall from Antigravity's plugin page or run `pwsh -File .\Uninstall.ps1` (add `-RemoveConfig` to also delete your config file).

### 2. DeepSeek Harness (`packages/dsh` / npm `dsh-ascii-shark`)

- **Marketplace (recommended)**: Open DSH → **Settings → Plugins / Marketplace**, search `dsh-ascii-shark`, install, enable, and reload (`Ctrl+R`).
- **Web**: `dsh plugin --profile web add dsh-ascii-shark`
- **Local folder**: Keep `packages\dsh` in a stable path, run `pwsh -File .\Install.ps1` to verify, then pick that folder under **Settings → Plugins → Install from Local Folder**.
- Uninstall from DSH's Plugins list (`pwsh -File .\Uninstall.ps1 -Verify` checks for leftovers).

### 3. Claude Desktop (`packages/claude`)

```powershell
cd packages\claude
pwsh -File .\Install.ps1
```

> Pass `-ChinaMirror` to fetch npm packages and Electron via `npmmirror`, or `-NoAutoStart` to run without registering a Windows logon task. Without PowerShell 7, run `powershell -ExecutionPolicy Bypass -File .\Install.ps1`.

- Never modifies `app.asar` (stays compatible with Electron ASAR integrity validation and auto-updates) and does not require `--remote-debugging-port`. Automatically tracks the Claude Desktop main window (including the built-in Claude Code tab) while ignoring headless `claude-code` CLI child processes.
- Open live settings directly from the subtle shark button in Claude Desktop's bottom-right corner (movable to bottom-left or hideable in settings; right-click to pause/resume), or via `Ctrl+Alt+Shift+S` / system tray icon; pause/resume anytime with `Ctrl+Alt+Shift+O`.
- Uninstall with `pwsh -File .\Uninstall.ps1` (or `移除自动启动并退出.cmd`).

### 4. Codex Desktop (`packages/codex`)

```powershell
cd packages\codex
pwsh -File .\Install.ps1
```

- Runs `npm ci`, builds the renderer bundle, and registers the current-user `CodexAsciiOcean` logon task.
- Reminder: no settings UI yet — use `Ctrl+Alt+Shift+O` to pause/resume or edit `data/settings.json`.
- Uninstall with `pwsh -File .\Uninstall.ps1` (or `移除自动启动并退出.cmd`).

---

## License & Credits

Although the shark and fish engine comes from MIT-licensed `stackedlol/ascii-sharks`, all four packages bundle the click-ripple core (`ripple-core.js`) from **Obsidian Prism 1.0.7**, which is **GPL-3.0-only (with Section 7 terms)**. Because of that, the entire repo and all packages are released under **GPL-3.0-only** with full source included. See [`LICENSE`](./LICENSE), [`NOTICE`](./NOTICE), and [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md).

- **[stackedlol/ascii-sharks](https://github.com/stackedlol/ascii-sharks)** (MIT, Copyright © 2026 drewdi, commit `a0074c16`) — shark species, fish schooling, and ASCII renderer.
- **[RMvdesi/obsidian-prism](https://github.com/RMvdesi/obsidian-prism)** (`GPL-3.0-only` + Section 7, v1.0.7, Copyright © 2026 RMvdesi) — `ripple-core.js` click-ripple engine and its credited MIT upstreams (`0DNANCY/agy-claude-style`, etc.).

Issues and PRs are welcome — especially for adding a settings UI or multi-monitor DPI testing to `packages/codex`.
