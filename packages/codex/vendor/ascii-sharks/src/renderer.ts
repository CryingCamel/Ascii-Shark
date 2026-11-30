/**
 * Draws the World as a grid of ASCII cells directly onto a transparent 2D canvas:
 *   1. static grid is rendered at 0 FPS via CSS background on the host canvas
 *   2. a sparse wake field that diffuses where things swim, lighting the dots cyan
 *   3. fish as minimal ASCII dashes, one per cell, glinting on hard turns
 *   4. sharks rasterised cell-by-cell with supersampled edges: shaded blocks,
 *      batched destination-out interior glyphs, and shimmering accent colours
 *
 * 2026-11-30: optimized for low CPU/GPU usage (direct transparent 2D palette
 * matching the legacy light/dark WebGL composite, zero per-frame texSubImage2D,
 * sparse wake diffusion, frame-stamped shark cell list, color LUT caching, and
 * batched Canvas 2D state draws).
 */
import { clamp, hash3, smoothstep } from "./math";
import { SHARK_NODES, type Shark, type SharkKind, type World } from "./world";

export type RenderTheme = "light" | "dark";

const ALPHA_LEVELS = 6;
const FISH_ALPHAS = [0.28, 0.42, 0.58, 0.74, 0.9];
const FISH_TINTS: readonly [number, number, number][] = [
  [189, 219, 222], [204, 222, 239], [204, 214, 247], [222, 211, 243], [242, 225, 201],
];

// Dot colour classes: blue, green, red, pale; the last entry is the cyan wake.
const DOT_RGB: readonly [number, number, number][] = [
  [48, 52, 235],
  [52, 205, 60],
  [228, 50, 44],
  [190, 212, 255],
  [123, 224, 229],
];
const DOT_BASE_ALPHA = [1, 1, 1, 1, 1];
const WAKE = DOT_RGB.length - 1;

const ACCENTS_RGB: readonly [number, number, number][] = [
  [211, 165, 109], // #d3a56d
  [196, 145, 150], // #c49196
  [173, 139, 211], // #ad8bd3
  [96, 187, 182],  // #60bbb6
  [128, 188, 163], // #80bca3
  [112, 151, 211], // #7097d3
  [193, 181, 129], // #c1b581
];

/**
 * Per-shark skin tones, multiplied onto the species tint. Index 0 keeps the
 * species look; the rest shift the hide warm, cool or violet. The order must
 * match SHARK_TONES in the plugin's settings module.
 */
export const TONE_TINTS: readonly (readonly [number, number, number])[] = [
  [1, 1, 1],
  [0.72, 1.06, 1.02],
  [0.8, 0.9, 1.22],
  [1.04, 0.78, 1.2],
  [1.18, 0.98, 0.66],
  [1.2, 0.78, 0.74],
];

// Sparse glyphs on bright skin, dense glyphs in shadow, so the texture
// reinforces the shading instead of fighting it.
const SKIN_RAMP = ":;t%SX8#@";
const FIN_GLYPHS = "%;tS:";
const RIDGE_GLYPHS = "@8%";
const EDGE_HEAVY = ":;";
const EDGE_LIGHT = ".',`";

const FLAG_BODY = 1;
const FLAG_EDGE = 2;
const FLAG_FIN = 3;
const FLAG_RIDGE = 4;
const FLAG_EYE = 5;
/** Dark skin markings: tiger bars, zebra-shark spots. */
const FLAG_MARK = 6;
const MARK_GLYPHS = "#%@";

// Sub-cell sample offsets for anti-aliased silhouettes.
const SUBSAMPLES = [0.25, 0.3, 0.75, 0.3, 0.25, 0.72, 0.75, 0.72];

// Precomputed travelling-wave weights along the fixed SHARK_NODES spine.
const SPINE_AMP_WEIGHT = new Float32Array(SHARK_NODES);
const SPINE_PHASE_OFFSET = new Float32Array(SHARK_NODES);
for (let k = 0; k < SHARK_NODES; k++) {
  const s = k / (SHARK_NODES - 1);
  SPINE_AMP_WEIGHT[k] = 0.1 + 0.9 * Math.pow(s, 1.8);
  SPINE_PHASE_OFFSET[k] = s * 5.2;
}

const BLOCK_LEVELS = 64;
const EDGE_LEVELS = 32;
const HEAT_LEVELS = 16;

/**
 * Exact algebraic equivalent of the legacy WebGL transparent composite shader:
 * maps an RGB ink value drawn on #000 to an unpremultiplied RGBA string whose
 * premultiplied output (after CSS canvas opacity = strength) matches pixel-for-pixel.
 */
export function inkToRgba(
  r: number,
  g: number,
  b: number,
  dark: boolean,
  tintR: number,
  tintG: number,
  tintB: number,
): string {
  const cr = r < 0 ? 0 : r > 255 ? 255 : r;
  const cg = g < 0 ? 0 : g > 255 ? 255 : g;
  const cb = b < 0 ? 0 : b > 255 ? 255 : b;
  const cov = cr > cg ? (cr > cb ? cr : cb) : (cg > cb ? cg : cb);
  if (cov <= 0.5) return "rgba(0,0,0,0)";
  const invCov = 255 / cov;
  let or: number;
  let og: number;
  let ob: number;
  if (dark) {
    or = cr * invCov * tintR;
    og = cg * invCov * tintG;
    ob = cb * invCov * tintB;
  } else {
    const darkest = cr < cg ? (cr < cb ? cr : cb) : (cg < cb ? cg : cb);
    const lr = 0.14 * (cov - cr) + 0.86 * (cr - darkest);
    const lg = 0.14 * (cov - cg) + 0.86 * (cg - darkest);
    const lb = 0.14 * (cov - cb) + 0.86 * (cb - darkest);
    or = lr * invCov * tintR;
    og = lg * invCov * tintG;
    ob = lb * invCov * tintB;
  }
  const a = cov / 255;
  return `rgba(${Math.round(or)},${Math.round(og)},${Math.round(ob)},${a.toFixed(3)})`;
}

/** Classic top-down half-width at s ∈ [0, 1] (snout → tail), as a fraction of length. */
function classicHalfWidth(s: number) {
  if (s < 0.13) return 0.09 * Math.pow(Math.sin(((s / 0.13) * Math.PI) / 2), 0.95);
  if (s < 0.3) return 0.09 + 0.016 * smoothstep(0.13, 0.3, s);
  if (s < 0.84) return 0.019 + 0.087 * Math.pow(1 - (s - 0.3) / 0.54, 1.25);
  const k = (s - 0.84) / 0.16;
  return 0.019 * (1 - k) + 0.012 * Math.sin(k * Math.PI);
}

