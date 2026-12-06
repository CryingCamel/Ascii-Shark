/**
 * Zero-allocation frame clock and circular Float64 perf ring buffer shared by
 * Antigravity and DSH scenes.
 * 2026-12-06: replaces 900-object array + O(N) Array.shift() with fixed 120-slot
 * typed ring buffers and guards against negative rAF dt on startup.
 */
export const OCEAN_FRAME_MS = 1000 / 30;
export const RIPPLE_FRAME_MS = 1000 / 60;

const RING_CAP = 120;

export class PerfMeter {
  private at = new Float64Array(RING_CAP);
  private interval = new Float64Array(RING_CAP);
  private work = new Float64Array(RING_CAP);
  private head = 0;
  private count = 0;
  private lastDrawn = 0;

  record(now: number, workMs: number) {
    const iv = this.lastDrawn > 0 ? Math.max(0, now - this.lastDrawn) : 0;
    this.lastDrawn = now;
    this.at[this.head] = now;
    this.interval[this.head] = iv;
    this.work[this.head] = workMs;
    this.head = (this.head + 1) % RING_CAP;
    if (this.count < RING_CAP) this.count++;
  }

  reset() {
    this.head = 0;
    this.count = 0;
    this.lastDrawn = 0;
  }

  report(resetAfter: boolean) {
    const ivs: number[] = [];
    let ivSum = 0;
    let workSum = 0;
    let maxWork = 0;
    let long20 = 0;
    let long50 = 0;
    let firstAt = Infinity;
    let lastAt = -Infinity;

    for (let k = 0; k < this.count; k++) {
      const iv = this.interval[k];
      if (iv <= 0) continue;
      const w = this.work[k];
      const a = this.at[k];
      ivs.push(iv);
      ivSum += iv;
      workSum += w;
      if (w > maxWork) maxWork = w;
      if (iv > 20) long20++;
      if (iv > 50) long50++;
      if (a < firstAt) firstAt = a;
      if (a > lastAt) lastAt = a;
    }
    ivs.sort((a, b) => a - b);
    const n = ivs.length;
    const res = {
      frames: n,
      avgIntervalMs: n ? ivSum / n : 0,
      p95IntervalMs: n ? ivs[Math.min(n - 1, Math.floor(n * 0.95))] : 0,
      maxIntervalMs: n ? ivs[n - 1] : 0,
      avgWorkMs: n ? workSum / n : 0,
      maxWorkMs: maxWork,
      longFrames20: long20,
      longFrames50: long50,
      windowMs: n > 1 ? lastAt - firstAt : 0,
    };
    if (resetAfter) this.reset();
    return res;
  }
}

export class SceneClock {
  private raf = 0;
  private wakeTimer = 0;
  private lastPaint = 0;
  private lastStep = 0;
  private accumulator = 0;

  constructor(
    private readonly shouldRun: () => boolean,
    private readonly isFastMode: () => boolean,
    private readonly onTick: (now: number, dt: number, stepFn: (speed: number, step: (d: number) => void) => void) => void,
  ) {}

  get running() {
    return this.raf !== 0 || this.wakeTimer !== 0;
  }

  resetTiming() {
    this.lastStep = 0;
    this.lastPaint = 0;
    this.accumulator = 0;
  }

  cancel() {
    if (this.wakeTimer) {
      clearTimeout(this.wakeTimer);
      this.wakeTimer = 0;
    }
    if (this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
  }

  schedule() {
    this.cancel();
    if (!this.shouldRun()) return;
    this.raf = requestAnimationFrame(this.frame);
  }

  ensureRunning() {
    if (this.raf || this.wakeTimer || !this.shouldRun()) return;
    this.raf = requestAnimationFrame(this.frame);
  }

  private queueNext(now: number) {
    if (!this.shouldRun()) return;
    const targetMs = this.isFastMode() ? RIPPLE_FRAME_MS : OCEAN_FRAME_MS;
    const waitMs = targetMs - (performance.now() - now);
    if (waitMs > 10) {
      this.wakeTimer = setTimeout(() => {
        this.wakeTimer = 0;
        if (this.shouldRun()) this.raf = requestAnimationFrame(this.frame);
      }, Math.max(1, Math.floor(waitMs - 6))) as unknown as number;
    } else {
      this.raf = requestAnimationFrame(this.frame);
    }
  }

  private frame = (now: number) => {
    this.raf = 0;
    if (!this.shouldRun()) return;
    const targetMs = this.isFastMode() ? RIPPLE_FRAME_MS : OCEAN_FRAME_MS;
    if (this.lastPaint && now - this.lastPaint < targetMs - 1.5) {
      this.queueNext(this.lastPaint);
      return;
    }
    const dt = this.lastStep > 0 ? Math.min(0.08, Math.max(0, (now - this.lastStep) / 1000)) : 1 / 30;
    this.lastStep = now;
    this.lastPaint = now;

    this.onTick(now, dt, (speed, step) => {
      this.accumulator += dt * speed;
      let count = 0;
      while (this.accumulator >= 1 / 60 && count < 4) {
        step(1 / 60);
        this.accumulator -= 1 / 60;
        count++;
      }
      if (count === 4) this.accumulator = 0;
    });
    this.queueNext(now);
  };
}
