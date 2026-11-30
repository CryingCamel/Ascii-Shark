/**
 * 2026-11-28: Google Antigravity host adapter for the full-window ASCII ocean
 * and click ripple layers. Observes theme changes, window resizes, visibility,
 * pointer clicks (capture phase, non-consuming), and keyboard shortcuts.
 * 2026-11-30: 30 FPS ocean cadence (60 FPS during active ripples) with
 * timer-aligned rAF to avoid high-refresh idle wakeups, plus blur auto-pause
 * so windows occluded under --disable-features=CalculateNativeWinOcclusion rest at 0 FPS.
 */
import { OceanLayer, OCEAN_SPEED, type Theme } from './ocean';
import { RippleLayer, type CalmZone } from './ripple';
import { SettingsStore, type SharkSettings } from './settings';

type PerfSample = { at: number; interval: number; work: number };

const OCEAN_FRAME_MS = 1000 / 30;
const RIPPLE_FRAME_MS = 1000 / 60;
const BLUR_PAUSE_MS = 1500;
const MAX_SAMPLES = 900;

export function detectAntigravityTheme(): Theme {
  const html = document.documentElement;
  const body = document.body;
  for (const el of [body, html]) {
    const clist = el?.classList;
    if (!clist) continue;
    if (
      clist.contains('theme-light') ||
      clist.contains('light-theme') ||
      clist.contains('vscode-light') ||
      clist.contains('light')
    ) {
      return 'light';
    }
    if (
      clist.contains('theme-dark') ||
      clist.contains('dark-theme') ||
      clist.contains('vscode-dark') ||
      clist.contains('dark')
    ) {
      return 'dark';
    }
  }
  const attr =
    html?.getAttribute('data-ag-cs-theme') ||
    html?.getAttribute('data-theme') ||
    body?.getAttribute('data-theme');
  if (attr === 'light' || attr === 'dark') return attr;
  try {
    const bg = window.getComputedStyle(body).backgroundColor || '';
    const m = bg.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
    if (m) {
      const lum = 0.299 * Number(m[1]) + 0.587 * Number(m[2]) + 0.114 * Number(m[3]);
      return lum < 128 ? 'dark' : 'light';
    }
  } catch {}
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function isObsidianPrismRippleActive(): boolean {
  const html = document.documentElement;
  if (html?.getAttribute('data-ag-cs-home-ripple') === '1') return true;
  if (document.querySelector('canvas[data-ag-cs-ripple], #ag-cs-ripple-canvas, .ag-cs-ripple-canvas')) {
    return true;
  }
  return false;
}

export function measureAntigravityCalmZones(width: number, height: number): CalmZone[] {
  const fallbackRail = Math.min(260, width * 0.22);
  let leftWidth = fallbackRail;
  let rightX = width;
  let rightWidth = 0;

  try {
    const sidebar = document.querySelector<HTMLElement>(
      'aside, nav[aria-label], [data-testid="sidebar"], [class*="sidebar"]',
    );
    if (sidebar) {
      const r = sidebar.getBoundingClientRect();
      if (r.left <= 8 && r.width >= 48 && r.width < width * 0.5) {
        leftWidth = Math.round(r.right);
      }
    }
    const auxPane = document.querySelector<HTMLElement>(
      '[data-testid="aux-pane"], [data-testid="right-pane"], [class*="auxPane"]',
    );
    if (auxPane) {
      const r = auxPane.getBoundingClientRect();
      if (r.width >= 120 && r.right >= width - 16 && r.left > leftWidth) {
        rightX = Math.round(r.left);
        rightWidth = Math.round(r.width);
      }
    }
  } catch {}

  const mainX = leftWidth;
  const mainWidth = Math.max(0, rightX - leftWidth);
  const zones: CalmZone[] = [
    { x: 0, y: 0, w: leftWidth, h: height, alpha: 0.64 },
    { x: mainX, y: 52, w: mainWidth, h: Math.max(0, height - 52), alpha: 0.86 },
    { x: 0, y: 0, w: width, h: 48, alpha: 0.63 },
    { x: mainX, y: Math.max(0, height - 150), w: mainWidth, h: 150, alpha: 0.6 },
  ];
  if (rightWidth > 0) {
    zones.push({ x: rightX, y: 52, w: rightWidth, h: Math.max(0, height - 52), alpha: 0.72 });
  }
  return zones;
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
  private reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  private colorSchemeMq = window.matchMedia('(prefers-color-scheme: dark)');
  private themeObserver: MutationObserver;
  private themeTimer = 0;
  private pressTimes: number[] = [];
  private width = 0;
  private height = 0;
  private dpr = 1;
  private zoneSnapshot: CalmZone[] = [];
  private offSettings: () => void;
  private themeListeners = new Set<(theme: Theme) => void>();

  constructor(
    private readonly root: HTMLElement,
    oceanCanvas: HTMLCanvasElement,
    rippleCanvas: HTMLCanvasElement,
    private readonly store: SettingsStore,
    private readonly version: string,
  ) {
    this.settings = store.get();
    this.theme = detectAntigravityTheme();
    document.documentElement.setAttribute('data-ag-as-theme', this.theme);

    this.ripple = new RippleLayer(rippleCanvas);
    try {
      this.ocean = new OceanLayer(oceanCanvas);
      this.ocean.setTheme(this.theme);
      this.ocean.setStrength(this.settings.oceanStrength);
    } catch (error) {
      this.oceanError = error instanceof Error ? error.message : String(error);
      console.error('[ascii-shark] ASCII ocean unavailable', error);
    }

    this.offSettings = store.subscribe((next) => {
      this.settings = next;
      this.applySettings();
    });

    this.themeObserver = new MutationObserver(() => {
      if (this.themeTimer) return;
      this.themeTimer = window.setTimeout(() => {
        this.themeTimer = 0;
        this.syncTheme();
      }, 120);
    });
    this.themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'style', 'data-theme', 'data-ag-cs-theme'],
    });
    if (document.body) {
      this.themeObserver.observe(document.body, {
        attributes: true,
        attributeFilter: ['class', 'style', 'data-theme'],
      });
    }

    window.addEventListener('pointerdown', this.onPointerDown, { capture: true, passive: true });
    window.addEventListener('blur', this.onWindowBlur);
    window.addEventListener('focus', this.onWindowFocus);
    document.documentElement.addEventListener('pointerenter', this.onPointerEnter, { passive: true });
    document.addEventListener('visibilitychange', this.onVisibility);
    window.addEventListener('resize', this.onWindowResize);
    this.reduced.addEventListener('change', this.onReducedMotion);
    this.colorSchemeMq.addEventListener('change', this.syncTheme);

    this.resizeNow();
    this.applySettings();
    if (typeof document.hasFocus === 'function' && !document.hasFocus()) {
      this.armBlurPause();
    }
    this.schedule();
  }

  getTheme(): Theme {
    return this.theme;
  }

  subscribeTheme(listener: (theme: Theme) => void): () => void {
    this.themeListeners.add(listener);
    return () => {
      this.themeListeners.delete(listener);
    };
  }

  private syncTheme = () => {
    if (this.disposed) return;
    const next = detectAntigravityTheme();
    if (next === this.theme) return;
    this.theme = next;
    document.documentElement.setAttribute('data-ag-as-theme', next);
    this.ocean?.setTheme(next);
    if (this.ripple.active) this.drawRippleOnce();
    for (const listener of [...this.themeListeners]) {
      try {
        listener(next);
      } catch {}
    }
  };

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
    const target = event.target as HTMLElement | null;
    if (target?.closest('#ag-as-settings-modal')) return;
    const rect = this.root.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    if (x < 0 || y < 0 || x > rect.width || y > rect.height) return;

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
    const width = Math.max(1, Math.round(window.innerWidth));
    const height = Math.max(1, Math.round(window.innerHeight));
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    if (width === this.width && height === this.height && dpr === this.dpr) return;
    this.width = width;
    this.height = height;
    this.dpr = dpr;
    this.zoneSnapshot = measureAntigravityCalmZones(width, height);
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
      this.ocean.canvas.style.display = settings.ocean ? 'block' : 'none';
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
    if (this.ripple.active) {
      this.ripple.draw(performance.now(), this.theme, this.settings.rippleStrength);
    }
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
      plugin: 'ascii-shark',
      version: this.version,
      viewport: { width: this.width, height: this.height, dpr: this.dpr },
      theme: this.theme,
      settings: { ...this.settings, sharks: this.settings.sharks.map((s) => ({ ...s })) },
      prismRippleDetected: isObsidianPrismRippleActive(),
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
            dprCap: 1.5,
          }
        : null,
      ripple: {
        ...ripple,
        enabled: this.settings.ripple && this.settings.rippleStrength > 0,
        strength: this.settings.rippleStrength,
        dprCap: 1.5,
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
    };
    if (reset) this.samples = [];
    return result;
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
    if (this.themeTimer) window.clearTimeout(this.themeTimer);
    this.themeObserver.disconnect();
    window.removeEventListener('pointerdown', this.onPointerDown, true);
    window.removeEventListener('blur', this.onWindowBlur);
    window.removeEventListener('focus', this.onWindowFocus);
    document.documentElement.removeEventListener('pointerenter', this.onPointerEnter);
    document.removeEventListener('visibilitychange', this.onVisibility);
    window.removeEventListener('resize', this.onWindowResize);
    this.reduced.removeEventListener('change', this.onReducedMotion);
    this.colorSchemeMq.removeEventListener('change', this.syncTheme);
    this.offSettings();
    this.themeListeners.clear();
    this.ripple.clear();
    this.ocean?.dispose();
    document.documentElement.removeAttribute('data-ag-as-theme');
  }
}
