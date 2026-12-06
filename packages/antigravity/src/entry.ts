/**
 * 2026-11-28: Antigravity ASCII Shark browser runtime entry.
 * Exposes globalThis.__agAsciiSharkBoot for the Zero-ASAR CDP Sidecar daemon,
 * mounts the click-through ocean + ripple stage and settings UI, and supports
 * clean teardown and live external config synchronization across windows.
 */
import { OceanScene } from './scene';
import { SettingsStore, type SharkSettings } from '../../core/settings';
import { SettingsUiController } from './settings-ui';

const BINDING_NAME = '__agAsciiSharkCall';
const STYLE_ID = 'ag-as-style';
const STAGE_ID = 'ag-as-stage';

export interface BootOptions {
  cssText: string;
  initialConfig?: Partial<SharkSettings>;
  version: string;
  codeHash: string;
  onSaveConfig?: (config: SharkSettings) => void;
}

export interface RuntimeHandle {
  codeHash: string;
  version: string;
  openSettings(): void;
  closeSettings(): void;
  toggleSettings(): void;
  applyExternalConfig(cfg: Partial<SharkSettings>): void;
  setSettings(patch: Partial<SharkSettings>): SharkSettings;
  pressAt(x: number, y: number): void;
  snapshot(): unknown;
  perf(reset?: boolean): unknown;
  destroy(): void;
}

declare global {
  interface Window {
    __agAsciiSharkRuntime?: RuntimeHandle;
    __AG_ASCII_SHARK__?: RuntimeHandle;
    __agAsciiSharkCall?: (payload: string) => void;
  }
  var __agAsciiSharkBoot: ((options: BootOptions) => { ok: boolean; status: string; version?: string }) | undefined;
}

function isAntigravityHost(): boolean {
  if (typeof document === 'undefined' || !document.body) return false;
  const href = String(window.location?.href || '').toLowerCase();
  if (href.startsWith('devtools://') || href.startsWith('chrome-extension://')) return false;
  return true;
}

function boot(options: BootOptions) {
  if (!isAntigravityHost()) {
    return { ok: true, status: 'skipped-non-host', version: options.version };
  }

  // Clean up previous version if hot-reloading
  try {
    window.__agAsciiSharkRuntime?.destroy?.();
  } catch {}

  // Inject scoped stylesheet
  let styleEl = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = STYLE_ID;
    styleEl.setAttribute('data-ag-as-owned', '1');
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = options.cssText;

  // Mount click-through full-window stage
  document.getElementById(STAGE_ID)?.remove();
  const stage = document.createElement('div');
  stage.id = STAGE_ID;
  stage.className = 'ag-as-stage';
  stage.setAttribute('data-ag-as-owned', '1');
  stage.setAttribute('aria-hidden', 'true');

  const oceanCanvas = document.createElement('canvas');
  oceanCanvas.className = 'ag-as-ocean-canvas';
  oceanCanvas.setAttribute('aria-hidden', 'true');

  const rippleCanvas = document.createElement('canvas');
  rippleCanvas.className = 'ag-as-ripple-canvas';
  rippleCanvas.setAttribute('aria-hidden', 'true');
  rippleCanvas.hidden = true;

  stage.append(oceanCanvas, rippleCanvas);
  document.body.appendChild(stage);

  const persist = (cfg: SharkSettings) => {
    if (typeof options.onSaveConfig === 'function') {
      options.onSaveConfig(cfg);
      return;
    }
    const binding = window[BINDING_NAME];
    if (typeof binding === 'function') {
      try {
        binding(JSON.stringify({ action: 'save-config', config: cfg }));
      } catch {}
    }
  };

  const store = new SettingsStore(options.initialConfig, persist);
  const scene = new OceanScene(stage, oceanCanvas, rippleCanvas, store, options.version);
  const ui = new SettingsUiController(store);

  const handle: RuntimeHandle = {
    codeHash: options.codeHash,
    version: options.version,
    openSettings: () => ui.openModal(),
    closeSettings: () => ui.closeModal(),
    toggleSettings: () => ui.toggleModal(),
    applyExternalConfig: (cfg) => {
      store.applyExternal(cfg);
    },
    setSettings: (patch) => store.set(patch),
    pressAt: (x, y) => scene.pressAt(x, y),
    snapshot: () => scene.snapshot(),
    perf: (reset = false) => scene.perf(reset),
    destroy: () => {
      ui.dispose();
      scene.dispose();
      store.dispose();
      stage.remove();
      document.getElementById(STYLE_ID)?.remove();
      if (window.__agAsciiSharkRuntime === handle) delete window.__agAsciiSharkRuntime;
      if (window.__AG_ASCII_SHARK__ === handle) delete window.__AG_ASCII_SHARK__;
    },
  };

  window.__agAsciiSharkRuntime = handle;
  window.__AG_ASCII_SHARK__ = handle;

  return { ok: true, status: 'mounted', version: options.version };
}

globalThis.__agAsciiSharkBoot = boot;
