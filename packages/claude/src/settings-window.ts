/**
 * Standalone Settings Window UI for Claude Desktop ASCII Shark.
 * Mirrors the full feature set of Antigravity / DSH with zero innerHTML (strict CSP).
 */
import {
  DENSITY_MAX, GRAIN_MAX, GRAIN_MIN, MAX_SHARKS,
  SHARK_KINDS, SHARK_TONES, SIZE_MAX, SIZE_MIN, SPEED_MAX, SPEED_MIN,
  nextSharkId, type SharkEntry, type SharkTone,
} from '../../core/settings';
import type { SharkKind } from '../../core/ascii-sharks/world';

interface ClaudeSettings {
  theme: 'auto' | 'light' | 'dark';
  dockPosition: 'bottom-right' | 'bottom-left' | 'hidden';
  pointer: boolean;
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

interface SettingsPayload {
  config: ClaudeSettings;
  resolvedTheme: 'light' | 'dark';
}

declare global {
  interface Window {
    settingsHost: {
      get(): Promise<SettingsPayload>;
      update(patch: Partial<ClaudeSettings>): Promise<SettingsPayload>;
      applyPreset(name: 'a' | 'b' | 'c'): Promise<SettingsPayload>;
      close(): void;
      onChange(cb: (payload: SettingsPayload) => void): () => void;
    };
  }
}

const KIND_LABELS: Record<SharkKind, string> = {
  classic: '经典鲨',
  hammerhead: '锤头鲨',
  greathammer: '双髻鲨',
  tiger: '虎鲨',
  zebra: '斑马鲨',
  mako: '尖吻鲭鲨',
  thresher: '长尾鲨',
  nurse: '护士鲨',
};

const TONE_LABELS: Record<SharkTone, string> = {
  auto: '原色',
  teal: '青碧',
  indigo: '靛蓝',
  violet: '紫',
  amber: '琥珀',
  coral: '珊瑚',
};

const TONE_SWATCH: Record<SharkTone, string> = {
  auto: 'linear-gradient(135deg, #1b2027 0 50%, #e9eef5 50% 100%)',
  teal: '#57b8c2',
  indigo: '#6383e0',
  violet: '#a173dd',
  amber: '#d9a054',
  coral: '#d98383',
};

const INK_SWATCHES: readonly { value: string | null; swatch: string; label: string }[] = [
  { value: null, swatch: 'linear-gradient(135deg, #141413 0 50%, #f4f4f2 50% 100%)', label: '跟随主题（宣纸水墨）' },
  { value: '#d97757', swatch: '#d97757', label: '暖陶土（Claude 同色）' },
  { value: '#e0a760', swatch: '#e0a760', label: '琥珀' },
  { value: '#e08a8a', swatch: '#e08a8a', label: '珊瑚' },
  { value: '#59c9d6', swatch: '#59c9d6', label: '青碧' },
  { value: '#7f96ff', swatch: '#7f96ff', label: '靛蓝' },
  { value: '#b58cff', swatch: '#b58cff', label: '紫' },
];

const THEME_MODES: readonly { value: 'auto' | 'light' | 'dark'; label: string }[] = [
  { value: 'auto', label: '跟随窗口' },
  { value: 'light', label: '浅色' },
  { value: 'dark', label: '深色' },
];

const DOCK_MODES: readonly { value: 'bottom-right' | 'bottom-left' | 'hidden'; label: string }[] = [
  { value: 'bottom-right', label: '右下角' },
  { value: 'bottom-left', label: '左下角' },
  { value: 'hidden', label: '隐藏' },
];

const pct = (v: number) => `${Math.round(v * 100)}%`;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K, className?: string, text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function createLogoSvg(): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '18');
  svg.setAttribute('height', '18');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('fill', 'currentColor');
  path.setAttribute('d', 'M21 13.5c-2.6-.2-5.1-1-7-2.4.3-2.3-.3-4.6-1.8-6.4-.3-.3-.8-.1-.8.4-.1 1.7-.7 3.3-1.8 4.4-2 .4-4.2 1.3-6.1 2.7-.4.3-.4.9 0 1.2 1.8 1.2 4 2.1 6.3 2.5-.6 1.2-1.5 2.2-2.6 2.9-.3.2-.1.7.3.7 1.8-.1 3.7-.9 5-2.3 2.7.1 5.6-.6 8.5-2 .6-.3.6-1.2 0-1.7z');
  svg.appendChild(path);
  return svg;
}

