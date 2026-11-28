import { World, type SharkSpec } from '../vendor/ascii-sharks/src/world';
import { AsciiRenderer } from '../vendor/ascii-sharks/src/renderer';
import { RippleCanvas } from './ripple';

type Press = { x: number; y: number; owner: string };
type State = { active: boolean; theme: 'light' | 'dark'; strength: number; speed: number; ripple: boolean; rippleStrength: number; owner?: string; pointer?: { x: number; y: number; active: boolean } };
declare global {
  interface Window { oceanHost?: { onState(cb: (state: State) => void): () => void; onRipple(cb: (press: Press) => void): () => void; report(data: unknown): void }; __ocean?: { snapshot(): unknown; setState(state: Partial<State>): void; destroy(): void } }
}

const roster: SharkSpec[] = [
  { kind: 'hammerhead', size: 1 },
  { kind: 'classic', size: .86 },
  { kind: 'classic', size: .77 },
  { kind: 'nurse', size: .84 },
  { kind: 'mako', size: .70 },
];
const canvas = document.querySelector<HTMLCanvasElement>('#ocean')!;
const source = document.createElement('canvas');
const renderer = new AsciiRenderer(source, { width: 11, height: 16 });
const font = '"Cascadia Mono", "Consolas", monospace';
renderer.setFontFamily(font);
const ripple = new RippleCanvas(document.querySelector<HTMLCanvasElement>('#ripple')!);
const world = new World(roster);
let simulationCell = { width: 0, height: 0 };
const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
if (!gl) throw new Error('透明渲染需要 WebGL。');

function shader(kind: number, text: string) {
  const result = gl!.createShader(kind)!;
  gl!.shaderSource(result, text);
  gl!.compileShader(result);
  if (!gl!.getShaderParameter(result, gl!.COMPILE_STATUS)) throw new Error(gl!.getShaderInfoLog(result) || '着色器编译失败');
  return result;
}
const program = gl.createProgram()!;
gl.attachShader(program, shader(gl.VERTEX_SHADER, 'attribute vec2 p; varying vec2 uv; void main(){uv=vec2((p.x+1.)*.5,(1.-p.y)*.5);gl_Position=vec4(p,0.,1.);}'));
gl.attachShader(program, shader(gl.FRAGMENT_SHADER, `
  precision mediump float;
  uniform sampler2D image;
  uniform float strength;
  uniform float dark;
  varying vec2 uv;
  void main() {
    vec3 ink = texture2D(image, uv).rgb;
    float coverage = max(ink.r, max(ink.g, ink.b));
    float a = coverage * strength;
    // Preserve the water palette's hue on light surfaces, even though the
    // marks need to darken, rather than lighten, the background there.
    float darkestChannel = min(ink.r, min(ink.g, ink.b));
    vec3 lightInk = mix(vec3(coverage) - ink, ink - vec3(darkestChannel), .86);
    vec3 color = mix(lightInk, ink, dark) * strength;
    gl_FragColor = vec4(color, a);
  }
`));
gl.linkProgram(program);
if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('透明渲染程序链接失败');
gl.useProgram(program);
const vertices = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, -1,1, 1,-1, 1,1]), gl.STATIC_DRAW);
const position = gl.getAttribLocation(program, 'p');
gl.enableVertexAttribArray(position);
gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
const texture = gl.createTexture();
gl.bindTexture(gl.TEXTURE_2D, texture);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
const strengthUniform = gl.getUniformLocation(program, 'strength');
const darkUniform = gl.getUniformLocation(program, 'dark');
let state: State = { active: !window.oceanHost, theme: 'light', strength: .24, speed: 1, ripple: true, rippleStrength: .60 };
let raf = 0, last = 0, lastPaint = 0, accumulator = 0, frames = 0, reportAt = performance.now(), rendered = 0;
let destroyed = false;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

