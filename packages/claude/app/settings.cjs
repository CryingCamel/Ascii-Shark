'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const SHARK_KINDS = Object.freeze([
  'classic', 'hammerhead', 'greathammer', 'tiger',
  'zebra', 'mako', 'thresher', 'nurse',
]);
const SHARK_TONES = Object.freeze(['auto', 'teal', 'indigo', 'violet', 'amber', 'coral']);
const DOCK_POSITIONS = Object.freeze(['bottom-right', 'bottom-left', 'hidden']);
const HEX = /^#[0-9a-f]{6}$/i;

const SPEED_MIN = 0.4;
const SPEED_MAX = 2.0;
const SIZE_MIN = 0.5;
const SIZE_MAX = 1.6;
const MAX_SHARKS = 8;
const DENSITY_MAX = 2.0;
const GRAIN_MIN = 0.75;
const GRAIN_MAX = 1.4;

// 方案 A：暖琥珀水墨（专为 Claude 暖白 #FCFCFB 界面调校）
const PRESET_A = Object.freeze({
  theme: 'auto',
  dockPosition: 'bottom-right',
  pointer: true,
  ocean: true,
  oceanStrength: 0.24,
  speed: 0.75,
  inkColor: null,
  grain: 1.05,
  sharks: Object.freeze([
    Object.freeze({ id: 'shark-1', kind: 'thresher', size: 1.0, tone: 'amber' }),
    Object.freeze({ id: 'shark-2', kind: 'classic', size: 0.9, tone: 'amber' }),
    Object.freeze({ id: 'shark-3', kind: 'hammerhead', size: 0.94, tone: 'amber' }),
    Object.freeze({ id: 'shark-4', kind: 'zebra', size: 0.82, tone: 'amber' }),
    Object.freeze({ id: 'shark-5', kind: 'mako', size: 0.72, tone: 'amber' }),
  ]),
  fishDensity: 0.55,
  ripple: false,
  rippleStrength: 0.25,
});

// 方案 B：暖陶土手绘 · Claude 同色系氛围
const PRESET_B = Object.freeze({
  theme: 'auto',
  dockPosition: 'bottom-right',
  pointer: true,
  ocean: true,
  oceanStrength: 0.24,
  speed: 0.7,
  inkColor: '#d97757',
  grain: 1.0,
  sharks: Object.freeze([
    Object.freeze({ id: 'shark-1', kind: 'hammerhead', size: 0.96, tone: 'amber' }),
    Object.freeze({ id: 'shark-2', kind: 'thresher', size: 0.92, tone: 'coral' }),
    Object.freeze({ id: 'shark-3', kind: 'classic', size: 0.8, tone: 'auto' }),
    Object.freeze({ id: 'shark-4', kind: 'mako', size: 0.68, tone: 'auto' }),
  ]),
  fishDensity: 0.5,
  ripple: false,
  rippleStrength: 0.22,
});

// 方案 C：经典原色水墨（上游默认 5 鲨组合）
const PRESET_C = Object.freeze({
  theme: 'auto',
  dockPosition: 'bottom-right',
  pointer: true,
  ocean: true,
  oceanStrength: 0.24,
  speed: 1.0,
  inkColor: null,
  grain: 1.0,
  sharks: Object.freeze([
    Object.freeze({ id: 'shark-1', kind: 'hammerhead', size: 1.0, tone: 'auto' }),
    Object.freeze({ id: 'shark-2', kind: 'classic', size: 0.86, tone: 'auto' }),
    Object.freeze({ id: 'shark-3', kind: 'classic', size: 0.77, tone: 'auto' }),
    Object.freeze({ id: 'shark-4', kind: 'nurse', size: 0.84, tone: 'auto' }),
    Object.freeze({ id: 'shark-5', kind: 'mako', size: 0.7, tone: 'auto' }),
  ]),
  fishDensity: 1.0,
  ripple: true,
  rippleStrength: 0.4,
});

const defaults = PRESET_A;

function clampNum(v, lo, hi, fb) {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fb;
}

