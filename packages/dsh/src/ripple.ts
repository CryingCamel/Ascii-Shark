/**
 * 2026-11-27: adapted from the Codex-Ascii-Shark reference (src/ripple.ts),
 * which itself adapts Obsidian Prism 1.0.7. Wave physics, glyph field,
 * spectrum and time handling remain upstream; presses now arrive in logical
 * overlay pixels and the calm zones follow the DeepSeek Harness frame.
 *
 * Modified from Obsidian Prism (https://github.com/RMvdesi/obsidian-prism),
 * Copyright (C) 2026 RMvdesi, licensed GPL-3.0-only. See NOTICE.
 */
import prism from './vendor/obsidian-prism/ripple-core.js';
import type { Theme } from './ocean';

export type CalmZone = { x: number; y: number; w: number; h: number; alpha: number };

export const RIPPLE_FONT = 'ui-monospace, Consolas, monospace';
export const PLAYBACK_RATE = 0.6;

const TOKENS = {
  light: { dark: false, ink: [85, 102, 130], wave: [37, 99, 235] },
  dark: { dark: true, ink: [146, 148, 156], wave: [214, 218, 228] },
};

// The reference app already has a persistent ocean, so only the moving wave
// and its lingering light are layered over it. No static bed texture.
prism.RIPPLE.idleAlphaLight = 0;
prism.RIPPLE.idleAlphaDark = 0;

export class RippleLayer {
  private waves?: any;
  private glyphs?: any;
  private width = 0;
  private height = 0;
  private columns = 0;
  private rows = 0;
  private x = 0;
  private y = 0;
  private lastPress = -Infinity;
  private lastFrame = 0;
  private failed = false;
  private zones: CalmZone[] = [];
  frames = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {}

  get cell() {
    return { width: prism.RIPPLE.cellWidth as number, height: prism.RIPPLE.cellHeight as number };
  }

  get fontSize() {
    return prism.RIPPLE.fontSize as number;
  }

  get active() {
    return !this.canvas.hidden;
  }

  get canvasElement() {
    return this.canvas;
  }

  get mode() {
    return this.glyphs?.mode || 'uninitialized';
  }

  get speed() {
    return PLAYBACK_RATE;
  }

  get drawingCell() {
    return { ...this.cell, unit: 'logical-px' };
  }

  resize(width: number, height: number, dpr: number, zones: CalmZone[]) {
    this.clear();
    this.failed = false;
    this.width = width;
    this.height = height;
    this.zones = zones;
    this.columns = Math.ceil(width / this.cell.width);
    this.rows = Math.ceil(height / this.cell.height);
    // The original grid rounds up to whole cells. Clip the overhang at the
    // viewport edge instead of stretching the cells to fit.
    this.canvas.style.width = `${this.columns * this.cell.width}px`;
    this.canvas.style.height = `${this.rows * this.cell.height}px`;
    this.canvas.width = Math.round(this.columns * this.cell.width * dpr);
    this.canvas.height = Math.round(this.rows * this.cell.height * dpr);
  }

  setStrength(strength: number) {
    this.canvas.style.opacity = String(strength);
  }

  press(x: number, y: number, now: number) {
    if (!this.columns || !this.rows || this.failed) return;
    try {
      if (!this.glyphs) this.mount();
      if (!this.active) this.lastFrame = now;
      this.x = x;
      this.y = y;
      this.lastPress = now;
      const col = Math.min(this.columns - 1, Math.max(0, Math.floor(x / this.cell.width)));
      const row = Math.min(this.rows - 1, Math.max(0, Math.floor(y / this.cell.height)));
      this.waves.disturb(col, row);
      this.glyphs.invalidate();
      this.canvas.hidden = false;
    } catch (error) {
      this.clear();
      this.failed = true;
      console.error('Prism ripple initialization failed', error);
    }
  }

  resetClock(now: number) {
    this.lastFrame = now;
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
    this.waves.advance(Math.min(0.05, Math.max(0, (now - this.lastFrame) / 1000)) * PLAYBACK_RATE);
    this.lastFrame = now;
    this.canvas.style.opacity = String(strength);
    const effectTime = now * PLAYBACK_RATE;
    try {
      this.glyphs.draw(
        effectTime,
        {
          ...TOKENS[theme],
          fontFamily: RIPPLE_FONT,
          spectrum: 'default',
          prismStrength: 1,
          ambientIntensity: 1,
          aura: {
            x: this.x,
            y: this.y,
            radius: 230,
            strength: 1,
            active: (now - this.lastPress) * PLAYBACK_RATE < 1200,
          },
          auraPhase: effectTime * 0.0006,
        },
        false,
      );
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
    this.glyphs.setCalmZones(this.zones);
  }

  snapshot() {
    return {
      enabled: true,
      strength: Number(this.canvas.style.opacity || 0),
      active: this.active,
      drawnFrames: this.frames,
      engine: 'obsidian-prism@1.0.7',
      mode: this.mode,
      speed: this.speed,
      drawingCell: this.drawingCell,
      fontSize: this.fontSize,
      fontFamily: RIPPLE_FONT,
      spectrum: 'default',
      tokens: TOKENS,
      idleAlpha: {
        light: prism.RIPPLE.idleAlphaLight,
        dark: prism.RIPPLE.idleAlphaDark,
      },
      calmZones: this.zones.map((zone) => ({ ...zone })),
      columns: this.columns,
      rows: this.rows,
      failed: this.failed,
    };
  }
}