function resize() {
  const width = innerWidth, height = innerHeight;
  if (width < 1 || height < 1) return;
  const oldWidth = world.width, oldHeight = world.height;
  // Cap backing resolution independently of the fixed logical drawing cells.
  const dpr = Math.min(devicePixelRatio || 1, 1.5);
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
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  ripple.resize(width, height, Math.min(devicePixelRatio || 1, 2));
  gl!.viewport(0, 0, canvas.width, canvas.height);
  paint(1 / 60);
}
function paint(dt: number) {
  renderer.render(world, dt);
  gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA, gl!.RGBA, gl!.UNSIGNED_BYTE, source);
  gl!.uniform1f(strengthUniform, state.strength);
  gl!.uniform1f(darkUniform, state.theme === 'dark' ? 1 : 0);
  gl!.drawArrays(gl!.TRIANGLES, 0, 6);
  rendered++;
}
function snapshot() {
  const maxLength = Math.max(1, ...world.sharks.map(s => s.length));
  return { time: world.time, rendered, width: world.width, height: world.height, active: state.active,
    theme: state.theme, strength: state.strength, reducedMotion: reducedMotion.matches,
    drawingCell: { width: renderer.cellWidth, height: renderer.cellHeight, unit: 'logical-px' },
    simulationCell: { ...simulationCell },
    canvasSize: { width: canvas.width, height: canvas.height },
    ripple: { enabled: state.ripple, strength: state.rippleStrength, active: ripple.active, drawnFrames: ripple.frames,
      engine: 'obsidian-prism@1.0.7', mode: ripple.mode, speed: ripple.speed, drawingCell: ripple.drawingCell },
    sharks: world.sharks.map(s => ({ id: s.id, kind: s.kind, relativeSize: Number((s.length / maxLength).toFixed(6)), length: s.length, x: s.nodes[0], y: s.nodes[1], heading: s.heading, speed: s.speed })),
    fish: world.fish.filter(f => f.alive).length };
}
function frame(now: number) {
  raf = 0;
  if (!state.active || destroyed || document.hidden || reducedMotion.matches) return;
  // High-refresh displays need no extra canvas uploads between simulation frames.
  if (now - lastPaint < 1000 / 60 - .4) { raf = requestAnimationFrame(frame); return; }
  lastPaint = now;
  const dt = Math.min(.067, (now - last) / 1000);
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
  raf = requestAnimationFrame(frame);
}
function schedule() {
  cancelAnimationFrame(raf); raf = 0;
  ripple.clear();
  if (!state.active || destroyed || document.hidden) return;
  if (reducedMotion.matches) { paint(1 / 60); return; }
  last = performance.now(); accumulator = 0; reportAt = last; frames = 0;
  raf = requestAnimationFrame(frame);
}
function setState(next: Partial<State>) {
  const before = state;
  state = { ...state, ...next };
  if (next.pointer) Object.assign(world.pointer, next.pointer);
  if (!state.ripple || state.rippleStrength === 0 || before.owner !== state.owner) ripple.clear();
  if (state.theme !== before.theme || state.strength !== before.strength) paint(1 / 60);
  if (state.active !== before.active) schedule();
}
function destroy() {
  destroyed = true; cancelAnimationFrame(raf); offHost?.(); offRipple?.(); ripple.clear();
  removeEventListener('resize', resize); document.removeEventListener('visibilitychange', schedule);
  reducedMotion.removeEventListener('change', schedule);
  gl!.deleteBuffer(vertices); gl!.deleteTexture(texture); gl!.deleteProgram(program);
}
addEventListener('resize', resize);
document.addEventListener('visibilitychange', schedule);
reducedMotion.addEventListener('change', schedule);
canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); cancelAnimationFrame(raf); window.oceanHost?.report({ error: 'WebGL context lost' }); });
canvas.addEventListener('webglcontextrestored', () => location.reload());
resize();
const offHost = window.oceanHost?.onState(setState);
const offRipple = window.oceanHost?.onRipple(({ x, y, owner }) => {
  if (!state.active || !state.ripple || !state.rippleStrength || owner !== state.owner || document.hidden || reducedMotion.matches) return;
  ripple.press(x, y, performance.now());
});
window.__ocean = { snapshot, setState, destroy };
window.oceanHost?.report({ ready: true, ...snapshot() });
schedule();
