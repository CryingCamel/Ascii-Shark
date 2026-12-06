/**
 * Artificial-life sim: bait fish schools (Reynolds/Couzin boids) and hunting sharks.
 * 2026-12-06: performance & memory overhaul — precomputed per-shark step kinematics +
 * AABB early-reject, spatial-hash feeding & prey search, Math.sqrt hot loops, dead-fish
 * array compaction on density drop, and O(1) zero-allocation respawn fast-path.
 */
import { angleDiff, clamp, current, rand, randInt, TAU } from "./math";
import { pickSpecies, SPECIES } from "./species";

export const SHARK_NODES = 20;

export type SharkKind =
  | "classic"
  | "hammerhead"
  | "zebra"
  | "tiger"
  | "greathammer"
  | "mako"
  | "thresher"
  | "nurse";

export type SharkSpec = { kind: SharkKind; size: number; tone?: number };

const DEFAULT_SHARKS: SharkSpec[] = [
  { kind: "classic", size: 1 },
  { kind: "classic", size: 0.7 },
  { kind: "classic", size: 0.84 },
  { kind: "classic", size: 0.77 },
];

export interface Fish {
  x: number;
  y: number;
  vx: number;
  vy: number;
  species: number;
  alarm: number;
  alive: boolean;
  respawnAt: number;
  phase: number;
  turn: number;
  depth: number;
  millDir: 1 | -1;
}

export interface Shark {
  id: number;
  kind: SharkKind;
  length: number;
  nodes: Float32Array;
  heading: number;
  speed: number;
  phase: number;
  turn: number;
  hunger: number;
  wander: number;
  orbitDir: 1 | -1;
  orbitRadius: number;
  target: Fish | null;
  retargetAt: number;
  depth: number;
  tone: number;
}

export interface WorldEvent {
  kind: "eat" | "splash";
  x: number;
  y: number;
}

const FISH_SEPARATION_K = 420;
const FISH_ALIGN_K = 1.4;
const FISH_COHESION_K = 1;
const FISH_FLEE_K = 1100;
const BLIND_COS = -0.6;

export class World {
  width = 0;
  height = 0;
  time = 0;
  fish: Fish[] = [];
  sharks: Shark[] = [];
  events: WorldEvent[] = [];
  pointer = { x: 0, y: 0, active: false };

  private perception = 60;
  private sepX: number[] = [];
  private sepY: number[] = [];
  private foreignSep = 40;
  private bucketCols = 0;
  private bucketRows = 0;
  private bucketHead = new Int32Array(0);
  private bucketCount = new Uint16Array(0);
  private bucketNext = new Int32Array(0);
  private lastSpawn = 0;
  private tmp = { x: 0, y: 0 };
  private sharkScale = 1;
  private density = 1;
  private deadCount = 0;

  // Scratch per-shark step kinematics (zero per-step allocations, up to 16 sharks)
  private shCos = new Float32Array(16);
  private shSin = new Float32Array(16);
  private shFearR = new Float32Array(16);
  private shFearR2 = new Float32Array(16);
  private shMinX = new Float32Array(16);
  private shMaxX = new Float32Array(16);
  private shMinY = new Float32Array(16);
  private shMaxY = new Float32Array(16);
  private dueBuf: Fish[] = [];

  constructor(
    private sharkSpecs: SharkSpec[] = DEFAULT_SHARKS,
    private fishCount?: number,
  ) {}

  resize(width: number, height: number, cellW: number, cellH: number) {
    const first = this.width === 0;
    this.width = width;
    this.height = height;
    this.sepX = SPECIES.map((sp) => sp.spacing[0] * cellW);
    this.sepY = SPECIES.map((sp) => sp.spacing[1] * cellH);
    this.perception = Math.max(cellH * 3, cellW * 5.5);
    this.foreignSep = cellW * 3;

    if (first || (this.fish.length === 0 && this.targetFish() > 0)) {
      this.seed();
      return;
    }
    for (let i = 0; i < this.fish.length; i++) {
      const f = this.fish[i];
      f.x = clamp(f.x, 0, width);
      f.y = clamp(f.y, 0, height);
    }
  }

