// 2026-11-25: adapt the installed Obsidian Prism 1.0.7 home ripple to
// the Codex ocean overlay. Core rendering and wave physics remain upstream.
import prism from '../vendor/obsidian-prism/ripple-core.js';

type Theme = 'light' | 'dark';
const { cellWidth, cellHeight } = prism.RIPPLE;
const PLAYBACK_RATE = .6;
const FONT = 'ui-monospace, Consolas, monospace';
const TOKENS = {
  light: { dark: false, ink: [85, 102, 130], wave: [37, 99, 235] },
  dark: { dark: true, ink: [146, 148, 156], wave: [214, 218, 228] },
};

// This app already has a persistent ocean. Only the reference's moving
// wave and the lingering light it leaves should be layered over that ocean.
prism.RIPPLE.idleAlphaLight = 0;
prism.RIPPLE.idleAlphaDark = 0;

export class RippleCanvas {
  private waves?: ReturnType<typeof prism.createWaveField>;
  private glyphs?: ReturnType<typeof prism.createGlyphField>;
  private width = 0;
  private height = 0;
  private columns = 0;
  private rows = 0;
  private x = 0;
  private y = 0;
  private lastPress = -Infinity;
  private lastFrame = 0;
  private failed = false;
  frames = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {}

  get active() { return !this.canvas.hidden; }
  get mode() { return this.glyphs?.mode || 'uninitialized'; }
  get speed() { return PLAYBACK_RATE; }
  get drawingCell() { return { width: cellWidth, height: cellHeight, unit: 'logical-px' }; }

  resize(width: number, height: number, dpr: number) {
    this.clear();
    this.failed = false;
    this.width = width;
    this.height = height;
    this.columns = Math.ceil(width / cellWidth);
    this.rows = Math.ceil(height / cellHeight);
    // The original grid rounds up to whole cells. Clip the overhang at the
    // viewport edge instead of stretching the cells to fit.
    this.canvas.style.width = `${this.columns * cellWidth}px`;
    this.canvas.style.height = `${this.rows * cellHeight}px`;
    this.canvas.width = Math.round(this.columns * cellWidth * dpr);
    this.canvas.height = Math.round(this.rows * cellHeight * dpr);
  }

  press(x: number, y: number, now: number) {
    if (!this.columns || !this.rows || this.failed) return;
    try {
      if (!this.glyphs) this.mount();
      if (!this.active) this.lastFrame = now;
      this.x = x * this.width;
      this.y = y * this.height;
      this.lastPress = now;
      this.waves.disturb(Math.floor(this.x / cellWidth), Math.floor(this.y / cellHeight));
      this.glyphs.invalidate();
      this.canvas.hidden = false;
    } catch (error) {
      this.clear();
      this.failed = true;
      console.error('Prism ripple initialization failed', error);
    }
  }

  clear() {
    this.canvas.hidden = true;
    this.glyphs?.dispose();
    this.glyphs = undefined;
    this.waves = undefined;
    this.lastPress = -Infinity;
  }

  draw(now: number, theme: Theme, strength: number) {
    if (!this.active || !this.glyphs || !this.waves) return;
    this.waves.advance(Math.min(.05, Math.max(0, (now - this.lastFrame) / 1000)) * PLAYBACK_RATE);
    this.lastFrame = now;
    this.canvas.style.opacity = String(strength);
    const effectTime = now * PLAYBACK_RATE;
    try {
      this.glyphs.draw(effectTime, {
        ...TOKENS[theme], fontFamily: FONT, spectrum: 'default', prismStrength: 1,
        ambientIntensity: 1,
        aura: { x: this.x, y: this.y, radius: 230, strength: 1, active: (now - this.lastPress) * PLAYBACK_RATE < 1200 },
        auraPhase: effectTime * .0006,
      }, false);
    } catch (error) {
      this.clear();
      this.failed = true;
      console.error('Prism ripple frame failed', error);
      return;
    }
    this.frames++;
    if (!this.glyphs.busy()) this.canvas.hidden = true;
  }

  private mount() {
    this.waves = prism.createWaveField(this.columns, this.rows);
    this.glyphs = prism.createGlyphField(this.canvas, this.columns, this.rows, this.waves);
    if (this.glyphs.mode === 'none') throw new Error('No ripple rendering context');
    // The same feathered quiet zones as the upstream renderer uses for
    // foreground text, expanded to the Codex rails and composer.
    const rail = Math.min(260, this.width * .23);
    this.glyphs.setCalmZones([
      { x: 0, y: 0, w: rail, h: this.height, alpha: .64 },
      { x: rail, y: 60, w: this.width - rail, h: Math.max(0, this.height - 60), alpha: .86 },
      { x: this.width - rail, y: 60, w: rail, h: this.height, alpha: .72 },
      { x: 0, y: 0, w: this.width, h: 56, alpha: .63 },
      { x: rail, y: Math.max(0, this.height - 145), w: this.width - rail, h: 145, alpha: .60 },
    ]);
  }
}