/** Body outline and fin layout per species. All values are fractions of length. */
interface SharkShape {
  halfWidth: (s: number) => number;
  /** Pectoral fin: leading root, trailing root, tip position along the body, and reach. */
  pectoral: [number, number, number, number];
  /** Notched (falcate) trailing edge on the pectorals. */
  falcate: boolean;
  /** Pelvic fins: leading root, trailing root, tip, reach. */
  pelvic: [number, number, number, number];
  /** Forked caudal fin reach, or 0 when the tail is a ribbon (zebra shark). */
  caudal: number;
  dorsal: [number, number];
  secondDorsal: [number, number];
  /**
   * Hammerheads' cephalofoil: half-span, how far its tips sweep back, its depth, and the
   * notch in the middle of the front edge. All fractions of length; absent for other sharks.
   */
  head?: { span: number; sweep: number; depth: number; notch: number };
  /** null when the eyes sit somewhere else (hammerhead: on the cephalofoil tips). */
  eye: [number, number] | null;
  gills: [number, number];
  /** Skin colour multipliers (r, g, b). */
  tint: [number, number, number];
}

const SHAPES: Record<SharkKind, SharkShape> = {
  classic: {
    halfWidth: classicHalfWidth,
    pectoral: [0.15, 0.43, 0.55, 0.26],
    falcate: true,
    pelvic: [0.57, 0.65, 0.69, 0.085],
    caudal: 0.085,
    dorsal: [0.33, 0.47],
    secondDorsal: [0.71, 0.76],
    eye: [0.1, 0.14],
    gills: [0.19, 0.29],
    tint: [0.89, 0.95, 1.10],
  },
  hammerhead: {
    halfWidth: (s) => {
      if (s < 0.06) return 0.045;
      if (s < 0.3) return 0.045 + 0.061 * smoothstep(0.06, 0.3, s);
      return classicHalfWidth(s) * 0.92;
    },
    head: { span: 0.17, sweep: 0.035, depth: 0.09, notch: 0 },
    pectoral: [0.17, 0.4, 0.5, 0.22],
    falcate: true,
    pelvic: [0.56, 0.63, 0.67, 0.075],
    caudal: 0.11,
    dorsal: [0.28, 0.44],
    secondDorsal: [0.7, 0.74],
    eye: null,
    gills: [0.16, 0.26],
    tint: [0.83, 1.02, 1.03],
  },
  tiger: {
    halfWidth: (s) => {
      if (s < 0.13) return 0.1 * Math.pow(Math.sin(((s / 0.13) * Math.PI) / 2), 0.45);
      if (s < 0.3) return 0.1 + 0.014 * smoothstep(0.13, 0.3, s);
      if (s < 0.84) return 0.019 + 0.095 * Math.pow(1 - (s - 0.3) / 0.54, 1.2);
      const k = (s - 0.84) / 0.16;
      return 0.019 * (1 - k) + 0.012 * Math.sin(k * Math.PI);
    },
    pectoral: [0.15, 0.42, 0.53, 0.25],
    falcate: true,
    pelvic: [0.57, 0.65, 0.69, 0.085],
    caudal: 0.095,
    dorsal: [0.33, 0.46],
    secondDorsal: [0.71, 0.75],
    eye: [0.08, 0.12],
    gills: [0.19, 0.28],
    tint: [1.02, 0.95, 0.84],
  },
  zebra: {
    halfWidth: (s) => {
      if (s < 0.1) return 0.075 * Math.pow(Math.sin(((s / 0.1) * Math.PI) / 2), 0.7);
      if (s < 0.28) return 0.075 + 0.025 * smoothstep(0.1, 0.28, s);
      if (s < 0.55) return 0.022 + 0.078 * Math.pow(1 - (s - 0.28) / 0.27, 1.1);
      const k = (s - 0.55) / 0.45;
      return 0.022 * (1 - k * k) + 0.012 * Math.sin(k * Math.PI);
    },
    pectoral: [0.12, 0.3, 0.36, 0.19],
    falcate: false,
    pelvic: [0.42, 0.48, 0.51, 0.065],
    caudal: 0,
    dorsal: [0.36, 0.44],
    secondDorsal: [0.49, 0.53],
    eye: [0.06, 0.09],
    gills: [0.13, 0.2],
    tint: [1.08, 0.97, 0.74],
  },
  greathammer: {
    halfWidth: (s) => {
      if (s < 0.05) return 0.04;
      if (s < 0.3) return 0.04 + 0.07 * smoothstep(0.05, 0.3, s);
      return classicHalfWidth(s) * 0.95;
    },
    head: { span: 0.21, sweep: 0.006, depth: 0.085, notch: 0.014 },
    pectoral: [0.16, 0.38, 0.49, 0.24],
    falcate: true,
    pelvic: [0.55, 0.62, 0.67, 0.085],
    caudal: 0.13,
    dorsal: [0.24, 0.45],
    secondDorsal: [0.68, 0.74],
    eye: null,
    gills: [0.15, 0.25],
    tint: [0.86, 0.93, 1.02],
  },
  mako: {
    halfWidth: (s) => {
      if (s < 0.17) return 0.088 * Math.pow(Math.sin(((s / 0.17) * Math.PI) / 2), 1.5);
      if (s < 0.32) return 0.088 + 0.012 * smoothstep(0.17, 0.32, s);
      if (s < 0.86) return 0.014 + 0.086 * Math.pow(1 - (s - 0.32) / 0.54, 1.45);
      const k = (s - 0.86) / 0.14;
      return 0.014 * (1 - k) + 0.01 * Math.sin(k * Math.PI);
    },
    pectoral: [0.18, 0.4, 0.5, 0.21],
    falcate: true,
    pelvic: [0.58, 0.64, 0.68, 0.06],
    caudal: 0.13,
    dorsal: [0.34, 0.45],
    secondDorsal: [0.76, 0.79],
    eye: [0.11, 0.15],
    gills: [0.2, 0.3],
    tint: [0.77, 0.92, 1.20],
  },
  thresher: {
    halfWidth: (s) => {
      if (s < 0.08) return 0.07 * Math.pow(Math.sin(((s / 0.08) * Math.PI) / 2), 0.75);
      if (s < 0.2) return 0.07 + 0.02 * smoothstep(0.08, 0.2, s);
      if (s < 0.48) return 0.012 + 0.078 * Math.pow(1 - (s - 0.2) / 0.28, 1.3);
      const k = (s - 0.48) / 0.52;
      return 0.012 * (1 - k) + 0.006 * Math.sin(k * Math.PI * 0.9) + 0.002;
    },
    pectoral: [0.12, 0.27, 0.36, 0.2],
    falcate: true,
    pelvic: [0.37, 0.41, 0.44, 0.045],
    caudal: 0,
    dorsal: [0.24, 0.32],
    secondDorsal: [0.45, 0.47],
    eye: [0.05, 0.1],
    gills: [0.11, 0.18],
    tint: [1.0, 0.9, 1.08],
  },
  nurse: {
    halfWidth: (s) => {
      if (s < 0.08) return 0.085 * Math.pow(Math.sin(((s / 0.08) * Math.PI) / 2), 0.4);
      if (s < 0.3) return 0.085 + 0.02 * smoothstep(0.08, 0.3, s);
      if (s < 0.72) return 0.022 + 0.083 * Math.pow(1 - (s - 0.3) / 0.42, 1.1);
      const k = (s - 0.72) / 0.28;
      return 0.022 * (1 - k * k) + 0.014 * Math.sin(k * Math.PI);
    },
    pectoral: [0.16, 0.34, 0.4, 0.17],
    falcate: false,
    pelvic: [0.45, 0.52, 0.55, 0.075],
    caudal: 0,
    dorsal: [0.5, 0.58],
    secondDorsal: [0.63, 0.69],
    eye: [0.05, 0.075],
    gills: [0.14, 0.22],
    tint: [1.1, 0.96, 0.76],
  },
};

