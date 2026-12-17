# Third-Party Open Source Notices & Upstream Credits

> **Non-Affiliation & Trademark Disclaimer**
>
> **Ascii-Shark is an independent open-source community project and is not affiliated with or endorsed by Anthropic, Google LLC, OpenAI, or DeepSeek, nor officially affiliated with or endorsed by the upstream authors of `ascii-sharks` or `Obsidian Prism`.**
> Client names ("Claude", "Claude Desktop", "Antigravity", "Codex", "DeepSeek Harness") are referenced solely to describe compatibility.

---

## 0. Project License & Downstream Attribution Summary

**Ascii-Shark** (`https://github.com/CryingCamel/Ascii-Shark`, Copyright (C) 2026 CryingCamel) as a unified multi-client work is licensed under the **GNU General Public License v3.0 (`GPL-3.0-only`)**, because it integrates the click-ripple module (`ripple-core.js`) from **Obsidian Prism 1.0.7** (`GPL-3.0-only` with Section 7 terms).

Any derivative work or modified redistribution MUST remain open-source under **GPL-3.0-only**, provide complete corresponding source code, and preserve full attribution to **drewdi / stackedlol/ascii-sharks**, **RMvdesi / Obsidian Prism**, and all upstream notices below (see [`LICENSE`](./LICENSE) and [`NOTICE`](./NOTICE)).

---

## 1. Core Upstream: `stackedlol/ascii-sharks` (MIT License — GPL-3.0 Compatible)

- **Repository**: <https://github.com/stackedlol/ascii-sharks>
- **Baseline Commit**: `a0074c16a106f0abc665fe9712ca445f8f98ad8e`
- **Copyright**: `Copyright (c) 2026 drewdi`
- **Original License**: MIT License (compatible with `GPL-3.0-only`)
- **Scope in Ascii-Shark**: Core ASCII shark & bait fish school simulation (`world.ts`, `species.ts`, `math.ts`, `engine.ts`) and ASCII glyph rasterizer (`renderer.ts`), extended with configurable drawing-cell scale, per-shark species/size/tone hooks, dynamic shark roster & fish density setters, and row-clipped rasterization optimization.

```text
MIT License

Copyright (c) 2026 drewdi

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

---

## 2. Core Upstream: `RMvdesi/obsidian-prism` (`v1.0.7`, GPL-3.0-only + Section 7)

- **Repository**: <https://github.com/RMvdesi/obsidian-prism>
- **Baseline Version**: `1.0.7`
- **Copyright**: `Copyright (C) 2026 RMvdesi`
- **License**: GNU General Public License v3.0 (`GPL-3.0-only`) with Section 7 attribution & non-endorsement terms
- **Scope in Ascii-Shark**: Vendored `ripple-core.js` wave field and character-matrix glyph ripple renderer used for optional pointer-click ripples across Antigravity, DeepSeek Harness, Codex Desktop, and Claude Desktop.

### Upstream MIT Projects Absorbed & Credited by Obsidian Prism

The following MIT-licensed notices from Obsidian Prism's `THIRD_PARTY_NOTICES.md` are preserved in full:

#### 2.1 `0DNANCY/agy-claude-style`
- **Repository**: <https://github.com/0DNANCY/agy-claude-style>
- **Copyright**: `Copyright (c) 2026 0DNANCY`
- **License**: MIT License
- **Scope in Obsidian Prism**: Optical UI theme foundation, WebGL2 horizon glow & character matrix ripple field base.

#### 2.2 `ATtacK030130/antigrative-dashboard` (`v0.9.1`)
- **Repository**: <https://github.com/ATtacK030130/antigrative-dashboard>
- **Copyright**: `Copyright (c) 2026 AG Pulse contributors`
- **License**: MIT License

#### 2.3 `LLYSH-HANNARI/antigravity-Codex-Claude-effort-slider`
- **Repository**: <https://github.com/LLYSH-HANNARI/antigravity-Codex-Claude-effort-slider>
- **Copyright**: `Copyright (c) 2026 月上寒 (LLYSH-HANNARI)`
- **License**: MIT License

#### 2.4 `yiheng8023/antigravity-chinese` (`v3.3.19`)
- **Repository**: <https://github.com/yiheng8023/antigravity-chinese>
- **Copyright**: `Copyright (c) 2026 Antigravity Chinese Localization Contributors`
- **License**: MIT License

```text
MIT License

Copyright (c) 2026 0DNANCY (agy-claude-style)
Copyright (c) 2026 AG Pulse contributors (antigrative-dashboard)
Copyright (c) 2026 月上寒 / LLYSH-HANNARI (antigravity-Codex-Claude-effort-slider)
Copyright (c) 2026 Antigravity Chinese Localization Contributors (yiheng8023/antigravity-chinese)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
