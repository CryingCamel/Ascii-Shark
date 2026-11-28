/**
 * 2026-11-27: live, persisted appearance settings for the ocean and the ripple
 * layer. Every field is clamped on read, so an old payload from a previous
 * version keeps working and a corrupted one falls back to the default.
 *
 * The roster is a list of individual sharks now: each entry carries its own
 * species, body size and skin tone, so adding or removing one never touches
 * the others. Payloads written before 1.2 (species + sharkCount + sharkSize)
 * are migrated into that list on read.
 */
import type { SharkKind } from './vendor/ascii-sharks/src/world';

/** Every species the renderer can draw. "classic" is the plain requiem shark. */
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

/**
 * Per-shark skin tones. The order must match TONE_TINTS in the renderer: the
 * world stores the index, the renderer resolves it to a colour multiplier.
 */
export const SHARK_TONES = ['auto', 'teal', 'indigo', 'violet', 'amber', 'coral'] as const;
export type SharkTone = (typeof SHARK_TONES)[number];

export interface SharkEntry {
  /** Stable key for the list UI and for diffing the roster. */
  id: string;
  kind: SharkKind;
  /** Body size relative to the species' base length. */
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
  /** Whole overlay on or off. */
  ocean: boolean;
  /** Ink opacity, 0..1. */
  oceanStrength: number;
  /** Simulation speed multiplier, SPEED_MIN..SPEED_MAX. */
  speed: number;
  /** Ink tint as #rrggbb; null keeps the theme's own palette. */
  inkColor: string | null;
  /** Glyph cell scale, GRAIN_MIN..GRAIN_MAX. */
  grain: number;
  sharks: SharkEntry[];
  fishDensity: number;
  ripple: boolean;
  rippleStrength: number;
}

/** The first release's roster, now an editable list. */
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

const STORAGE_KEY = 'dsh-ascii-shark.settings.v1';
const HEX = /^#[0-9a-f]{6}$/i;
const listeners = new Set<(settings: SharkSettings) => void>();

/** Mixed roster used before the list existed, kept for migration. */
const MIX_KINDS: readonly SharkKind[] = [
  'hammerhead',
  'classic',
  'classic',
  'nurse',
  'mako',
  'tiger',
  'zebra',
  'greathammer',
  'thresher',
  'classic',
];
const MIX_SIZES = [1, 0.86, 0.77, 0.84, 0.7, 0.92, 0.74, 0.8, 0.66, 0.9];

function unit(value: unknown, fallback: number) {
  return clamp(value, 0, 1, fallback);
}

function clamp(value: unknown, min: number, max: number, fallback: number) {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function isKind(value: unknown): value is SharkKind {
  return typeof value === 'string' && SHARK_KINDS.includes(value as SharkKind);
}

function isTone(value: unknown): value is SharkTone {
  return typeof value === 'string' && SHARK_TONES.includes(value as SharkTone);
}

function normalizeSharks(value: unknown, legacy: Record<string, unknown>): SharkEntry[] {
  if (Array.isArray(value)) {
    const list: SharkEntry[] = [];
    for (const raw of value) {
      if (!raw || typeof raw !== 'object') continue;
      const entry = raw as Record<string, unknown>;
      list.push({
        id: typeof entry.id === 'string' && entry.id ? entry.id : `shark-${list.length + 1}`,
        kind: isKind(entry.kind) ? entry.kind : 'classic',
        size: clamp(entry.size, SIZE_MIN, SIZE_MAX, 1),
        tone: isTone(entry.tone) ? entry.tone : 'auto',
      });
      if (list.length >= MAX_SHARKS) break;
    }
    return list;
  }

  // 1.1 payload: one species for the whole school plus a shared size multiplier.
  const count = Math.round(clamp(legacy.sharkCount, 0, MAX_SHARKS, DEFAULT_SHARKS.length));
  const scale = clamp(legacy.sharkSize, SIZE_MIN, SIZE_MAX, 1);
  const species = legacy.species;
  const single = isKind(species) ? species : null;
  const out: SharkEntry[] = [];
  for (let i = 0; i < count; i++) {
    out.push({
      id: `shark-${i + 1}`,
      kind: single ?? MIX_KINDS[i % MIX_KINDS.length],
      size: clamp(scale * MIX_SIZES[i % MIX_SIZES.length], SIZE_MIN, SIZE_MAX, 1),
      tone: 'auto',
    });
  }
  return out;
}

function normalize(input: Partial<SharkSettings> | null | undefined): SharkSettings {
  const source = (input ?? {}) as Record<string, unknown>;
  return {
    ocean: typeof source.ocean === 'boolean' ? source.ocean : DEFAULT_SETTINGS.ocean,
    oceanStrength: unit(source.oceanStrength, DEFAULT_SETTINGS.oceanStrength),
    speed: clamp(source.speed, SPEED_MIN, SPEED_MAX, DEFAULT_SETTINGS.speed),
    inkColor: typeof source.inkColor === 'string' && HEX.test(source.inkColor)
      ? source.inkColor.toLowerCase()
      : null,
    grain: clamp(source.grain, GRAIN_MIN, GRAIN_MAX, DEFAULT_SETTINGS.grain),
    sharks: normalizeSharks(source.sharks, source),
    fishDensity: clamp(source.fishDensity, 0, DENSITY_MAX, DEFAULT_SETTINGS.fishDensity),
    ripple: typeof source.ripple === 'boolean' ? source.ripple : DEFAULT_SETTINGS.ripple,
    rippleStrength: unit(source.rippleStrength, DEFAULT_SETTINGS.rippleStrength),
  };
}

function read(): SharkSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return normalize(raw ? JSON.parse(raw) : null);
  } catch {
    return cloneDefaults();
  }
}

function cloneDefaults(): SharkSettings {
  return { ...DEFAULT_SETTINGS, sharks: DEFAULT_SETTINGS.sharks.map((entry) => ({ ...entry })) };
}

let current = read();

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  } catch {
    // A blocked storage area only costs persistence, never the effect.
  }
}

function notify() {
  for (const listener of [...listeners]) listener(current);
}

export function getSettings(): SharkSettings {
  return current;
}

export function setSettings(patch: Partial<SharkSettings>): SharkSettings {
  const next = normalize({ ...current, ...patch });
  // The roster is the only structured field, so compare by value.
  const same = (Object.keys(next) as (keyof SharkSettings)[]).every(
    (key) => JSON.stringify(next[key]) === JSON.stringify(current[key]),
  );
  if (same) return current;
  current = next;
  persist();
  notify();
  return current;
}

export function resetSettings(): SharkSettings {
  current = cloneDefaults();
  persist();
  notify();
  return current;
}

export function subscribeSettings(listener: (settings: SharkSettings) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Fresh id that never collides with an existing entry. */
export function nextSharkId(sharks: readonly SharkEntry[]): string {
  let n = sharks.length + 1;
  const used = new Set(sharks.map((entry) => entry.id));
  while (used.has(`shark-${n}`)) n++;
  return `shark-${n}`;
}