  seed() {
    this.seedSharks();
    this.fish = [];
    this.deadCount = 0;
    this.spawnSchools(this.targetFish());
    this.bucketNext = new Int32Array(this.fish.length);
  }

  setSharks(specs: SharkSpec[]) {
    this.sharkSpecs = specs.map((spec) => ({ kind: spec.kind, size: spec.size, tone: spec.tone ?? 0 }));
    if (this.width > 0 && this.height > 0) this.seedSharks();
  }

  setSharkScale(scale: number) {
    const next = clamp(scale, 0.4, 2);
    if (Math.abs(next - this.sharkScale) < 1e-3) return;
    const ratio = next / this.sharkScale;
    this.sharkScale = next;
    for (let s = 0; s < this.sharks.length; s++) {
      const shark = this.sharks[s];
      const nodes = shark.nodes;
      const hx = nodes[0];
      const hy = nodes[1];
      for (let i = 0; i < nodes.length; i += 2) {
        nodes[i] = hx + (nodes[i] - hx) * ratio;
        nodes[i + 1] = hy + (nodes[i + 1] - hy) * ratio;
      }
      shark.length *= ratio;
      shark.orbitRadius *= ratio;
    }
  }

  setFishDensity(density: number) {
    const next = clamp(density, 0, 2);
    if (Math.abs(next - this.density) < 1e-3) return;
    this.density = next;
    if (this.width > 0 && this.height > 0) this.applyFishTarget();
  }

  private targetFish() {
    const base = this.fishCount ?? clamp(Math.round((this.width * this.height) / 4400), 85, 340);
    return clamp(Math.round(base * this.density), 0, 680);
  }

  /**
   * Adjust live population and compact away permanently parked fish so lowering
   * density to 0% genuinely drops fish CPU & memory usage to zero.
   */
  private applyFishTarget() {
    const target = this.targetFish();
    const fish = this.fish;
    let aliveCount = 0;
    for (let i = 0; i < fish.length; i++) if (fish[i].alive) aliveCount++;

    if (aliveCount > target) {
      let drop = aliveCount - target;
      let write = 0;
      let dead = 0;
      for (let i = 0; i < fish.length; i++) {
        const f = fish[i];
        if (f.alive) {
          if (drop > 0) {
            f.alive = false;
            drop--;
            continue; // drop directly instead of keeping zombie objects forever
          }
          fish[write++] = f;
        } else if (f.respawnAt !== Number.POSITIVE_INFINITY) {
          if (target > 0) {
            fish[write++] = f;
            dead++;
          }
        }
      }
      fish.length = write;
      this.deadCount = dead;
      for (let s = 0; s < this.sharks.length; s++) {
        const t = this.sharks[s].target;
        if (t && !t.alive) this.sharks[s].target = null;
      }
      return;
    }

    const need = target - aliveCount;
    if (need > 0) this.spawnSchools(need, true);
  }

  private seedSharks() {
    const { width: W, height: H } = this;
    const minSide = Math.min(W, H);
    const baseLength = clamp(minSide * 0.44, 170, 430) * this.sharkScale;
    const sharkCount = this.sharkSpecs.length;

    this.sharks = [];
    for (let i = 0; i < sharkCount; i++) {
      const { kind, size, tone } = this.sharkSpecs[i];
      const length = baseLength * size;
      const orbitRadius = minSide * rand(0.28, 0.4);
      const a = (i / sharkCount) * TAU + rand(-0.4, 0.4);
      const orbitDir: 1 | -1 = i % 2 === 0 ? 1 : -1;
      const x = W / 2 + Math.cos(a) * orbitRadius * (W / minSide) * 0.9;
      const y = H / 2 + Math.sin(a) * orbitRadius;
      const heading = a + (orbitDir * Math.PI) / 2;
      const nodes = new Float32Array(SHARK_NODES * 2);
      const seg = length / (SHARK_NODES - 1);
      const cosH = Math.cos(heading);
      const sinH = Math.sin(heading);
      for (let n = 0; n < SHARK_NODES; n++) {
        nodes[n * 2] = x - cosH * seg * n;
        nodes[n * 2 + 1] = y - sinH * seg * n;
      }
      this.sharks.push({
        id: i + 1,
        kind,
        length,
        nodes,
        heading,
        speed: 30,
        phase: rand(0, TAU),
        turn: 0,
        hunger: rand(0.25, 0.75),
        wander: 0,
        orbitDir,
        orbitRadius,
        target: null,
        retargetAt: 0,
        depth: size,
        tone: tone ?? 0,
      });
    }
    this.sharks.sort((a, b) => a.length - b.length);
  }