type SliderRef = { row: HTMLDivElement; input: HTMLInputElement; value: HTMLSpanElement };

function makeSlider(
  labelText: string, min: number, max: number, step: number, onInput: (v: number) => void,
): SliderRef {
  const row = el('div', 'slider-row');
  const label = el('span', 'label', labelText);
  const input = el('input', 'range');
  input.type = 'range';
  input.min = String(min);
  input.max = String(max);
  input.step = String(step);
  const value = el('span', 'value');
  input.addEventListener('input', () => {
    const n = Number(input.value);
    value.textContent = pct(n);
    onInput(n);
  });
  row.append(label, input, value);
  return { row, input, value };
}

function syncSlider(ref: SliderRef, v: number, disabled = false) {
  if (document.activeElement !== ref.input) ref.input.value = String(v);
  ref.value.textContent = pct(v);
  ref.input.disabled = disabled;
  ref.row.classList.toggle('is-disabled', disabled);
}

let current: ClaudeSettings | null = null;
let expandedSharkId: string | null = null;
let addMenuOpen = false;
let lastRosterKey = '';

const root = document.getElementById('root')!;
const card = el('div', 'modal-card');

// Build static shell
const header = el('div', 'header');
const titleWrap = el('div', 'title-wrap');
const logoBox = el('span', 'logo');
logoBox.appendChild(createLogoSvg());
const titleCol = el('div');
titleCol.append(
  el('h1', 'title', 'Claude ASCII 海洋'),
  el('p', 'subtitle', '局内实时调节鲨鱼群、配色与水波，拖动标题栏可移动'),
);
titleWrap.append(logoBox, titleCol);
const closeXBtn = el('button', 'close-btn', '×');
closeXBtn.type = 'button';
closeXBtn.title = '关闭设置 (Esc)';
closeXBtn.setAttribute('aria-label', '关闭设置');
closeXBtn.addEventListener('click', () => window.settingsHost.close());
header.append(titleWrap, closeXBtn);

const body = el('div', 'body');

// 1. Presets section
const presetSec = el('section', 'section');
presetSec.append(el('div', 'section-head', ''));
presetSec.firstChild!.appendChild(el('span', 'section-title', '快速预设'));
const presetRow = el('div', 'preset-row');
const presetA = el('button', 'preset-card');
presetA.type = 'button';
presetA.append(
  el('span', 'preset-name', '暖琥珀水墨'),
  el('span', 'preset-desc', '5 条全暖琥珀 · 24%'),
);
presetA.addEventListener('click', () => { void window.settingsHost.applyPreset('a').then(applyPayload); });

const presetB = el('button', 'preset-card');
presetB.type = 'button';
presetB.append(
  el('span', 'preset-name', '暖陶土手绘'),
  el('span', 'preset-desc', '4 条暖色 · 陶土墨'),
);
presetB.addEventListener('click', () => { void window.settingsHost.applyPreset('b').then(applyPayload); });

const presetC = el('button', 'preset-card');
presetC.type = 'button';
presetC.append(
  el('span', 'preset-name', '经典原色'),
  el('span', 'preset-desc', '5 条原色 · 含水波'),
);
presetC.addEventListener('click', () => { void window.settingsHost.applyPreset('c').then(applyPayload); });
presetRow.append(presetA, presetB, presetC);
presetSec.append(presetRow);

// 2. Ocean Life section
const oceanSec = el('section', 'section');
const oceanHead = el('div', 'section-head');
oceanHead.append(el('span', 'section-title', '海洋生物'));
const oceanToggle = el('input', 'checkbox');
oceanToggle.type = 'checkbox';
oceanToggle.setAttribute('aria-label', '启用海洋动画');
oceanToggle.addEventListener('change', () => pushPatch({ ocean: oceanToggle.checked }));
oceanHead.append(oceanToggle);
const fishSlider = makeSlider('鱼群密度', 0, DENSITY_MAX, 0.05, (v) => pushPatch({ fishDensity: v }));
oceanSec.append(oceanHead, fishSlider.row);

