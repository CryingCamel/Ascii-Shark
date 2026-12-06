/**
 * 2026-12-06: Antigravity full-window ocean + click ripple scene controller.
 * Backed by shared packages/core/{ocean,ripple,settings,scene-clock}.
 */
import { OceanLayer, type Theme } from '../../core/ocean';
import { RippleLayer } from '../../core/ripple';
import { PerfMeter, SceneClock } from '../../core/scene-clock';
import { DEFAULT_SETTINGS, type SettingsStore, type SharkSettings } from '../../core/settings';

const INTERACTIVE = 'button, a, input, select, textarea, [role="button"], [role="slider"], [role="checkbox"], [role="option"]';

function parseRgb(color: string): [number, number, number] | null {
  const m = color.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

export function detectHostTheme(): Theme {
  const root = document.documentElement, body = document.body;
  const explicit = root.getAttribute('data-theme') || root.getAttribute('data-color-scheme') || body?.getAttribute('data-theme') || '';
  if (/dark/i.test(explicit)) return 'dark';
  if (/light/i.test(explicit)) return 'light';
  const cls = `${root.className || ''} ${body?.className || ''}`;
  if (/\b(?:dark|vs-dark|hc-black|theme-dark)\b/i.test(cls)) return 'dark';
  if (/\b(?:light|vs-light|theme-light)\b/i.test(cls)) return 'light';
  for (const el of [body, root]) {
    if (!el) continue;
    const bg = getComputedStyle(el).backgroundColor;
    if (bg && bg !== 'transparent' && !/rgba\(\s*0\s*,\s*0\s*,\s*0\s*,\s*0\s*\)/.test(bg)) {
      const rgb = parseRgb(bg);
      if (rgb) return (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) < 128 ? 'dark' : 'light';
    }
  }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function isObsidianPrismRippleActive(): boolean {
  try {
    const prism = (window as unknown as Record<string, unknown>).__obsidianPrismRuntime as
      | { getConfig?: () => { ripple?: boolean }; config?: { ripple?: boolean } }
      | undefined;
    if (prism) {
      const cfg = typeof prism.getConfig === 'function' ? prism.getConfig() : prism.config;
      if (cfg && typeof cfg.ripple === 'boolean') return cfg.ripple;
    }
    return !!document.querySelector('canvas[data-prism-ripple], .prism-ripple-canvas');
  } catch { return false; }
}

export class OceanScene {
  private readonly ocean: OceanLayer;
  private readonly ripple: RippleLayer;
  private readonly clock: SceneClock;
  private readonly perfMeter = new PerfMeter();
  private readonly resizeObserver: ResizeObserver;
  private readonly themeObserver: MutationObserver;
  private readonly reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  private readonly darkMedia = window.matchMedia('(prefers-color-scheme: dark)');

  private settings: SharkSettings;
  private theme: Theme = 'dark';
  private width = 0;
  private height = 0;
  private dpr = 1;
  private resizeTimer = 0;
  private themeCheckTimer = 0;
  private active = false;
  private oceanOn = DEFAULT_SETTINGS.ocean;
  private rippleOn = DEFAULT_SETTINGS.ripple;
  private rippleStrength = DEFAULT_SETTINGS.rippleStrength;
  private speed = DEFAULT_SETTINGS.speed;
  private disposed = false;
  private offSettings: () => void;

  constructor(
    private readonly stage: HTMLElement,
    private readonly oceanCanvas: HTMLCanvasElement,
    private readonly rippleCanvas: HTMLCanvasElement,
    private readonly store: SettingsStore,
    private readonly version: string,
  ) {
    this.settings = store.get();
    this.ocean = new OceanLayer(oceanCanvas);
    this.ripple = new RippleLayer(rippleCanvas);
    this.clock = new SceneClock(
      () => this.active && (this.oceanOn || (this.rippleOn && this.ripple.active)),
      () => this.rippleOn && this.ripple.active,
      (now, dt, stepFn) => this.tick(now, dt, stepFn),
    );

    // Apply saved grain BEFORE initial resize to eliminate startup double-resize
    this.ocean.setGrain(this.settings.grain, true);
    this.syncTheme(true);
    this.resizeNow();
    this.applySettings(this.settings, true);

    this.resizeObserver = new ResizeObserver(() => this.queueResize());
    this.resizeObserver.observe(stage);

    this.themeObserver = new MutationObserver(() => this.queueThemeCheck());
    this.themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style', 'data-theme', 'data-color-scheme'] });
    if (document.body) this.themeObserver.observe(document.body, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] });

    this.offSettings = store.subscribe((next) => this.applySettings(next, false));
    this.reduceMotion.addEventListener('change', this.onActivityChange);
    this.darkMedia.addEventListener('change', this.onMediaThemeChange);
    document.addEventListener('visibilitychange', this.onActivityChange);
    window.addEventListener('resize', this.onWindowResize);
    window.addEventListener('pointermove', this.onPointerMove, { passive: true });
    window.addEventListener('pointerdown', this.onPointerDown, { capture: true, passive: true });
    window.addEventListener('pointerleave', this.onPointerLeave, { passive: true });
    window.addEventListener('blur', this.onWindowBlur);

    this.updateActivity();
  }

  private queueThemeCheck() {
    if (this.themeCheckTimer || this.disposed) return;
    this.themeCheckTimer = window.setTimeout(() => { this.themeCheckTimer = 0; this.syncTheme(false); }, 80);
  }

  private syncTheme(force: boolean) {
    const next = detectHostTheme();
    if (!force && next === this.theme) return;
    this.theme = next;
    document.documentElement.setAttribute('data-ag-as-theme', next);
    this.ocean.setTheme(next);
    this.ripple.setTheme(next);
    this.clock.ensureRunning();
  }

  private applySettings(next: SharkSettings, initial: boolean) {
    this.settings = next;
    this.oceanOn = next.ocean;
    this.rippleOn = next.ripple;
    this.rippleStrength = next.rippleStrength;
    this.speed = next.speed;
    this.oceanCanvas.hidden = !this.oceanOn;
    this.ocean.setStrength(next.oceanStrength);
    this.ocean.setInkColor(next.inkColor);
    this.ocean.setGrain(next.grain, initial);
    this.ocean.setSharks(next.sharks);
    this.ocean.setFishDensity(next.fishDensity);
    this.ripple.setStrength(next.rippleStrength);
    if (!this.rippleOn || next.rippleStrength <= 0) this.ripple.clear();
    if (!initial) this.updateActivity();
    this.clock.ensureRunning();
  }

  private isAlive() {
    return !this.disposed && !document.hidden && !this.reduceMotion.matches && this.width > 0 && this.height > 0;
  }

  private updateActivity() {
    const next = this.isAlive();
    if (next === this.active) {
      if (next) this.clock.ensureRunning();
      return;
    }
    this.active = next;
    if (!next) {
      this.clock.cancel();
      this.ocean.setPointer(0, 0, false);
      this.ripple.clear();
      return;
    }
    this.clock.resetTiming();
    this.clock.schedule();
  }

  private queueResize() {
    window.clearTimeout(this.resizeTimer);
    this.resizeTimer = window.setTimeout(() => this.resizeNow(), 120);
  }

  private resizeNow() {
    if (this.disposed) return;
    const rect = this.stage.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width || window.innerWidth));
    const h = Math.max(1, Math.round(rect.height || window.innerHeight));
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    if (w === this.width && h === this.height && dpr === this.dpr) return;
    this.width = w; this.height = h; this.dpr = dpr;
    this.ocean.resize(w, h);
    this.ripple.resize(w, h, dpr);
    this.updateActivity();
  }

  private tick(now: number, dt: number, stepFn: (speed: number, step: (d: number) => void) => void) {
    const workStart = performance.now();
    if (this.oceanOn) {
      stepFn(this.speed, (d) => this.ocean.step(d));
      this.ocean.paint(dt);
    }
    if (this.rippleOn && this.ripple.active) {
      this.ripple.draw(now, this.theme, this.rippleStrength);
    }
    this.perfMeter.record(now, performance.now() - workStart);
  }

  pressAt(x: number, y: number) {
    if (!this.active || !this.rippleOn || this.rippleStrength <= 0) return;
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    this.ripple.press(x, y, performance.now());
    this.clock.schedule();
  }

  snapshot() {
    return {
      version: this.version, theme: this.theme, width: this.width, height: this.height, dpr: this.dpr,
      active: this.active, prismRippleDetected: isObsidianPrismRippleActive(), settings: this.settings,
      ocean: this.ocean.snapshot(),
      ripple: { mode: this.ripple.mode, active: this.ripple.active, visible: !this.rippleCanvas.hidden },
    };
  }

  perf(reset = false) { return this.perfMeter.report(reset); }

  dispose() {
    if (this.disposed) return;
    this.disposed = true; this.active = false;
    this.clock.cancel();
    window.clearTimeout(this.resizeTimer);
    window.clearTimeout(this.themeCheckTimer);
    this.resizeObserver.disconnect();
    this.themeObserver.disconnect();
    this.offSettings();
    this.reduceMotion.removeEventListener('change', this.onActivityChange);
    this.darkMedia.removeEventListener('change', this.onMediaThemeChange);
    document.removeEventListener('visibilitychange', this.onActivityChange);
    window.removeEventListener('resize', this.onWindowResize);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerdown', this.onPointerDown, true);
    window.removeEventListener('pointerleave', this.onPointerLeave);
    window.removeEventListener('blur', this.onWindowBlur);
    this.ripple.clear();
    this.ocean.dispose();
  }

  private readonly onActivityChange = () => this.updateActivity();
  private readonly onMediaThemeChange = () => this.syncTheme(false);
  private readonly onWindowResize = () => this.queueResize();
  private readonly onPointerLeave = () => this.ocean.setPointer(0, 0, false);
  private readonly onWindowBlur = () => this.ocean.setPointer(0, 0, false);

  private readonly onPointerMove = (event: PointerEvent) => {
    if (!this.active || !this.oceanOn) return;
    const x = event.clientX, y = event.clientY;
    this.ocean.setPointer(x, y, x >= 0 && y >= 0 && x < this.width && y < this.height);
  };

  private readonly onPointerDown = (event: PointerEvent) => {
    if (!this.active || event.button !== 0) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest('[data-ag-as-owned="1"]')) return;
    const x = event.clientX, y = event.clientY;
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    if (this.oceanOn && !target?.closest(INTERACTIVE)) this.ocean.poke(x, y);
    if (this.rippleOn && this.rippleStrength > 0) {
      this.ripple.press(x, y, performance.now());
      this.clock.schedule();
    }
  };
}
