/**
 * High-speed ASCII ocean renderer directly on a transparent 2D canvas.
 * 2026-12-06: algorithmic & Canvas2D overhaul:
 *   - 256-entry precomputed species halfWidth LUT (eliminates per-sample Math.pow/sin)
 *   - Precomputed per-shark spine segment tables + per-row active segment clipping
 *   - Edge subsample local-neighborhood search (3 segments vs 19) + margin early-reject
 *   - Per-row [minC, maxC] column-span wake diffusion & compact active-heat list
 *   - Pre-baked Glyph Sprite Atlas (drawImage blits replacing ~88% of fillText calls)
 *   - Zero-allocation integer-slot bucketing for shark blocks & edge glyphs
 *   - Dead paintGrid / gridLineColor removed
 */
import { clamp, hash3, smoothstep } from "./math";
import { SHARK_NODES, type Shark, type SharkKind, type World } from "./world";

export type RenderTheme = "light" | "dark";

const ALPHA_LEVELS = 6;
const FISH_ALPHAS = [0.28, 0.42, 0.58, 0.74, 0.9];
const FISH_TINTS: readonly [number, number, number][] = [
  [189, 219, 222], [204, 222, 239], [204, 214, 247], [222, 211, 243], [242, 225, 201],
];
const WAKE_RGB: readonly [number, number, number] = [123, 224, 229];
const ACCENTS_RGB: readonly [number, number, number][] = [
  [211, 165, 109], [196, 145, 150], [173, 139, 211],
  [96, 187, 182], [128, 188, 163], [112, 151, 211], [193, 181, 129],
];

export const TONE_TINTS: readonly (readonly [number, number, number])[] = [
  [1, 1, 1], [0.72, 1.06, 1.02], [0.8, 0.9, 1.22],
  [1.04, 0.78, 1.2], [1.18, 0.98, 0.66], [1.2, 0.78, 0.74],
];

// Direct light-mode pigment inks so explicit shark tones stay vivid on white/light UIs
// instead of collapsing to muddy gray via dark-theme chroma subtraction.
const LIGHT_TONE_RGB: readonly (readonly [number, number, number] | null)[] = [
  null,             // auto: preserve crisp neutral ink
  [18, 146, 156],   // teal
  [54, 88, 212],    // indigo
  [130, 72, 204],   // violet
  [204, 120, 26],   // amber
  [226, 78, 56],    // coral
];

const ATLAS_CHARS = ":;t%SX8#@.',`o-*·";
const CHAR_INDEX: Record<string, number> = Object.create(null);
for (let i = 0; i < ATLAS_CHARS.length; i++) CHAR_INDEX[ATLAS_CHARS[i]] = i;

const SKIN_CODES = Array.from(":;t%SX8#@", (c) => CHAR_INDEX[c]);
const FIN_CODES = Array.from("%;tS:", (c) => CHAR_INDEX[c]);
const RIDGE_CODES = Array.from("@8%", (c) => CHAR_INDEX[c]);
const MARK_CODES = Array.from("#%@", (c) => CHAR_INDEX[c]);
const EDGE_HEAVY_CODES = Array.from(":;", (c) => CHAR_INDEX[c]);
const EDGE_LIGHT_CODES = Array.from(".',`", (c) => CHAR_INDEX[c]);
const CODE_EYE = CHAR_INDEX["o"];
const CODE_FISH = CHAR_INDEX["-"];

const FLAG_BODY = 1, FLAG_EDGE = 2, FLAG_FIN = 3, FLAG_RIDGE = 4, FLAG_EYE = 5, FLAG_MARK = 6;
const SUBSAMPLES = [0.25, 0.3, 0.75, 0.3, 0.25, 0.72, 0.75, 0.72];

const SPINE_AMP_WEIGHT = new Float32Array(SHARK_NODES);
const SPINE_PHASE_OFFSET = new Float32Array(SHARK_NODES);
for (let k = 0; k < SHARK_NODES; k++) {
  const s = k / (SHARK_NODES - 1);
  SPINE_AMP_WEIGHT[k] = 0.1 + 0.9 * Math.pow(s, 1.8);
  SPINE_PHASE_OFFSET[k] = s * 5.2;
}

const BLOCK_LEVELS = 32;
const EDGE_LEVELS = 16;
const HEAT_LEVELS = 12;
const HW_LUT_SIZE = 256;

export function inkToRgba(
  r: number, g: number, b: number,
  dark: boolean, tintR: number, tintG: number, tintB: number,
): string {
  const cr = r < 0 ? 0 : r > 255 ? 255 : r;
  const cg = g < 0 ? 0 : g > 255 ? 255 : g;
  const cb = b < 0 ? 0 : b > 255 ? 255 : b;
  const cov = cr > cg ? (cr > cb ? cr : cb) : (cg > cb ? cg : cb);
  if (cov <= 0.5) return "rgba(0,0,0,0)";
  const invCov = 255 / cov;
  let or: number, og: number, ob: number;
  if (dark) {
    or = cr * invCov * tintR;
    og = cg * invCov * tintG;
    ob = cb * invCov * tintB;
  } else {
    const darkest = cr < cg ? (cr < cb ? cr : cb) : (cg < cb ? cg : cb);
    const baseR = (0.14 * (cov - cr) + 0.86 * (cr - darkest)) * invCov;
    const baseG = (0.14 * (cov - cg) + 0.86 * (cg - darkest)) * invCov;
    const baseB = (0.14 * (cov - cb) + 0.86 * (cb - darkest)) * invCov;
    const tintMin = tintR < tintG ? (tintR < tintB ? tintR : tintB) : (tintG < tintB ? tintG : tintB);
    const tintMax = tintR > tintG ? (tintR > tintB ? tintR : tintB) : (tintG > tintB ? tintG : tintB);
    if (tintMax - tintMin > 0.02) {
      or = Math.min(255, baseR * 0.35 + tintR * 175);
      og = Math.min(255, baseG * 0.35 + tintG * 175);
      ob = Math.min(255, baseB * 0.35 + tintB * 175);
    } else {
      or = baseR;
      og = baseG;
      ob = baseB;
    }
  }
  return `rgba(${Math.round(or)},${Math.round(og)},${Math.round(ob)},${(cov / 255).toFixed(3)})`;
}

function classicHalfWidth(s: number) {
  if (s < 0.13) return 0.09 * Math.pow(Math.sin(((s / 0.13) * Math.PI) / 2), 0.95);
  if (s < 0.3) return 0.09 + 0.016 * smoothstep(0.13, 0.3, s);
  if (s < 0.84) return 0.019 + 0.087 * Math.pow(1 - (s - 0.3) / 0.54, 1.25);
  const k = (s - 0.84) / 0.16;
  return 0.019 * (1 - k) + 0.012 * Math.sin(k * Math.PI);
}

interface SharkShape {
  kind: SharkKind;
  hwLut: Float32Array;
  pectoral: [number, number, number, number];
  falcate: boolean;
  pelvic: [number, number, number, number];
  caudal: number;
  dorsal: [number, number];
  secondDorsal: [number, number];
  head?: { span: number; sweep: number; depth: number; notch: number };
  eye: [number, number] | null;
  gills: [number, number];
  tint: [number, number, number];
}

function buildShape(kind: SharkKind, fn: (s: number) => number, rest: Omit<SharkShape, "kind" | "hwLut">): SharkShape {
  const hwLut = new Float32Array(HW_LUT_SIZE);
  const inv = 1 / (HW_LUT_SIZE - 1);
  for (let i = 0; i < HW_LUT_SIZE; i++) hwLut[i] = fn(i * inv);
  return { kind, hwLut, ...rest };
}