// 3. Sharks section
const sharkSec = el('section', 'section');
const sharkHead = el('div', 'section-head');
const sharkTitle = el('span', 'section-title', '鲨鱼');
const addWrap = el('div', 'add-wrap');
const addBtn = el('button', 'btn', '+ 添加鲨鱼');
addBtn.type = 'button';
const addMenu = el('div', 'menu');
addMenu.hidden = true;
for (const kind of SHARK_KINDS) {
  const item = el('button', 'menu-item', KIND_LABELS[kind]);
  item.type = 'button';
  item.addEventListener('click', () => {
    setAddMenu(false);
    if (!current || current.sharks.length >= MAX_SHARKS) return;
    const id = nextSharkId(current.sharks);
    expandedSharkId = id;
    pushPatch({ sharks: [...current.sharks, { id, kind, size: 0.9, tone: 'auto' }] });
  });
  addMenu.append(item);
}
addBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  if (current && current.sharks.length < MAX_SHARKS) setAddMenu(!addMenuOpen);
});
addWrap.append(addBtn, addMenu);
sharkHead.append(sharkTitle, addWrap);
const sharkList = el('div');
sharkSec.append(sharkHead, sharkList);

// 4. Appearance section
const appearSec = el('section', 'section');
const appearHead = el('div', 'section-head');
appearHead.append(el('span', 'section-title', '外观与节奏'));
const opacitySlider = makeSlider('不透明度', 0, 1, 0.01, (v) => pushPatch({ oceanStrength: v }));
const speedSlider = makeSlider('模拟速度', SPEED_MIN, SPEED_MAX, 0.05, (v) => pushPatch({ speed: v }));
const grainSlider = makeSlider('字符大小', GRAIN_MIN, GRAIN_MAX, 0.05, (v) => pushPatch({ grain: v }));

const inkRow = el('div', 'inline-row');
inkRow.append(el('span', 'label', '墨色'));
const inkSwatches = el('div', 'swatches');
const inkBtns: { value: string | null; btn: HTMLButtonElement }[] = [];
for (const preset of INK_SWATCHES) {
  const btn = el('button', 'swatch');
  btn.type = 'button';
  btn.title = preset.label;
  btn.style.background = preset.swatch;
  btn.addEventListener('click', () => pushPatch({ inkColor: preset.value }));
  inkSwatches.append(btn);
  inkBtns.push({ value: preset.value, btn });
}
const inkPicker = el('input', 'color-picker');
inkPicker.type = 'color';
inkPicker.title = '自定义墨色';
inkPicker.addEventListener('input', () => pushPatch({ inkColor: inkPicker.value.toLowerCase() }));
inkSwatches.append(inkPicker);
inkRow.append(inkSwatches);

const themeRow = el('div', 'inline-row');
themeRow.append(el('span', 'label', '深浅主题'));
const themeSeg = el('div', 'seg-group');
const themeBtns: { value: 'auto' | 'light' | 'dark'; btn: HTMLButtonElement }[] = [];
for (const mode of THEME_MODES) {
  const btn = el('button', 'seg-btn', mode.label);
  btn.type = 'button';
  btn.addEventListener('click', () => pushPatch({ theme: mode.value }));
  themeSeg.append(btn);
  themeBtns.push({ value: mode.value, btn });
}
themeRow.append(themeSeg);

const dockRow = el('div', 'inline-row');
dockRow.append(el('span', 'label', '局内按钮'));
const dockSeg = el('div', 'seg-group');
const dockBtns: { value: 'bottom-right' | 'bottom-left' | 'hidden'; btn: HTMLButtonElement }[] = [];
for (const mode of DOCK_MODES) {
  const btn = el('button', 'seg-btn', mode.label);
  btn.type = 'button';
  btn.addEventListener('click', () => pushPatch({ dockPosition: mode.value }));
  dockSeg.append(btn);
  dockBtns.push({ value: mode.value, btn });
}
dockRow.append(dockSeg);

