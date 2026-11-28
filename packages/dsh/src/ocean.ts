/**
 * 2026-11-27: adapted from the Codex-Ascii-Shark reference (src/ocean.ts and
 * vendor/ascii-sharks) for the DeepSeek Harness full-window overlay. The sim,
 * drawing cells and the light/dark WebGL composite are unchanged; host state
 * and sizing now come from the plugin.
 */
import { AsciiRenderer } from './vendor/ascii-sharks/src/renderer';
import { World, type SharkSpec } from './vendor/ascii-sharks/src/world';
import { DEFAULT_SETTINGS, GRAIN_MAX, GRAIN_MIN, SHARK_TONES, type SharkEntry } from './settings';

export type Theme = 'light' | 'dark';
export type Cell = { width: number; height: number };

export const OCEAN_FONT = '"Cascadia Mono", "Consolas", monospace';
export const DRAWING_CELL: Readonly<Cell> = Object.freeze({ width: 11, height: 16 });
export const OCEAN_SPEED = 1;

/** One editable shark → one simulation spec. */
function toSpec(entry: SharkEntry): SharkSpec {
  return {
    kind: entry.kind,
    size: entry.size,
    tone: Math.max(0, SHARK_TONES.indexOf(entry.tone)),
  };
}

function rosterKey(entries: readonly SharkEntry[]) {
  return entries.map((entry) => `${entry.id}:${entry.kind}:${entry.size}:${entry.tone}`).join('|');
}

/** #rrggbb → a unit tint that keeps the ink bright: the peak channel stays at 1. */
function parseInk(hex: string | null): [number, number, number] {
  const match = hex ? /^#([0-9a-f]{6})$/i.exec(hex) : null;
  if (!match) return [1, 1, 1];
  const value = Number.parseInt(match[1], 16);
  const rgb = [(value >> 16) & 255, (value >> 8) & 255, value & 255];
  const peak = Math.max(1, ...rgb);
  return rgb.map((channel) => Math.min(1, Math.max(0.4, channel / peak))) as [number, number, number];
}

const VERTEX = 'attribute vec2 p; varying vec2 uv; void main(){uv=vec2((p.x+1.)*.5,(1.-p.y)*.5);gl_Position=vec4(p,0.,1.);}';
const FRAGMENT = `
  precision mediump float;
  uniform sampler2D image;
  uniform float strength;
  uniform float dark;
  uniform vec3 tint;
  varying vec2 uv;
  void main() {
    vec3 ink = texture2D(image, uv).rgb;
    float coverage = max(ink.r, max(ink.g, ink.b));
    float a = coverage * strength;
    // Preserve the water palette's hue on light surfaces, even though the
    // marks need to darken, rather than lighten, the background there.
    float darkestChannel = min(ink.r, min(ink.g, ink.b));
    vec3 lightInk = mix(vec3(coverage) - ink, ink - vec3(darkestChannel), .86);
    vec3 color = mix(lightInk, ink, dark) * strength * tint;
    gl_FragColor = vec4(color, a);
  }
`;

type GLResources = {
  program: WebGLProgram;
  buffer: WebGLBuffer;
  texture: WebGLTexture;
  strength: WebGLUniformLocation | null;
  dark: WebGLUniformLocation | null;
  tint: WebGLUniformLocation | null;
};

export class OceanLayer {
  readonly world: World;
  readonly renderer: AsciiRenderer;
  readonly source: HTMLCanvasElement;
  simulationCell: Cell = { width: 0, height: 0 };
  rendered = 0;
  lost = false;

  private gl: WebGLRenderingContext | null;
  private resources: GLResources | null = null;
  private theme: Theme = 'light';
  private strength = 0.24;
  private tint: [number, number, number] = [1, 1, 1];
  private grain = 1;
  private textureReady = false;
  private rosterKey = rosterKey(DEFAULT_SETTINGS.sharks);
  private disposed = false;

