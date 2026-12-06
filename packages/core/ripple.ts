/**
 * Shared pointer-click ripple adapter backed by Obsidian Prism 1.0.7 ripple-core.
 * 2026-12-06: unified across Antigravity, DSH, and Codex; fixes idle WebGL2 VRAM
 * retention via 8-second auto-teardown after animations settle, and clamps press
 * coordinates to valid [0..columns-1, 0..rows-1] bounds.
 *
 * Modified from Obsidian Prism (https://github.com/RMvdesi/obsidian-prism),
 * Copyright (C) 2026 RMvdesi, licensed GPL-3.0-only with Section 7 terms.
 */
import prism from "./obsidian-prism/ripple-core.js";
import type { Theme } from "./ocean";

export type CalmZone = { x: number; y: number; w: number; h: number; alpha: number };

export const RIPPLE_FONT = "ui-monospace, Consolas, monospace";
export const PLAYBACK_RATE = 0.6;
const IDLE_RELEASE_MS = 8000;

const TOKENS = {
  light: { dark: false, ink: [85, 102, 130], wave: [37, 99, 235] },
  dark: { dark: true, ink: [146, 148, 156], wave: [214, 218, 228] },
};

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
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private failed = false;
  private zones: CalmZone[] = [];
  private theme: Theme = "dark";
  private strength = 0.4;
  frames = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {}

  get cell() { return { width: prism.RIPPLE.cellWidth as number, height: prism.RIPPLE.cellHeight as number }; }
  get fontSize() { return prism.RIPPLE.fontSize as number; }
  get active() { return !this.canvas.hidden; }
  get canvasElement() { return this.canvas; }
  get mode() { return this.glyphs?.mode || "uninitialized"; }
  get speed() { return PLAYBACK_RATE; }
  get drawingCell() { return { ...this.cell, unit: "logical-px" }; }

  resize(width: number, height: number, dpr: number, zones?: CalmZone[]) {
    this.clear();
    this.failed = false;
    this.width = width;
    this.height = height;
    this.zones = zones ?? [
      { x: 0, y: 0, w: Math.min(260, width * 0.23), h: height, alpha: 0.64 },
      { x: Math.min(260, width * 0.23), y: 60, w: Math.max(0, width - Math.min(260, width * 0.23)), h: Math.max(0, height - 60), alpha: 0.86 },
      { x: width - Math.min(260, width * 0.23), y: 60, w: Math.min(260, width * 0.23), h: Math.max(0, height - 60), alpha: 0.72 },
      { x: 0, y: 0, w: width, h: 56, alpha: 0.63 },
      { x: Math.min(260, width * 0.23), y: Math.max(0, height - 145), w: Math.max(0, width - Math.min(260, width * 0.23)), h: 145, alpha: 0.6 },
    ];
    this.columns = Math.ceil(width / this.cell.width);
    this.rows = Math.ceil(height / this.cell.height);
    this.canvas.style.width = `${this.columns * this.cell.width}px`;
    this.canvas.style.height = `${this.rows * this.cell.height}px`;
    this.canvas.width = Math.round(this.columns * this.cell.width * dpr);
    this.canvas.height = Math.round(this.rows * this.cell.height * dpr);
  }

  setTheme(theme: Theme) {
    this.theme = theme;
  }

  setStrength(strength: number) {
    this.strength = strength;
    this.canvas.style.opacity = String(strength);
  }

  press(x: number, y: number, now: number, normalized = false) {
    if (!this.columns || !this.rows || this.failed) return;
    if (this.idleTimer !== null) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    try {
      if (!this.glyphs) this.mount();
      if (!this.active) this.lastFrame = now;
      const px = normalized ? x * this.width : x;
      const py = normalized ? y * this.height : y;
      this.x = px;
      this.y = py;
      this.lastPress = now;
      const col = Math.min(this.columns - 1, Math.max(0, Math.floor(px / this.cell.width)));
      const row = Math.min(this.rows - 1, Math.max(0, Math.floor(py / this.cell.height)));
      this.waves.disturb(col, row);
      this.glyphs.invalidate();
      this.canvas.hidden = false;
    } catch (error) {
      this.clear();
      this.failed = true;
      if (typeof console !== "undefined") console.error("[ascii-shark] ripple init failed", error);
    }
  }

  resetClock(now: number) {
    this.lastFrame = now;
  }

  clear() {
    if (this.idleTimer !== null) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    this.canvas.hidden = true;
    this.glyphs?.dispose();
    this.glyphs = undefined;
    this.waves = undefined;
    this.lastPress = -Infinity;
  }

  draw(now: number, theme: Theme = this.theme, strength: number = this.strength): boolean {
    if (!this.active || !this.glyphs || !this.waves) return false;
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
          spectrum: "default",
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
      if (typeof console !== "undefined") console.error("[ascii-shark] ripple frame failed", error);
      return false;
    }
    this.frames++;
    if (!this.glyphs.busy()) {
      this.canvas.hidden = true;
      // Release WebGL2 context & WaveField memory if no clicks arrive within 8s
      if (typeof setTimeout === "function" && this.idleTimer === null) {
        this.idleTimer = setTimeout(() => {
          this.idleTimer = null;
          if (!this.active) this.clear();
        }, IDLE_RELEASE_MS);
        (this.idleTimer as unknown as { unref?: () => void }).unref?.();
      }
      return false;
    }
    return true;
  }

  private mount() {
    this.waves = prism.createWaveField(this.columns, this.rows);
    this.glyphs = prism.createGlyphField(this.canvas, this.columns, this.rows, this.waves);
    if (this.glyphs.mode === "none") throw new Error("No ripple rendering context");
    this.glyphs.setCalmZones(this.zones);
  }

  snapshot() {
    return {
      enabled: true,
      strength: Number(this.canvas.style.opacity || 0),
      active: this.active,
      drawnFrames: this.frames,
      engine: "obsidian-prism@1.0.7",
      mode: this.mode,
      speed: PLAYBACK_RATE,
      drawingCell: this.drawingCell,
      fontSize: this.fontSize,
      fontFamily: RIPPLE_FONT,
      spectrum: "default",
      tokens: TOKENS,
      idleAlpha: { light: prism.RIPPLE.idleAlphaLight, dark: prism.RIPPLE.idleAlphaDark },
      calmZones: this.zones.map((z) => ({ ...z })),
      columns: this.columns,
      rows: this.rows,
      failed: this.failed,
    };
  }
}
