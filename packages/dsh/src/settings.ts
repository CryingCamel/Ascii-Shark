/**
 * 2026-12-06: DSH localStorage settings store backed by shared packages/core/settings.
 */
import {
  DEFAULT_SETTINGS,
  normalizeSettings,
  settingsEqual,
  type SharkSettings,
} from '../../core/settings';

export * from '../../core/settings';

const STORAGE_KEY = 'dsh-ascii-shark.settings.v1';
const listeners = new Set<(settings: SharkSettings) => void>();

function read(): SharkSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? normalizeSettings(JSON.parse(raw)) : normalizeSettings({});
  } catch {
    return normalizeSettings({});
  }
}

let current: SharkSettings = read();

function write(next: SharkSettings) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch {}
}

export function getSettings(): SharkSettings {
  return current;
}

export function setSettings(patch: Partial<SharkSettings>): SharkSettings {
  const next = normalizeSettings({ ...current, ...patch });
  if (settingsEqual(current, next)) return current;
  current = next;
  write(current);
  for (const listener of [...listeners]) listener(current);
  return current;
}

export function resetSettings(): SharkSettings {
  return setSettings(DEFAULT_SETTINGS);
}

export function subscribeSettings(listener: (settings: SharkSettings) => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