  private spawnSchools(total: number, fromEdge = false) {
    const { width: W, height: H } = this;
    let added = 0;
    while (added < total) {
      const species = pickSpecies();
      const sp = SPECIES[species];
      const size = Math.min(randInt(sp.schoolSize[0], sp.schoolSize[1]), total - added);
      const millDir: 1 | -1 = Math.random() < 0.5 ? 1 : -1;
      let cx: number;
      let cy: number;
      let dir: number;
      if (fromEdge) {
        const side = randInt(0, 3);
        const along = rand(0.15, 0.85);
        cx = side === 0 ? -20 : side === 1 ? W + 20 : along * W;
        cy = side === 2 ? -20 : side === 3 ? H + 20 : along * H;
        dir = Math.atan2(H / 2 - cy, W / 2 - cx) + rand(-0.5, 0.5);
      } else {
        cx = rand(W * 0.06, W * 0.94);
        cy = rand(H * 0.08, H * 0.92);
        dir = (Math.random() < 0.5 ? 0 : Math.PI) + rand(-0.5, 0.5);
      }
      const spread = Math.sqrt(size);
      const sx = this.sepX[species] * spread;
      const sy = this.sepY[species] * spread * 0.6;
      const vx0 = Math.cos(dir) * sp.cruise;
      const vy0 = Math.sin(dir) * sp.cruise;
      for (let k = 0; k < size; k++) {
        this.fish.push({
          x: cx + rand(-1, 1) * sx,
          y: cy + rand(-1, 1) * sy,
          vx: vx0,
          vy: vy0,
          species,
          alarm: 0,
          alive: true,
          respawnAt: 0,
          phase: rand(0, TAU),
          turn: 0,
          depth: rand(0.55, 1),
          millDir,
        });
      }
      added += size;
    }
  }

  splash(x: number, y: number) {
    this.events.push({ kind: "splash", x, y });
    const r = 240;
    const r2 = r * r;
    const fish = this.fish;
    for (let i = 0; i < fish.length; i++) {
      const f = fish[i];
      if (!f.alive) continue;
      const dx = f.x - x;
      const dy = f.y - y;
      const d2 = dx * dx + dy * dy;
      if (d2 > r2 || d2 < 1e-6) continue;
      const d = Math.sqrt(d2);
      const k = ((1 - d / r) * 260) / d;
      f.vx += dx * k;
      f.vy += dy * k;
      f.alarm = 1;
    }
  }

  step(dt: number) {
    this.time += dt;
    if (this.fish.length > 0) {
      this.rebuildHash();
      this.stepFish(dt);
    }
    this.stepSharks(dt);
    if (this.deadCount > 0) this.respawn();
  }

  private rebuildHash() {
    const size = this.perception;
    const invSize = 1 / size;
    const cols = Math.ceil(this.width * invSize) + 4;
    const rows = Math.ceil(this.height * invSize) + 4;
    this.bucketCols = cols;
    this.bucketRows = rows;
    const n = cols * rows;
    if (this.bucketHead.length !== n) {
      this.bucketHead = new Int32Array(n);
      this.bucketCount = new Uint16Array(n);
    }
    const head = this.bucketHead;
    const count = this.bucketCount;
    head.fill(-1);
    count.fill(0);

    const fish = this.fish;
    const fLen = fish.length;
    if (this.bucketNext.length < fLen) {
      this.bucketNext = new Int32Array(Math.max(fLen, 64));
    }
    const next = this.bucketNext;
    const maxC = cols - 1;
    const maxR = rows - 1;
    for (let i = 0; i < fLen; i++) {
      const f = fish[i];
      if (!f.alive) continue;
      let c = Math.floor(f.x * invSize) + 2;
      let r = Math.floor(f.y * invSize) + 2;
      if (c < 0) c = 0;
      else if (c > maxC) c = maxC;
      if (r < 0) r = 0;
      else if (r > maxR) r = maxR;
      const b = r * cols + c;
      next[i] = head[b];
      head[b] = i;
      count[b]++;
    }
  }

