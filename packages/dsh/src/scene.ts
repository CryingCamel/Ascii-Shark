/**
 * 2026-11-27: host adapter for the Codex-Ascii-Shark scene. Owns the shared
 * frame clock, click capture, resize and visibility handling for the DSH
 * window. Input is observed in the capture phase and never consumed.
 * 2026-11-30: 30 FPS steady-state ocean cadence (60 FPS during active ripples)
 * with timer-aligned rAF and blur auto-pause to eliminate background CPU/GPU drain.
 */
import { OceanLayer, OCEAN_SPEED, type Theme } from './ocean';
import { RippleLayer, type CalmZone } from './ripple';
import {
  getSettings,
  setSettings,
  subscribeSettings,
  type SharkSettings,
} from './settings';
import { getHostTheme, subscribeHostTheme } from './host';

type PerfSample = { at: number; interval: number; work: number };

const OCEAN_FRAME_MS = 1000 / 30;
const RIPPLE_FRAME_MS = 1000 / 60;
const BLUR_PAUSE_MS = 1500;
const MAX_SAMPLES = 900;

function overlayBase(root: HTMLElement) {
  const layer = root.closest('[data-shell-overlay]') as HTMLElement | null;
  const frame = layer?.parentElement as HTMLElement | null;
  return { layer, frame };
}

/**
 * Map the reference calm-zone weights onto the live DSH frame: sidebar, main
 * column, right rail, top strip and composer. Falls back to the reference
 * proportions when the shell regions are not mounted yet.
 */
export function measureCalmZones(root: HTMLElement, width: number, height: number): CalmZone[] {
  const rail = Math.min(260, width * 0.23);
  const fallback: CalmZone[] = [
    { x: 0, y: 0, w: rail, h: height, alpha: 0.64 },
    { x: rail, y: 60, w: Math.max(0, width - rail), h: Math.max(0, height - 60), alpha: 0.86 },
    { x: width - rail, y: 60, w: rail, h: Math.max(0, height - 60), alpha: 0.72 },
    { x: 0, y: 0, w: width, h: 56, alpha: 0.63 },
    { x: rail, y: Math.max(0, height - 145), w: Math.max(0, width - rail), h: 145, alpha: 0.6 },
  ];

  const { frame } = overlayBase(root);
  if (!frame) return fallback;
  const base = root.getBoundingClientRect();
  if (base.width < 2 || base.height < 2) return fallback;

  const sidebar = frame.querySelector<HTMLElement>('[class*="sidebarCol"]');
  const rightbar = frame.querySelector<HTMLElement>('[data-rightbar-col]');
  if (!sidebar && !rightbar) return fallback;

  const rectOf = (element: HTMLElement | null) => {
    if (!element) return null;
    const rect = element.getBoundingClientRect();
    if (rect.width < 1 && rect.height < 1) return null;
    return {
      x: rect.left - base.left,
      y: rect.top - base.top,
      w: rect.width,
      h: rect.height,
    };
  };

  const left = rectOf(sidebar);
  const right = rectOf(rightbar);
  const leftWidth = left ? Math.max(0, Math.min(width, left.w)) : rail;
  const rightWidth = right ? Math.max(0, Math.min(width, right.w)) : rail;
  const rightX = right ? Math.max(0, Math.min(width, right.x)) : width - rail;
  const mainX = leftWidth;
  const mainWidth = Math.max(0, rightX - leftWidth);

  return [
    { x: 0, y: 0, w: leftWidth, h: height, alpha: 0.64 },
    { x: mainX, y: 60, w: mainWidth, h: Math.max(0, height - 60), alpha: 0.86 },
    { x: rightX, y: 60, w: rightWidth, h: Math.max(0, height - 60), alpha: 0.72 },
    { x: 0, y: 0, w: width, h: 56, alpha: 0.63 },
    { x: mainX, y: Math.max(0, height - 145), w: mainWidth, h: 145, alpha: 0.6 },
  ];
}

export class OceanScene {
  readonly ocean: OceanLayer | null = null;
  readonly oceanError: string | null = null;
  readonly ripple: RippleLayer;
  private settings: SharkSettings;
  private theme: Theme;
  private raf = 0;
  private wakeTimer = 0;
  private blurTimer = 0;
  private idlePaused = false;
  private lastPaint = 0;
  private last = 0;
  private accumulator = 0;
  private lastDrawn = 0;
  private frames = 0;
  private samples: PerfSample[] = [];
  private resizeTimer = 0;
  private disposed = false;
  private reduced = matchMedia('(prefers-reduced-motion: reduce)');
  private observer: ResizeObserver;
  private pressTimes: number[] = [];
  private width = 0;
  private height = 0;
  private dpr = 1;
  private zoneSnapshot: CalmZone[] = [];
  private offSettings: () => void;
  private offTheme: () => void;