const KINDS = Object.keys(SHAPES) as SharkKind[];
const KIND_INDEX: Record<SharkKind, number> = Object.fromEntries(
  KINDS.map((k, i) => [k, i]),
) as Record<SharkKind, number>;

function inTriangle(
  px: number, py: number,
  ax: number, ay: number, bx: number, by: number, cx: number, cy: number,
) {
  const d1 = (px - bx) * (ay - by) - (ax - bx) * (py - by);
  const d2 = (px - cx) * (by - cy) - (bx - cx) * (py - cy);
  const d3 = (px - ax) * (cy - ay) - (cx - ax) * (py - ay);
  const neg = d1 < 0 || d2 < 0 || d3 < 0;
  const pos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(neg && pos);
}

/** Visible dark-grey cell grid, snapped to device pixels. Kept for compatibility. */
export function paintGrid(g: CanvasRenderingContext2D, W: number, H: number, cw: number, ch: number, dpr: number) {
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.strokeStyle = "rgba(255,255,255,0.055)";
  g.lineWidth = 1;
  g.beginPath();
  for (let c = 0; c <= Math.ceil(W / cw); c++) {
    const x = Math.round(c * cw * dpr) + 0.5;
    g.moveTo(x, 0);
    g.lineTo(x, H * dpr);
  }
  for (let r = 0; r <= Math.ceil(H / ch); r++) {
    const y = Math.round(r * ch * dpr) + 0.5;
    g.moveTo(0, y);
    g.lineTo(W * dpr, y);
  }
  g.stroke();
}

export class AsciiRenderer {
  private ctx: CanvasRenderingContext2D;
  private dpr = 1;
  private width = 0;
  private height = 0;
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

  // Sparse wake & heat fields.
  private energy = new Float32Array(0);
  private energyTmp = new Float32Array(0);
  private energyRowHas = new Uint8Array(0);
  private energyRowNext = new Uint8Array(0);
  private energyRowDirty = new Uint8Array(0);
  private tmpRowDirty = new Uint8Array(0);
  private heat = new Float32Array(0);
  private hasHeat = false;
  private wakeBuckets: number[][] = Array.from({ length: ALPHA_LEVELS }, () => []);
  private wakeStyles: string[] = [];

  // Frame-stamped shark grid + compact active-cell list.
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

  // Scratch draw queues to batch fillText by composite/style without per-frame allocations.
  private darkCutHeavyX: number[] = [];
  private darkCutHeavyY: number[] = [];
  private darkCutHeavyG: string[] = [];
  private darkCutSoftX: number[] = [];
  private darkCutSoftY: number[] = [];
  private darkCutSoftG: string[] = [];
  private fgInteriorX: number[] = [];
  private fgInteriorY: number[] = [];
  private fgInteriorG: string[] = [];
  private fgInteriorC: string[] = [];
  private edgeX: number[] = [];
  private edgeY: number[] = [];
  private edgeG: string[] = [];
  private edgeC: string[] = [];

  private spine = new Float32Array(SHARK_NODES * 2);
  private arc = new Float32Array(SHARK_NODES);
  private arcTotal = 1;
  private shape = SHAPES.classic;
  private sharkId = 0;
  private finTipLeft = 0;
  private finTipRight = 0;
  private hitFlag = 0;
  private hitShade = 0;
  private hitS = 0;
  private hitV = 0;
  private hitDist = 0;
  private hitMargin = -1;
  private segReach = new Float32Array(SHARK_NODES);

  // Frame-stamped fish cells & brightness buckets.
  private fishStamp = new Uint32Array(0);
  private frameId = 0;
  private fishBuckets: number[][] = FISH_ALPHAS.map(() => []);
  private fishStyles: string[] = [];

  // Appearance-dependent color LUTs (rebuilt only on theme/tint change).
  private accentStyles: string[] = [];
  private whiteStyle = "";
  private eyeGlyphStyle = "";
  private heatHotStyles: string[] = [];
  private heatCoolStyles: string[] = [];
  private skinBlockCache: (string | undefined)[] = new Array(KINDS.length * TONE_TINTS.length * BLOCK_LEVELS);
  private edgeGlyphCache: (string | undefined)[] = new Array(KINDS.length * TONE_TINTS.length * EDGE_LEVELS);
  private markGlyphCache: (string | undefined)[] = new Array(KINDS.length * TONE_TINTS.length);

  private cellSize?: { width: number; height: number };

