/**
 * Live, persisted settings for Antigravity ASCII Shark.
 * Feature-parity with DSH ASCII Shark: per-shark species, size, skin tone,
 * fish density, opacity, ink tint, simulation speed, glyph grain, and click ripples.
 */
import type { SharkKind } from '../vendor/ascii-sharks/src/world';

export const SHARK_KINDS: readonly SharkKind[] = [
  'classic',
  'hammerhead',
  'greathammer',
  'tiger',
  'zebra',
  'mako',
  'thresher',
  'nurse',
];

export const SHARK_TONES = ['auto', 'teal', 'indigo', 'violet', 'amber', 'coral'] as const;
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
  { id: 'shark-1', kind: 'hammerhead', size: 1, tone: 'auto' },
  { id: 'shark-2', kind: 'classic', size: 0.86, tone: 'auto' },
  { id: 'shark-3', kind: 'classic', size: 0.77, tone: 'auto' },
  { id: 'shark-4', kind: 'nurse', size: 0.84, tone: 'auto' },
  { id: 'shark-5', kind: 'mako', size: 0.7, tone: 'auto' },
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

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function unit(value: unknown, fallback: number): number {
  return clamp(value, 0, 1, fallback);
}

function isKind(value: unknown): value is SharkKind {
  return typeof value === 'string' && SHARK_KINDS.includes(value as SharkKind);
}

function isTone(value: unknown): value is SharkTone {
  return typeof value === 'string' && SHARK_TONES.includes(value as SharkTone);
}

export function cloneDefaults(): SharkSettings {
  return {
    ...DEFAULT_SETTINGS,
    sharks: DEFAULT_SETTINGS.sharks.map((entry) => ({ ...entry })),
  };
}

function normalizeSharks(value: unknown): SharkEntry[] {
  if (!Array.isArray(value)) {
    return DEFAULT_SHARKS.map((entry) => ({ ...entry }));
  }
  const list: SharkEntry[] = [];
  const used = new Set<string>();
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue;
    const entry = raw as Record<string, unknown>;
    let id = typeof entry.id === 'string' && entry.id.trim() ? entry.id.trim() : `shark-${list.length + 1}`;
    while (used.has(id)) {
      id = `shark-${list.length + 1}-${used.size + 1}`;
    }
    used.add(id);
    list.push({
      id,
      kind: isKind(entry.kind) ? entry.kind : 'classic',
      size: clamp(entry.size, SIZE_MIN, SIZE_MAX, 1),
      tone: isTone(entry.tone) ? entry.tone : 'auto',
    });
    if (list.length >= MAX_SHARKS) break;
  }
  return list;
}

export function normalizeSettings(input: Partial<SharkSettings> | null | undefined): SharkSettings {
  const source = (input ?? {}) as Record<string, unknown>;
  return {
    ocean: typeof source.ocean === 'boolean' ? source.ocean : DEFAULT_SETTINGS.ocean,
    oceanStrength: unit(source.oceanStrength, DEFAULT_SETTINGS.oceanStrength),
    speed: clamp(source.speed, SPEED_MIN, SPEED_MAX, DEFAULT_SETTINGS.speed),
    inkColor:
      typeof source.inkColor === 'string' && HEX.test(source.inkColor)
        ? source.inkColor.toLowerCase()
        : null,
    grain: clamp(source.grain, GRAIN_MIN, GRAIN_MAX, DEFAULT_SETTINGS.grain),
    sharks: normalizeSharks(source.sharks),
    fishDensity: clamp(source.fishDensity, 0, DENSITY_MAX, DEFAULT_SETTINGS.fishDensity),
    ripple: typeof source.ripple === 'boolean' ? source.ripple : DEFAULT_SETTINGS.ripple,
    rippleStrength: unit(source.rippleStrength, DEFAULT_SETTINGS.rippleStrength),
  };
}

export function nextSharkId(sharks: readonly SharkEntry[]): string {
  let n = sharks.length + 1;
  const used = new Set(sharks.map((entry) => entry.id));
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
  ) {
    this.current = normalizeSettings(initial);
  }

  get(): SharkSettings {
    return this.current;
  }

  set(patch: Partial<SharkSettings>, persist = true): SharkSettings {
    const next = normalizeSettings({ ...this.current, ...patch });
    if (settingsEqual(next, this.current)) return this.current;
    this.current = next;
    if (persist && this.onPersist) {
      window.clearTimeout(this.persistTimer);
      this.persistTimer = window.setTimeout(() => {
        try {
          this.onPersist?.(this.current);
        } catch {}
      }, 30);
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

  reset(): SharkSettings {
    return this.set(cloneDefaults(), true);
  }

  subscribe(listener: (settings: SharkSettings) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  dispose() {
    window.clearTimeout(this.persistTimer);
    this.listeners.clear();
  }

  private notify() {
    for (const listener of [...this.listeners]) {
      try {
        listener(this.current);
      } catch {}
    }
  }
}
