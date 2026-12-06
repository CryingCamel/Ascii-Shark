/**
 * Shared persisted appearance settings for Antigravity and DeepSeek Harness.
 * Preserves full 1.1 legacy migration, clamping, and value-based deduplication.
 */
import type { SharkKind } from "./ascii-sharks/world";

export const SHARK_KINDS: readonly SharkKind[] = [
  "classic",
  "hammerhead",
  "greathammer",
  "tiger",
  "zebra",
  "mako",
  "thresher",
  "nurse",
];

export const SHARK_TONES = ["auto", "teal", "indigo", "violet", "amber", "coral"] as const;
export type SharkTone = (typeof SHARK_TONES)[number];

export interface SharkEntry {
  id: string;
  kind: SharkKind;
  size: number;
  tone: SharkTone;
}

export const SPEED_MIN = 0.4;
export const SPEED_MAX = 2;
export const SIZE_MIN = 0.5;
export const SIZE_MAX = 1.6;
export const MAX_SHARKS = 8;
export const DENSITY_MAX = 2;
export const GRAIN_MIN = 0.75;
export const GRAIN_MAX = 1.4;

export interface SharkSettings {
  ocean: boolean;
  oceanStrength: number;
  speed: number;
  inkColor: string | null;
  grain: number;
  sharks: SharkEntry[];
  fishDensity: number;
  ripple: boolean;
  rippleStrength: number;
}

export const DEFAULT_SHARKS: readonly SharkEntry[] = Object.freeze([
  { id: "shark-1", kind: "hammerhead", size: 1, tone: "auto" },
  { id: "shark-2", kind: "classic", size: 0.86, tone: "auto" },
  { id: "shark-3", kind: "classic", size: 0.77, tone: "auto" },
  { id: "shark-4", kind: "nurse", size: 0.84, tone: "auto" },
  { id: "shark-5", kind: "mako", size: 0.7, tone: "auto" },
] as SharkEntry[]);

export const DEFAULT_SETTINGS: Readonly<SharkSettings> = Object.freeze({
  ocean: true,
  oceanStrength: 0.24,
  speed: 1,
  inkColor: null,
  grain: 1,
  sharks: DEFAULT_SHARKS as SharkEntry[],
  fishDensity: 1,
  ripple: true,
  rippleStrength: 0.4,
});

const HEX = /^#[0-9a-f]{6}$/i;
const MIX_KINDS: readonly SharkKind[] = [
  "hammerhead", "classic", "classic", "nurse", "mako",
  "tiger", "zebra", "greathammer", "thresher", "classic",
];
const MIX_SIZES = [1, 0.86, 0.77, 0.84, 0.7, 0.92, 0.74, 0.8, 0.66, 0.9];

const clampNum = (v: unknown, lo: number, hi: number, fb: number) => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fb;
};
const isKind = (v: unknown): v is SharkKind => typeof v === "string" && SHARK_KINDS.includes(v as SharkKind);
const isTone = (v: unknown): v is SharkTone => typeof v === "string" && SHARK_TONES.includes(v as SharkTone);

export function cloneDefaults(): SharkSettings {
  return { ...DEFAULT_SETTINGS, sharks: DEFAULT_SETTINGS.sharks.map((e) => ({ ...e })) };
}