  constructor(private canvas: HTMLCanvasElement, cellSize?: { width: number; height: number }) {
    this.cellSize = cellSize;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) throw new Error("2D canvas unavailable");
    this.ctx = ctx;
    this.rebuildPalettes();
  }

  get cellWidth() {
    return this.cw;
  }

  get cellHeight() {
    return this.ch;
  }

  get currentFont() {
    return this.appliedFont || `600 ${Math.round(this.ch * 0.74)}px ${this.fontFamily}`;
  }

  setFontFamily(family: string) {
    if (family && family !== this.fontFamily) {
      this.fontFamily = family;
      this.appliedFont = "";
    }
  }

  /** Change the drawing cell; it takes effect on the next resize(). */
  setCellSize(size: { width: number; height: number }) {
    this.cellSize = { width: size.width, height: size.height };
  }

  /** Update theme (light/dark) and global ink tint, rebuilding cached RGBA LUTs. */
  setAppearance(theme: RenderTheme, tint: readonly [number, number, number] = [1, 1, 1]) {
    const dark = theme === "dark";
    const [tr, tg, tb] = tint;
    if (
      dark === this.dark &&
      Math.abs(tr - this.tintR) < 1e-4 &&
      Math.abs(tg - this.tintG) < 1e-4 &&
      Math.abs(tb - this.tintB) < 1e-4
    ) {
      return;
    }
    this.dark = dark;
    this.tintR = tr;
    this.tintG = tg;
    this.tintB = tb;
    this.rebuildPalettes();
  }

  /** CSS grid line colour matching legacy paintGrid through the theme/tint transform. */
  gridLineColor(dpr: number) {
    // Match 1-device-pixel hairlines visually at 1px CSS width.
    const alpha = 0.055 / Math.max(1, dpr * 0.85);
    const v = 255 * alpha;
    return inkToRgba(v, v, v, this.dark, this.tintR, this.tintG, this.tintB);
  }

  private rebuildPalettes() {
    const { dark, tintR, tintG, tintB } = this;

    // Wake cyan dots (DOT_RGB[WAKE])
    const [wr, wg, wb] = DOT_RGB[WAKE];
    this.wakeStyles = [];
    for (let l = 0; l < ALPHA_LEVELS; l++) {
      const a = (DOT_BASE_ALPHA[WAKE] * (l + 1)) / ALPHA_LEVELS;
      this.wakeStyles.push(inkToRgba(wr * a, wg * a, wb * a, dark, tintR, tintG, tintB));
    }

    // Fish brightness buckets
    this.fishStyles = FISH_ALPHAS.map((a, idx) => {
      const [fr, fg, fb] = FISH_TINTS[idx];
      return inkToRgba(fr * a, fg * a, fb * a, dark, tintR, tintG, tintB);
    });

    // Accent & special shark glyphs
    this.accentStyles = ACCENTS_RGB.map(([r, g, b]) => inkToRgba(r, g, b, dark, tintR, tintG, tintB));
    this.whiteStyle = inkToRgba(255, 255, 255, dark, tintR, tintG, tintB);
    this.eyeGlyphStyle = inkToRgba(154, 160, 173, dark, tintR, tintG, tintB);

    // Eat-spark heat LUTs
    this.heatHotStyles = [];
    this.heatCoolStyles = [];
    for (let i = 0; i < HEAT_LEVELS; i++) {
      const t = (i + 0.5) / HEAT_LEVELS;
      const hHot = 0.5 + t * 0.5;
      this.heatHotStyles.push(inkToRgba(255 * hHot, 120 * hHot, 60 * hHot, dark, tintR, tintG, tintB));
      const hCool = Math.min(1, (0.08 + t * 0.42) * 1.6);
      this.heatCoolStyles.push(inkToRgba(220 * hCool, 40 * hCool, 40 * hCool, dark, tintR, tintG, tintB));
    }

    // Invalidate lazy shark-color LUTs
    this.skinBlockCache.fill(undefined);
    this.edgeGlyphCache.fill(undefined);
    this.markGlyphCache.fill(undefined);
  }

  private getSkinBlockStyle(kindIdx: number, toneIdx: number, level: number): string {
    const q = clamp(Math.round((level / 255) * (BLOCK_LEVELS - 1)), 0, BLOCK_LEVELS - 1);
    const slot = (kindIdx * TONE_TINTS.length + toneIdx) * BLOCK_LEVELS + q;
    let style = this.skinBlockCache[slot];
    if (style === undefined) {
      const species = SHAPES[KINDS[kindIdx]].tint;
      const tone = TONE_TINTS[toneIdx] ?? TONE_TINTS[0];
      const lv = (q / (BLOCK_LEVELS - 1)) * 255;
      const r = Math.min(255, lv * species[0] * tone[0]);
      const g = Math.min(255, lv * species[1] * tone[1]);
      const b = Math.min(255, lv * species[2] * tone[2] + 4);
      style = inkToRgba(r, g, b, this.dark, this.tintR, this.tintG, this.tintB);
      this.skinBlockCache[slot] = style;
    }
    return style;
  }

  private getEdgeGlyphStyle(kindIdx: number, toneIdx: number, gLevel: number): string {
    const q = clamp(Math.round(((gLevel - 40) / 120) * (EDGE_LEVELS - 1)), 0, EDGE_LEVELS - 1);
    const slot = (kindIdx * TONE_TINTS.length + toneIdx) * EDGE_LEVELS + q;
    let style = this.edgeGlyphCache[slot];
    if (style === undefined) {
      const species = SHAPES[KINDS[kindIdx]].tint;
      const tone = TONE_TINTS[toneIdx] ?? TONE_TINTS[0];
      const lv = 40 + (q / (EDGE_LEVELS - 1)) * 120;
      const r = Math.min(255, lv * species[0] * tone[0]);
      const g = Math.min(255, lv * species[1] * tone[1]);
      const b = Math.min(255, lv * species[2] * tone[2] + 6);
      style = inkToRgba(r, g, b, this.dark, this.tintR, this.tintG, this.tintB);
      this.edgeGlyphCache[slot] = style;
    }
    return style;
  }

  private getMarkGlyphStyle(kindIdx: number, toneIdx: number): string {
    const slot = kindIdx * TONE_TINTS.length + toneIdx;
    let style = this.markGlyphCache[slot];
    if (style === undefined) {
      const species = SHAPES[KINDS[kindIdx]].tint;
      const tone = TONE_TINTS[toneIdx] ?? TONE_TINTS[0];
      style = inkToRgba(
        70 * species[0] * tone[0],
        70 * species[1] * tone[1],
        70 * species[2] * tone[2],
        this.dark,
        this.tintR,
        this.tintG,
        this.tintB,
      );
      this.markGlyphCache[slot] = style;
    }
    return style;
  }

  resize(width: number, height: number, dpr: number) {
    const prevCols = this.cols;
    const prevRows = this.rows;
    this.width = width;
    this.height = height;
    this.dpr = dpr;
    this.cw = this.cellSize?.width ?? clamp(Math.round(width / 124), 8, 13);
    this.ch = this.cellSize?.height ?? Math.round(this.cw * 1.45);
    this.cols = Math.ceil(width / this.cw);
    this.rows = Math.ceil(height / this.ch);

    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.appliedFont = "";

    const n = this.cols * this.rows;
    if (this.cols !== prevCols || this.rows !== prevRows) {
      this.energy = new Float32Array(n);
      this.energyTmp = new Float32Array(n);
      this.energyRowHas = new Uint8Array(this.rows);
      this.energyRowNext = new Uint8Array(this.rows);
      this.energyRowDirty = new Uint8Array(this.rows);
      this.tmpRowDirty = new Uint8Array(this.rows);
      this.heat = new Float32Array(n);
      this.hasHeat = false;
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
    }

    this.markFish(world);
    this.drawWakeDots();
    if (this.hasHeat) this.drawHeat();
    this.drawFish();
    this.drawSharks(t);
  }

  // ── simulation → field ──────────────────────────────────────────────

  private cellIndex(x: number, y: number) {
    const c = Math.floor(x / this.cw);
    const r = Math.floor(y / this.ch);
    if (c < 0 || r < 0 || c >= this.cols || r >= this.rows) return -1;
    return r * this.cols + c;
  }

  private stampEnergy(x: number, y: number, radius: number, amount: number) {
    const { cols, rows, energy, energyRowHas } = this;
    const c0 = Math.floor(x / this.cw);
    const r0 = Math.floor(y / this.ch);
    const maxD = radius + 0.5;
    const inv = 1 / (radius + 1);
    for (let r = r0 - radius; r <= r0 + radius; r++) {
      if (r < 0 || r >= rows) continue;
      const dr = (r - r0) * 1.4;
      const dr2 = dr * dr;
      const rowBase = r * cols;
      for (let c = c0 - radius; c <= c0 + radius; c++) {
        if (c < 0 || c >= cols) continue;
        const dc = c - c0;
        const d = Math.sqrt(dc * dc + dr2);
        if (d > maxD) continue;
        const i = rowBase + c;
        energy[i] = Math.min(1.6, energy[i] + amount * (1 - d * inv));
        energyRowHas[r] = 1;
        this.energyRowDirty[r] = 1;
      }
    }
  }

  private stampHeat(x: number, y: number, radius: number, amount: number) {
    const { cols, rows, heat } = this;
    const c0 = Math.floor(x / this.cw);
    const r0 = Math.floor(y / this.ch);
    const maxD = radius + 0.5;
    const inv = 1 / (radius + 1);
    for (let r = r0 - radius; r <= r0 + radius; r++) {
      if (r < 0 || r >= rows) continue;
      const dr = (r - r0) * 1.4;
      const dr2 = dr * dr;
      const rowBase = r * cols;
      for (let c = c0 - radius; c <= c0 + radius; c++) {
        if (c < 0 || c >= cols) continue;
        const dc = c - c0;
        const d = Math.sqrt(dc * dc + dr2);
        if (d > maxD) continue;
        const i = rowBase + c;
        heat[i] = Math.min(1.6, heat[i] + amount * (1 - d * inv));
        this.hasHeat = true;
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
    const { energy, energyRowHas, energyRowDirty, cols, rows, cw, ch } = this;
    const fish = world.fish;
    for (let idx = 0; idx < fish.length; idx++) {
      const f = fish[idx];
      if (!f.alive) continue;
      const c = Math.floor(f.x / cw);
      const r = Math.floor(f.y / ch);
      if (c >= 0 && r >= 0 && c < cols && r < rows) {
        const i = r * cols + c;
        energy[i] = Math.min(1.6, energy[i] + 0.012 + f.alarm * 0.03);
        energyRowHas[r] = 1;
        energyRowDirty[r] = 1;
      }
    }
    const sharks = world.sharks;
    for (let sIdx = 0; sIdx < sharks.length; sIdx++) {
      const sh = sharks[sIdx];
      const add = 0.05 + sh.speed * 0.0012;
      const nodes = sh.nodes;
      for (let k = SHARK_NODES - 6; k < SHARK_NODES; k++) {
        const c = Math.floor(nodes[k * 2] / cw);
        const r = Math.floor(nodes[k * 2 + 1] / ch);
        if (c >= 0 && r >= 0 && c < cols && r < rows) {
          const i = r * cols + c;
          energy[i] = Math.min(1.6, energy[i] + add);
          energyRowHas[r] = 1;
          energyRowDirty[r] = 1;
        }
      }
    }
    if (world.pointer.active) {
      this.stampEnergy(world.pointer.x, world.pointer.y, 1, 0.08);
    }
  }

  /** Row-sparse blur + decay so wakes spread out and fade without scanning dead rows. */
  private diffuse(dt: number) {
    const {
      cols, rows, energy, energyTmp: tmp,
      energyRowHas: rowHas, energyRowNext: rowNext,
      energyRowDirty, tmpRowDirty, heat,
    } = this;
    const scale = 0.125 * Math.exp(-dt * 1.5);
    const lastCol = cols - 1;
    const lastRow = rows - 1;

    for (let r = 0; r < rows; r++) {
      const active =
        rowHas[r] ||
        (r > 0 && rowHas[r - 1]) ||
        (r < lastRow && rowHas[r + 1]);
      if (!active) {
        rowNext[r] = 0;
        if (tmpRowDirty[r]) {
          const rowBase = r * cols;
          tmp.fill(0, rowBase, rowBase + cols);
          tmpRowDirty[r] = 0;
        }
        continue;
      }
      const rowBase = r * cols;
      const upOff = r > 0 ? -cols : 0;
      const dnOff = r < lastRow ? cols : 0;
      let any = 0;
      for (let c = 0; c < cols; c++) {
        const i = rowBase + c;
        const center = energy[i];
        const l = c > 0 ? energy[i - 1] : center;
        const rt = c < lastCol ? energy[i + 1] : center;
        const u = energy[i + upOff];
        const d = energy[i + dnOff];
        const next = (center * 4 + l + rt + u + d) * scale;
        if (next > 0.004) {
          tmp[i] = next;
          any = 1;
        } else {
          tmp[i] = 0;
        }
      }
      rowNext[r] = any;
      tmpRowDirty[r] = any;
    }

    this.energy = tmp;
    this.energyTmp = energy;
    this.energyRowHas = rowNext;
    this.energyRowNext = rowHas;
    this.energyRowDirty = tmpRowDirty;
    this.tmpRowDirty = energyRowDirty;

    if (this.hasHeat) {
      const heatDecay = Math.exp(-dt * 2.2);
      let anyHeat = false;
      for (let i = 0; i < heat.length; i++) {
        const v = heat[i];
        if (v > 0) {
          const nv = v * heatDecay;
          if (nv >= 0.02) {
            heat[i] = nv;
            anyHeat = true;
          } else {
            heat[i] = 0;
          }
        }
      }
      this.hasHeat = anyHeat;
    }
  }

  // ── sharks ──────────────────────────────────────────────────────────

  private sampleShark(px: number, py: number, L: number) {
    const { spine, arc } = this;
    const N = SHARK_NODES;
    let best = Infinity;
    let bestS = 0;
    let bestSign = 1;
    let bestNx = 0;
    let bestNy = 0;
    for (let k = 0; k < N - 1; k++) {
      const ax = spine[k * 2];
      const ay = spine[k * 2 + 1];
      const sx = spine[(k + 1) * 2] - ax;
      const sy = spine[(k + 1) * 2 + 1] - ay;
      const len2 = sx * sx + sy * sy || 1;
      const dx = px - ax;
      const dy = py - ay;
      let u = (dx * sx + dy * sy) / len2;
      if (u < 0) u = 0;
      else if (u > 1) u = 1;
      const rx = dx - sx * u;
      const ry = dy - sy * u;
      const d2 = rx * rx + ry * ry;
      if (d2 < best) {
        best = d2;
        const len = Math.sqrt(len2);
        bestS = (arc[k] + u * len) / this.arcTotal;
        bestSign = sx * dy - sy * dx >= 0 ? 1 : -1;
        bestNx = (-sy / len) * bestSign;
        bestNy = (sx / len) * bestSign;
      }
    }

    const a = Math.sqrt(best);
    const s = bestS;
    const u = s * L;
    const shape = this.shape;
    const w = shape.halfWidth(s) * L;
    this.hitDist = a;
    this.hitS = s;
    this.hitV = a * bestSign;
    this.hitMargin = -1;

    const head = shape.head;
    if (head && u < L * (head.sweep + head.depth + head.notch)) {
      const span = L * head.span;
      const r = a / span;
      const r2 = r * r;
      const front = L * head.sweep * r2 + L * head.notch * Math.max(0, 1 - r / 0.14);
      const depth = L * head.depth * (1 - 0.2 * r2 * r2);
      if (r <= 1 && u >= front && u <= front + depth) {
        this.hitFlag = r > 0.84 ? FLAG_EYE : FLAG_BODY;
        this.hitShade = r > 0.84 ? 0 : 0.62 - 0.2 * r + (u < front + L * 0.012 ? 0.1 : 0);
        return true;
      }
    }

    if (a <= w) {
      const across = a / (w || 1);
      this.hitMargin = w - a;
      const facing = (bestNx * -0.6 + bestNy * -0.8) * across;
      let shade = 0.58 - across * across * 0.42 + facing * 0.26;
      let flag = FLAG_BODY;
      if (s > shape.dorsal[0] && s < shape.dorsal[1] && across < 0.3) {
        flag = FLAG_RIDGE;
        shade = 1;
      } else if (s > shape.secondDorsal[0] && s < shape.secondDorsal[1] && across < 0.4) {
        shade = Math.max(shade, 0.82);
      } else if (shape.eye && s > shape.eye[0] && s < shape.eye[1] && across > 0.6) {
        flag = FLAG_EYE;
        shade = 0;
      } else if (s > shape.gills[0] && s < shape.gills[1] && across > 0.58) {
        if (Math.floor(((s - shape.gills[0]) / (shape.gills[1] - shape.gills[0])) * 5) % 2 === 0) shade *= 0.45;
      } else if (s < 0.05) {
        shade = Math.max(shade, 0.7);
      } else if (shape === SHAPES.zebra && s > 0.08 && s < 0.55 && (across < 0.1 || Math.abs(across - 0.6) < 0.08)) {
        shade = Math.max(shade, 0.8);
      } else if (this.marked(s, a * bestSign, L, across)) {
        flag = FLAG_MARK;
      }
      this.hitFlag = flag;
      this.hitShade = shade;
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
      this.hitFlag = FLAG_FIN;
      this.hitShade = 0.36;
      return true;
    }
    return false;
  }

  private marked(s: number, v: number, L: number, across: number) {
    if (this.shape === SHAPES.tiger) {
      if (s < 0.2 || s > 0.9 || across > 0.85) return false;
      const wobble = 0.35 * Math.sin((v / L) * 25 + s * 5);
      const bar = Math.sin(s * Math.PI * 2 * 9 + wobble);
      return bar > 0.65 - 0.5 * smoothstep(0.2, 0.42, s) + 0.4 * smoothstep(0.8, 0.9, s);
    }
    if (this.shape === SHAPES.zebra) {
      if (s < 0.07) return false;
      const gu = (s * L) / (L * 0.06);
      const gv = v / (L * 0.045);
      const cu = Math.floor(gu);
      const cv = Math.floor(gv);
      const jx = hash3(cu, cv, this.sharkId) * 0.5 + 0.25;
      const jy = hash3(cu, cv, this.sharkId + 11) * 0.5 + 0.25;
      const dx = gu - cu - jx;
      const dy = gv - cv - jy;
      return dx * dx + dy * dy < 0.08;
    }
    return false;
  }

  private rasterizeSharks(sharks: Shark[], t: number) {
    const {
      sharkStamp, sharkCells, sharkFlag, sharkShade, sharkKey, sharkDepth, sharkKind, sharkTone,
      spine, arc, cw, ch, cols, rows,
    } = this;
    const sFrame = ++this.sharkFrameId;
    if (sFrame === 0xffffffff) {
      sharkStamp.fill(0);
      this.sharkFrameId = 1;
    }
    const frameTag = this.sharkFrameId;
    let cellCount = 0;

    const cellDiag = Math.sqrt(cw * cw + ch * ch);
    const cellRadius = cellDiag * 0.5;
    const flickerClock = Math.floor(t * 6);

    for (let sIdx = 0; sIdx < sharks.length; sIdx++) {
      const sh = sharks[sIdx];
      const L = sh.length;
      const N = SHARK_NODES;
      const n = sh.nodes;
      const swim = clamp(sh.speed / 60, 0.4, 1.4);
      this.shape = SHAPES[sh.kind];
      this.sharkId = sh.id;
      const kindIndex = KIND_INDEX[sh.kind] ?? 0;
      const toneIndex = (sh as { tone?: number }).tone ?? 0;

      for (let k = 0; k < N; k++) {
        const a = k > 0 ? k - 1 : 0;
        const b = k < N - 1 ? k + 1 : N - 1;
        let tx = n[a * 2] - n[b * 2];
        let ty = n[a * 2 + 1] - n[b * 2 + 1];
        const tl = Math.sqrt(tx * tx + ty * ty) || 1;
        tx /= tl;
        ty /= tl;
        const amp = L * 0.05 * SPINE_AMP_WEIGHT[k] * swim;
        const off = amp * Math.sin(sh.phase - SPINE_PHASE_OFFSET[k]);
        spine[k * 2] = n[k * 2] - ty * off;
        spine[k * 2 + 1] = n[k * 2 + 1] + tx * off;
      }
      arc[0] = 0;
      for (let k = 1; k < N; k++) {
        const dx = spine[k * 2] - spine[(k - 1) * 2];
        const dy = spine[k * 2 + 1] - spine[(k - 1) * 2 + 1];
        arc[k] = arc[k - 1] + Math.sqrt(dx * dx + dy * dy);
      }
      this.arcTotal = arc[N - 1] || 1;

      const bank = clamp(sh.turn * 0.45, -0.35, 0.35);
      const flex = 1 + 0.06 * Math.sin(sh.phase * 0.5);
      const reachFin = this.shape.pectoral[3];
      this.finTipRight = L * reachFin * flex * (1 - bank);
      this.finTipLeft = L * reachFin * flex * (1 + bank);

      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (let k = 0; k < N; k++) {
        const sx = spine[k * 2];
        const sy = spine[k * 2 + 1];
        if (sx < minX) minX = sx;
        if (sx > maxX) maxX = sx;
        if (sy < minY) minY = sy;
        if (sy > maxY) maxY = sy;
      }

      const shape = this.shape;
      const [pect0, , pect2] = shape.pectoral;
      const tipMax = this.finTipLeft > this.finTipRight ? this.finTipLeft : this.finTipRight;
      const headSpan = shape.head ? L * shape.head.span : 0;
      const caudalReach = L * shape.caudal;
      let reach = 0;
      for (let k = 0; k < N - 1; k++) {
        const ua = arc[k] / this.arcTotal;
        const ub = arc[k + 1] / this.arcTotal;
        const hwa = shape.halfWidth(ua);
        const hwb = shape.halfWidth(ub);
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
        this.segReach[k] = ext;
        if (ext > reach) reach = ext;
      }

      const c0 = Math.max(0, Math.floor((minX - reach) / cw));
      const c1 = Math.min(cols - 1, Math.floor((maxX + reach) / cw));
      const r0 = Math.max(0, Math.floor((minY - reach) / ch));
      const r1 = Math.min(rows - 1, Math.floor((maxY + reach) / ch));
      if (c0 > c1 || r0 > r1) continue;

      const skipBeyond = reach + cellDiag;
      const invCw09 = 1 / (cw * 0.9);

      for (let r = r0; r <= r1; r++) {
        const py = r * ch + ch * 0.5;
        let rowC0 = cols;
        let rowC1 = -1;
        for (let k = 0; k < N - 1; k++) {
          const ext = this.segReach[k];
          const ay = spine[k * 2 + 1];
          const by = spine[(k + 1) * 2 + 1];
          if (py < (ay < by ? ay : by) - ext || py > (ay < by ? by : ay) + ext) continue;
          const ax = spine[k * 2];
          const bx = spine[(k + 1) * 2];
          const lo = Math.floor(((ax < bx ? ax : bx) - ext) / cw);
          const hi = Math.floor(((ax < bx ? bx : ax) + ext) / cw);
          if (lo < rowC0) rowC0 = lo;
          if (hi > rowC1) rowC1 = hi;
        }
        if (rowC1 < rowC0) continue;
        const cStart = rowC0 > c0 ? rowC0 : c0;
        const cEnd = rowC1 < c1 ? rowC1 : c1;
        const rowBase = r * cols;

        for (let c = cStart; c <= cEnd; c++) {
          const x = c * cw;
          const y = r * ch;
          const centerHit = this.sampleShark(x + cw * 0.5, y + ch * 0.5, L);
          if (!centerHit && this.hitDist > skipBeyond) continue;
          const flag = this.hitFlag;
          const shade = this.hitShade;
          const s = this.hitS;
          const v = this.hitV;
          const margin = this.hitMargin;

          let coverage: number;
          if (centerHit && margin > cellRadius) {
            coverage = 1;
          } else {
            let hits = centerHit ? 1 : 0;
            for (let k = 0; k < SUBSAMPLES.length; k += 2) {
              if (this.sampleShark(x + SUBSAMPLES[k] * cw, y + SUBSAMPLES[k + 1] * ch, L)) hits++;
            }
            if (hits === 0) continue;
            coverage = hits * 0.2;
          }

          const i = rowBase + c;
          if (sharkStamp[i] !== frameTag) {
            sharkStamp[i] = frameTag;
            sharkCells[cellCount++] = i;
          }
          const key = (hash3(Math.round(s * 52), Math.round(v * invCw09), sh.id) * 4294967295) >>> 0;
          sharkKey[i] = key;
          sharkDepth[i] = sh.depth;
          sharkKind[i] = kindIndex;
          sharkTone[i] = toneIndex;

          if (centerHit && coverage >= 0.6) {
            sharkFlag[i] = flag;
            const flicker = (hash3(c, r, flickerClock) - 0.5) * 0.06;
            sharkShade[i] = clamp(shade + flicker, 0, 1);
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
      darkCutHeavyX, darkCutHeavyY, darkCutHeavyG,
      darkCutSoftX, darkCutSoftY, darkCutSoftG,
      fgInteriorX, fgInteriorY, fgInteriorG, fgInteriorC,
      edgeX, edgeY, edgeG, edgeC,
    } = this;

    darkCutHeavyX.length = 0; darkCutHeavyY.length = 0; darkCutHeavyG.length = 0;
    darkCutSoftX.length = 0; darkCutSoftY.length = 0; darkCutSoftG.length = 0;
    fgInteriorX.length = 0; fgInteriorY.length = 0; fgInteriorG.length = 0; fgInteriorC.length = 0;
    edgeX.length = 0; edgeY.length = 0; edgeG.length = 0; edgeC.length = 0;

    const halfCw = cw * 0.5;
    const halfCh1 = ch * 0.5 + 1;
    const blockW = cw - 1;
    const blockH = ch - 1;
    const t24 = t * 2.4;
    let lastFill = "";

    // Pass 1: Draw all shark body/fin/ridge/mark/eye background blocks & classify glyphs.
    for (let idx = 0; idx < count; idx++) {
      const i = sharkCells[idx];
      const flag = sharkFlag[i];
      const col = i % cols;
      const row = (i / cols) | 0;
      const x = col * cw;
      const y = row * ch;
      const key = sharkKey[i];
      const shade = sharkShade[i];
      const dim = 0.7 + 0.3 * sharkDepth[i];
      const kindIdx = sharkKind[i];
      const toneIdx = sharkTone[i];

      const tick = Math.floor(t24 + (key % 997) / 97);
      const roll = hash3(key, tick, 7);

      if (flag === FLAG_EDGE) {
        const set = shade >= 0.5 ? EDGE_HEAVY : EDGE_LIGHT;
        const g = (70 + shade * 80) * dim;
        const style =
          roll < 0.07
            ? this.accentStyles[key % this.accentStyles.length]
            : this.getEdgeGlyphStyle(kindIdx, toneIdx, g);
        edgeX.push(x + halfCw);
        edgeY.push(y + halfCh1);
        edgeG.push(set[(key >>> 8) % set.length]);
        edgeC.push(style);
        continue;
      }

      let level: number;
      let glyph: string;
      if (flag === FLAG_RIDGE) {
        level = 226;
        glyph = RIDGE_GLYPHS[(key >>> 8) % RIDGE_GLYPHS.length];
      } else if (flag === FLAG_EYE) {
        level = 12;
        glyph = "o";
      } else if (flag === FLAG_MARK) {
        level = 24 + shade * 22;
        glyph = MARK_GLYPHS[(key >>> 8) % MARK_GLYPHS.length];
      } else if (flag === FLAG_FIN) {
        level = 40 + shade * 120;
        glyph = FIN_GLYPHS[(key >>> 8) % FIN_GLYPHS.length];
      } else {
        level = 46 + shade * 160;
        const jitter = ((key >>> 4) % 3) - 1;
        glyph = SKIN_RAMP[clamp(Math.floor((1 - shade) * 8.99) + jitter, 0, SKIN_RAMP.length - 1)];
      }
      level *= dim;

      const blockStyle = this.getSkinBlockStyle(kindIdx, toneIdx, level);
      if (blockStyle !== lastFill) {
        ctx.fillStyle = blockStyle;
        lastFill = blockStyle;
      }
      ctx.fillRect(x + 1, y + 1, blockW, blockH);

      const gx = x + halfCw;
      const gy = y + halfCh1;
      if (flag === FLAG_EYE) {
        fgInteriorX.push(gx); fgInteriorY.push(gy); fgInteriorG.push(glyph); fgInteriorC.push(this.eyeGlyphStyle);
      } else if (flag === FLAG_MARK) {
        fgInteriorX.push(gx); fgInteriorY.push(gy); fgInteriorG.push(glyph); fgInteriorC.push(this.getMarkGlyphStyle(kindIdx, toneIdx));
      } else if (roll < 0.09) {
        fgInteriorX.push(gx); fgInteriorY.push(gy); fgInteriorG.push(glyph); fgInteriorC.push(this.accentStyles[key % this.accentStyles.length]);
      } else if (roll < 0.13) {
        fgInteriorX.push(gx); fgInteriorY.push(gy); fgInteriorG.push(glyph); fgInteriorC.push(this.whiteStyle);
      } else if (shade > 0.55) {
        darkCutHeavyX.push(gx); darkCutHeavyY.push(gy); darkCutHeavyG.push(glyph);
      } else {
        darkCutSoftX.push(gx); darkCutSoftY.push(gy); darkCutSoftG.push(glyph);
      }
    }

    // Pass 2: Punch out interior glyphs with destination-out (matches black-canvas + WebGL coverage).
    const hasCutouts =
      darkCutHeavyX.length > 0 || darkCutSoftX.length > 0 || fgInteriorX.length > 0;
    if (hasCutouts) {
      ctx.globalCompositeOperation = "destination-out";
      if (darkCutHeavyX.length > 0) {
        ctx.fillStyle = "rgba(0,0,0,0.90)";
        for (let k = 0; k < darkCutHeavyX.length; k++) {
          ctx.fillText(darkCutHeavyG[k], darkCutHeavyX[k], darkCutHeavyY[k]);
        }
      }
      if (darkCutSoftX.length > 0) {
        ctx.fillStyle = "rgba(0,0,0,0.82)";
        for (let k = 0; k < darkCutSoftX.length; k++) {
          ctx.fillText(darkCutSoftG[k], darkCutSoftX[k], darkCutSoftY[k]);
        }
      }
      if (fgInteriorX.length > 0) {
        ctx.fillStyle = "rgba(0,0,0,1)";
        for (let k = 0; k < fgInteriorX.length; k++) {
          ctx.fillText(fgInteriorG[k], fgInteriorX[k], fgInteriorY[k]);
        }
      }
      ctx.globalCompositeOperation = "source-over";
      lastFill = "";
    }

    // Pass 3: Paint bright/accent/eye/mark interior glyphs and edge silhouette glyphs.
    for (let k = 0; k < fgInteriorX.length; k++) {
      const style = fgInteriorC[k];
      if (style !== lastFill) {
        ctx.fillStyle = style;
        lastFill = style;
      }
      ctx.fillText(fgInteriorG[k], fgInteriorX[k], fgInteriorY[k]);
    }
    for (let k = 0; k < edgeX.length; k++) {
      const style = edgeC[k];
      if (style !== lastFill) {
        ctx.fillStyle = style;
        lastFill = style;
      }
      ctx.fillText(edgeG[k], edgeX[k], edgeY[k]);
    }
  }

  // ── fish, wake dots, heat ───────────────────────────────────────────

  private markFish(world: World) {
    const { fishStamp, fishBuckets, sharkStamp, sharkFrameId, cols, rows, cw, ch } = this;
    const frame = ++this.frameId;
    if (frame === 0xffffffff) {
      fishStamp.fill(0);
      this.frameId = 1;
    }
    const fTag = this.frameId;
    for (let b = 0; b < fishBuckets.length; b++) fishBuckets[b].length = 0;
    const fish = world.fish;
    for (let pass = 0; pass < 2; pass++) {
      for (let idx = 0; idx < fish.length; idx++) {
        const f = fish[idx];
        if (!f.alive || (f.depth > 0.78 ? 0 : 1) !== pass) continue;
        const c = Math.floor(f.x / cw);
        const r = Math.floor(f.y / ch);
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
    const { ctx, cw, ch, cols, fishBuckets, fishStyles } = this;
    const halfCw = cw * 0.5;
    const halfCh1 = ch * 0.5 + 1;
    for (let b = 0; b < fishBuckets.length; b++) {
      const bucket = fishBuckets[b];
      if (bucket.length === 0) continue;
      ctx.fillStyle = fishStyles[b];
      for (let k = 0; k < bucket.length; k++) {
        const i = bucket[k];
        ctx.fillText("-", (i % cols) * cw + halfCw, ((i / cols) | 0) * ch + halfCh1);
      }
    }
  }

  private drawHeat() {
    const { ctx, heat, cols, cw, ch, heatHotStyles, heatCoolStyles } = this;
    const halfCw = cw * 0.5;
    const halfCh1 = ch * 0.5 + 1;
    let lastFill = "";
    for (let i = 0; i < heat.length; i++) {
      const h = heat[i];
      if (h < 0.08) continue;
      const col = i % cols;
      const row = (i / cols) | 0;
      let style: string;
      if (h > 0.5) {
        const q = clamp(Math.floor(((h - 0.5) / 0.5) * (HEAT_LEVELS - 1)), 0, HEAT_LEVELS - 1);
        style = heatHotStyles[q];
      } else {
        const q = clamp(Math.floor(((h - 0.08) / 0.42) * (HEAT_LEVELS - 1)), 0, HEAT_LEVELS - 1);
        style = heatCoolStyles[q];
      }
      if (style !== lastFill) {
        ctx.fillStyle = style;
        lastFill = style;
      }
      ctx.fillText(h > 0.6 ? "*" : "·", col * cw + halfCw, row * ch + halfCh1);
    }
  }

  /**
   * Sparse wake dots: scans only rows that actually contain wake energy,
   * with zero per-frame typed-array allocations.
   */
  private drawWakeDots() {
    const {
      ctx, cols, rows, cw, ch, energy, energyRowHas,
      sharkStamp, sharkFrameId, fishStamp, frameId,
      wakeBuckets, wakeStyles,
    } = this;
    for (let b = 0; b < ALPHA_LEVELS; b++) wakeBuckets[b].length = 0;

    let any = false;
    for (let r = 0; r < rows; r++) {
      if (!energyRowHas[r]) continue;
      const rowBase = r * cols;
      for (let c = 0; c < cols; c++) {
        const i = rowBase + c;
        const e = energy[i];
        if (e <= 0.45) continue;
        if (sharkStamp[i] === sharkFrameId || fishStamp[i] === frameId) continue;
        const level = clamp(Math.floor((e - 0.45) * 5), 0, ALPHA_LEVELS - 1);
        wakeBuckets[level].push(i);
        any = true;
      }
    }
    if (!any) return;

    const size = Math.max(2, Math.round(cw * 0.19)) + 1;
    const offX = cw * 0.66 - size * 0.5;
    const offY = ch * 0.64 - size * 0.5;
    for (let b = 0; b < ALPHA_LEVELS; b++) {
      const bucket = wakeBuckets[b];
      if (bucket.length === 0) continue;
      ctx.fillStyle = wakeStyles[b];
      for (let k = 0; k < bucket.length; k++) {
        const i = bucket[k];
        const col = i % cols;
        const row = (i / cols) | 0;
        ctx.fillRect(Math.round(col * cw + offX), Math.round(row * ch + offY), size, size);
      }
    }
  }
}
