# Modifications

Date: 2026-11-27.

This package is a derivative of **Codex-Ascii-Shark** (see `packages/codex` in this repository) for DeepSeek Harness. The
following files were changed or added. The shark shapes, species table and the
Obsidian Prism ripple core are copied without algorithm changes; the adaptation
is limited to the host boundary, the per-shark appearance hook and the
world-control methods listed under "Changes to vendored sources".

## Added for DSH

- `src/client.tsx` — Cordis client module: registers `shell.overlay` and
  `settings.section`, forwards `theme/change`.
- `src/mount.tsx` — click-through React stage with the two canvases.
- `src/scene.ts` — shared 60 fps clock, capture-phase press observation,
  visibility/ResizeObserver handling, DSH calm-zone mapping, press-rate bound
  (24 per second) and read-back/perf surface.
- `src/settings.ts`, `src/settings-page.tsx` — persisted appearance settings:
  one entry per shark (species, body size, skin tone) plus ocean opacity, ink
  tint, speed, glyph scale, school density and the ripple switch/strength.
- `src/host.ts` — theme bridge.
- `src/ocean.ts`, `src/ripple.ts` — adaptation of the reference host files:
  Codex window/state/status/metrics plumbing removed; sizing now comes from the
  DSH frame; press coordinates are logical overlay pixels; calm zones follow the
  live sidebar, main column, right rail, top strip and composer. `ocean.ts` adds
  the roster/grain plumbing and an ink-tint uniform on top of the reference
  shader.
- `tools/build.mjs`, `package.json`, `cordis.patch.yml`, `index.js`, `icon.svg`,
  `locale/`, `README.md`, `MODIFICATIONS.md`, `ATTRIBUTION.md`.

## Changes to vendored sources

- `src/vendor/ascii-sharks/src/world.ts` — `seed()` split into `seedSharks()`
  and `spawnSchools(total, fromEdge)`; added `setSharks(specs)`,
  `setSharkScale(scale)` and `setFishDensity(density)` with the helpers
  `targetFish()` and `applyFishTarget()` so the settings panel can change the
  shark roster, body scale and school size without rebuilding the whole world.
  `SharkSpec` gained an optional `tone` index and `Shark` carries it through to
  the renderer. The original seeding, steering and schooling algorithms are
  unchanged. `setSharkScale` is now unused by the panel (each shark has its own
  size) and is kept as an API.
- `src/vendor/ascii-sharks/src/renderer.ts` — added `TONE_TINTS` (six colour
  multipliers applied per shark on top of the existing species tint) and a
  `sharkTone` mask filled in `rasterizeSharks()`; `drawSharks()` multiplies the
  species tint by the entry's tone. `cellSize` became mutable and
  `setCellSize()` was added for the glyph-scale setting. `rasterizeSharks()`
  also computes a per-segment reach from the shape envelope (torso half-width,
  pectoral tips, caudal blade, cephalofoil) and clips each scan row to the
  segments that can reach it, and it skips the four subsamples for cells whose
  centre lies more than one cell radius inside the torso. Both cuts remove only
  provably empty or provably solid cells, so the glyphs match the exhaustive
  sweep while the pass costs about a third as much. Shark shapes, ramps,
  shading and species data are unchanged.

## Copied unchanged

- `src/vendor/ascii-sharks/src/engine.ts`, `species.ts`, `math.ts`, `index.ts`
  and the vendored `LICENSE`, `README.md`, `upstream.json`.
- `src/vendor/obsidian-prism/ripple-core.js`, `README.md`, `upstream.json`.
- Root `LICENSE`, `NOTICE`, `THIRD_PARTY_NOTICES.md` from the reference.

## Build-only shim

- `src/vendor/obsidian-prism/package.json` sets `"type": "commonjs"` so the
  unchanged UMD `ripple-core.js` is not parsed as an ES module by esbuild. It
  changes module classification only, not behaviour.

## Obsidian Prism notice

Modified from Obsidian Prism (https://github.com/RMvdesi/obsidian-prism),
Copyright (C) 2026 RMvdesi, licensed GPL-3.0-only with Section 7 terms.
Changes: host adaptation in `src/ripple.ts`, DSH calm-zone mapping, and the
plugin build/packaging on 2026-11-27. The wave field, glyph field, spectrum,
time handling and colour constants in `src/vendor/obsidian-prism/ripple-core.js`
are unchanged.

This derivative is not an official Obsidian Prism release and is not endorsed
by RMvdesi.

- src/ocean.ts：纹理首次用 `texImage2D` 分配，之后每帧改用 `texSubImage2D` 就地更新，避免驱动逐帧重新分配纹理。

## Performance & visual updates (2026-11-30)

- `src/ocean.ts` & `src/vendor/ascii-sharks/src/renderer.ts` — replaced per-frame
  2D-to-WebGL `texSubImage2D` full-window texture uploads with direct transparent
  2D canvas rendering (`inkToRgba` light/dark/tint parity, batched
  `destination-out` interior glyphs, and CSS `opacity` strength), removed the
  static background cell grid, and added frame-stamped shark cell lists,
  row-sparse wake diffusion, and color LUT caches.
- `src/scene.ts` — switched steady-state ocean cadence to 30 fps with
  timer-aligned rAF (retaining 1/60s fixed physics steps and 60 fps during
  active ripples), capped ripple DPR at 1.5x, and added 1.5s blur auto-pause
  with instant focus/pointer resume.

## Visibility behaviour update (2026-12-01)

- `src/scene.ts` — removed the 1.5s blur auto-pause added on 2026-11-30. The
  ocean now keeps animating while the DSH window is visible, including when it
  is unfocused, and pauses only on `visibilitychange` to hidden (minimized or
  occluded windows).

## Core consolidation, speed & bug-fix overhaul (2026-12-06)

- Consolidated duplicated `src/vendor/`, `src/ocean.ts`, `src/ripple.ts`, and
  settings normalization into the shared `packages/core/` layer (staged into
  `core/` automatically during `npm pack` via `tools/stage-core.mjs` for full
  GPL-3.0 corresponding-source compliance).
- Trimmed the unused Brand Horizon Glow subsystem from
  `core/obsidian-prism/ripple-core.js`; wave field, glyph field, spectrum, and
  WebGL2/2D renderers remain unchanged.
- Upgraded `core/ascii-sharks/{world,renderer}.ts` with species `halfWidth`
  LUT, precomputed spine segment tables, row/margin early-reject, sparse wake
  column spans, pre-baked 1:1 integer-pixel glyph sprite atlas, zero-allocation
  integer-slot bucketing, spatial-hash feeding/prey search, and dead-fish array
  compaction.
- Added 8-second idle WebGL2 teardown to `core/ripple.ts`, eliminated startup
  double-resize when saved `grain !== 1`, guarded negative `dt`, and replaced
  per-frame `PerfMeter` array churn with fixed `Float64Array` ring buffers.
