/**
 * 2026-12-06: DSH full-window ocean + click ripple scene controller.
 * Backed by shared packages/core/{ocean,ripple,scene-clock}.
 */
import { OceanLayer, type Theme } from '../../core/ocean';
import { RippleLayer } from '../../core/ripple';
import { PerfMeter, SceneClock } from '../../core/scene-clock';
import { getHostTheme, subscribeHostTheme } from './host';
import { DEFAULT_SETTINGS, getSettings, setSettings, subscribeSettings, type SharkSettings } from './settings';

const INTERACTIVE = 'button, a, input, select, textarea, [role="button"]';

export class OceanScene {
  private readonly ocean: OceanLayer;
  private readonly ripple: RippleLayer;
  private readonly clock: SceneClock;
  private readonly perfMeter = new PerfMeter();
  private readonly resizeObserver: ResizeObserver;
  private readonly reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  private readonly offTheme: () => void;
  private readonly offSettings: () => void;

  private settings: SharkSettings = getSettings();
  private theme: Theme = getHostTheme();
  private width = 0;
  private height = 0;
  private dpr = 1;
  private resizeTimer = 0;
  private active = false;
  private oceanOn = DEFAULT_SETTINGS.ocean;
  private rippleOn = DEFAULT_SETTINGS.ripple;
  private rippleStrength = DEFAULT_SETTINGS.rippleStrength;
  private speed = DEFAULT_SETTINGS.speed;
  private disposed = false;

  constructor(
    private readonly root: HTMLElement,
    private readonly oceanCanvas: HTMLCanvasElement,
    private readonly rippleCanvas: HTMLCanvasElement,
  ) {
    this.ocean = new OceanLayer(oceanCanvas);
    this.ripple = new RippleLayer(rippleCanvas);
    this.clock = new SceneClock(
      () => this.active && (this.oceanOn || (this.rippleOn && this.ripple.active)),
      () => this.rippleOn && this.ripple.active,
      (now, dt, stepFn) => this.tick(now, dt, stepFn),
    );

    this.ocean.setGrain(this.settings.grain, true);
    this.ocean.setTheme(this.theme);
    this.ripple.setTheme(this.theme);
    this.resizeNow();
    this.applySettings(this.settings, true);

    this.resizeObserver = new ResizeObserver(() => this.queueResize());
    this.resizeObserver.observe(root);

    this.offTheme = subscribeHostTheme((next) => {
      if (next === this.theme) return;
      this.theme = next;
      this.ocean.setTheme(next);
      this.ripple.setTheme(next);
      this.clock.ensureRunning();
    });
    this.offSettings = subscribeSettings((next) => this.applySettings(next, false));
    this.reduceMotion.addEventListener('change', this.onActivityChange);
    document.addEventListener('visibilitychange', this.onActivityChange);
    window.addEventListener('pointermove', this.onPointerMove, { passive: true });
    window.addEventListener('pointerdown', this.onPointerDown, { capture: true, passive: true });
    window.addEventListener('pointerleave', this.onPointerLeave, { passive: true });
    window.addEventListener('blur', this.onWindowBlur);

    this.updateActivity();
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
    const rect = this.root.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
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

  setSettings(patch: Record<string, unknown>) {
    return setSettings(patch as Partial<SharkSettings>);
  }

  snapshot() {
    return {
      theme: this.theme, width: this.width, height: this.height, dpr: this.dpr,
      active: this.active, settings: this.settings,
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
    this.resizeObserver.disconnect();
    this.offTheme();
    this.offSettings();
    this.reduceMotion.removeEventListener('change', this.onActivityChange);
    document.removeEventListener('visibilitychange', this.onActivityChange);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerdown', this.onPointerDown, true);
    window.removeEventListener('pointerleave', this.onPointerLeave);
    window.removeEventListener('blur', this.onWindowBlur);
    this.ripple.clear();
    this.ocean.dispose();
  }

  private readonly onActivityChange = () => this.updateActivity();
  private readonly onPointerLeave = () => this.ocean.setPointer(0, 0, false);
  private readonly onWindowBlur = () => this.ocean.setPointer(0, 0, false);

  private readonly onPointerMove = (event: PointerEvent) => {
    if (!this.active || !this.oceanOn) return;
    const rect = this.root.getBoundingClientRect();
    const x = event.clientX - rect.left, y = event.clientY - rect.top;
    this.ocean.setPointer(x, y, x >= 0 && y >= 0 && x < rect.width && y < rect.height);
  };

  private readonly onPointerDown = (event: PointerEvent) => {
    if (!this.active || event.button !== 0) return;
    const rect = this.root.getBoundingClientRect();
    const x = event.clientX - rect.left, y = event.clientY - rect.top;
    if (x < 0 || y < 0 || x >= rect.width || y >= rect.height) return;
    const target = event.target as HTMLElement | null;
    if (this.oceanOn && !target?.closest(INTERACTIVE)) this.ocean.poke(x, y);
    if (this.rippleOn && this.rippleStrength > 0) {
      this.ripple.press(x, y, performance.now());
      this.clock.schedule();
    }
  };
}