  constructor(
    private readonly root: HTMLElement,
    oceanCanvas: HTMLCanvasElement,
    rippleCanvas: HTMLCanvasElement,
  ) {
    this.settings = getSettings();
    this.theme = getHostTheme();
    this.ripple = new RippleLayer(rippleCanvas);
    try {
      this.ocean = new OceanLayer(oceanCanvas);
      this.ocean.setTheme(this.theme);
      this.ocean.setStrength(this.settings.oceanStrength);
    } catch (error) {
      this.oceanError = error instanceof Error ? error.message : String(error);
      console.error('ASCII ocean unavailable', error);
    }

    this.offSettings = subscribeSettings((next) => {
      this.settings = next;
      this.applySettings();
    });
    this.offTheme = subscribeHostTheme((next) => {
      this.theme = next;
      this.ocean?.setTheme(next);
      this.drawRippleOnce();
    });

    window.addEventListener('pointerdown', this.onPointerDown, { capture: true, passive: true });
    window.addEventListener('blur', this.onWindowBlur);
    window.addEventListener('focus', this.onWindowFocus);
    document.documentElement.addEventListener('pointerenter', this.onPointerEnter, { passive: true });
    document.addEventListener('visibilitychange', this.onVisibility);
    window.addEventListener('resize', this.onWindowResize);
    this.reduced.addEventListener('change', this.onReducedMotion);
    this.observer = new ResizeObserver(this.onWindowResize);
    this.observer.observe(this.root);

    this.resizeNow();
    this.applySettings();
    if (typeof document.hasFocus === 'function' && !document.hasFocus()) {
      this.armBlurPause();
    }
    this.schedule();
  }

  private armBlurPause() {
    if (this.blurTimer || this.idlePaused || this.disposed) return;
    this.blurTimer = window.setTimeout(() => {
      this.blurTimer = 0;
      if (this.disposed || document.hidden) return;
      if (typeof document.hasFocus === 'function' && document.hasFocus()) return;
      if (this.ripple.active) {
        this.armBlurPause();
        return;
      }
      this.idlePaused = true;
      this.cancelLoop();
    }, BLUR_PAUSE_MS);
  }

  private wakeFromIdle() {
    if (this.blurTimer) {
      window.clearTimeout(this.blurTimer);
      this.blurTimer = 0;
    }
    if (!this.idlePaused) return;
    this.idlePaused = false;
    this.last = 0;
    this.lastPaint = 0;
    this.accumulator = 0;
    this.ripple.resetClock(performance.now());
    this.schedule();
  }

  private onWindowBlur = () => {
    this.armBlurPause();
  };

  private onWindowFocus = () => {
    this.wakeFromIdle();
  };

  private onPointerEnter = () => {
    if (this.idlePaused) {
      this.wakeFromIdle();
      if (typeof document.hasFocus === 'function' && !document.hasFocus()) {
        this.armBlurPause();
      }
    }
  };

  private onPointerDown = (event: PointerEvent) => {
    this.wakeFromIdle();
    if (event.button !== 0 || event.defaultPrevented) return;
    if (document.hidden || this.reduced.matches) return;
    const settings = this.settings;
    if (!settings.ripple || settings.rippleStrength <= 0) return;
    const rect = this.root.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    if (x < 0 || y < 0 || x > rect.width || y > rect.height) return;

    // Bound burst backlog without changing normal double-click cadence.
    const now = performance.now();
    this.pressTimes = this.pressTimes.filter((at) => now - at < 1000);
    if (this.pressTimes.length >= 24) return;
    this.pressTimes.push(now);
    this.pressAt(x, y);
  };

  pressAt(x: number, y: number) {
    if (!this.settings.ripple || this.settings.rippleStrength <= 0) return;
    if (document.hidden || this.reduced.matches) return;
    this.wakeFromIdle();
    this.ripple.press(x, y, performance.now());
    this.ensureLoop();
  }

  private onWindowResize = () => {
    if (this.resizeTimer) window.clearTimeout(this.resizeTimer);
    this.resizeTimer = window.setTimeout(() => {
      this.resizeTimer = 0;
      this.resizeNow();
    }, 100);
  };

