/**
 * 2026-11-30: optimized direct transparent 2D rendering (zero per-frame WebGL
 * texSubImage2D upload, 0-FPS CSS grid), 30 FPS steady-state ocean cadence with
 * timer-aligned rAF (60 FPS during active ripples), and blur/unfocused auto-pause.
 */
import { World, type SharkSpec } from '../vendor/ascii-sharks/src/world';
import { AsciiRenderer } from '../vendor/ascii-sharks/src/renderer';
import { RippleCanvas } from './ripple';

type Press = { x: number; y: number; owner: string };
type State = {
  active: boolean;
  focused?: boolean;
  theme: 'light' | 'dark';
  strength: number;
  speed: number;
  ripple: boolean;
  rippleStrength: number;
  owner?: string;
  pointer?: { x: number; y: number; active: boolean };
};
declare global {
  interface Window {
    oceanHost?: {
      onState(cb: (state: State) => void): () => void;
      onRipple(cb: (press: Press) => void): () => void;
      report(data: unknown): void;
    };
    __ocean?: { snapshot(): unknown; setState(state: Partial<State>): void; destroy(): void };
  }
}

const OCEAN_FRAME_MS = 1000 / 30;
const RIPPLE_FRAME_MS = 1000 / 60;
const UNFOCUSED_PAUSE_MS = 1500;

const roster: SharkSpec[] = [
  { kind: 'hammerhead', size: 1 },
  { kind: 'classic', size: .86 },
  { kind: 'classic', size: .77 },
  { kind: 'nurse', size: .84 },
  { kind: 'mako', size: .70 },
];
const canvas = document.querySelector<HTMLCanvasElement>('#ocean')!;
const renderer = new AsciiRenderer(canvas, { width: 11, height: 16 });
const font = '"Cascadia Mono", "Consolas", monospace';
renderer.setFontFamily(font);
const ripple = new RippleCanvas(document.querySelector<HTMLCanvasElement>('#ripple')!);
const world = new World(roster);
let simulationCell = { width: 0, height: 0 };
let currentDpr = 1;

let state: State = { active: !window.oceanHost, focused: true, theme: 'light', strength: .24, speed: 1, ripple: true, rippleStrength: .60 };
renderer.setAppearance(state.theme);

let raf = 0, wakeTimer = 0, blurTimer = 0, idlePaused = false;
let last = 0, lastPaint = 0, accumulator = 0, frames = 0, reportAt = performance.now(), rendered = 0;
let destroyed = false;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

function applyCanvasStyle() {
  canvas.style.opacity = String(state.strength);
  canvas.style.backgroundImage = '';
}

function cancelLoop() {
  if (wakeTimer) { clearTimeout(wakeTimer); wakeTimer = 0; }
  if (raf) { cancelAnimationFrame(raf); raf = 0; }
}

function armUnfocusedPause() {
  if (blurTimer || idlePaused || destroyed) return;
  blurTimer = setTimeout(() => {
    blurTimer = 0;
    if (destroyed || document.hidden || state.focused !== false) return;
    if (ripple.active) { armUnfocusedPause(); return; }
    idlePaused = true;
    cancelLoop();
  }, UNFOCUSED_PAUSE_MS) as unknown as number;
}

function wakeFromIdle() {
  if (blurTimer) { clearTimeout(blurTimer); blurTimer = 0; }
  if (!idlePaused) return;
  idlePaused = false;
  schedule();
}

function resize() {
  const width = innerWidth, height = innerHeight;
  if (width < 1 || height < 1) return;
  const oldWidth = world.width, oldHeight = world.height;
  // Cap backing resolution independently of the fixed logical drawing cells.
  const dpr = Math.min(devicePixelRatio || 1, 1.5);
  currentDpr = dpr;
  renderer.resize(width, height, dpr);
  if (oldWidth && oldHeight) {
    const scale = Math.min(430, Math.max(170, Math.min(width, height) * .44)) / Math.min(430, Math.max(170, Math.min(oldWidth, oldHeight) * .44));
    for (const shark of world.sharks) {
      const hx = shark.nodes[0], hy = shark.nodes[1];
      for (let i = 0; i < shark.nodes.length; i += 2) {
        shark.nodes[i] = hx * width / oldWidth + (shark.nodes[i] - hx) * scale;
        shark.nodes[i + 1] = hy * height / oldHeight + (shark.nodes[i + 1] - hy) * scale;
      }
      shark.length *= scale;
      shark.orbitRadius *= Math.min(width, height) / Math.min(oldWidth, oldHeight);
    }
    for (const fish of world.fish) { fish.x *= width / oldWidth; fish.y *= height / oldHeight; }
  }
  // Preserve the legacy simulation spacing/perception; drawing cells must not
  // change the fish simulation or shark lengths when their density is refined.
  const simulationCellWidth = Math.min(13, Math.max(8, Math.round(width / 124)));
  simulationCell = { width: simulationCellWidth, height: Math.round(simulationCellWidth * 1.45) };
  world.resize(width, height, simulationCell.width, simulationCell.height);
  ripple.resize(width, height, dpr);
  applyCanvasStyle();
  paint(1 / 60);
}