function normalizeSharks(value: unknown, legacy: Record<string, unknown>): SharkEntry[] {
  if (Array.isArray(value)) {
    const list: SharkEntry[] = [];
    const used = new Set<string>();
    for (const raw of value) {
      if (!raw || typeof raw !== "object") continue;
      const e = raw as Record<string, unknown>;
      let id = typeof e.id === "string" && e.id.trim() ? e.id.trim() : `shark-${list.length + 1}`;
      while (used.has(id)) id = `shark-${list.length + 1}-${used.size + 1}`;
      used.add(id);
      list.push({
        id,
        kind: isKind(e.kind) ? e.kind : "classic",
        size: clampNum(e.size, SIZE_MIN, SIZE_MAX, 1),
        tone: isTone(e.tone) ? e.tone : "auto",
      });
      if (list.length >= MAX_SHARKS) break;
    }
    return list;
  }

  // Legacy 1.1 payload migration (species + sharkCount + sharkSize)
  if ("sharkCount" in legacy || "sharkSize" in legacy || "species" in legacy) {
    const count = Math.round(clampNum(legacy.sharkCount, 0, MAX_SHARKS, DEFAULT_SHARKS.length));
    const scale = clampNum(legacy.sharkSize, SIZE_MIN, SIZE_MAX, 1);
    const single = isKind(legacy.species) ? legacy.species : null;
    const out: SharkEntry[] = [];
    for (let i = 0; i < count; i++) {
      out.push({
        id: `shark-${i + 1}`,
        kind: single ?? MIX_KINDS[i % MIX_KINDS.length],
        size: clampNum(scale * MIX_SIZES[i % MIX_SIZES.length], SIZE_MIN, SIZE_MAX, 1),
        tone: "auto",
      });
    }
    return out;
  }
  return DEFAULT_SHARKS.map((e) => ({ ...e }));
}

export function normalizeSettings(input: Partial<SharkSettings> | null | undefined): SharkSettings {
  const s = (input ?? {}) as Record<string, unknown>;
  return {
    ocean: typeof s.ocean === "boolean" ? s.ocean : DEFAULT_SETTINGS.ocean,
    oceanStrength: clampNum(s.oceanStrength, 0, 1, DEFAULT_SETTINGS.oceanStrength),
    speed: clampNum(s.speed, SPEED_MIN, SPEED_MAX, DEFAULT_SETTINGS.speed),
    inkColor: typeof s.inkColor === "string" && HEX.test(s.inkColor) ? s.inkColor.toLowerCase() : null,
    grain: clampNum(s.grain, GRAIN_MIN, GRAIN_MAX, DEFAULT_SETTINGS.grain),
    sharks: normalizeSharks(s.sharks, s),
    fishDensity: clampNum(s.fishDensity, 0, DENSITY_MAX, DEFAULT_SETTINGS.fishDensity),
    ripple: typeof s.ripple === "boolean" ? s.ripple : DEFAULT_SETTINGS.ripple,
    rippleStrength: clampNum(s.rippleStrength, 0, 1, DEFAULT_SETTINGS.rippleStrength),
  };
}

export function nextSharkId(sharks: readonly SharkEntry[]): string {
  let n = sharks.length + 1;
  const used = new Set(sharks.map((e) => e.id));
  while (used.has(`shark-${n}`)) n++;
  return `shark-${n}`;
}

export function settingsEqual(a: SharkSettings, b: SharkSettings): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export class SettingsStore {
  private current: SharkSettings;
  private readonly listeners = new Set<(settings: SharkSettings) => void>();
  private persistTimer = 0;

  constructor(
    initial: Partial<SharkSettings> | null | undefined,
    private readonly onPersist?: (settings: SharkSettings) => void,
    private readonly debounceMs = 30,
  ) {
    this.current = normalizeSettings(initial);
  }

  get(): SharkSettings { return this.current; }

  set(patch: Partial<SharkSettings>, persist = true): SharkSettings {
    const next = normalizeSettings({ ...this.current, ...patch });
    if (settingsEqual(next, this.current)) return this.current;
    this.current = next;
    if (persist && this.onPersist) {
      if (this.debounceMs <= 0) {
        try { this.onPersist(this.current); } catch {}
      } else {
        window.clearTimeout(this.persistTimer);
        this.persistTimer = window.setTimeout(() => {
          try { this.onPersist?.(this.current); } catch {}
        }, this.debounceMs);
      }
    }
    this.notify();
    return this.current;
  }

  applyExternal(external: Partial<SharkSettings> | null | undefined): SharkSettings {
    const next = normalizeSettings(external);
    if (settingsEqual(next, this.current)) return this.current;
    this.current = next;
    this.notify();
    return this.current;
  }

  reset(): SharkSettings { return this.set(cloneDefaults(), true); }

  subscribe(listener: (settings: SharkSettings) => void): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  dispose() {
    window.clearTimeout(this.persistTimer);
    this.listeners.clear();
  }

  private notify() {
    for (const listener of [...this.listeners]) {
      try { listener(this.current); } catch {}
    }
  }
}