  private resizeNow() {
    if (this.disposed) return;
    const rect = this.root.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    if (width === this.width && height === this.height && dpr === this.dpr) return;
    this.width = width;
    this.height = height;
    this.dpr = dpr;
    this.zoneSnapshot = measureCalmZones(this.root, width, height);
    this.ocean?.resize(width, height);
    this.ripple.resize(width, height, dpr, this.zoneSnapshot);
    this.ripple.setStrength(this.settings.rippleStrength);
    this.last = 0;
    this.lastPaint = 0;
    this.accumulator = 0;
    this.ripple.resetClock(performance.now());
    this.applySettings();
    this.schedule();
  }

  private applySettings() {
    const settings = this.settings;
    if (this.ocean) {
      this.ocean.setStrength(settings.oceanStrength);
      this.ocean.setInkColor(settings.inkColor);
      this.ocean.setGrain(settings.grain);
      this.ocean.setSharks(settings.sharks);
      this.ocean.setFishDensity(settings.fishDensity);
      const canvas = this.ocean.canvas;
      if (canvas) canvas.style.display = settings.ocean ? 'block' : 'none';
    }
    this.ripple.setStrength(settings.rippleStrength);
    if (!settings.ripple || settings.rippleStrength <= 0) this.ripple.clear();
    this.last = 0;
    this.lastPaint = 0;
    if (this.reduced.matches || this.idlePaused) {
      if (this.ocean && settings.ocean) this.ocean.paint(1 / 60);
      this.drawRippleOnce();
      return;
    }
    this.schedule();
  }

  private drawRippleOnce() {
    if (this.ripple.active) this.ripple.draw(performance.now(), this.theme, this.settings.rippleStrength);
  }

  private onVisibility = () => {
    if (document.hidden) {
      this.cancelLoop();
      return;
    }
    this.last = 0;
    this.lastPaint = 0;
    this.accumulator = 0;
    this.ripple.resetClock(performance.now());
    if (typeof document.hasFocus === 'function' && document.hasFocus()) {
      this.idlePaused = false;
    }
    this.schedule();
  };

  private onReducedMotion = () => {
    this.schedule();
    if (this.reduced.matches) {
      if (this.ocean && this.settings.ocean) this.ocean.paint(1 / 60);
      this.drawRippleOnce();
    }
  };

