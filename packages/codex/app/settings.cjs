'use strict';
const fs = require('node:fs');
const path = require('node:path');
const defaults = Object.freeze({ theme: 'auto', strength: 0.24, speed: 1, paused: false, pointer: true, ripple: true, rippleStrength: 0.60 });
function normalize(value = {}) {
  return {
    theme: ['auto', 'light', 'dark'].includes(value.theme) ? value.theme : defaults.theme,
    strength: Number.isFinite(value.strength) ? Math.min(0.5, Math.max(0.06, value.strength)) : defaults.strength,
    speed: Number.isFinite(value.speed) ? Math.min(1.5, Math.max(0.4, value.speed)) : defaults.speed,
    paused: value.paused === true,
    pointer: value.pointer !== false,
    ripple: value.ripple !== false,
    rippleStrength: Number.isFinite(value.rippleStrength) ? Math.min(1, Math.max(0, value.rippleStrength)) : defaults.rippleStrength
  };
}
function readSettings(file) { try { return normalize(JSON.parse(fs.readFileSync(file, 'utf8'))); } catch { return { ...defaults }; } }
function writeSettings(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file + '.tmp', JSON.stringify(normalize(value), null, 2));
  fs.renameSync(file + '.tmp', file);
}
function resolveTheme(preference, windowDark, systemDark) {
  if (preference === 'light' || preference === 'dark') return preference;
  return (typeof windowDark === 'boolean' ? windowDark : systemDark) ? 'dark' : 'light';
}
module.exports = { defaults, normalize, readSettings, writeSettings, resolveTheme };