  private stepFish(dt: number) {
    const { fish, sharks, pointer, width: W, height: H, time } = this;
    const R = this.perception;
    const R2 = R * R;
    const invSize = 1 / R;
    const foreignSep = this.foreignSep;
    const invForeignSep = 1 / foreignSep;
    const cols = this.bucketCols;
    const rows = this.bucketRows;
    const maxC = cols - 1;
    const maxR = rows - 1;
    const head = this.bucketHead;
    const next = this.bucketNext;
    const cur = this.tmp;
    const calmDecay = Math.exp(-dt * 0.7);
    const contagion = Math.min(1, dt * 6);
    const turnBlend = Math.min(1, dt * 8);
    const invDt = 1 / dt;

    // Precompute shark predator kinematics & bounding boxes once per step
    const sCount = sharks.length;
    if (this.shCos.length < sCount) {
      this.shCos = new Float32Array(sCount);
      this.shSin = new Float32Array(sCount);
      this.shFearR = new Float32Array(sCount);
      this.shFearR2 = new Float32Array(sCount);
      this.shMinX = new Float32Array(sCount);
      this.shMaxX = new Float32Array(sCount);
      this.shMinY = new Float32Array(sCount);
      this.shMaxY = new Float32Array(sCount);
    }
    const { shCos, shSin, shFearR, shFearR2, shMinX, shMaxX, shMinY, shMaxY } = this;
    for (let sIdx = 0; sIdx < sCount; sIdx++) {
      const sh = sharks[sIdx];
      const fearR = sh.length * 0.6 + 60;
      shCos[sIdx] = Math.cos(sh.heading);
      shSin[sIdx] = Math.sin(sh.heading);
      shFearR[sIdx] = fearR;
      shFearR2[sIdx] = fearR * fearR;
      const nd = sh.nodes;
      let mnX = nd[0], mxX = nd[0], mnY = nd[1], mxY = nd[1];
      for (let k = 3; k <= 12; k += 3) {
        const nx = nd[k * 2];
        const ny = nd[k * 2 + 1];
        if (nx < mnX) mnX = nx;
        else if (nx > mxX) mxX = nx;
        if (ny < mnY) mnY = ny;
        else if (ny > mxY) mxY = ny;
      }
      shMinX[sIdx] = mnX - fearR;
      shMaxX[sIdx] = mxX + fearR;
      shMinY[sIdx] = mnY - fearR;
      shMaxY[sIdx] = mxY + fearR;
    }

    const ptrActive = pointer.active;
    const ptrX = pointer.x;
    const ptrY = pointer.y;
    const fLen = fish.length;

    for (let i = 0; i < fLen; i++) {
      const f = fish[i];
      if (!f.alive) continue;
      const fx = f.x;
      const fy = f.y;
      const fvx = f.vx;
      const fvy = f.vy;
      const fSpecies = f.species;
      const sp = SPECIES[fSpecies];
      const spread = 1 + 1.8 * f.alarm;
      const invSepX = 1 / (this.sepX[fSpecies] * spread);
      const invSepY = 1 / (this.sepY[fSpecies] * spread);

      const speed = Math.sqrt(fvx * fvx + fvy * fvy) || 1;
      const invSpeed = 1 / speed;
      const hx = fvx * invSpeed;
      const hy = fvy * invSpeed;

      let ax = 0;
      let ay = 0;
      let sx = 0;
      let sy = 0;
      let avx = 0;
      let avy = 0;
      let cx = 0;
      let cy = 0;
      let n = 0;
      let neighbourAlarm = 0;

      let bc = Math.floor(fx * invSize) + 2;
      let br = Math.floor(fy * invSize) + 2;
      if (bc < 0) bc = 0;
      else if (bc > maxC) bc = maxC;
      if (br < 0) br = 0;
      else if (br > maxR) br = maxR;

      const rLo = br > 0 ? br - 1 : 0;
      const rHi = br < maxR ? br + 1 : maxR;
      const cLo = bc > 0 ? bc - 1 : 0;
      const cHi = bc < maxC ? bc + 1 : maxC;

      for (let r = rLo; r <= rHi; r++) {
        const rowOff = r * cols;
        for (let c = cLo; c <= cHi; c++) {
          let j = head[rowOff + c];
          while (j !== -1) {
            if (j !== i) {
              const o = fish[j];
              const dx = o.x - fx;
              const dy = o.y - fy;
              const d2 = dx * dx + dy * dy;
              if (d2 < R2 && d2 > 1e-6) {
                const d = Math.sqrt(d2);
                if (dx * hx + dy * hy > BLIND_COS * d) {
                  const qx = dx * invSepX;
                  const qy = dy * invSepY;
                  const q2 = qx * qx + qy * qy;
                  if (q2 < 1) {
                    const q = Math.sqrt(q2) || 1e-3;
                    const k = (1 - q) / q;
                    sx -= qx * k;
                    sy -= qy * k;
                  }
                  if (o.species === fSpecies) {
                    avx += o.vx;
                    avy += o.vy;
                    cx += dx;
                    cy += dy;
                    n++;
                  } else if (d < foreignSep) {
                    const k = ((1 - d * invForeignSep) / d) * 0.6;
                    sx -= dx * k;
                    sy -= dy * k;
                  }
                  if (o.alarm > neighbourAlarm) neighbourAlarm = o.alarm;
                }
              }
            }
            j = next[j];
          }
        }
      }

      ax += sx * FISH_SEPARATION_K;
      ay += sy * FISH_SEPARATION_K;
      if (n > 0) {
        const invN = 1 / n;
        const alignK = FISH_ALIGN_K * sp.align;
        const cohesionK = FISH_COHESION_K * sp.cohesion * (1 - 0.8 * f.alarm);
        ax += (avx * invN - fvx) * alignK + cx * invN * cohesionK;
        ay += (avy * invN - fvy) * alignK + cy * invN * cohesionK;
        if (sp.mill > 0) {
          const cl = Math.sqrt(cx * cx + cy * cy) || 1;
          const mk = (f.millDir * sp.mill * (1 - f.alarm)) / cl;
          ax -= cy * mk;
          ay += cx * mk;
        }
      }

      // Predators with AABB early-reject
      let fear = 0;
      for (let sIdx = 0; sIdx < sCount; sIdx++) {
        if (fx < shMinX[sIdx] || fx > shMaxX[sIdx] || fy < shMinY[sIdx] || fy > shMaxY[sIdx]) continue;
        const sh = sharks[sIdx];
        const nd = sh.nodes;
        let best = shFearR2[sIdx];
        let bx = 0;
        let by = 0;
        let hit = false;
        for (let k = 0; k <= 12; k += 3) {
          const nx = nd[k * 2];
          const ny = nd[k * 2 + 1];
          const ddx = fx - nx;
          const ddy = fy - ny;
          const d2 = ddx * ddx + ddy * ddy;
          if (d2 < best) {
            best = d2;
            bx = nx;
            by = ny;
            hit = true;
          }
        }
        if (!hit || best < 1e-6) continue;
        const d = Math.sqrt(best);
        const w1 = 1 - d / shFearR[sIdx];
        const w = w1 * w1;
        const invD = 1 / d;
        const awayX = (fx - bx) * invD;
        const awayY = (fy - by) * invD;
        const shx = shCos[sIdx];
        const shy = shSin[sIdx];
        const side = shx * (fy - nd[1]) - shy * (fx - nd[0]) >= 0 ? 1 : -1;
        const fk = FISH_FLEE_K * w;
        ax += (awayX * 0.7 - shy * side * 0.9) * fk;
        ay += (awayY * 0.7 + shx * side * 0.9) * fk;
        if (w1 > fear) fear = w1;
      }

      if (ptrActive) {
        const dx = fx - ptrX;
        const dy = fy - ptrY;
        const d2 = dx * dx + dy * dy;
        if (d2 < 16900 && d2 > 1e-6) {
          const d = Math.sqrt(d2);
          const w1 = 1 - d / 130;
          const k = (FISH_FLEE_K * w1 * w1) / d;
          ax += dx * k;
          ay += dy * k;
          const pf = w1 * 0.8;
          if (pf > fear) fear = pf;
        }
      }

      let alarm = f.alarm * calmDecay;
      if (fear > alarm) alarm = fear;
      const relayed = neighbourAlarm * 0.86;
      if (relayed > alarm) alarm += (relayed - alarm) * contagion;
      f.alarm = alarm;

      const m = 36;
      if (fx < m) ax += (m - fx) * 7;
      else if (fx > W - m) ax -= (fx - (W - m)) * 7;
      if (fy < m) ay += (m - fy) * 7;
      else if (fy > H - m) ay -= (fy - (H - m)) * 7;

      current(fx, fy, time, cur);
      ax += cur.x * 0.5 + (Math.random() - 0.5) * sp.jitter;
      ay += cur.y * 0.5 + (Math.random() - 0.5) * sp.jitter;
      ay -= fvy * sp.verticalDrag * (1 - 0.7 * alarm);

      const preferred = sp.cruise * (1 + 1.3 * alarm);
      const speedPull = (preferred - speed) * 1.6;
      ax += speedPull * hx;
      ay += speedPull * hy;

      const before = Math.atan2(fvy, fvx);
      let nvx = fvx + ax * dt;
      let nvy = fvy + ay * dt;
      const maxSpeed = sp.maxSpeed * (1 + 1.8 * alarm);
      let s = Math.sqrt(nvx * nvx + nvy * nvy);
      if (s > maxSpeed) {
        const scale = maxSpeed / s;
        nvx *= scale;
        nvy *= scale;
        s = maxSpeed;
      } else if (s < sp.minSpeed && s > 1e-3) {
        const scale = sp.minSpeed / s;
        nvx *= scale;
        nvy *= scale;
        s = sp.minSpeed;
      }
      f.vx = nvx;
      f.vy = nvy;
      f.turn += (angleDiff(before, Math.atan2(nvy, nvx)) * invDt - f.turn) * turnBlend;
      f.phase += dt * (7 + s * 0.12);
      f.x = clamp(fx + nvx * dt, -60, W + 60);
      f.y = clamp(fy + nvy * dt, -60, H + 60);
    }
  }

