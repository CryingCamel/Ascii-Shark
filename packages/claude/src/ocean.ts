/**
 * Full-featured Claude Desktop transparent 2D ocean + click ripple renderer.
 * Backed by shared packages/core/{ocean,ripple,scene-clock,settings}.
 */
import { OceanLayer, type Theme } from '../../core/ocean';
import { RippleLayer } from '../../core/ripple';
import { SceneClock } from '../../core/scene-clock';
import type { SharkEntry } from '../../core/settings';

type Press = { x: number; y: number; owner: string };

interface HostState {
  active: boolean;
  ocean: boolean;
  focused?: boolean;
  theme: Theme;
  oceanStrength: number;
  speed: number;
  inkColor: string | null;
  grain: number;
  sharks: SharkEntry[];
  fishDensity: number;
  ripple: boolean;
  rippleStrength: number;
  owner?: string;
  pointer?: { x: number; y: number; active: boolean };
}

declare global {
  interface Window {
    oceanHost?: {
      onState(cb: (state: HostState) => void): () => void;
      onRipple(cb: (press: Press) => void): () => void;
      report(data: unknown): void;
    };
    __claudeOcean?: { snapshot(): unknown; destroy(): void };
  }
}

const oceanCanvas = document.querySelector<HTMLCanvasElement>('#ocean')!;
const rippleCanvas = document.querySelector<HTMLCanvasElement>('#ripple')!;
const ocean = new OceanLayer(oceanCanvas);
const ripple = new RippleLayer(rippleCanvas);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

let state: HostState = {
  active: !window.oceanHost,
  ocean: true,
  focused: true,
  theme: 'light',
  oceanStrength: 0.24,
  speed: 0.75,
  inkColor: null,
  grain: 1.05,
  sharks: [
    { id: 'shark-1', kind: 'thresher', size: 1.0, tone: 'amber' },
    { id: 'shark-2', kind: 'classic', size: 0.9, tone: 'amber' },
    { id: 'shark-3', kind: 'hammerhead', size: 0.94, tone: 'amber' },
    { id: 'shark-4', kind: 'zebra', size: 0.82, tone: 'amber' },
    { id: 'shark-5', kind: 'mako', size: 0.72, tone: 'amber' },
  ],
  fishDensity: 0.55,
  ripple: false,
  rippleStrength: 0.25,
};

let initialized = false;
let destroyed = false;
let width = 0;
let height = 0;
let frames = 0;
let reportAt = performance.now();

function shouldRun(): boolean {
  if (destroyed || document.hidden || reducedMotion.matches || !state.active || width < 1 || height < 1) return false;
  return state.ocean || (state.ripple && ripple.active);
}

const clock = new SceneClock(
  shouldRun,
  () => state.ripple && ripple.active,
  (now, dt, stepFn) => {
    if (state.ocean) {
      stepFn(state.speed, (stepDt) => ocean.step(stepDt));
      ocean.paint(dt);
    }
    if (state.ripple && ripple.active) {
      ripple.draw(now, state.theme, state.rippleStrength);
    }
    frames++;
    if (now - reportAt >= 5000) {
      window.oceanHost?.report({
        ...snapshot(),
        fps: Math.round((frames * 1000) / Math.max(1, now - reportAt)),
      });
      frames = 0;
      reportAt = now;
    }
  },
);

function resize() {
  const nextW = innerWidth;
  const nextH = innerHeight;
  if (nextW < 1 || nextH < 1) return;
  width = nextW;
  height = nextH;
  const dpr = Math.min(devicePixelRatio || 1, 1.5);
  ocean.resize(width, height);
  ripple.resize(width, height, dpr);
  if (state.active && (state.ocean || (state.ripple && ripple.active))) {
    if (reducedMotion.matches && state.ocean) ocean.paint(1 / 60);
    else clock.ensureRunning();
  }
}

function applyAll(next: HostState, initial: boolean) {
  const prev = state;
  state = next;

  oceanCanvas.hidden = !state.ocean;
  ocean.setTheme(state.theme);
  ocean.setStrength(state.oceanStrength);
  ocean.setInkColor(state.inkColor);
  ocean.setGrain(state.grain, initial);
  ocean.setSharks(state.sharks);
  ocean.setFishDensity(state.fishDensity);

  ripple.setTheme(state.theme);
  ripple.setStrength(state.rippleStrength);
  if (!state.active || !state.ripple || state.rippleStrength <= 0 || (state.owner && prev.owner && state.owner !== prev.owner)) {
    ripple.clear();
  }

  if (state.pointer?.active) ocean.setPointer(state.pointer.x, state.pointer.y, true);
  else ocean.setPointer(0, 0, false);

  if (initial) {
    resize();
    window.oceanHost?.report({ ...snapshot(), fps: 0, docHidden: document.hidden });
  }

  if (!shouldRun()) {
    clock.cancel();
    clock.resetTiming();
    if (reducedMotion.matches && state.active && state.ocean && width > 0 && height > 0) {
      ocean.paint(1 / 60);
    }
  } else if (!prev.active && state.active) {
    clock.resetTiming();
    clock.schedule();
  } else {
    clock.ensureRunning();
  }
}

function snapshot() {
  return {
    ...ocean.snapshot(),
    active: state.active,
    ocean: state.ocean,
    speed: state.speed,
    fishDensity: state.fishDensity,
    reducedMotion: reducedMotion.matches,
    ripple: {
      enabled: state.ripple,
      strength: state.rippleStrength,
      active: ripple.active,
      drawnFrames: ripple.frames,
      engine: 'obsidian-prism@1.0.7',
      mode: ripple.mode,
      speed: ripple.speed,
    },
  };
}

function destroy() {
  if (destroyed) return;
  destroyed = true;
  clock.cancel();
  ripple.clear();
  ocean.dispose();
  removeEventListener('resize', resize);
  document.removeEventListener('visibilitychange', onVisChange);
  reducedMotion.removeEventListener('change', onVisChange);
}

function onVisChange() {
  if (!shouldRun()) {
    clock.cancel();
    clock.resetTiming();
  } else {
    clock.resetTiming();
    clock.schedule();
  }
  window.oceanHost?.report({ ...snapshot(), docHidden: document.hidden });
}

addEventListener('resize', resize);
document.addEventListener('visibilitychange', onVisChange);
reducedMotion.addEventListener('change', onVisChange);
addEventListener('beforeunload', destroy);

window.__claudeOcean = { snapshot, destroy };

if (window.oceanHost) {
  window.oceanHost.onState((next) => {
    const first = !initialized;
    initialized = true;
    applyAll(next, first);
  });
  window.oceanHost.onRipple((press) => {
    if (destroyed || !state.active || !state.ripple || state.rippleStrength <= 0 || reducedMotion.matches) return;
    if (press.owner && state.owner && press.owner !== state.owner) return;
    if (width > 0 && height > 0) {
      ocean.poke(press.x * width, press.y * height);
    }
    ripple.press(press.x, press.y, performance.now(), true);
    clock.ensureRunning();
  });
} else {
  initialized = true;
  applyAll(state, true);
}