  constructor(readonly canvas: HTMLCanvasElement) {
    this.source = document.createElement('canvas');
    this.renderer = new AsciiRenderer(this.source, { ...DRAWING_CELL });
    this.renderer.setFontFamily(OCEAN_FONT);
    this.world = new World(DEFAULT_SETTINGS.sharks.map(toSpec));

    this.gl = canvas.getContext('webgl', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'low-power',
    });
    if (!this.gl) throw new Error('透明渲染需要 WebGL。');
    canvas.addEventListener('webglcontextlost', this.onContextLost);
    canvas.addEventListener('webglcontextrestored', this.onContextRestored);
    this.install();
  }

  private onContextLost = (event: Event) => {
    event.preventDefault();
    this.lost = true;
    this.resources = null;
  };

  private onContextRestored = () => {
    this.lost = false;
    this.install();
    this.paint(1 / 60);
  };

  private shader(kind: number, text: string) {
    const gl = this.gl!;
    const result = gl.createShader(kind)!;
    gl.shaderSource(result, text);
    gl.compileShader(result);
    if (!gl.getShaderParameter(result, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(result) || '着色器编译失败');
    }
    return result;
  }

  private install() {
    const gl = this.gl!;
    const program = gl.createProgram()!;
    gl.attachShader(program, this.shader(gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, this.shader(gl.FRAGMENT_SHADER, FRAGMENT));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('透明渲染程序链接失败');
    gl.useProgram(program);

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW,
    );
    const position = gl.getAttribLocation(program, 'p');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    this.resources = {
      program,
      buffer,
      texture,
      strength: gl.getUniformLocation(program, 'strength'),
      dark: gl.getUniformLocation(program, 'dark'),
      tint: gl.getUniformLocation(program, 'tint'),
    };
  }

  setTheme(theme: Theme) {
    if (this.theme === theme) return;
    this.theme = theme;
    this.paint(1 / 60);
  }

  setStrength(strength: number) {
    const next = Math.min(1, Math.max(0, strength));
    if (this.strength === next) return;
    this.strength = next;
    this.paint(1 / 60);
  }

  /** null keeps the theme's own ink; a hex value tints the whole composite. */
  setInkColor(hex: string | null) {
    const next = parseInk(hex);
    if (next.every((channel, index) => Math.abs(channel - this.tint[index]) < 1e-3)) return;
    this.tint = next;
    this.paint(1 / 60);
  }

  /** The roster is the whole list, so add/remove/re-tone all land here. */
  setSharks(entries: readonly SharkEntry[]) {
    const key = rosterKey(entries);
    if (key === this.rosterKey) return;
    this.rosterKey = key;
    this.world.setSharks(entries.map(toSpec));
    this.paint(1 / 60);
  }

  /** Drawing-cell scale: below 1 the glyphs get finer, above 1 coarser. */
  setGrain(scale: number) {
    const next = Math.min(GRAIN_MAX, Math.max(GRAIN_MIN, scale));
    if (Math.abs(next - this.grain) < 1e-3) return;
    this.grain = next;
    this.renderer.setCellSize({
      width: Math.max(6, Math.round(DRAWING_CELL.width * next)),
      height: Math.max(9, Math.round(DRAWING_CELL.height * next)),
    });
    if (this.world.width > 0) this.resize(this.world.width, this.world.height);
  }

  setFishDensity(density: number) {
    this.world.setFishDensity(density);
  }

  resize(width: number, height: number) {
    if (width < 1 || height < 1) return;
    const oldWidth = this.world.width;
    const oldHeight = this.world.height;
    // Cap backing resolution independently of the fixed logical drawing cells.
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    this.textureReady = false;
    this.renderer.resize(width, height, dpr);
    if (oldWidth && oldHeight) {
      const scale =
        Math.min(430, Math.max(170, Math.min(width, height) * 0.44)) /
        Math.min(430, Math.max(170, Math.min(oldWidth, oldHeight) * 0.44));
      for (const shark of this.world.sharks) {
        const hx = shark.nodes[0];
        const hy = shark.nodes[1];
        for (let i = 0; i < shark.nodes.length; i += 2) {
          shark.nodes[i] = (hx * width) / oldWidth + (shark.nodes[i] - hx) * scale;
          shark.nodes[i + 1] = (hy * height) / oldHeight + (shark.nodes[i + 1] - hy) * scale;
        }
        shark.length *= scale;
        shark.orbitRadius *= Math.min(width, height) / Math.min(oldWidth, oldHeight);
      }
      for (const fish of this.world.fish) {
        fish.x *= width / oldWidth;
        fish.y *= height / oldHeight;
      }
    }
    // Preserve the legacy simulation spacing/perception; drawing cells must not
    // change the fish simulation or shark lengths when their density is refined.
    const simulationCellWidth = Math.min(13, Math.max(8, Math.round(width / 124)));
    this.simulationCell = { width: simulationCellWidth, height: Math.round(simulationCellWidth * 1.45) };
    this.world.resize(width, height, this.simulationCell.width, this.simulationCell.height);
    if (this.gl) {
      this.canvas.width = Math.round(width * dpr);
      this.canvas.height = Math.round(height * dpr);
      this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    }
    this.paint(1 / 60);
  }

  paint(dt: number) {
    if (this.disposed || this.lost || !this.gl || !this.resources) return;
    this.renderer.render(this.world, dt);
    const gl = this.gl;
    // Reallocate only when the backing size changed; otherwise upload in place,
    // which skips the driver-side reallocation every frame.
    if (this.textureReady) {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.source);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.source);
      this.textureReady = true;
    }
    gl.uniform1f(this.resources.strength, this.strength);
    gl.uniform1f(this.resources.dark, this.theme === 'dark' ? 1 : 0);
    gl.uniform3f(this.resources.tint, this.tint[0], this.tint[1], this.tint[2]);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    this.rendered++;
  }

  step(dt: number) {
    this.world.step(dt);
  }

  snapshot() {
    const maxLength = Math.max(1, ...this.world.sharks.map((shark) => shark.length));
    const gl = this.gl;
    return {
      time: this.world.time,
      rendered: this.rendered,
      width: this.world.width,
      height: this.world.height,
      theme: this.theme,
      strength: this.strength,
      roster: this.rosterKey,
      grain: this.grain,
      inkTint: [...this.tint],
      uniformStrength: gl && this.resources ? Number(gl.getUniform(this.resources.program, this.resources.strength)) : null,
      uniformDark: gl && this.resources ? Number(gl.getUniform(this.resources.program, this.resources.dark)) : null,
      drawingCell: {
        width: this.renderer.cellWidth,
        height: this.renderer.cellHeight,
        unit: 'logical-px',
      },
      drawingFont: this.source.getContext('2d')?.font ?? null,
      simulationCell: { ...this.simulationCell },
      canvasSize: { width: this.canvas.width, height: this.canvas.height },
      sharks: this.world.sharks.map((shark) => ({
        id: shark.id,
        kind: shark.kind,
        relativeSize: Number((shark.length / maxLength).toFixed(6)),
        length: shark.length,
        x: shark.nodes[0],
        y: shark.nodes[1],
        heading: shark.heading,
        speed: shark.speed,
        tone: shark.tone,
        orbitRadius: shark.orbitRadius,
      })),
      fish: this.world.fish.filter((fish) => fish.alive).length,
      lost: this.lost,
    };
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onContextRestored);
    const gl = this.gl;
    const resources = this.resources;
    if (gl && resources) {
      gl.deleteBuffer(resources.buffer);
      gl.deleteTexture(resources.texture);
      gl.deleteProgram(resources.program);
    }
    this.resources = null;
    this.gl = null;
  }
}