const dockHint = el('div', 'dock-hint', '局内按钮已隐藏：随时可按 Ctrl+Alt+Shift+S 或右键系统托盘鲨鱼图标重新打开设置并恢复显示。');
dockHint.hidden = true;

appearSec.append(appearHead, opacitySlider.row, inkRow, themeRow, dockRow, dockHint, speedSlider.row, grainSlider.row);

// 5. Ripple section
const rippleSec = el('section', 'section');
const rippleHead = el('div', 'section-head');
rippleHead.append(el('span', 'section-title', '左键点击水波'));
const rippleToggle = el('input', 'checkbox');
rippleToggle.type = 'checkbox';
rippleToggle.setAttribute('aria-label', '启用左键点击水波');
rippleToggle.addEventListener('change', () => pushPatch({ ripple: rippleToggle.checked }));
rippleHead.append(rippleToggle);
const rippleSlider = makeSlider('水波强度', 0, 1, 0.02, (v) => pushPatch({ rippleStrength: v }));
rippleSec.append(rippleHead, rippleSlider.row);

const creditLine = el('p', 'credit-line', 'GPL-3.0-only · 基于 Ascii-Shark，引擎来自 ascii-sharks (drewdi) 与 Obsidian Prism (RMvdesi)');
body.append(presetSec, oceanSec, sharkSec, appearSec, rippleSec, creditLine);

// Footer
const footer = el('div', 'footer');
footer.append(el('span', 'footer-hint', 'Ctrl+Alt+Shift+S 设置 · Ctrl+Alt+Shift+O 暂停/继续'));
const actions = el('div', 'footer-actions');
const resetBtn = el('button', 'btn', '恢复方案 A');
resetBtn.type = 'button';
resetBtn.addEventListener('click', () => {
  expandedSharkId = null;
  void window.settingsHost.applyPreset('a').then(applyPayload);
});
const doneBtn = el('button', 'btn btn-primary', '完成');
doneBtn.type = 'button';
doneBtn.addEventListener('click', () => window.settingsHost.close());
actions.append(resetBtn, doneBtn);
footer.append(actions);

card.append(header, body, footer);
root.append(card);

function setAddMenu(open: boolean) {
  addMenuOpen = open;
  addMenu.hidden = !open;
}

function pushPatch(patch: Partial<ClaudeSettings>) {
  if (current) {
    current = { ...current, ...patch };
    render();
  }
  void window.settingsHost.update(patch).then(applyPayload);
}

