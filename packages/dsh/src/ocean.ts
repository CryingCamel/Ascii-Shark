/**
 * 2026-11-27: adapted from the Codex-Ascii-Shark reference (src/ocean.ts and
 * vendor/ascii-sharks) for the DeepSeek Harness full-window overlay.
 * 2026-11-30: switched from per-frame 2D->WebGL texSubImage2D compositing to
 * direct transparent 2D canvas rendering with exact light/dark/tint palette
 * parity and 0-FPS CSS cell grid.
 */
import { AsciiRenderer } from './vendor/ascii-sharks/src/renderer';
import { World, type SharkSpec } from './vendor/ascii-sharks/src/world';
import { DEFAULT_SETTINGS, GRAIN_MAX, GRAIN_MIN, SHARK_TONES, type SharkEntry } from './settings';

export type Theme = 'light' | 'dark';
export type Cell = { width: number; height: number };

export const OCEAN_FONT = '"Cascadia Mono", "Consolas", monospace';
export const DRAWING_CELL: Readonly<Cell> = Object.freeze({ width: 11, height: 16 });
export const OCEAN_SPEED = 1;

/** One editable shark → one simulation spec. */
function toSpec(entry: SharkEntry): SharkSpec {
  return {
    kind: entry.kind,
    size: entry.size,
    tone: Math.max(0, SHARK_TONES.indexOf(entry.tone)),
  };
}

function rosterKey(entries: readonly SharkEntry[]) {
  return entries.map((entry) => `${entry.id}:${entry.kind}:${entry.size}:${entry.tone}`).join('|');
}

/** #rrggbb → a unit tint that keeps the ink bright: the peak channel stays at 1. */
function parseInk(hex: string | null): [number, number, number] {
  const match = hex ? /^#([0-9a-f]{6})$/i.exec(hex) : null;
  if (!match) return [1, 1, 1];
  const value = Number.parseInt(match[1], 16);
  const rgb = [(value >> 16) & 255, (value >> 8) & 255, value & 255];
  const peak = Math.max(1, ...rgb);
  return rgb.map((channel) => Math.min(1, Math.max(0.4, channel / peak))) as [number, number, number];
}

export class OceanLayer {
  readonly world: World;
  readonly renderer: AsciiRenderer;
  readonly source: HTMLCanvasElement;
  simulationCell: Cell = { width: 0, height: 0 };
  rendered = 0;
  lost = false;

  private theme: Theme = 'light';
  private strength = 0.24;
  private tint: [number, number, number] = [1, 1, 1];
  private grain = 1;
  private dpr = 1;
  private rosterKey = rosterKey(DEFAULT_SETTINGS.sharks);
  private disposed = false;

  constructor(readonly canvas: HTMLCanvasElement) {
    this.source = canvas;
    this.renderer = new AsciiRenderer(canvas, { ...DRAWING_CELL });
    this.renderer.setFontFamily(OCEAN_FONT);
    this.renderer.setAppearance(this.theme, this.tint);
    this.world = new World(DEFAULT_SETTINGS.sharks.map(toSpec));
    this.applyCanvasStyle();
  }

  private applyCanvasStyle() {
    if (this.disposed) return;
    const style = this.canvas.style;
    style.opacity = String(this.strength);
    style.backgroundImage = '';
  }

  setTheme(theme: Theme) {
    if (this.theme === theme) return;
    this.theme = theme;
    this.renderer.setAppearance(this.theme, this.tint);
    this.applyCanvasStyle();
    this.paint(1 / 60);
  }

  setStrength(strength: number) {
    const next = Math.min(1, Math.max(0, strength));
    if (this.strength === next) return;
    this.strength = next;
    this.canvas.style.opacity = String(next);
    if (this.rendered === 0) this.paint(1 / 60);
  }

  /** null keeps the theme's own ink; a hex value tints the whole composite. */
  setInkColor(hex: string | null) {
    const next = parseInk(hex);
    if (next.every((channel, index) => Math.abs(channel - this.tint[index]) < 1e-3)) return;
    this.tint = next;
    this.renderer.setAppearance(this.theme, this.tint);
    this.applyCanvasStyle();
    this.paint(1 / 60);
  }