  private cancelLoop() {
    if (this.wakeTimer) {
      window.clearTimeout(this.wakeTimer);
      this.wakeTimer = 0;
    }
    if (this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
  }

  private schedule() {
    this.cancelLoop();
    if (this.disposed || document.hidden || this.reduced.matches || this.idlePaused) return;
    if (!this.settings.ocean && !this.ripple.active) return;
    this.raf = requestAnimationFrame(this.frame);
  }

  private ensureLoop() {
    if (this.raf || this.wakeTimer || this.disposed || document.hidden || this.reduced.matches || this.idlePaused) return;
    this.raf = requestAnimationFrame(this.frame);
  }

  private queueNextFrame(now: number) {
    if (this.disposed || document.hidden || this.reduced.matches || this.idlePaused) return;
    if (!this.settings.ocean && !this.ripple.active) return;
    const targetMs = this.ripple.active ? RIPPLE_FRAME_MS : OCEAN_FRAME_MS;
    const waitMs = targetMs - (performance.now() - now);
    if (waitMs > 10) {
      this.wakeTimer = window.setTimeout(() => {
        this.wakeTimer = 0;
        if (!this.disposed && !document.hidden && !this.reduced.matches && !this.idlePaused) {
          this.raf = requestAnimationFrame(this.frame);
        }
      }, Math.max(1, Math.floor(waitMs - 6)));
    } else {
      this.raf = requestAnimationFrame(this.frame);
    }
  }

  private frame = (now: number) => {
    this.raf = 0;
    if (this.disposed || document.hidden || this.reduced.matches || this.idlePaused) return;
    const targetMs = this.ripple.active ? RIPPLE_FRAME_MS : OCEAN_FRAME_MS;
    if (this.lastPaint && now - this.lastPaint < targetMs - 1.5) {
      this.queueNextFrame(this.lastPaint);
      return;
    }
    const workStart = performance.now();
    const settings = this.settings;
    if (settings.ocean && this.ocean) {
      if (!this.last) this.last = now;
      const dt = Math.min(0.08, (now - this.last) / 1000);
      this.last = now;
      this.accumulator += dt * OCEAN_SPEED * settings.speed;
      let count = 0;
      while (this.accumulator >= 1 / 60 && count < 4) {
        this.ocean.step(1 / 60);
        this.accumulator -= 1 / 60;
        count++;
      }
      if (count === 4) this.accumulator = 0;
      this.ocean.paint(dt);
    } else {
      this.last = now;
      this.accumulator = 0;
    }
    if (settings.ripple && settings.rippleStrength > 0) {
      this.ripple.draw(now, this.theme, settings.rippleStrength);
    }
    const work = performance.now() - workStart;
    this.record(now, work);
    this.lastPaint = now;
    if (this.lastDrawn) {
      this.samples[this.samples.length - 1].interval = now - this.lastDrawn;
    }
    this.lastDrawn = now;
    this.frames++;
    this.queueNextFrame(now);
  };

  private record(now: number, work: number) {
    this.samples.push({ at: now, interval: 0, work });
    if (this.samples.length > MAX_SAMPLES) this.samples.shift();
  }

  snapshot() {
    const ocean = this.ocean?.snapshot() ?? null;
    const ripple = this.ripple.snapshot();
    return {
      plugin: 'dsh-ascii-shark',
      version: '1.2.2',
      viewport: { width: this.width, height: this.height, dpr: this.dpr },
      theme: this.theme,
      settings: { ...this.settings },
      reducedMotion: this.reduced.matches,
      idlePaused: this.idlePaused,
      running: this.raf !== 0 || this.wakeTimer !== 0,
      frames: this.frames,
      oceanError: this.oceanError,
      ocean: ocean
        ? {
            ...ocean,
            enabled: this.settings.ocean,
            speed: OCEAN_SPEED * this.settings.speed,
            fontFamily: '"Cascadia Mono", "Consolas", monospace',
            drawingFontSize: 12,
            drawingFontWeight: 600,
            canvasCss: { width: this.width, height: this.height },
            dprCap: 1.5,
          }
        : null,
      ripple: {
        ...ripple,
        enabled: this.settings.ripple && this.settings.rippleStrength > 0,
        strength: this.settings.rippleStrength,
        canvasStyleOpacity: this.ripple.canvasElement.style.opacity,
        dprCap: 1.5,
        playbackRate: 0.6,
      },
      calmZones: this.zoneSnapshot.map((zone) => ({ ...zone })),
      perf: this.perf(false),
    };
  }

  perf(reset: boolean) {
    const samples = this.samples.filter((sample) => sample.interval > 0);
    const intervals = samples.map((sample) => sample.interval).sort((a, b) => a - b);
    const works = samples.map((sample) => sample.work);
    const pick = (values: number[], p: number) =>
      values.length ? values[Math.min(values.length - 1, Math.floor(values.length * p))] : 0;
    const result = {
      frames: samples.length,
      avgIntervalMs: intervals.length ? intervals.reduce((a, b) => a + b, 0) / intervals.length : 0,
      p95IntervalMs: pick(intervals, 0.95),
      maxIntervalMs: intervals.length ? intervals[intervals.length - 1] : 0,
      avgWorkMs: works.length ? works.reduce((a, b) => a + b, 0) / works.length : 0,
      maxWorkMs: works.length ? Math.max(...works) : 0,
      longFrames20: intervals.filter((value) => value > 20).length,
      longFrames50: intervals.filter((value) => value > 50).length,
      windowMs: samples.length ? samples[samples.length - 1].at - samples[0].at : 0,
    };
    if (reset) this.samples = [];
    return result;
  }

  setSettings(patch: Partial<SharkSettings>) {
    return setSettings(patch);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.cancelLoop();
    if (this.blurTimer) {
      window.clearTimeout(this.blurTimer);
      this.blurTimer = 0;
    }
    if (this.resizeTimer) window.clearTimeout(this.resizeTimer);
    window.removeEventListener('pointerdown', this.onPointerDown, true);
    window.removeEventListener('blur', this.onWindowBlur);
    window.removeEventListener('focus', this.onWindowFocus);
    document.documentElement.removeEventListener('pointerenter', this.onPointerEnter);
    document.removeEventListener('visibilitychange', this.onVisibility);
    window.removeEventListener('resize', this.onWindowResize);
    this.reduced.removeEventListener('change', this.onReducedMotion);
    this.observer.disconnect();
    this.offSettings();
    this.offTheme();
    this.ripple.clear();
    this.ocean?.dispose();
  }
}