  private stepSharks(dt: number) {
    const { sharks, width: W, height: H, time } = this;
    const minSide = Math.min(W, H);
    const cxW = W * 0.5;
    const cyW = H * 0.5;
    const sCount = sharks.length;
    const invSize = 1 / this.perception;
    const cols = this.bucketCols;
    const rows = this.bucketRows;
    const head = this.bucketHead;
    const next = this.bucketNext;
    const fish = this.fish;
    const hasFish = fish.length > 0 && cols > 0;

    for (let sIdx = 0; sIdx < sCount; sIdx++) {
      const sh = sharks[sIdx];
      const L = sh.length;
      const nodes = sh.nodes;
      const hx = nodes[0];
      const hy = nodes[1];

      sh.hunger = Math.min(1, sh.hunger + dt * 0.03);

      let dx = Math.cos(sh.heading);
      let dy = Math.sin(sh.heading);

      sh.wander = clamp(sh.wander + (Math.random() - 0.5) * dt * 3.2, -1.1, 1.1);
      dx += Math.cos(sh.heading + sh.wander) * 0.45;
      dy += Math.sin(sh.heading + sh.wander) * 0.45;

      if (sh.hunger > 0.3 && hasFish && time >= sh.retargetAt) {
        sh.target = this.findPrey(sh);
        sh.retargetAt = time + 0.45;
      }
      const t = sh.target;
      let hunting = false;
      let closing = 0;
      if (t && t.alive && sh.hunger > 0.3) {
        const tx = t.x + t.vx * 0.35 - hx;
        const ty = t.y + t.vy * 0.35 - hy;
        const d = Math.sqrt(tx * tx + ty * ty) || 1;
        const w = (1.4 + 2.6 * sh.hunger) / d;
        dx += tx * w;
        dy += ty * w;
        hunting = true;
        closing = clamp(1 - d / (L * 0.9), 0, 1);
      } else {
        const rx = (hx - cxW) / (W / minSide);
        const ry = hy - cyW;
        const r = Math.sqrt(rx * rx + ry * ry) || 1;
        const radius = sh.orbitRadius * (1 + 0.15 * Math.sin(time * 0.05 + sh.id));
        const radial = clamp((radius - r) / radius, -1, 1);
        const invR = 0.55 / r;
        dx += (-ry * sh.orbitDir + rx * radial * 0.9) * invR;
        dy += (rx * sh.orbitDir + ry * radial * 0.9) * invR;
      }

      for (let oIdx = 0; oIdx < sCount; oIdx++) {
        if (oIdx === sIdx) continue;
        const other = sharks[oIdx];
        const range = (L + other.length) * 0.45;
        const range2 = range * range;
        const oNodes = other.nodes;
        for (let k = 0; k < SHARK_NODES; k += 4) {
          const ox = hx - oNodes[k * 2];
          const oy = hy - oNodes[k * 2 + 1];
          const d2 = ox * ox + oy * oy;
          if (d2 < range2 && d2 > 1e-6) {
            const d = Math.sqrt(d2);
            const w = ((1 - d / range) * 3) / d;
            dx += ox * w;
            dy += oy * w;
          }
        }
      }

      const ex = (hx - cxW) / (W * 0.3);
      const ey = (hy - cyW) / (H * 0.16);
      const e2 = ex * ex + ey * ey;
      if (e2 < 1) {
        const e = Math.sqrt(e2) || 1e-3;
        const w = ((1 - e) * (hunting ? 1 : 2.5)) / e;
        dx += ex * w;
        dy += ey * w;
      }

      const over = Math.max(-hx, hx - W, -hy, hy - H);
      if (over > -L * 0.05) {
        const w = clamp((over + L * 0.05) / (L * 0.35), 0, 1) * 3.5;
        const toX = cxW - hx;
        const toY = cyW - hy;
        const d = Math.sqrt(toX * toX + toY * toY) || 1;
        dx += (toX / d) * w;
        dy += (toY / d) * w;
      }

      const desired = Math.atan2(dy, dx);
      const agility = Math.min(hunting ? 1.7 + closing : 0.8, sh.speed / (L * 0.22));
      const maxTurn = agility * dt;
      const turned = clamp(angleDiff(sh.heading, desired), -maxTurn, maxTurn);
      sh.heading += turned;
      sh.turn += (turned / dt - sh.turn) * Math.min(1, dt * 3);

      const cruise = 30 + L * 0.04;
      const targetSpeed = hunting ? cruise * (1.45 + closing * 1.5) : cruise;
      sh.speed += (targetSpeed - sh.speed) * Math.min(1, dt * 1.1);
      sh.phase += dt * (2 + sh.speed / 24);

      nodes[0] += Math.cos(sh.heading) * sh.speed * dt;
      nodes[1] += Math.sin(sh.heading) * sh.speed * dt;

      const seg = L / (SHARK_NODES - 1);
      const maxBend = 0.16;
      let prevAngle = sh.heading + Math.PI;
      for (let k = 1; k < SHARK_NODES; k++) {
        const px = nodes[(k - 1) * 2];
        const py = nodes[(k - 1) * 2 + 1];
        let angle = Math.atan2(nodes[k * 2 + 1] - py, nodes[k * 2] - px);
        angle = prevAngle + clamp(angleDiff(prevAngle, angle), -maxBend, maxBend);
        nodes[k * 2] = px + Math.cos(angle) * seg;
        nodes[k * 2 + 1] = py + Math.sin(angle) * seg;
        prevAngle = angle;
      }

      // Spatial-hash mouth feeding (checks only the 1–4 buckets near snout)
      if (sh.hunger > 0.15 && hasFish) {
        const mouthR = L * 0.05 + 8;
        const mouthR2 = mouthR * mouthR;
        const mx = nodes[0];
        const my = nodes[1];
        const cLo = clamp(Math.floor((mx - mouthR) * invSize) + 2, 0, cols - 1);
        const cHi = clamp(Math.floor((mx + mouthR) * invSize) + 2, 0, cols - 1);
        const rLo = clamp(Math.floor((my - mouthR) * invSize) + 2, 0, rows - 1);
        const rHi = clamp(Math.floor((my + mouthR) * invSize) + 2, 0, rows - 1);
        for (let r = rLo; r <= rHi; r++) {
          const rowOff = r * cols;
          for (let c = cLo; c <= cHi; c++) {
            let j = head[rowOff + c];
            while (j !== -1) {
              const f = fish[j];
              if (f.alive) {
                const fdx = f.x - mx;
                const fdy = f.y - my;
                if (fdx * fdx + fdy * fdy < mouthR2) {
                  f.alive = false;
                  f.respawnAt = time + rand(3, 8);
                  this.deadCount++;
                  sh.hunger = Math.max(0, sh.hunger - 0.16);
                  this.events.push({ kind: "eat", x: f.x, y: f.y });
                }
              }
              j = next[j];
            }
          }
        }
      }
    }
  }