const SHAPES: Record<SharkKind, SharkShape> = {
  classic: buildShape("classic", classicHalfWidth, {
    pectoral: [0.15, 0.43, 0.55, 0.26], falcate: true, pelvic: [0.57, 0.65, 0.69, 0.085], caudal: 0.085,
    dorsal: [0.33, 0.47], secondDorsal: [0.71, 0.76], eye: [0.1, 0.14], gills: [0.19, 0.29], tint: [0.89, 0.95, 1.1],
  }),
  hammerhead: buildShape("hammerhead", (s) => s < 0.06 ? 0.045 : s < 0.3 ? 0.045 + 0.061 * smoothstep(0.06, 0.3, s) : classicHalfWidth(s) * 0.92, {
    head: { span: 0.17, sweep: 0.035, depth: 0.09, notch: 0 },
    pectoral: [0.17, 0.4, 0.5, 0.22], falcate: true, pelvic: [0.56, 0.63, 0.67, 0.075], caudal: 0.11,
    dorsal: [0.28, 0.44], secondDorsal: [0.7, 0.74], eye: null, gills: [0.16, 0.26], tint: [0.83, 1.02, 1.03],
  }),
  tiger: buildShape("tiger", (s) => {
    if (s < 0.13) return 0.1 * Math.pow(Math.sin(((s / 0.13) * Math.PI) / 2), 0.45);
    if (s < 0.3) return 0.1 + 0.014 * smoothstep(0.13, 0.3, s);
    if (s < 0.84) return 0.019 + 0.095 * Math.pow(1 - (s - 0.3) / 0.54, 1.2);
    const k = (s - 0.84) / 0.16;
    return 0.019 * (1 - k) + 0.012 * Math.sin(k * Math.PI);
  }, {
    pectoral: [0.15, 0.42, 0.53, 0.25], falcate: true, pelvic: [0.57, 0.65, 0.69, 0.085], caudal: 0.095,
    dorsal: [0.33, 0.46], secondDorsal: [0.71, 0.75], eye: [0.08, 0.12], gills: [0.19, 0.28], tint: [1.02, 0.95, 0.84],
  }),
  zebra: buildShape("zebra", (s) => {
    if (s < 0.1) return 0.075 * Math.pow(Math.sin(((s / 0.1) * Math.PI) / 2), 0.7);
    if (s < 0.28) return 0.075 + 0.025 * smoothstep(0.1, 0.28, s);
    if (s < 0.55) return 0.022 + 0.078 * Math.pow(1 - (s - 0.28) / 0.27, 1.1);
    const k = (s - 0.55) / 0.45;
    return 0.022 * (1 - k * k) + 0.012 * Math.sin(k * Math.PI);
  }, {
    pectoral: [0.12, 0.3, 0.36, 0.19], falcate: false, pelvic: [0.42, 0.48, 0.51, 0.065], caudal: 0,
    dorsal: [0.36, 0.44], secondDorsal: [0.49, 0.53], eye: [0.06, 0.09], gills: [0.13, 0.2], tint: [1.08, 0.97, 0.74],
  }),
  greathammer: buildShape("greathammer", (s) => s < 0.05 ? 0.04 : s < 0.3 ? 0.04 + 0.07 * smoothstep(0.05, 0.3, s) : classicHalfWidth(s) * 0.95, {
    head: { span: 0.21, sweep: 0.006, depth: 0.085, notch: 0.014 },
    pectoral: [0.16, 0.38, 0.49, 0.24], falcate: true, pelvic: [0.55, 0.62, 0.67, 0.085], caudal: 0.13,
    dorsal: [0.24, 0.45], secondDorsal: [0.68, 0.74], eye: null, gills: [0.15, 0.25], tint: [0.86, 0.93, 1.02],
  }),
  mako: buildShape("mako", (s) => {
    if (s < 0.17) return 0.088 * Math.pow(Math.sin(((s / 0.17) * Math.PI) / 2), 1.5);
    if (s < 0.32) return 0.088 + 0.012 * smoothstep(0.17, 0.32, s);
    if (s < 0.86) return 0.014 + 0.086 * Math.pow(1 - (s - 0.32) / 0.54, 1.45);
    const k = (s - 0.86) / 0.14;
    return 0.014 * (1 - k) + 0.01 * Math.sin(k * Math.PI);
  }, {
    pectoral: [0.18, 0.4, 0.5, 0.21], falcate: true, pelvic: [0.58, 0.64, 0.68, 0.06], caudal: 0.13,
    dorsal: [0.34, 0.45], secondDorsal: [0.76, 0.79], eye: [0.11, 0.15], gills: [0.2, 0.3], tint: [0.77, 0.92, 1.2],
  }),
  thresher: buildShape("thresher", (s) => {
    if (s < 0.08) return 0.07 * Math.pow(Math.sin(((s / 0.08) * Math.PI) / 2), 0.75);
    if (s < 0.2) return 0.07 + 0.02 * smoothstep(0.08, 0.2, s);
    if (s < 0.48) return 0.012 + 0.078 * Math.pow(1 - (s - 0.2) / 0.28, 1.3);
    const k = (s - 0.48) / 0.52;
    return 0.012 * (1 - k) + 0.006 * Math.sin(k * Math.PI * 0.9) + 0.002;
  }, {
    pectoral: [0.12, 0.27, 0.36, 0.2], falcate: true, pelvic: [0.37, 0.41, 0.44, 0.045], caudal: 0,
    dorsal: [0.24, 0.32], secondDorsal: [0.45, 0.47], eye: [0.05, 0.1], gills: [0.11, 0.18], tint: [1.0, 0.9, 1.08],
  }),
  nurse: buildShape("nurse", (s) => {
    if (s < 0.08) return 0.085 * Math.pow(Math.sin(((s / 0.08) * Math.PI) / 2), 0.4);
    if (s < 0.3) return 0.085 + 0.02 * smoothstep(0.08, 0.3, s);
    if (s < 0.72) return 0.022 + 0.083 * Math.pow(1 - (s - 0.3) / 0.42, 1.1);
    const k = (s - 0.72) / 0.28;
    return 0.022 * (1 - k * k) + 0.014 * Math.sin(k * Math.PI);
  }, {
    pectoral: [0.16, 0.34, 0.4, 0.17], falcate: false, pelvic: [0.45, 0.52, 0.55, 0.075], caudal: 0,
    dorsal: [0.5, 0.58], secondDorsal: [0.63, 0.69], eye: [0.05, 0.075], gills: [0.14, 0.22], tint: [1.1, 0.96, 0.76],
  }),
};

const KINDS = Object.keys(SHAPES) as SharkKind[];
const KIND_INDEX: Record<SharkKind, number> = Object.fromEntries(KINDS.map((k, i) => [k, i])) as Record<SharkKind, number>;

const BLOCK_SLOTS = KINDS.length * TONE_TINTS.length * BLOCK_LEVELS;
const EDGE_BASE_SLOTS = KINDS.length * TONE_TINTS.length * EDGE_LEVELS;
const EDGE_SLOTS = EDGE_BASE_SLOTS + ACCENTS_RGB.length;
const MARK_SLOTS = KINDS.length * TONE_TINTS.length;

function inTriangle(px: number, py: number, ax: number, ay: number, bx: number, by: number, cx: number, cy: number) {
  const d1 = (px - bx) * (ay - by) - (ax - bx) * (py - by);
  const d2 = (px - cx) * (by - cy) - (bx - cx) * (py - cy);
  const d3 = (px - ax) * (cy - ay) - (cx - ax) * (py - ay);
  return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
}

// Pre-baked glyph atlas rows: 0=black cutout, 1=white, 2=eye, 3..9=accents, 10..14=fish
const ATLAS_ROW_BLACK = 0;
const ATLAS_ROW_WHITE = 1;
const ATLAS_ROW_EYE = 2;
const ATLAS_ROW_ACCENT0 = 3;
const ATLAS_ROW_FISH0 = 10;
const ATLAS_ROWS = 15;

export class AsciiRenderer {
  private ctx: CanvasRenderingContext2D;
  private dpr = 1;
  private cw = 12;
  private ch = 18;
  private cols = 0;
  private rows = 0;
  private fontFamily = "ui-monospace, Menlo, monospace";
  private appliedFont = "";

  private dark = true;
  private tintR = 1;
  private tintG = 1;
  private tintB = 1;

  // Sparse wake with per-row [minC, maxC] column spans
  private energy = new Float32Array(0);
  private energyTmp = new Float32Array(0);
  private rowMinC = new Int16Array(0);
  private rowMaxC = new Int16Array(0);
  private nextMinC = new Int16Array(0);
  private nextMaxC = new Int16Array(0);
  private wakeBuckets: number[][] = Array.from({ length: ALPHA_LEVELS }, () => []);
  private wakeStyles: string[] = [];

  // Compact active-heat cell list
  private heat = new Float32Array(0);
  private heatCells = new Int32Array(0);
  private heatInList = new Uint8Array(0);
  private heatCount = 0;

  // Frame-stamped shark grid + active-cell list
  private sharkStamp = new Uint32Array(0);
  private sharkFrameId = 0;
  private sharkCells = new Int32Array(0);
  private sharkCellCount = 0;
  private sharkFlag = new Uint8Array(0);
  private sharkShade = new Float32Array(0);
  private sharkKey = new Uint32Array(0);
  private sharkDepth = new Float32Array(0);
  private sharkKind = new Uint8Array(0);
  private sharkTone = new Uint8Array(0);

  // Precomputed per-shark spine segment tables (19 segments)
  private spine = new Float32Array(SHARK_NODES * 2);
  private arc = new Float32Array(SHARK_NODES);
  private segAx = new Float32Array(SHARK_NODES - 1);
  private segAy = new Float32Array(SHARK_NODES - 1);
  private segSx = new Float32Array(SHARK_NODES - 1);
  private segSy = new Float32Array(SHARK_NODES - 1);
  private segLen = new Float32Array(SHARK_NODES - 1);
  private segInvLen = new Float32Array(SHARK_NODES - 1);
  private segInvLen2 = new Float32Array(SHARK_NODES - 1);
  private segArcNorm = new Float32Array(SHARK_NODES - 1);
  private segReach = new Float32Array(SHARK_NODES - 1);
  private rowSegs = new Uint8Array(SHARK_NODES - 1);
  private rowSegCount = 0;