  /** The roster is the whole list, so add/remove/re-tone all land here. */
  setSharks(entries: readonly SharkEntry[]) {
    const key = rosterKey(entries);
    if (key === this.rosterKey) return;
    this.rosterKey = key;
    this.world.setSharks(entries.map(toSpec));
    this.paint(1 / 60);
  }

  /** Drawing-cell scale: below 1 the glyphs get finer, above 1 coarser. */
  setGrain(scale: number) {
    const next = Math.min(GRAIN_MAX, Math.max(GRAIN_MIN, scale));
    if (Math.abs(next - this.grain) < 1e-3) return;
    this.grain = next;
    this.renderer.setCellSize({
      width: Math.max(6, Math.round(DRAWING_CELL.width * next)),
      height: Math.max(9, Math.round(DRAWING_CELL.height * next)),
    });
    if (this.world.width > 0) this.resize(this.world.width, this.world.height);
  }

  setFishDensity(density: number) {
    this.world.setFishDensity(density);
  }

  resize(width: number, height: number) {
    if (width < 1 || height < 1) return;
    const oldWidth = this.world.width;
    const oldHeight = this.world.height;
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    this.dpr = dpr;
    this.renderer.resize(width, height, dpr);
    if (oldWidth && oldHeight) {
      const scale =
        Math.min(430, Math.max(170, Math.min(width, height) * 0.44)) /
        Math.min(430, Math.max(170, Math.min(oldWidth, oldHeight) * 0.44));
      for (const shark of this.world.sharks) {
        const hx = shark.nodes[0];
        const hy = shark.nodes[1];
        for (let i = 0; i < shark.nodes.length; i += 2) {
          shark.nodes[i] = (hx * width) / oldWidth + (shark.nodes[i] - hx) * scale;
          shark.nodes[i + 1] = (hy * height) / oldHeight + (shark.nodes[i + 1] - hy) * scale;
        }
        shark.length *= scale;
        shark.orbitRadius *= Math.min(width, height) / Math.min(oldWidth, oldHeight);
      }
      for (const fish of this.world.fish) {
        fish.x *= width / oldWidth;
        fish.y *= height / oldHeight;
      }
    }
    const simulationCellWidth = Math.min(13, Math.max(8, Math.round(width / 124)));
    this.simulationCell = { width: simulationCellWidth, height: Math.round(simulationCellWidth * 1.45) };
    this.world.resize(width, height, this.simulationCell.width, this.simulationCell.height);
    this.applyCanvasStyle();
    this.paint(1 / 60);
  }

  paint(dt: number) {
    if (this.disposed) return;
    this.renderer.render(this.world, dt);
    this.rendered++;
  }

  step(dt: number) {
    this.world.step(dt);
  }

  snapshot() {
    const maxLength = Math.max(1, ...this.world.sharks.map((shark) => shark.length));
    return {
      time: this.world.time,
      rendered: this.rendered,
      width: this.world.width,
      height: this.world.height,
      theme: this.theme,
      strength: this.strength,
      roster: this.rosterKey,
      grain: this.grain,
      inkTint: [...this.tint],
      uniformStrength: this.strength,
      uniformDark: this.theme === 'dark' ? 1 : 0,
      drawingCell: {
        width: this.renderer.cellWidth,
        height: this.renderer.cellHeight,
        unit: 'logical-px',
      },
      drawingFont: this.renderer.currentFont,
      simulationCell: { ...this.simulationCell },
      canvasSize: { width: this.canvas.width, height: this.canvas.height },
      sharks: this.world.sharks.map((shark) => ({
        id: shark.id,
        kind: shark.kind,
        relativeSize: Number((shark.length / maxLength).toFixed(6)),
        length: shark.length,
        x: shark.nodes[0],
        y: shark.nodes[1],
        heading: shark.heading,
        speed: shark.speed,
        tone: shark.tone,
        orbitRadius: shark.orbitRadius,
      })),
      fish: this.world.fish.filter((fish) => fish.alive).length,
      lost: this.lost,
    };
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.canvas.style.backgroundImage = '';
    this.canvas.style.opacity = '';
  }
}