  private findPrey(sh: Shark): Fish | null {
    const range = sh.length * 0.9 + 160;
    const range2 = range * range;
    const hx = sh.nodes[0];
    const hy = sh.nodes[1];
    const fx = Math.cos(sh.heading);
    const fy = Math.sin(sh.heading);
    const invSize = 1 / this.perception;
    const cols = this.bucketCols;
    const rows = this.bucketRows;
    const head = this.bucketHead;
    const next = this.bucketNext;
    const bCount = this.bucketCount;
    const fish = this.fish;

    const cLo = clamp(Math.floor((hx - range) * invSize) + 2, 0, cols - 1);
    const cHi = clamp(Math.floor((hx + range) * invSize) + 2, 0, cols - 1);
    const rLo = clamp(Math.floor((hy - range) * invSize) + 2, 0, rows - 1);
    const rHi = clamp(Math.floor((hy + range) * invSize) + 2, 0, rows - 1);

    let best: Fish | null = null;
    let bestScore = Infinity;
    let currentScore = Infinity;

    for (let r = rLo; r <= rHi; r++) {
      const rowOff = r * cols;
      for (let c = cLo; c <= cHi; c++) {
        const b = rowOff + c;
        let j = head[b];
        if (j === -1) continue;
        const crowdFactor = 1 + bCount[b] * 0.07;
        while (j !== -1) {
          const f = fish[j];
          if (f.alive) {
            const dx = f.x - hx;
            const dy = f.y - hy;
            const d2 = dx * dx + dy * dy;
            if (d2 <= range2 && d2 > 1e-6) {
              const d = Math.sqrt(d2);
              const cos = (dx * fx + dy * fy) / d;
              if (cos >= 0.2) {
                const score = d * (1 + (1 - cos) * 0.8) * crowdFactor;
                if (score < bestScore) {
                  bestScore = score;
                  best = f;
                }
                if (f === sh.target) currentScore = score;
              }
            }
          }
          j = next[j];
        }
      }
    }
    if (sh.target && currentScore < bestScore * 1.3) return sh.target;
    return best;
  }

