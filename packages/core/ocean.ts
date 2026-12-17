/**
 * Shared direct-2D transparent ocean layer used by Antigravity and DSH.
 * 2026-12-06: unified from duplicate package copies; eliminates double-resize
 * on startup when grain !== 1 and removes unused fields.
 */
import { AsciiRenderer } from "./ascii-sharks/renderer";
import { World, type SharkSpec } from "./ascii-sharks/world";
import { DEFAULT_SETTINGS, GRAIN_MAX, GRAIN_MIN, SHARK_TONES, type SharkEntry } from "./settings";

export type Theme = "light" | "dark";
export type Cell = { width: number; height: number };

export const OCEAN_FONT = '"Cascadia Mono", "Consolas", ui-monospace, monospace';
export const DRAWING_CELL: Readonly<Cell> = Object.freeze({ width: 11, height: 16 });
export const OCEAN_SPEED = 1;

const toSpec = (e: SharkEntry): SharkSpec => ({
  kind: e.kind,
  size: e.size,
  tone: Math.max(0, SHARK_TONES.indexOf(e.tone)),
});

const rosterKey = (entries: readonly SharkEntry[]) =>
  entries.map((e) => `${e.id}:${e.kind}:${e.size}:${e.tone}`).join("|");

function parseInk(hex: string | null): [number, number, number] {
  const m = hex ? /^#([0-9a-f]{6})$/i.exec(hex) : null;
  if (!m) return [1, 1, 1];
  const v = Number.parseInt(m[1], 16);
  const rgb = [(v >> 16) & 255, (v >> 8) & 255, v & 255];
  const peak = Math.max(1, ...rgb);
  return rgb.map((c) => Math.min(1, Math.max(0.4, c / peak))) as [number, number, number];
}

export class OceanLayer {
  readonly world: World;
  readonly renderer: AsciiRenderer;
  simulationCell: Cell = { width: 0, height: 0 };
  rendered = 0;
  lost = false;

  private theme: Theme = "dark";
  private strength = 0.24;
  private tint: [number, number, number] = [1, 1, 1];
  private grain = 1;
  private rosterKey = rosterKey(DEFAULT_SETTINGS.sharks);
  private disposed = false;

  constructor(readonly canvas: HTMLCanvasElement, fontFamily = OCEAN_FONT) {
    this.renderer = new AsciiRenderer(canvas, { ...DRAWING_CELL });
    this.renderer.setFontFamily(fontFamily);
    this.renderer.setAppearance(this.theme, this.tint);
    this.world = new World(DEFAULT_SETTINGS.sharks.map(toSpec));
    this.canvas.style.opacity = String(this.strength);
    this.canvas.style.backgroundImage = "";
  }

  setTheme(theme: Theme) {
    if (this.theme === theme) return;
    this.theme = theme;
    this.renderer.setAppearance(this.theme, this.tint);
    if (this.world.width > 0) this.paint(1 / 60);
  }

  setStrength(strength: number) {
    const next = Math.min(1, Math.max(0, strength));
    if (this.strength === next) return;
    this.strength = next;
    this.canvas.style.opacity = String(next);
    if (this.rendered === 0 && this.world.width > 0) this.paint(1 / 60);
  }

  setInkColor(hex: string | null) {
    const next = parseInk(hex);
    if (next.every((c, i) => Math.abs(c - this.tint[i]) < 1e-3)) return;
    this.tint = next;
    this.renderer.setAppearance(this.theme, this.tint);
    if (this.world.width > 0) this.paint(1 / 60);
  }

  setSharks(entries: readonly SharkEntry[]) {
    const key = rosterKey(entries);
    if (key === this.rosterKey) return;
    this.rosterKey = key;
    this.world.setSharks(entries.map(toSpec));
    if (this.world.width > 0) this.paint(1 / 60);
  }

  setGrain(scale: number, deferResize = false) {
    const next = Math.min(GRAIN_MAX, Math.max(GRAIN_MIN, scale));
    if (Math.abs(next - this.grain) < 1e-3) return;
    this.grain = next;
    this.renderer.setCellSize({
      width: Math.max(6, Math.round(DRAWING_CELL.width * next)),
      height: Math.max(9, Math.round(DRAWING_CELL.height * next)),
    });
    if (!deferResize && this.world.width > 0) this.resize(this.world.width, this.world.height);
  }

  setFishDensity(density: number) {
    this.world.setFishDensity(density);
  }

  resize(width: number, height: number) {
    if (width < 1 || height < 1) return;
    const oldWidth = this.world.width;
    const oldHeight = this.world.height;
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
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
    const sw = Math.min(13, Math.max(8, Math.round(width / 124)));
    this.simulationCell = { width: sw, height: Math.round(sw * 1.45) };
    this.world.resize(width, height, this.simulationCell.width, this.simulationCell.height);
    this.canvas.style.opacity = String(this.strength);
    this.canvas.style.backgroundImage = "";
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

  setPointer(x: number, y: number, active: boolean) {
    this.world.pointer.x = x;
    this.world.pointer.y = y;
    this.world.pointer.active = active;
  }

  poke(x: number, y: number) {
    this.world.splash(x, y);
  }

  snapshot() {
    const maxLength = Math.max(1, ...this.world.sharks.map((s) => s.length));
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
      uniformDark: this.theme === "dark" ? 1 : 0,
      drawingCell: { width: this.renderer.cellWidth, height: this.renderer.cellHeight, unit: "logical-px" },
      simulationCell: { ...this.simulationCell },
      canvasSize: { width: this.canvas.width, height: this.canvas.height },
      sharks: this.world.sharks.map((s) => ({
        id: s.id,
        kind: s.kind,
        relativeSize: Number((s.length / maxLength).toFixed(4)),
        length: s.length,
        x: s.nodes[0],
        y: s.nodes[1],
        heading: s.heading,
        speed: s.speed,
        tone: s.tone,
      })),
      fish: this.world.fish.filter((f) => f.alive).length,
      lost: this.lost,
    };
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.canvas.style.backgroundImage = "";
    this.canvas.style.opacity = "";
  }
}