function renderSharkList() {
  if (!current) return;
  const s = current;
  sharkTitle.textContent = `鲨鱼 ${s.sharks.length}/${MAX_SHARKS}`;
  addBtn.disabled = !s.ocean || s.sharks.length >= MAX_SHARKS;
  if (addBtn.disabled) setAddMenu(false);

  const key = `${s.ocean ? 1 : 0}|${expandedSharkId || ''}|${s.sharks.map((x) => `${x.id}:${x.kind}:${x.tone}`).join(',')}`;
  if (key === lastRosterKey) {
    for (const entry of s.sharks) {
      const sizeEl = sharkList.querySelector<HTMLElement>(`[data-size="${entry.id}"]`);
      if (sizeEl) sizeEl.textContent = pct(entry.size);
    }
    return;
  }
  lastRosterKey = key;
  sharkList.textContent = '';

  if (!s.sharks.length) {
    sharkList.append(el('div', 'empty', '还没有鲨鱼，点击右上角添加一条'));
    return;
  }

  s.sharks.forEach((entry, idx) => {
    const isOpen = expandedSharkId === entry.id;
    const wrap = el('div', idx === 0 ? 'shark-item is-first' : 'shark-item');
    if (!s.ocean) wrap.classList.add('is-disabled');

    const row = el('div', 'shark-row');
    const dot = el('span', 'dot');
    dot.style.background = TONE_SWATCH[entry.tone];

    const nameBtn = el('button', 'shark-name', KIND_LABELS[entry.kind]);
    nameBtn.type = 'button';
    nameBtn.disabled = !s.ocean;
    nameBtn.addEventListener('click', () => {
      expandedSharkId = expandedSharkId === entry.id ? null : entry.id;
      renderSharkList();
    });

    const sizeTag = el('span', 'value', pct(entry.size));
    sizeTag.dataset.size = entry.id;

    const chevBtn = el('button', 'icon-btn');
    chevBtn.type = 'button';
    chevBtn.disabled = !s.ocean;
    chevBtn.title = isOpen ? '收起' : '展开';
    const chev = el('span', isOpen ? 'chev is-open' : 'chev', '▾');
    chevBtn.append(chev);
    chevBtn.addEventListener('click', () => {
      expandedSharkId = expandedSharkId === entry.id ? null : entry.id;
      renderSharkList();
    });

    const delBtn = el('button', 'icon-btn', '×');
    delBtn.type = 'button';
    delBtn.disabled = !s.ocean;
    delBtn.title = '移除这条鲨鱼';
    delBtn.addEventListener('click', () => {
      if (expandedSharkId === entry.id) expandedSharkId = null;
      pushPatch({ sharks: s.sharks.filter((item) => item.id !== entry.id) });
    });

    row.append(dot, nameBtn, sizeTag, chevBtn, delBtn);
    wrap.append(row);

    if (isOpen && s.ocean) {
      const detail = el('div', 'shark-detail');
      const sizeSlider = makeSlider('体型', SIZE_MIN, SIZE_MAX, 0.02, (v) => {
        if (!current) return;
        pushPatch({
          sharks: current.sharks.map((item) => (item.id === entry.id ? { ...item, size: v } : item)),
        });
      });
      syncSlider(sizeSlider, entry.size, false);

      const toneRow = el('div', 'inline-row');
      toneRow.append(el('span', 'label', '配色'));
      const swatches = el('div', 'swatches');
      for (const tone of SHARK_TONES) {
        const btn = el('button', 'swatch');
        btn.type = 'button';
        btn.title = TONE_LABELS[tone];
        btn.style.background = TONE_SWATCH[tone];
        btn.classList.toggle('is-active', entry.tone === tone);
        btn.addEventListener('click', () => {
          if (!current) return;
          pushPatch({
            sharks: current.sharks.map((item) => (item.id === entry.id ? { ...item, tone } : item)),
          });
        });
        swatches.append(btn);
      }
      toneRow.append(swatches);
      detail.append(sizeSlider.row, toneRow);
      wrap.append(detail);
    }

    sharkList.append(wrap);
  });
}

function render() {
  if (!current) return;
  const s = current;
  oceanToggle.checked = s.ocean;
  syncSlider(fishSlider, s.fishDensity, !s.ocean);
  syncSlider(opacitySlider, s.oceanStrength, !s.ocean);
  syncSlider(speedSlider, s.speed, !s.ocean);
  syncSlider(grainSlider, s.grain, !s.ocean);

  for (const { value, btn } of inkBtns) {
    btn.classList.toggle('is-active', s.inkColor === value);
    btn.disabled = !s.ocean;
  }
  inkPicker.value = s.inkColor || '#d97757';
  inkPicker.disabled = !s.ocean;
  inkRow.classList.toggle('is-disabled', !s.ocean);

  for (const { value, btn } of themeBtns) {
    btn.classList.toggle('is-active', s.theme === value);
  }
  for (const { value, btn } of dockBtns) {
    btn.classList.toggle('is-active', s.dockPosition === value);
  }
  dockHint.hidden = s.dockPosition !== 'hidden';

  rippleToggle.checked = s.ripple;
  syncSlider(rippleSlider, s.rippleStrength, !s.ripple);
  renderSharkList();
}

function applyPayload(payload: SettingsPayload) {
  if (!payload || !payload.config) return;
  document.documentElement.setAttribute('data-theme', payload.resolvedTheme === 'dark' ? 'dark' : 'light');
  current = payload.config;
  render();
}

document.addEventListener('click', (e) => {
  if (addMenuOpen && !addWrap.contains(e.target as Node)) setAddMenu(false);
});
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (addMenuOpen) setAddMenu(false);
    else window.settingsHost.close();
  }
});

window.settingsHost.onChange(applyPayload);
void window.settingsHost.get().then(applyPayload);