  private respawn() {
    const { time, width: W, height: H, fish, dueBuf } = this;
    dueBuf.length = 0;
    for (let i = 0; i < fish.length; i++) {
      const f = fish[i];
      if (!f.alive && f.respawnAt <= time) dueBuf.push(f);
    }
    if (dueBuf.length === 0) return;
    if (dueBuf.length < 6 && time - this.lastSpawn < 9) return;
    this.lastSpawn = time;

    const side = randInt(0, 3);
    const along = rand(0.15, 0.85);
    const x = side === 0 ? -20 : side === 1 ? W + 20 : along * W;
    const y = side === 2 ? -20 : side === 3 ? H + 20 : along * H;
    const inward = Math.atan2(H * 0.5 - y, W * 0.5 - x) + rand(-0.5, 0.5);
    const species = pickSpecies();
    const sp = SPECIES[species];
    const millDir: 1 | -1 = Math.random() < 0.5 ? 1 : -1;
    const limit = Math.min(dueBuf.length, sp.schoolSize[1]);
    const vx0 = Math.cos(inward) * sp.cruise * 1.4;
    const vy0 = Math.sin(inward) * sp.cruise * 1.4;
    for (let i = 0; i < limit; i++) {
      const f = dueBuf[i];
      f.alive = true;
      f.species = species;
      f.alarm = 0;
      f.turn = 0;
      f.millDir = millDir;
      f.x = x + rand(-1, 1) * this.perception;
      f.y = y + rand(-1, 1) * this.perception;
      f.vx = vx0;
      f.vy = vy0;
      this.deadCount--;
    }
    dueBuf.length = 0;
  }
}