  private arcTotal = 1;
  private invArcTotal = 1;
  private shape = SHAPES.classic;
  private sharkId = 0;
  private finTipLeft = 0;
  private finTipRight = 0;
  private hitFlag = 0;
  private hitShade = 0;
  private hitS = 0;
  private hitV = 0;
  private hitDist2 = 0;
  private hitMargin = -1;
  private hitBestK = 0;
  private hitSkipSub = false;
  private curCellDiag = 20;
  private curCellRadius = 10;

  // Zero-allocation integer-slot draw buckets
  private blockBuckets: (number[] | undefined)[] = new Array(BLOCK_SLOTS);
  private blockActive = new Int32Array(BLOCK_SLOTS);
  private blockActiveCount = 0;
  private edgeBuckets: (number[] | undefined)[] = new Array(EDGE_SLOTS);
  private edgeActive = new Int32Array(EDGE_SLOTS);
  private edgeActiveCount = 0;

  // Packed zero-GC glyph queues (numbers only)
  private cutHeavyX: number[] = [];
  private cutHeavyY: number[] = [];
  private cutHeavyC: number[] = [];
  private cutSoftX: number[] = [];
  private cutSoftY: number[] = [];
  private cutSoftC: number[] = [];
  private fgX: number[] = [];
  private fgY: number[] = [];
  private fgCode: number[] = [];
  private fgRow: number[] = []; // >=0 atlas row, <0 mark slot encoded as -(slot + 1)

  // Frame-stamped fish cells
  private fishStamp = new Uint32Array(0);
  private frameId = 0;
  private fishBuckets: number[][] = FISH_ALPHAS.map(() => []);
  private fishStyles: string[] = [];

  // Appearance LUTs + pre-baked sprite atlas
  private accentStyles: string[] = [];
  private whiteStyle = "";
  private eyeGlyphStyle = "";
  private heatHotStyles: string[] = [];
  private heatCoolStyles: string[] = [];
  private skinBlockCache: (string | undefined)[] = new Array(BLOCK_SLOTS);
  private edgeGlyphCache: (string | undefined)[] = new Array(EDGE_BASE_SLOTS);
  private markGlyphCache: (string | undefined)[] = new Array(MARK_SLOTS);

  private atlas: HTMLCanvasElement | null = null;
  private atlasCellW = 0;
  private atlasCellH = 0;
  private atlasReady = false;
  private atlasDirty = true;
  private cellSize?: { width: number; height: number };