function clonePreset(preset) {
  return {
    ...preset,
    sharks: preset.sharks.map((s) => ({ ...s })),
  };
}

function normalizeSharks(value) {
  if (!Array.isArray(value)) return defaults.sharks.map((s) => ({ ...s }));
  const list = [];
  const used = new Set();
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue;
    let id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : `shark-${list.length + 1}`;
    while (used.has(id)) id = `shark-${list.length + 1}-${used.size + 1}`;
    used.add(id);
    list.push({
      id,
      kind: typeof raw.kind === 'string' && SHARK_KINDS.includes(raw.kind) ? raw.kind : 'classic',
      size: Number(clampNum(raw.size, SIZE_MIN, SIZE_MAX, 1).toFixed(2)),
      tone: typeof raw.tone === 'string' && SHARK_TONES.includes(raw.tone) ? raw.tone : 'auto',
    });
    if (list.length >= MAX_SHARKS) break;
  }
  return list;
}

function normalize(value = {}) {
  const s = value && typeof value === 'object' ? value : {};
  const legacyOcean = typeof s.ocean === 'boolean' ? s.ocean : (typeof s.paused === 'boolean' ? !s.paused : defaults.ocean);
  const rawStrength = s.oceanStrength !== undefined ? s.oceanStrength : s.strength;
  return {
    theme: ['auto', 'light', 'dark'].includes(s.theme) ? s.theme : defaults.theme,
    dockPosition: DOCK_POSITIONS.includes(s.dockPosition) ? s.dockPosition : defaults.dockPosition,
    pointer: s.pointer !== false,
    ocean: legacyOcean,
    oceanStrength: Number(clampNum(rawStrength, 0, 1, defaults.oceanStrength).toFixed(2)),
    speed: Number(clampNum(s.speed, SPEED_MIN, SPEED_MAX, defaults.speed).toFixed(2)),
    inkColor: typeof s.inkColor === 'string' && HEX.test(s.inkColor) ? s.inkColor.toLowerCase() : null,
    grain: Number(clampNum(s.grain, GRAIN_MIN, GRAIN_MAX, defaults.grain).toFixed(2)),
    sharks: normalizeSharks(s.sharks),
    fishDensity: Number(clampNum(s.fishDensity, 0, DENSITY_MAX, defaults.fishDensity).toFixed(2)),
    ripple: typeof s.ripple === 'boolean' ? s.ripple : defaults.ripple,
    rippleStrength: Number(clampNum(s.rippleStrength, 0, 1, defaults.rippleStrength).toFixed(2)),
  };
}

function readSettings(file) {
  try {
    return normalize(JSON.parse(fs.readFileSync(file, 'utf8')));
  } catch {
    return clonePreset(defaults);
  }
}

function writeSettings(file, value) {
  const resolved = path.resolve(file);
  const dir = path.dirname(resolved);
  fs.mkdirSync(dir, { recursive: true });
  const content = JSON.stringify(normalize(value), null, 2) + '\n';
  const tmp = path.join(dir, `.${path.basename(resolved)}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`);
  fs.writeFileSync(tmp, content, 'utf8');
  try {
    for (let i = 0; i < 3; i++) {
      try { fs.renameSync(tmp, resolved); return; }
      catch (err) {
        if (process.platform !== 'win32' || !['EBUSY', 'EPERM', 'EACCES', 'EEXIST'].includes(err && err.code)) throw err;
        if (i === 2) { fs.copyFileSync(tmp, resolved); try { fs.unlinkSync(tmp); } catch {} return; }
      }
    }
  } catch (err) {
    try { fs.unlinkSync(tmp); } catch {}
    throw err;
  }
}

function resolveTheme(preference, windowDark, systemDark) {
  if (preference === 'light' || preference === 'dark') return preference;
  return (typeof windowDark === 'boolean' ? windowDark : systemDark) ? 'dark' : 'light';
}

module.exports = {
  SHARK_KINDS, SHARK_TONES, DOCK_POSITIONS,
  PRESET_A, PRESET_B, PRESET_C, defaults,
  clonePreset, normalize, readSettings, writeSettings, resolveTheme,
};