function paint(dt: number) {
  renderer.render(world, dt);
  rendered++;
}

function snapshot() {
  const maxLength = Math.max(1, ...world.sharks.map(s => s.length));
  return {
    time: world.time, rendered, width: world.width, height: world.height, active: state.active,
    theme: state.theme, strength: state.strength, reducedMotion: reducedMotion.matches,
    idlePaused,
    drawingCell: { width: renderer.cellWidth, height: renderer.cellHeight, unit: 'logical-px' },
    simulationCell: { ...simulationCell },
    canvasSize: { width: canvas.width, height: canvas.height },
    ripple: {
      enabled: state.ripple, strength: state.rippleStrength, active: ripple.active, drawnFrames: ripple.frames,
      engine: 'obsidian-prism@1.0.7', mode: ripple.mode, speed: ripple.speed, drawingCell: ripple.drawingCell,
    },
    sharks: world.sharks.map(s => ({
      id: s.id, kind: s.kind, relativeSize: Number((s.length / maxLength).toFixed(6)),
      length: s.length, x: s.nodes[0], y: s.nodes[1], heading: s.heading, speed: s.speed,
    })),
    fish: world.fish.filter(f => f.alive).length,
  };
}

function queueNextFrame(now: number) {
  if (!state.active || destroyed || document.hidden || reducedMotion.matches || idlePaused) return;
  const targetMs = ripple.active ? RIPPLE_FRAME_MS : OCEAN_FRAME_MS;
  const waitMs = targetMs - (performance.now() - now);
  if (waitMs > 10) {
    wakeTimer = setTimeout(() => {
      wakeTimer = 0;
      if (state.active && !destroyed && !document.hidden && !reducedMotion.matches && !idlePaused) {
        raf = requestAnimationFrame(frame);
      }
    }, Math.max(1, Math.floor(waitMs - 6))) as unknown as number;
  } else {
    raf = requestAnimationFrame(frame);
  }
}

function frame(now: number) {
  raf = 0;
  if (!state.active || destroyed || document.hidden || reducedMotion.matches || idlePaused) return;
  const targetMs = ripple.active ? RIPPLE_FRAME_MS : OCEAN_FRAME_MS;
  if (lastPaint && now - lastPaint < targetMs - 1.5) {
    queueNextFrame(lastPaint);
    return;
  }
  lastPaint = now;
  const dt = Math.min(.08, (now - last) / 1000);
  last = now;
  accumulator += dt * state.speed;
  let count = 0;
  while (accumulator >= 1 / 60 && count < 4) { world.step(1 / 60); accumulator -= 1 / 60; count++; }
  if (count === 4) accumulator = 0;
  paint(dt);
  ripple.draw(now, state.theme, state.rippleStrength);
  frames++;
  if (now - reportAt >= 5000) {
    window.oceanHost?.report({ ...snapshot(), fps: Math.round(frames * 1000 / (now - reportAt)) });
    frames = 0; reportAt = now;
  }
  queueNextFrame(now);
}

function schedule() {
  cancelLoop();
  ripple.clear();
  if (!state.active || destroyed || document.hidden || idlePaused) return;
  if (reducedMotion.matches) { paint(1 / 60); return; }
  last = performance.now(); lastPaint = 0; accumulator = 0; reportAt = last; frames = 0;
  raf = requestAnimationFrame(frame);
}

function setState(next: Partial<State>) {
  const before = state;
  state = { ...state, ...next };
  if (next.pointer) Object.assign(world.pointer, next.pointer);
  if (!state.ripple || state.rippleStrength === 0 || before.owner !== state.owner) ripple.clear();
  if (state.theme !== before.theme) {
    renderer.setAppearance(state.theme);
    applyCanvasStyle();
    paint(1 / 60);
  } else if (state.strength !== before.strength) {
    canvas.style.opacity = String(state.strength);
  }
  if (state.focused === false && before.focused !== false) {
    armUnfocusedPause();
  } else if (state.focused !== false && (idlePaused || blurTimer)) {
    wakeFromIdle();
  }
  if (state.active !== before.active) schedule();
}

function destroy() {
  destroyed = true;
  cancelLoop();
  if (blurTimer) { clearTimeout(blurTimer); blurTimer = 0; }
  offHost?.(); offRipple?.(); ripple.clear();
  removeEventListener('resize', resize);
  document.removeEventListener('visibilitychange', schedule);
  reducedMotion.removeEventListener('change', schedule);
  canvas.style.backgroundImage = '';
  canvas.style.opacity = '';
}

addEventListener('resize', resize);
document.addEventListener('visibilitychange', schedule);
reducedMotion.addEventListener('change', schedule);
resize();
const offHost = window.oceanHost?.onState(setState);
const offRipple = window.oceanHost?.onRipple(({ x, y, owner }) => {
  if (!state.active || !state.ripple || !state.rippleStrength || owner !== state.owner || document.hidden || reducedMotion.matches) return;
  wakeFromIdle();
  ripple.press(x, y, performance.now());
  if (!raf && !wakeTimer) raf = requestAnimationFrame(frame);
});
window.__ocean = { snapshot, setState, destroy };
window.oceanHost?.report({ ready: true, ...snapshot() });
schedule();