  constructor(private canvas: HTMLCanvasElement, cellSize?: { width: number; height: number }) {
    this.cellSize = cellSize;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) throw new Error("2D canvas unavailable");
    this.ctx = ctx;
    this.rebuildPalettes();
  }

  get cellWidth() { return this.cw; }
  get cellHeight() { return this.ch; }
  get currentFont() { return this.appliedFont || `600 ${Math.round(this.ch * 0.74)}px ${this.fontFamily}`; }

  setFontFamily(family: string) {
    if (family && family !== this.fontFamily) {
      this.fontFamily = family;
      this.appliedFont = "";
      this.atlasDirty = true;
    }
  }

  setCellSize(size: { width: number; height: number }) {
    this.cellSize = { width: size.width, height: size.height };
    this.atlasDirty = true;
  }

  setAppearance(theme: RenderTheme, tint: readonly [number, number, number] = [1, 1, 1]) {
    const dark = theme === "dark";
    const [tr, tg, tb] = tint;
    if (dark === this.dark && Math.abs(tr - this.tintR) < 1e-4 && Math.abs(tg - this.tintG) < 1e-4 && Math.abs(tb - this.tintB) < 1e-4) return;
    this.dark = dark;
    this.tintR = tr;
    this.tintG = tg;
    this.tintB = tb;
    this.rebuildPalettes();
  }

  private rebuildPalettes() {
    const { dark, tintR, tintG, tintB } = this;
    const [wr, wg, wb] = WAKE_RGB;
    this.wakeStyles = [];
    for (let l = 0; l < ALPHA_LEVELS; l++) {
      const a = (l + 1) / ALPHA_LEVELS;
      this.wakeStyles.push(inkToRgba(wr * a, wg * a, wb * a, dark, tintR, tintG, tintB));
    }
    this.fishStyles = FISH_ALPHAS.map((a, idx) => {
      const [fr, fg, fb] = FISH_TINTS[idx];
      return inkToRgba(fr * a, fg * a, fb * a, dark, tintR, tintG, tintB);
    });
    this.accentStyles = ACCENTS_RGB.map(([r, g, b]) => inkToRgba(r, g, b, dark, tintR, tintG, tintB));
    this.whiteStyle = inkToRgba(255, 255, 255, dark, tintR, tintG, tintB);
    this.eyeGlyphStyle = inkToRgba(154, 160, 173, dark, tintR, tintG, tintB);

    this.heatHotStyles = [];
    this.heatCoolStyles = [];
    for (let i = 0; i < HEAT_LEVELS; i++) {
      const t = (i + 0.5) / HEAT_LEVELS;
      const hHot = 0.5 + t * 0.5;
      this.heatHotStyles.push(inkToRgba(255 * hHot, 120 * hHot, 60 * hHot, dark, tintR, tintG, tintB));
      const hCool = Math.min(1, (0.08 + t * 0.42) * 1.6);
      this.heatCoolStyles.push(inkToRgba(220 * hCool, 40 * hCool, 40 * hCool, dark, tintR, tintG, tintB));
    }
    this.skinBlockCache.fill(undefined);
    this.edgeGlyphCache.fill(undefined);
    this.markGlyphCache.fill(undefined);
    this.atlasDirty = true;
  }

  private ensureAtlas(font: string) {
    if (!this.atlasDirty && this.atlasReady) return;
    this.atlasDirty = false;
    this.atlasReady = false;
    if (typeof document === "undefined" || typeof this.ctx.drawImage !== "function") return;
    const cellW = Math.max(1, Math.ceil(this.cw * this.dpr));
    const cellH = Math.max(1, Math.ceil(this.ch * this.dpr));
    if (!this.atlas) this.atlas = document.createElement("canvas");
    const aCanvas = this.atlas;
    aCanvas.width = cellW * ATLAS_CHARS.length;
    aCanvas.height = cellH * ATLAS_ROWS;
    const g = aCanvas.getContext?.("2d", { alpha: true });
    if (!g || typeof g.fillText !== "function") return;

    this.atlasCellW = cellW;
    this.atlasCellH = cellH;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, aCanvas.width, aCanvas.height);
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.font = font;
    g.textAlign = "center";
    g.textBaseline = "middle";

    const drawRow = (rowIdx: number, style: string, onlyCode = -1) => {
      g.fillStyle = style;
      const cy = rowIdx * (cellH / this.dpr) + this.ch * 0.5 + 1;
      const stepX = cellW / this.dpr;
      if (onlyCode >= 0) {
        g.fillText(ATLAS_CHARS[onlyCode], onlyCode * stepX + this.cw * 0.5, cy);
        return;
      }
      for (let i = 0; i < ATLAS_CHARS.length; i++) g.fillText(ATLAS_CHARS[i], i * stepX + this.cw * 0.5, cy);
    };

    drawRow(ATLAS_ROW_BLACK, "#000");
    drawRow(ATLAS_ROW_WHITE, this.whiteStyle);
    drawRow(ATLAS_ROW_EYE, this.eyeGlyphStyle, CODE_EYE);
    for (let a = 0; a < this.accentStyles.length; a++) drawRow(ATLAS_ROW_ACCENT0 + a, this.accentStyles[a]);
    for (let f = 0; f < this.fishStyles.length; f++) drawRow(ATLAS_ROW_FISH0 + f, this.fishStyles[f], CODE_FISH);
    this.atlasReady = true;
  }

  private styleForBlockSlot(slot: number): string {
    let style = this.skinBlockCache[slot];
    if (style === undefined) {
      const q = slot % BLOCK_LEVELS;
      const kt = (slot / BLOCK_LEVELS) | 0;
      const kindIdx = (kt / TONE_TINTS.length) | 0;
      const toneIdx = kt % TONE_TINTS.length;
      const species = SHAPES[KINDS[kindIdx]].tint;
      const tone = TONE_TINTS[toneIdx] ?? TONE_TINTS[0];
      const lv = (q / (BLOCK_LEVELS - 1)) * 255;
      const lightTone = !this.dark ? LIGHT_TONE_RGB[toneIdx] : null;
      if (lightTone) {
        const cov = Math.min(255, lv);
        if (cov <= 0.5) {
          style = "rgba(0,0,0,0)";
        } else {
          const shade = 0.78 + 0.22 * (cov / 255);
          style = `rgba(${Math.round(lightTone[0] * shade)},${Math.round(lightTone[1] * shade)},${Math.round(lightTone[2] * shade)},${(cov / 255).toFixed(3)})`;
        }
      } else {
        style = inkToRgba(
          Math.min(255, lv * species[0] * tone[0]),
          Math.min(255, lv * species[1] * tone[1]),
          Math.min(255, lv * species[2] * tone[2] + 4),
          this.dark, this.tintR, this.tintG, this.tintB,
        );
      }
      this.skinBlockCache[slot] = style;
    }
    return style;
  }

  private styleForEdgeSlot(slot: number): string {
    if (slot >= EDGE_BASE_SLOTS) return this.accentStyles[slot - EDGE_BASE_SLOTS];
    let style = this.edgeGlyphCache[slot];
    if (style === undefined) {
      const q = slot % EDGE_LEVELS;
      const kt = (slot / EDGE_LEVELS) | 0;
      const kindIdx = (kt / TONE_TINTS.length) | 0;
      const toneIdx = kt % TONE_TINTS.length;
      const species = SHAPES[KINDS[kindIdx]].tint;
      const tone = TONE_TINTS[toneIdx] ?? TONE_TINTS[0];
      const lv = 40 + (q / (EDGE_LEVELS - 1)) * 120;
      const lightTone = !this.dark ? LIGHT_TONE_RGB[toneIdx] : null;
      if (lightTone) {
        const a = Math.min(1, (lv + 24) / 255);
        style = `rgba(${Math.round(lightTone[0] * 0.88)},${Math.round(lightTone[1] * 0.88)},${Math.round(lightTone[2] * 0.88)},${a.toFixed(3)})`;
      } else {
        style = inkToRgba(
          Math.min(255, lv * species[0] * tone[0]),
          Math.min(255, lv * species[1] * tone[1]),
          Math.min(255, lv * species[2] * tone[2] + 6),
          this.dark, this.tintR, this.tintG, this.tintB,
        );
      }
      this.edgeGlyphCache[slot] = style;
    }
    return style;
  }

  private styleForMarkSlot(slot: number): string {
    let style = this.markGlyphCache[slot];
    if (style === undefined) {
      const kindIdx = (slot / TONE_TINTS.length) | 0;
      const toneIdx = slot % TONE_TINTS.length;
      const species = SHAPES[KINDS[kindIdx]].tint;
      const tone = TONE_TINTS[toneIdx] ?? TONE_TINTS[0];
      const lightTone = !this.dark ? LIGHT_TONE_RGB[toneIdx] : null;
      if (lightTone) {
        style = `rgba(${Math.round(lightTone[0] * 0.68)},${Math.round(lightTone[1] * 0.68)},${Math.round(lightTone[2] * 0.68)},0.520)`;
      } else {
        style = inkToRgba(70 * species[0] * tone[0], 70 * species[1] * tone[1], 70 * species[2] * tone[2], this.dark, this.tintR, this.tintG, this.tintB);
      }
      this.markGlyphCache[slot] = style;
    }
    return style;
  }

  resize(width: number, height: number, dpr: number) {
    const prevCols = this.cols;
    const prevRows = this.rows;
    const prevDpr = this.dpr;
    this.dpr = dpr;
    this.cw = this.cellSize?.width ?? clamp(Math.round(width / 124), 8, 13);
    this.ch = this.cellSize?.height ?? Math.round(this.cw * 1.45);
    this.cols = Math.ceil(width / this.cw);
    this.rows = Math.ceil(height / this.ch);

    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.appliedFont = "";
    if (dpr !== prevDpr) this.atlasDirty = true;

    const n = this.cols * this.rows;
    if (this.cols !== prevCols || this.rows !== prevRows) {
      this.energy = new Float32Array(n);
      this.energyTmp = new Float32Array(n);
      this.rowMinC = new Int16Array(this.rows).fill(this.cols);
      this.rowMaxC = new Int16Array(this.rows).fill(-1);
      this.nextMinC = new Int16Array(this.rows).fill(this.cols);
      this.nextMaxC = new Int16Array(this.rows).fill(-1);
      this.heat = new Float32Array(n);
      this.heatCells = new Int32Array(Math.min(n, 256));
      this.heatInList = new Uint8Array(n);
      this.heatCount = 0;
      this.sharkStamp = new Uint32Array(n);
      this.sharkFrameId = 0;
      this.sharkCells = new Int32Array(n);
      this.sharkCellCount = 0;
      this.sharkFlag = new Uint8Array(n);
      this.sharkShade = new Float32Array(n);
      this.sharkKey = new Uint32Array(n);
      this.sharkDepth = new Float32Array(n);
      this.sharkKind = new Uint8Array(n);
      this.sharkTone = new Uint8Array(n);
      this.fishStamp = new Uint32Array(n);
      this.frameId = 0;
      this.atlasDirty = true;
    }
  }

  render(world: World, dt: number) {
    const { ctx, dpr, cols, ch } = this;
    if (cols === 0) return;
    const t = world.time;

    this.consumeEvents(world);
    this.rasterizeSharks(world.sharks, t);
    this.depositWake(world);
    this.diffuse(dt);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const font = `600 ${Math.round(ch * 0.74)}px ${this.fontFamily}`;
    if (font !== this.appliedFont) {
      ctx.font = font;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      this.appliedFont = font;
      this.atlasDirty = true;
    }
    this.ensureAtlas(font);

    this.markFish(world);
    this.drawWakeDots();
    if (this.heatCount > 0) this.drawHeat();
    this.drawFish();
    this.drawSharks(t);
  }

  // ── sparse wake & heat ─────────────────────────────────────────────

  private touchRow(r: number, c: number) {
    if (c < this.rowMinC[r]) this.rowMinC[r] = c;
    if (c > this.rowMaxC[r]) this.rowMaxC[r] = c;
  }

  private stampEnergy(x: number, y: number, radius: number, amount: number) {
    const { cols, rows, energy } = this;
    const c0 = Math.floor(x / this.cw), r0 = Math.floor(y / this.ch);
    const maxD2 = (radius + 0.5) * (radius + 0.5), inv = 1 / (radius + 1);
    const rLo = Math.max(0, r0 - radius), rHi = Math.min(rows - 1, r0 + radius);
    const cLo = Math.max(0, c0 - radius), cHi = Math.min(cols - 1, c0 + radius);
    for (let r = rLo; r <= rHi; r++) {
      const dr = (r - r0) * 1.4, dr2 = dr * dr, rowBase = r * cols;
      for (let c = cLo; c <= cHi; c++) {
        const dc = c - c0, d2 = dc * dc + dr2;
        if (d2 > maxD2) continue;
        const i = rowBase + c;
        energy[i] = Math.min(1.6, energy[i] + amount * (1 - Math.sqrt(d2) * inv));
        this.touchRow(r, c);
      }
    }
  }

  private stampHeat(x: number, y: number, radius: number, amount: number) {
    const { cols, rows, heat, heatInList } = this;
    const c0 = Math.floor(x / this.cw), r0 = Math.floor(y / this.ch);
    const maxD2 = (radius + 0.5) * (radius + 0.5), inv = 1 / (radius + 1);
    const rLo = Math.max(0, r0 - radius), rHi = Math.min(rows - 1, r0 + radius);
    const cLo = Math.max(0, c0 - radius), cHi = Math.min(cols - 1, c0 + radius);
    for (let r = rLo; r <= rHi; r++) {
      const dr = (r - r0) * 1.4, dr2 = dr * dr, rowBase = r * cols;
      for (let c = cLo; c <= cHi; c++) {
        const dc = c - c0, d2 = dc * dc + dr2;
        if (d2 > maxD2) continue;
        const i = rowBase + c;
        heat[i] = Math.min(1.6, heat[i] + amount * (1 - Math.sqrt(d2) * inv));
        if (!heatInList[i]) {
          heatInList[i] = 1;
          if (this.heatCount >= this.heatCells.length) {
            const grown = new Int32Array(this.heatCells.length * 2 || 256);
            grown.set(this.heatCells);
            this.heatCells = grown;
          }
          this.heatCells[this.heatCount++] = i;
        }
      }
    }
  }

  private consumeEvents(world: World) {
    const events = world.events;
    if (events.length === 0) return;
    for (let idx = 0; idx < events.length; idx++) {
      const e = events[idx];
      if (e.kind === "eat") {
        this.stampHeat(e.x, e.y, 2, 1);
        this.stampEnergy(e.x, e.y, 3, 0.9);
      } else {
        this.stampEnergy(e.x, e.y, 6, 1.4);
      }
    }
    events.length = 0;
  }

  private depositWake(world: World) {
    const { energy, cols, rows, cw, ch } = this;
    const invCw = 1 / cw, invCh = 1 / ch;
    const fish = world.fish;
    for (let idx = 0; idx < fish.length; idx++) {
      const f = fish[idx];
      if (!f.alive) continue;
      const c = Math.floor(f.x * invCw), r = Math.floor(f.y * invCh);
      if (c >= 0 && r >= 0 && c < cols && r < rows) {
        const i = r * cols + c;
        energy[i] = Math.min(1.6, energy[i] + 0.012 + f.alarm * 0.03);
        this.touchRow(r, c);
      }
    }
    const sharks = world.sharks;
    for (let sIdx = 0; sIdx < sharks.length; sIdx++) {
      const sh = sharks[sIdx], add = 0.05 + sh.speed * 0.0012, nodes = sh.nodes;
      for (let k = SHARK_NODES - 6; k < SHARK_NODES; k++) {
        const c = Math.floor(nodes[k * 2] * invCw), r = Math.floor(nodes[k * 2 + 1] * invCh);
        if (c >= 0 && r >= 0 && c < cols && r < rows) {
          const i = r * cols + c;
          energy[i] = Math.min(1.6, energy[i] + add);
          this.touchRow(r, c);
        }
      }
    }
    if (world.pointer.active) this.stampEnergy(world.pointer.x, world.pointer.y, 1, 0.08);
  }

  private diffuse(dt: number) {
    const { cols, rows, energy, energyTmp: tmp, rowMinC, rowMaxC, nextMinC, nextMaxC } = this;
    const scale = 0.125 * Math.exp(-dt * 1.5);
    const lastCol = cols - 1, lastRow = rows - 1;

    for (let r = 0; r < rows; r++) {
      let lo = rowMinC[r], hi = rowMaxC[r];
      if (r > 0 && rowMaxC[r - 1] >= 0) {
        if (rowMinC[r - 1] < lo) lo = rowMinC[r - 1];
        if (rowMaxC[r - 1] > hi) hi = rowMaxC[r - 1];
      }
      if (r < lastRow && rowMaxC[r + 1] >= 0) {
        if (rowMinC[r + 1] < lo) lo = rowMinC[r + 1];
        if (rowMaxC[r + 1] > hi) hi = rowMaxC[r + 1];
      }

      const prevLo = nextMinC[r], prevHi = nextMaxC[r];
      if (hi < lo) {
        if (prevHi >= prevLo) {
          tmp.fill(0, r * cols + prevLo, r * cols + prevHi + 1);
          nextMinC[r] = cols; nextMaxC[r] = -1;
        }
        continue;
      }

      const cStart = lo > 0 ? lo - 1 : 0, cEnd = hi < lastCol ? hi + 1 : lastCol;
      const rowBase = r * cols;
      if (prevHi >= prevLo) {
        if (prevLo < cStart) tmp.fill(0, rowBase + prevLo, rowBase + Math.min(prevHi + 1, cStart));
        if (prevHi > cEnd) tmp.fill(0, rowBase + Math.max(prevLo, cEnd + 1), rowBase + prevHi + 1);
      }

      const upOff = r > 0 ? -cols : 0, dnOff = r < lastRow ? cols : 0;
      let nMin = cols, nMax = -1;
      for (let c = cStart; c <= cEnd; c++) {
        const i = rowBase + c, center = energy[i];
        const l = c > 0 ? energy[i - 1] : center;
        const rt = c < lastCol ? energy[i + 1] : center;
        const next = (center * 4 + l + rt + energy[i + upOff] + energy[i + dnOff]) * scale;
        if (next > 0.004) {
          tmp[i] = next;
          if (c < nMin) nMin = c;
          nMax = c;
        } else {
          tmp[i] = 0;
        }
      }
      nextMinC[r] = nMin; nextMaxC[r] = nMax;
    }

    this.energy = tmp; this.energyTmp = energy;
    this.rowMinC = nextMinC; this.rowMaxC = nextMaxC;
    this.nextMinC = rowMinC; this.nextMaxC = rowMaxC;

    if (this.heatCount > 0) {
      const heatDecay = Math.exp(-dt * 2.2);
      const { heat, heatCells, heatInList } = this;
      let write = 0;
      for (let k = 0; k < this.heatCount; k++) {
        const i = heatCells[k];
        const nv = heat[i] * heatDecay;
        if (nv >= 0.02) { heat[i] = nv; heatCells[write++] = i; }
        else { heat[i] = 0; heatInList[i] = 0; }
      }
      this.heatCount = write;
    }
  }

  // ── sharks (LUT + precomputed segments + row/local segment clipping) ──

  private sampleShark(px: number, py: number, L: number, skipD2: number, localK: number): boolean {
    const { segAx, segAy, segSx, segSy, segLen, segInvLen, segInvLen2, segArcNorm } = this;
    let best = skipD2, bestK = -1, bestU = 0, bestSign = 1;

    if (localK >= 0) {
      const kLo = localK > 0 ? localK - 1 : 0;
      const kHi = localK < SHARK_NODES - 2 ? localK + 1 : SHARK_NODES - 2;
      for (let k = kLo; k <= kHi; k++) {
        const dx = px - segAx[k], dy = py - segAy[k], sx = segSx[k], sy = segSy[k];
        let u = (dx * sx + dy * sy) * segInvLen2[k];
        if (u < 0) u = 0; else if (u > 1) u = 1;
        const rx = dx - sx * u, ry = dy - sy * u, d2 = rx * rx + ry * ry;
        if (d2 < best) { best = d2; bestK = k; bestU = u; bestSign = sx * dy - sy * dx >= 0 ? 1 : -1; }
      }
    } else {
      const rSegs = this.rowSegs, rCount = this.rowSegCount;
      for (let idx = 0; idx < rCount; idx++) {
        const k = rSegs[idx];
        const dx = px - segAx[k], dy = py - segAy[k], sx = segSx[k], sy = segSy[k];
        let u = (dx * sx + dy * sy) * segInvLen2[k];
        if (u < 0) u = 0; else if (u > 1) u = 1;
        const rx = dx - sx * u, ry = dy - sy * u, d2 = rx * rx + ry * ry;
        if (d2 < best) { best = d2; bestK = k; bestU = u; bestSign = sx * dy - sy * dx >= 0 ? 1 : -1; }
      }
    }

    this.hitDist2 = best;
    this.hitBestK = bestK;
    if (bestK < 0) return false;

    const a = Math.sqrt(best);
    const s = segArcNorm[bestK] + bestU * segLen[bestK] * this.invArcTotal;
    const u = s * L;
    const shape = this.shape;
    const lutIdx = s <= 0 ? 0 : s >= 1 ? HW_LUT_SIZE - 1 : (s * (HW_LUT_SIZE - 1) + 0.5) | 0;
    const w = shape.hwLut[lutIdx] * L;
    this.hitS = s; this.hitV = a * bestSign; this.hitMargin = -1;

    const head = shape.head;
    if (head && u < L * (head.sweep + head.depth + head.notch)) {
      const r = a / (L * head.span);
      if (r <= 1) {
        const r2 = r * r;
        const front = L * head.sweep * r2 + L * head.notch * Math.max(0, 1 - r / 0.14);
        const depth = L * head.depth * (1 - 0.2 * r2 * r2);
        if (u >= front && u <= front + depth) {
          this.hitFlag = r > 0.84 ? FLAG_EYE : FLAG_BODY;
          this.hitShade = r > 0.84 ? 0 : 0.62 - 0.2 * r + (u < front + L * 0.012 ? 0.1 : 0);
          return true;
        }
      }
    }

    if (a <= w) {
      const across = a / (w || 1);
      this.hitMargin = w - a;
      const invLen = segInvLen[bestK];
      const bestNx = -segSy[bestK] * invLen * bestSign;
      const bestNy = segSx[bestK] * invLen * bestSign;
      const facing = (bestNx * -0.6 + bestNy * -0.8) * across;
      let shade = 0.58 - across * across * 0.42 + facing * 0.26;
      let flag = FLAG_BODY;
      if (s > shape.dorsal[0] && s < shape.dorsal[1] && across < 0.3) { flag = FLAG_RIDGE; shade = 1; }
      else if (s > shape.secondDorsal[0] && s < shape.secondDorsal[1] && across < 0.4) { if (shade < 0.82) shade = 0.82; }
      else if (shape.eye && s > shape.eye[0] && s < shape.eye[1] && across > 0.6) { flag = FLAG_EYE; shade = 0; }
      else if (s > shape.gills[0] && s < shape.gills[1] && across > 0.58) {
        if (Math.floor(((s - shape.gills[0]) / (shape.gills[1] - shape.gills[0])) * 5) % 2 === 0) shade *= 0.45;
      } else if (s < 0.05) { if (shade < 0.7) shade = 0.7; }
      else if (shape === SHAPES.zebra && s > 0.08 && s < 0.55 && (across < 0.1 || Math.abs(across - 0.6) < 0.08)) {
        if (shade < 0.8) shade = 0.8;
      } else if (this.marked(s, a * bestSign, L, across)) flag = FLAG_MARK;
      this.hitFlag = flag; this.hitShade = shade;
      return true;
    }

    const tip = bestSign > 0 ? this.finTipRight : this.finTipLeft;
    const [p0, p1, p2] = shape.pectoral;
    if (
      inTriangle(u, a, L * p0, 0, L * p1, 0, L * p2, tip) &&
      !(shape.falcate && inTriangle(u, a, L * p1, 0, L * (p1 + (p2 - p1) * 0.33), tip * 0.55, L * p2, tip))
    ) {
      this.hitFlag = this.marked(s, a * bestSign, L, 0) ? FLAG_MARK : FLAG_FIN;
      this.hitShade = 0.38 + 0.22 * (1 - clamp(a / tip, 0, 1));
      return true;
    }
    const [v0, v1, v2, vr] = shape.pelvic;
    if (
      inTriangle(u, a, L * v0, 0, L * v1, 0, L * v2, L * vr) ||
      (shape.caudal > 0 && inTriangle(u, a, L * 0.86, 0, L * 0.95, 0, L, L * shape.caudal))
    ) {
      this.hitFlag = FLAG_FIN; this.hitShade = 0.36;
      return true;
    }
    if (localK < 0) {
      const cr = this.curCellRadius, cd = this.curCellDiag;
      const finMax = this.finTipLeft > this.finTipRight ? this.finTipLeft : this.finTipRight;
      const bodyFar = a > w + cr * 1.45;
      const headFar = !head || u > L * (head.sweep + head.depth + head.notch) + cd || a > L * head.span + cr;
      const pectFar = u < L * p0 - cd || u > L * p2 + cd || a > finMax + cr;
      const pelvFar = u < L * v0 - cd || u > L * v2 + cd || a > L * vr + cr;
      const caudFar = shape.caudal <= 0 || u < L * 0.86 - cd || a > L * shape.caudal + cr;
      this.hitSkipSub = bodyFar && headFar && pectFar && pelvFar && caudFar;
    }
    return false;
  }

  private marked(s: number, v: number, L: number, across: number) {
    if (this.shape === SHAPES.tiger) {
      if (s < 0.2 || s > 0.9 || across > 0.85) return false;
      const bar = Math.sin(s * Math.PI * 18 + 0.35 * Math.sin((v / L) * 25 + s * 5));
      return bar > 0.65 - 0.5 * smoothstep(0.2, 0.42, s) + 0.4 * smoothstep(0.8, 0.9, s);
    }
    if (this.shape === SHAPES.zebra) {
      if (s < 0.07) return false;
      const gu = s / 0.06, gv = v / (L * 0.045), cu = Math.floor(gu), cv = Math.floor(gv);
      const dx = gu - cu - (hash3(cu, cv, this.sharkId) * 0.5 + 0.25);
      const dy = gv - cv - (hash3(cu, cv, this.sharkId + 11) * 0.5 + 0.25);
      return dx * dx + dy * dy < 0.08;
    }
    return false;
  }

  private rasterizeSharks(sharks: Shark[], t: number) {
    const {
      sharkStamp, sharkCells, sharkFlag, sharkShade, sharkKey, sharkDepth, sharkKind, sharkTone,
      spine, arc, segAx, segAy, segSx, segSy, segLen, segInvLen, segInvLen2, segArcNorm, segReach, rowSegs,
      cw, ch, cols, rows,
    } = this;
    const sFrame = ++this.sharkFrameId;
    if (sFrame === 0xffffffff) { sharkStamp.fill(0); this.sharkFrameId = 1; }
    const frameTag = this.sharkFrameId;
    let cellCount = 0;

    const cellDiag = Math.sqrt(cw * cw + ch * ch);
    const cellRadius = cellDiag * 0.5;
    this.curCellDiag = cellDiag;
    this.curCellRadius = cellRadius;
    const flickerClock = Math.floor(t * 6);
    const invCw09 = 1 / (cw * 0.9);

    for (let sIdx = 0; sIdx < sharks.length; sIdx++) {
      const sh = sharks[sIdx], L = sh.length, N = SHARK_NODES, n = sh.nodes;
      const swim = clamp(sh.speed / 60, 0.4, 1.4);
      const shape = SHAPES[sh.kind];
      this.shape = shape; this.sharkId = sh.id;
      const kindIndex = KIND_INDEX[sh.kind] ?? 0, toneIndex = sh.tone ?? 0;

      for (let k = 0; k < N; k++) {
        const a = k > 0 ? k - 1 : 0, b = k < N - 1 ? k + 1 : N - 1;
        let tx = n[a * 2] - n[b * 2], ty = n[a * 2 + 1] - n[b * 2 + 1];
        const tl = Math.sqrt(tx * tx + ty * ty) || 1;
        tx /= tl; ty /= tl;
        const off = L * 0.05 * SPINE_AMP_WEIGHT[k] * swim * Math.sin(sh.phase - SPINE_PHASE_OFFSET[k]);
        spine[k * 2] = n[k * 2] - ty * off;
        spine[k * 2 + 1] = n[k * 2 + 1] + tx * off;
      }

      arc[0] = 0;
      let minX = spine[0], maxX = spine[0], minY = spine[1], maxY = spine[1];
      for (let k = 0; k < N - 1; k++) {
        const ax = spine[k * 2], ay = spine[k * 2 + 1];
        const bx = spine[(k + 1) * 2], by = spine[(k + 1) * 2 + 1];
        if (bx < minX) minX = bx; else if (bx > maxX) maxX = bx;
        if (by < minY) minY = by; else if (by > maxY) maxY = by;
        const sx = bx - ax, sy = by - ay, len2 = sx * sx + sy * sy || 1, len = Math.sqrt(len2);
        segAx[k] = ax; segAy[k] = ay; segSx[k] = sx; segSy[k] = sy;
        segLen[k] = len; segInvLen[k] = 1 / len; segInvLen2[k] = 1 / len2;
        arc[k + 1] = arc[k] + len;
      }
      this.arcTotal = arc[N - 1] || 1;
      this.invArcTotal = 1 / this.arcTotal;

      const bank = clamp(sh.turn * 0.45, -0.35, 0.35);
      const flex = 1 + 0.06 * Math.sin(sh.phase * 0.5);
      this.finTipRight = L * shape.pectoral[3] * flex * (1 - bank);
      this.finTipLeft = L * shape.pectoral[3] * flex * (1 + bank);

      const [pect0, , pect2] = shape.pectoral;
      const tipMax = this.finTipLeft > this.finTipRight ? this.finTipLeft : this.finTipRight;
      const headSpan = shape.head ? L * shape.head.span : 0;
      const caudalReach = L * shape.caudal;
      const hwLut = shape.hwLut;
      let reach = 0;
      for (let k = 0; k < N - 1; k++) {
        const ua = arc[k] * this.invArcTotal, ub = arc[k + 1] * this.invArcTotal;
        segArcNorm[k] = ua;
        const hwa = hwLut[(ua * (HW_LUT_SIZE - 1) + 0.5) | 0];
        const hwb = hwLut[(ub * (HW_LUT_SIZE - 1) + 0.5) | 0];
        let ext = (hwa > hwb ? hwa : hwb) * L;
        if (tipMax > 0 && ub > pect0 && ub < pect2) {
          const finExt = (tipMax * (ub - pect0)) / (pect2 - pect0);
          if (finExt > ext) ext = finExt;
        }
        if (caudalReach > 0 && ub > 0.86) {
          const cExt = (caudalReach * (ub - 0.86)) / 0.14;
          if (cExt > ext) ext = cExt;
        }
        if (headSpan > 0 && ub < 0.3 && headSpan > ext) ext = headSpan;
        ext += cw;
        segReach[k] = ext;
        if (ext > reach) reach = ext;
      }

      const c0 = Math.max(0, Math.floor((minX - reach) / cw));
      const c1 = Math.min(cols - 1, Math.floor((maxX + reach) / cw));
      const r0 = Math.max(0, Math.floor((minY - reach) / ch));
      const r1 = Math.min(rows - 1, Math.floor((maxY + reach) / ch));
      if (c0 > c1 || r0 > r1) continue;

      const skipD2 = (reach + cellDiag) * (reach + cellDiag);

      for (let r = r0; r <= r1; r++) {
        const py = r * ch + ch * 0.5;
        let rowC0 = cols, rowC1 = -1, rSegCount = 0;
        for (let k = 0; k < N - 1; k++) {
          const ext = segReach[k], ay = segAy[k], by = ay + segSy[k];
          if (py < (ay < by ? ay : by) - ext || py > (ay < by ? by : ay) + ext) continue;
          rowSegs[rSegCount++] = k;
          const ax = segAx[k], bx = ax + segSx[k];
          const lo = Math.floor(((ax < bx ? ax : bx) - ext) / cw);
          const hi = Math.floor(((ax < bx ? bx : ax) + ext) / cw);
          if (lo < rowC0) rowC0 = lo;
          if (hi > rowC1) rowC1 = hi;
        }
        if (rSegCount === 0 || rowC1 < rowC0) continue;
        this.rowSegCount = rSegCount;
        const cStart = rowC0 > c0 ? rowC0 : c0, cEnd = rowC1 < c1 ? rowC1 : c1;
        const rowBase = r * cols;

        for (let c = cStart; c <= cEnd; c++) {
          const x = c * cw, y = r * ch;
          this.hitSkipSub = false;
          const centerHit = this.sampleShark(x + cw * 0.5, y + ch * 0.5, L, skipD2, -1);
          const bestK = this.hitBestK;
          if (!centerHit && (bestK < 0 || this.hitSkipSub)) continue;
          const flag = this.hitFlag, shade = this.hitShade, s = this.hitS, v = this.hitV, margin = this.hitMargin;

          let coverage: number;
          if (centerHit && margin > cellRadius) {
            coverage = 1;
          } else {
            let hits = centerHit ? 1 : 0;
            for (let k = 0; k < SUBSAMPLES.length; k += 2) {
              if (this.sampleShark(x + SUBSAMPLES[k] * cw, y + SUBSAMPLES[k + 1] * ch, L, skipD2, bestK)) hits++;
            }
            if (hits === 0) continue;
            coverage = hits * 0.2;
          }

          const i = rowBase + c;
          if (sharkStamp[i] !== frameTag) { sharkStamp[i] = frameTag; sharkCells[cellCount++] = i; }
          sharkKey[i] = (hash3(Math.round(s * 52), Math.round(v * invCw09), sh.id) * 4294967295) >>> 0;
          sharkDepth[i] = sh.depth; sharkKind[i] = kindIndex; sharkTone[i] = toneIndex;

          if (centerHit && coverage >= 0.6) {
            sharkFlag[i] = flag;
            sharkShade[i] = clamp(shade + (hash3(c, r, flickerClock) - 0.5) * 0.06, 0, 1);
          } else {
            sharkFlag[i] = FLAG_EDGE;
            sharkShade[i] = coverage;
          }
        }
      }
    }
    this.sharkCellCount = cellCount;
  }

  private drawSharks(t: number) {
    const count = this.sharkCellCount;
    if (count === 0) return;

    const {
      ctx, cols, cw, ch,
      sharkCells, sharkFlag, sharkShade, sharkKey, sharkDepth, sharkKind, sharkTone,
      blockBuckets, blockActive, edgeBuckets, edgeActive,
      cutHeavyX, cutHeavyY, cutHeavyC, cutSoftX, cutSoftY, cutSoftC,
      fgX, fgY, fgCode, fgRow,
      atlasReady, atlas, atlasCellW, atlasCellH,
    } = this;

    let bActiveCount = 0;
    let eActiveCount = 0;
    cutHeavyX.length = cutHeavyY.length = cutHeavyC.length = 0;
    cutSoftX.length = cutSoftY.length = cutSoftC.length = 0;
    fgX.length = fgY.length = fgCode.length = fgRow.length = 0;

    const halfCw = cw * 0.5, halfCh1 = ch * 0.5 + 1;
    const blockW = cw - 1, blockH = ch - 1;
    const t24 = t * 2.4;
    const tonesLen = TONE_TINTS.length;
    const accentsLen = this.accentStyles.length;

    for (let idx = 0; idx < count; idx++) {
      const i = sharkCells[idx];
      const flag = sharkFlag[i];
      const x = (i % cols) * cw, y = ((i / cols) | 0) * ch;
      const key = sharkKey[i], shade = sharkShade[i];
      const dim = 0.7 + 0.3 * sharkDepth[i];
      const kindIdx = sharkKind[i], toneIdx = sharkTone[i];
      const kt = kindIdx * tonesLen + toneIdx;
      const roll = hash3(key, Math.floor(t24 + (key % 997) / 97), 7);

      if (flag === FLAG_EDGE) {
        const set = shade >= 0.5 ? EDGE_HEAVY_CODES : EDGE_LIGHT_CODES;
        const code = set[(key >>> 8) % set.length];
        if (roll < 0.07 && atlasReady) {
          fgX.push(x); fgY.push(y); fgCode.push(code); fgRow.push(ATLAS_ROW_ACCENT0 + (key % accentsLen));
        } else {
          const eSlot = roll < 0.07
            ? EDGE_BASE_SLOTS + (key % accentsLen)
            : kt * EDGE_LEVELS + clamp(Math.round((((70 + shade * 80) * dim - 40) / 120) * (EDGE_LEVELS - 1)), 0, EDGE_LEVELS - 1);
          let eb = edgeBuckets[eSlot];
          if (!eb) { eb = []; edgeBuckets[eSlot] = eb; }
          if (eb.length === 0) edgeActive[eActiveCount++] = eSlot;
          eb.push(x, y, code);
        }
        continue;
      }

      let level: number, code: number;
      if (flag === FLAG_RIDGE) { level = 226; code = RIDGE_CODES[(key >>> 8) % RIDGE_CODES.length]; }
      else if (flag === FLAG_EYE) { level = 12; code = CODE_EYE; }
      else if (flag === FLAG_MARK) { level = 24 + shade * 22; code = MARK_CODES[(key >>> 8) % MARK_CODES.length]; }
      else if (flag === FLAG_FIN) { level = 40 + shade * 120; code = FIN_CODES[(key >>> 8) % FIN_CODES.length]; }
      else {
        level = 46 + shade * 160;
        const jitter = ((key >>> 4) % 3) - 1;
        code = SKIN_CODES[clamp(Math.floor((1 - shade) * 8.99) + jitter, 0, SKIN_CODES.length - 1)];
      }

      const bSlot = kt * BLOCK_LEVELS + clamp(Math.round(((level * dim) / 255) * (BLOCK_LEVELS - 1)), 0, BLOCK_LEVELS - 1);
      let bb = blockBuckets[bSlot];
      if (!bb) { bb = []; blockBuckets[bSlot] = bb; }
      if (bb.length === 0) blockActive[bActiveCount++] = bSlot;
      bb.push(x + 1, y + 1);

      if (flag === FLAG_EYE) { fgX.push(x); fgY.push(y); fgCode.push(code); fgRow.push(ATLAS_ROW_EYE); }
      else if (flag === FLAG_MARK) { fgX.push(x); fgY.push(y); fgCode.push(code); fgRow.push(-(kt + 1)); }
      else if (roll < 0.09) { fgX.push(x); fgY.push(y); fgCode.push(code); fgRow.push(ATLAS_ROW_ACCENT0 + (key % accentsLen)); }
      else if (roll < 0.13) { fgX.push(x); fgY.push(y); fgCode.push(code); fgRow.push(ATLAS_ROW_WHITE); }
      else if (shade > 0.55) { cutHeavyX.push(x); cutHeavyY.push(y); cutHeavyC.push(code); }
      else { cutSoftX.push(x); cutSoftY.push(y); cutSoftC.push(code); }
    }
    this.blockActiveCount = bActiveCount;
    this.edgeActiveCount = eActiveCount;

    // Pass 1: Style-bucketed shark skin blocks (integer device-pixel rects for crisp 1:1 Skia fill)
    const dpr = this.dpr;
    const pBlockW = Math.max(1, Math.round(blockW * dpr));
    const pBlockH = Math.max(1, Math.round(blockH * dpr));
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (let s = 0; s < bActiveCount; s++) {
      const slot = blockActive[s];
      const coords = blockBuckets[slot]!;
      ctx.fillStyle = this.styleForBlockSlot(slot);
      for (let k = 0; k < coords.length; k += 2) {
        ctx.fillRect((coords[k] * dpr + 0.5) | 0, (coords[k + 1] * dpr + 0.5) | 0, pBlockW, pBlockH);
      }
      coords.length = 0;
    }

    // Pass 2: Batched destination-out interior glyphs via 1:1 integer-pixel sprite atlas blit
    if (cutHeavyX.length > 0 || cutSoftX.length > 0 || fgX.length > 0) {
      ctx.globalCompositeOperation = "destination-out";
      if (atlasReady && atlas) {
        const sy = ATLAS_ROW_BLACK * atlasCellH;
        if (cutHeavyX.length > 0) {
          ctx.globalAlpha = 0.9;
          for (let k = 0; k < cutHeavyX.length; k++) {
            ctx.drawImage(atlas, cutHeavyC[k] * atlasCellW, sy, atlasCellW, atlasCellH, (cutHeavyX[k] * dpr + 0.5) | 0, (cutHeavyY[k] * dpr + 0.5) | 0, atlasCellW, atlasCellH);
          }
        }
        if (cutSoftX.length > 0) {
          ctx.globalAlpha = 0.82;
          for (let k = 0; k < cutSoftX.length; k++) {
            ctx.drawImage(atlas, cutSoftC[k] * atlasCellW, sy, atlasCellW, atlasCellH, (cutSoftX[k] * dpr + 0.5) | 0, (cutSoftY[k] * dpr + 0.5) | 0, atlasCellW, atlasCellH);
          }
        }
        if (fgX.length > 0) {
          ctx.globalAlpha = 1;
          for (let k = 0; k < fgX.length; k++) {
            ctx.drawImage(atlas, fgCode[k] * atlasCellW, sy, atlasCellW, atlasCellH, (fgX[k] * dpr + 0.5) | 0, (fgY[k] * dpr + 0.5) | 0, atlasCellW, atlasCellH);
          }
        }
        ctx.globalAlpha = 1;
      } else {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        if (cutHeavyX.length > 0) {
          ctx.fillStyle = "rgba(0,0,0,0.90)";
          for (let k = 0; k < cutHeavyX.length; k++) ctx.fillText(ATLAS_CHARS[cutHeavyC[k]], cutHeavyX[k] + halfCw, cutHeavyY[k] + halfCh1);
        }
        if (cutSoftX.length > 0) {
          ctx.fillStyle = "rgba(0,0,0,0.82)";
          for (let k = 0; k < cutSoftX.length; k++) ctx.fillText(ATLAS_CHARS[cutSoftC[k]], cutSoftX[k] + halfCw, cutSoftY[k] + halfCh1);
        }
        if (fgX.length > 0) {
          ctx.fillStyle = "rgba(0,0,0,1)";
          for (let k = 0; k < fgX.length; k++) ctx.fillText(ATLAS_CHARS[fgCode[k]], fgX[k] + halfCw, fgY[k] + halfCh1);
        }
        ctx.setTransform(1, 0, 0, 1, 0, 0);
      }
      ctx.globalCompositeOperation = "source-over";
    }

    // Pass 3: Bright/accent/eye/mark glyphs (1:1 integer atlas blit; text fallback for marks)
    let inLogical = false;
    let lastFill = "";
    for (let k = 0; k < fgX.length; k++) {
      const aRow = fgRow[k];
      if (atlasReady && atlas && aRow >= 0) {
        if (inLogical) { ctx.setTransform(1, 0, 0, 1, 0, 0); inLogical = false; }
        ctx.drawImage(atlas, fgCode[k] * atlasCellW, aRow * atlasCellH, atlasCellW, atlasCellH, (fgX[k] * dpr + 0.5) | 0, (fgY[k] * dpr + 0.5) | 0, atlasCellW, atlasCellH);
      } else {
        if (!inLogical) { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); inLogical = true; }
        const st = aRow < 0
          ? this.styleForMarkSlot(-aRow - 1)
          : aRow === ATLAS_ROW_EYE ? this.eyeGlyphStyle
          : aRow === ATLAS_ROW_WHITE ? this.whiteStyle
          : this.accentStyles[aRow - ATLAS_ROW_ACCENT0];
        if (st !== lastFill) { ctx.fillStyle = st; lastFill = st; }
        ctx.fillText(ATLAS_CHARS[fgCode[k]], fgX[k] + halfCw, fgY[k] + halfCh1);
      }
    }

    // Pass 4: Style-bucketed edge silhouette glyphs
    if (eActiveCount > 0) {
      if (!inLogical) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      for (let s = 0; s < eActiveCount; s++) {
        const slot = edgeActive[s];
        const data = edgeBuckets[slot]!;
        ctx.fillStyle = this.styleForEdgeSlot(slot);
        for (let k = 0; k < data.length; k += 3) {
          ctx.fillText(ATLAS_CHARS[data[k + 2]], data[k] + halfCw, data[k + 1] + halfCh1);
        }
        data.length = 0;
      }
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // ── fish, wake dots, heat ──────────────────────────────────────────

  private markFish(world: World) {
    const { fishStamp, fishBuckets, sharkStamp, sharkFrameId, cols, rows, cw, ch } = this;
    const frame = ++this.frameId;
    if (frame === 0xffffffff) { fishStamp.fill(0); this.frameId = 1; }
    const fTag = this.frameId;
    for (let b = 0; b < fishBuckets.length; b++) fishBuckets[b].length = 0;
    const fish = world.fish;
    if (fish.length === 0) return;
    const invCw = 1 / cw, invCh = 1 / ch;
    for (let pass = 0; pass < 2; pass++) {
      for (let idx = 0; idx < fish.length; idx++) {
        const f = fish[idx];
        if (!f.alive || (f.depth > 0.78 ? 0 : 1) !== pass) continue;
        const c = Math.floor(f.x * invCw), r = Math.floor(f.y * invCh);
        if (c < 0 || r < 0 || c >= cols || r >= rows) continue;
        const i = r * cols + c;
        if (fishStamp[i] === fTag || sharkStamp[i] === sharkFrameId) continue;
        fishStamp[i] = fTag;
        const glint = clamp(Math.abs(f.turn) / 3.5, 0, 1);
        const v = 0.3 + (0.4 * (f.depth - 0.55)) / 0.45 + 0.3 * (glint > f.alarm ? glint : f.alarm);
        fishBuckets[clamp(Math.floor(v * FISH_ALPHAS.length), 0, FISH_ALPHAS.length - 1)].push(i);
      }
    }
  }

  private drawFish() {
    const { ctx, cw, ch, dpr, cols, fishBuckets, fishStyles } = this;
    const dashW = Math.max(2, Math.round(cw * 0.44 * dpr));
    const dashH = Math.max(1, Math.round(ch * 0.1 * dpr));
    const offX = (cw * 0.5 * dpr - dashW * 0.5) + 0.5;
    const offY = ((ch * 0.5 + 0.5) * dpr - dashH * 0.5) + 0.5;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (let b = 0; b < fishBuckets.length; b++) {
      const bucket = fishBuckets[b];
      if (bucket.length === 0) continue;
      ctx.fillStyle = fishStyles[b];
      for (let k = 0; k < bucket.length; k++) {
        const i = bucket[k];
        ctx.fillRect(((i % cols) * cw * dpr + offX) | 0, ((((i / cols) | 0) * ch) * dpr + offY) | 0, dashW, dashH);
      }
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private drawHeat() {
    const { ctx, heat, heatCells, heatCount, cols, cw, ch, heatHotStyles, heatCoolStyles } = this;
    const halfCw = cw * 0.5, halfCh1 = ch * 0.5 + 1;
    let lastFill = "";
    for (let k = 0; k < heatCount; k++) {
      const i = heatCells[k], h = heat[i];
      if (h < 0.08) continue;
      const style = h > 0.5
        ? heatHotStyles[clamp(Math.floor(((h - 0.5) / 0.5) * (HEAT_LEVELS - 1)), 0, HEAT_LEVELS - 1)]
        : heatCoolStyles[clamp(Math.floor(((h - 0.08) / 0.42) * (HEAT_LEVELS - 1)), 0, HEAT_LEVELS - 1)];
      if (style !== lastFill) { ctx.fillStyle = style; lastFill = style; }
      ctx.fillText(h > 0.6 ? "*" : "·", (i % cols) * cw + halfCw, ((i / cols) | 0) * ch + halfCh1);
    }
  }

  private drawWakeDots() {
    const { ctx, cols, rows, cw, ch, energy, rowMinC, rowMaxC, sharkStamp, sharkFrameId, fishStamp, frameId, wakeBuckets, wakeStyles } = this;
    for (let b = 0; b < ALPHA_LEVELS; b++) wakeBuckets[b].length = 0;
    let any = false;
    for (let r = 0; r < rows; r++) {
      const hi = rowMaxC[r];
      if (hi < 0) continue;
      const lo = rowMinC[r], rowBase = r * cols;
      for (let c = lo; c <= hi; c++) {
        const i = rowBase + c, e = energy[i];
        if (e <= 0.45 || sharkStamp[i] === sharkFrameId || fishStamp[i] === frameId) continue;
        wakeBuckets[clamp(Math.floor((e - 0.45) * 5), 0, ALPHA_LEVELS - 1)].push(i);
        any = true;
      }
    }
    if (!any) return;
    const size = Math.max(2, Math.round(cw * 0.19)) + 1;
    const offX = cw * 0.66 - size * 0.5, offY = ch * 0.64 - size * 0.5;
    for (let b = 0; b < ALPHA_LEVELS; b++) {
      const bucket = wakeBuckets[b];
      if (bucket.length === 0) continue;
      ctx.fillStyle = wakeStyles[b];
      for (let k = 0; k < bucket.length; k++) {
        const i = bucket[k];
        ctx.fillRect(Math.round((i % cols) * cw + offX), Math.round(((i / cols) | 0) * ch + offY), size, size);
      }
    }
  }
}
