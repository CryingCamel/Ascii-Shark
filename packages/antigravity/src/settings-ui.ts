/**
 * 2026-11-28: Vanilla DOM settings modal + Antigravity Settings → Appearance
 * embedded card for ASCII Shark. Full feature parity with DSH ASCII Shark:
 * ocean toggle, fish density, 0–8 individual sharks (species / size / tone),
 * opacity, ink color presets + picker, speed, glyph scale, click ripples,
 * reset to defaults, and Obsidian Prism ripple coexistence notice.
 */
import {
  DENSITY_MAX,
  DEFAULT_SETTINGS,
  GRAIN_MAX,
  GRAIN_MIN,
  MAX_SHARKS,
  nextSharkId,
  SHARK_KINDS,
  SHARK_TONES,
  SIZE_MAX,
  SIZE_MIN,
  SPEED_MAX,
  SPEED_MIN,
  settingsEqual,
  type SettingsStore,
  type SharkEntry,
  type SharkSettings,
  type SharkTone,
} from './settings';
import type { SharkKind } from '../vendor/ascii-sharks/src/world';
import { isObsidianPrismRippleActive } from './scene';

const SHARK_SVG = `<svg viewBox="0 0 128 128" width="22" height="22" fill="none" shape-rendering="crispEdges" aria-hidden="true">
  <rect x="6" y="6" width="116" height="116" rx="18" fill="#0D1117" stroke="#475569" stroke-width="4"/>
  <path d="M8 24C8 14 14 8 24 8H104C114 8 120 14 120 24V30H8V24Z" fill="#161B22"/>
  <rect x="8" y="30" width="112" height="2" fill="#2A3444"/>
  <rect x="19" y="17" width="4" height="4" fill="#4E5B6E"/>
  <rect x="27" y="17" width="4" height="4" fill="#4E5B6E"/>
  <rect x="35" y="17" width="4" height="4" fill="#4E5B6E"/>
  <rect x="59" y="42" width="10" height="5" fill="#79C0FF"/>
  <rect x="54" y="47" width="15" height="5" fill="#79C0FF"/>
  <rect x="49" y="52" width="20" height="5" fill="#58A6FF"/>
  <rect x="104" y="52" width="5" height="5" fill="#79C0FF"/>
  <rect x="99" y="57" width="10" height="5" fill="#58A6FF"/>
  <rect x="94" y="62" width="10" height="5" fill="#58A6FF"/>
  <rect x="94" y="77" width="10" height="5" fill="#2F81F7"/>
  <rect x="99" y="82" width="10" height="5" fill="#2F81F7"/>
  <rect x="39" y="57" width="40" height="5" fill="#79C0FF"/>
  <rect x="29" y="62" width="60" height="5" fill="#58A6FF"/>
  <rect x="24" y="67" width="75" height="5" fill="#58A6FF"/>
  <rect x="19" y="72" width="80" height="5" fill="#388BFD"/>
  <rect x="34" y="67" width="5" height="5" fill="#0D1117"/>
  <rect x="24" y="77" width="55" height="5" fill="#DCEEFF"/>
  <rect x="79" y="77" width="10" height="5" fill="#388BFD"/>
  <rect x="34" y="82" width="40" height="5" fill="#BFDFFF"/>
  <rect x="54" y="82" width="10" height="5" fill="#2F81F7"/>
  <rect x="49" y="87" width="15" height="5" fill="#1F6FEB"/>
  <rect x="19" y="102" width="12" height="3" fill="#388BFD" fill-opacity="0.8"/>
  <rect x="44" y="102" width="12" height="3" fill="#58A6FF" fill-opacity="0.85"/>
  <rect x="70" y="102" width="12" height="3" fill="#388BFD" fill-opacity="0.8"/>
  <rect x="94" y="102" width="12" height="3" fill="#58A6FF" fill-opacity="0.85"/>
</svg>`;

function detectZh(): boolean {
  const htmlLang = (document.documentElement.lang || '').toLowerCase();
  if (htmlLang.startsWith('zh')) return true;
  if (document.querySelector('[data-agy-hans-ui]')) return true;
  const nav = (navigator.language || '').toLowerCase();
  return nav.startsWith('zh');
}

const I18N = {
  zh: {
    title: 'ASCII 海洋',
    subtitle: '整窗字符海洋与鲨鱼群设置，修改即时生效',
    oceanSection: '海洋生物',
    fishDensity: '鱼群密度',
    sharksSection: (n: number, max: number) => `鲨鱼 ${n}/${max}`,
    addShark: '添加鲨鱼',
    noSharks: '还没有鲨鱼，点击右上角添加一条',
    size: '体型',
    tone: '配色',
    appearanceSection: '外观',
    opacity: '不透明度',
    inkColor: '墨色',
    customColor: '自定义墨色',
    speed: '速度',
    grain: '字符大小',
    rippleSection: '点击水波',
    rippleStrength: '水波强度',
    prismRippleTip: '检测到 Obsidian Prism 水波已开启，可按需关闭此处水波以避免两层波纹叠加。',
    reset: '恢复默认',
    done: '完成',
    close: '关闭',
    customize: '自定义设置…',
    shortcutHint: 'Ctrl+Alt+Shift+S 打开设置 · Ctrl+Alt+Shift+O 暂停/继续',
    toastPaused: 'ASCII 海洋已暂停',
    toastResumed: 'ASCII 海洋已恢复',
    summary: (s: SharkSettings) =>
      s.ocean
        ? `${s.sharks.length} 条鲨鱼 · ${Math.round(s.oceanStrength * 100)}% 不透明度 · 水波${s.ripple ? '开' : '关'}`
        : `海洋已暂停 · 水波${s.ripple ? '开' : '关'}`,
    kinds: {
      classic: '经典鲨',
      hammerhead: '锤头鲨',
      greathammer: '双髻鲨',
      tiger: '虎鲨',
      zebra: '斑马鲨',
      mako: '尖吻鲭鲨',
      thresher: '长尾鲨',
      nurse: '护士鲨',
    } as Record<SharkKind, string>,
    tones: {
      auto: '原色',
      teal: '青碧',
      indigo: '靛蓝',
      violet: '紫',
      amber: '琥珀',
      coral: '珊瑚',
    } as Record<SharkTone, string>,
    inkPresets: [
      { value: null, name: '跟随主题', swatch: 'linear-gradient(135deg, #10151b 0 50%, #f4f7fa 50% 100%)' },
      { value: '#59c9d6', name: '青碧', swatch: '#59c9d6' },
      { value: '#7f96ff', name: '靛蓝', swatch: '#7f96ff' },
      { value: '#b58cff', name: '紫', swatch: '#b58cff' },
      { value: '#e0a760', name: '琥珀', swatch: '#e0a760' },
      { value: '#e08a8a', name: '珊瑚', swatch: '#e08a8a' },
    ],
  },
  en: {
    title: 'ASCII Ocean',
    subtitle: 'Full-window ASCII ocean & shark school controls (live preview)',
    oceanSection: 'Ocean Life',
    fishDensity: 'Fish School',
    sharksSection: (n: number, max: number) => `Sharks ${n}/${max}`,
    addShark: 'Add Shark',
    noSharks: 'No sharks yet — click Add Shark above',
    size: 'Body Size',
    tone: 'Tone',
    appearanceSection: 'Appearance',
    opacity: 'Opacity',
    inkColor: 'Ink Tint',
    customColor: 'Custom ink color',
    speed: 'Speed',
    grain: 'Glyph Scale',
    rippleSection: 'Click Ripple',
    rippleStrength: 'Ripple Intensity',
    prismRippleTip: 'Obsidian Prism click ripple is active; disable this toggle if you prefer not to stack two ripple layers.',
    reset: 'Reset Defaults',
    done: 'Done',
    close: 'Close',
    customize: 'Customize…',
    shortcutHint: 'Ctrl+Alt+Shift+S Settings · Ctrl+Alt+Shift+O Pause/Resume',
    toastPaused: 'ASCII Ocean paused',
    toastResumed: 'ASCII Ocean resumed',
    summary: (s: SharkSettings) =>
      s.ocean
        ? `${s.sharks.length} sharks · ${Math.round(s.oceanStrength * 100)}% opacity · Ripple ${s.ripple ? 'On' : 'Off'}`
        : `Ocean paused · Ripple ${s.ripple ? 'On' : 'Off'}`,
    kinds: {
      classic: 'Classic Shark',
      hammerhead: 'Hammerhead',
      greathammer: 'Great Hammerhead',
      tiger: 'Tiger Shark',
      zebra: 'Zebra Shark',
      mako: 'Shortfin Mako',
      thresher: 'Thresher Shark',
      nurse: 'Nurse Shark',
    } as Record<SharkKind, string>,
    tones: {
      auto: 'Original',
      teal: 'Teal',
      indigo: 'Indigo',
      violet: 'Violet',
      amber: 'Amber',
      coral: 'Coral',
    } as Record<SharkTone, string>,
    inkPresets: [
      { value: null, name: 'Follow Theme', swatch: 'linear-gradient(135deg, #10151b 0 50%, #f4f7fa 50% 100%)' },
      { value: '#59c9d6', name: 'Teal', swatch: '#59c9d6' },
      { value: '#7f96ff', name: 'Indigo', swatch: '#7f96ff' },
      { value: '#b58cff', name: 'Violet', swatch: '#b58cff' },
      { value: '#e0a760', name: 'Amber', swatch: '#e0a760' },
      { value: '#e08a8a', name: 'Coral', swatch: '#e08a8a' },
    ],
  },
};

const TONE_SWATCH: Record<SharkTone, string> = {
  auto: 'linear-gradient(135deg, #1b2027 0 50%, #e9eef5 50% 100%)',
  teal: '#57b8c2',
  indigo: '#6383e0',
  violet: '#a173dd',
  amber: '#d9a054',
  coral: '#d98383',
};

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  node.setAttribute('data-ag-as-owned', '1');
  return node;
}

const pct = (v: number) => `${Math.round(v * 100)}%`;

export class SettingsUiController {
  private readonly backdrop: HTMLDivElement;
  private readonly modal: HTMLDivElement;
  private readonly toast: HTMLDivElement;
  private toastTimer = 0;
  private open = false;
  private openSharkId: string | null = null;
  private addMenuOpen = false;
  private lastRosterStruct = '';
  private offSettings: () => void;
  private settingsDialogObserver: MutationObserver;
  private dialogScanTimer = 0;
  private disposed = false;

  // Live control refs updated in-place so dragging sliders never loses focus
  private refs: {
    oceanToggle?: HTMLInputElement;
    fishRow?: HTMLDivElement;
    fishInput?: HTMLInputElement;
    fishValue?: HTMLSpanElement;
    sharksTitle?: HTMLSpanElement;
    addBtn?: HTMLButtonElement;
    addMenu?: HTMLDivElement;
    sharkList?: HTMLDivElement;
    strengthRow?: HTMLDivElement;
    strengthInput?: HTMLInputElement;
    strengthValue?: HTMLSpanElement;
    inkRow?: HTMLDivElement;
    inkButtons?: Array<{ value: string | null; btn: HTMLButtonElement }>;
    inkPicker?: HTMLInputElement;
    speedRow?: HTMLDivElement;
    speedInput?: HTMLInputElement;
    speedValue?: HTMLSpanElement;
    grainRow?: HTMLDivElement;
    grainInput?: HTMLInputElement;
    grainValue?: HTMLSpanElement;
    rippleToggle?: HTMLInputElement;
    rippleRow?: HTMLDivElement;
    rippleInput?: HTMLInputElement;
    rippleValue?: HTMLSpanElement;
    prismTip?: HTMLDivElement;
    resetBtn?: HTMLButtonElement;
  } = {};

  constructor(private readonly store: SettingsStore) {
    this.backdrop = el('div', 'ag-as-backdrop');
    this.backdrop.id = 'ag-as-settings-backdrop';
    this.backdrop.hidden = true;

    this.modal = el('div', 'ag-as-modal');
    this.modal.id = 'ag-as-settings-modal';
    this.modal.setAttribute('role', 'dialog');
    this.modal.setAttribute('aria-modal', 'true');
    this.modal.setAttribute('aria-label', this.t().title);
    this.backdrop.appendChild(this.modal);

    this.backdrop.addEventListener('mousedown', (e) => {
      if (e.target === this.backdrop) this.closeModal();
    });

    this.toast = el('div', 'ag-as-toast');
    this.toast.id = 'ag-as-toast';
    this.toast.hidden = true;

    document.body.appendChild(this.backdrop);
    document.body.appendChild(this.toast);

    this.buildModalShell();
    this.syncModal(this.store.get());

    this.offSettings = this.store.subscribe((next) => {
      this.syncModal(next);
      this.syncAppearanceCard();
    });

    window.addEventListener('keydown', this.onKeyDown, true);
    document.addEventListener('mousedown', this.onDocMouseDown, true);

    this.settingsDialogObserver = new MutationObserver(() => {
      if (this.dialogScanTimer) return;
      this.dialogScanTimer = window.setTimeout(() => {
        this.dialogScanTimer = 0;
        this.mountOrSyncAppearanceCard();
      }, 140);
    });
    this.settingsDialogObserver.observe(document.body, { childList: true, subtree: true });
    this.mountOrSyncAppearanceCard();
  }

  private t() {
    return detectZh() ? I18N.zh : I18N.en;
  }

  isOpen(): boolean {
    return this.open;
  }

  openModal() {
    if (this.disposed) return;
    this.open = true;
    this.backdrop.hidden = false;
    this.syncModal(this.store.get());
  }

  closeModal() {
    if (!this.open) return;
    this.open = false;
    this.addMenuOpen = false;
    if (this.refs.addMenu) this.refs.addMenu.hidden = true;
    if (this.refs.addBtn) this.refs.addBtn.setAttribute('aria-expanded', 'false');
    this.backdrop.hidden = true;
  }

  toggleModal() {
    if (this.open) this.closeModal();
    else this.openModal();
  }

  showToast(message: string) {
    if (this.disposed) return;
    this.toast.textContent = message;
    this.toast.hidden = false;
    this.toast.classList.add('is-visible');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toast.classList.remove('is-visible');
      this.toastTimer = window.setTimeout(() => {
        this.toast.hidden = true;
      }, 180);
    }, 1500);
  }

  private onKeyDown = (event: KeyboardEvent) => {
    if (this.disposed) return;
    if (event.key === 'Escape') {
      if (this.addMenuOpen) {
        this.addMenuOpen = false;
        if (this.refs.addMenu) this.refs.addMenu.hidden = true;
        if (this.refs.addBtn) this.refs.addBtn.setAttribute('aria-expanded', 'false');
        event.stopPropagation();
        return;
      }
      if (this.open) {
        this.closeModal();
        event.stopPropagation();
        return;
      }
    }
    if (event.ctrlKey && event.altKey && event.shiftKey && !event.metaKey) {
      const key = event.key.toLowerCase();
      if (key === 's') {
        event.preventDefault();
        event.stopPropagation();
        this.toggleModal();
      } else if (key === 'o') {
        event.preventDefault();
        event.stopPropagation();
        const nextOcean = !this.store.get().ocean;
        this.store.set({ ocean: nextOcean });
        const t = this.t();
        this.showToast(nextOcean ? t.toastResumed : t.toastPaused);
      }
    }
  };

  private onDocMouseDown = (event: MouseEvent) => {
    if (!this.addMenuOpen) return;
    const target = event.target as Node | null;
    if (
      target &&
      (this.refs.addMenu?.contains(target) || this.refs.addBtn?.contains(target))
    ) {
      return;
    }
    this.addMenuOpen = false;
    if (this.refs.addMenu) this.refs.addMenu.hidden = true;
    if (this.refs.addBtn) this.refs.addBtn.setAttribute('aria-expanded', 'false');
  };

  private makeSliderRow(
    id: string,
    label: string,
    min: number,
    max: number,
    step: number,
    onInput: (val: number) => void,
  ) {
    const row = el('div', 'ag-as-slider-row');
    const lbl = el('label', 'ag-as-label', label);
    lbl.htmlFor = id;
    const input = el('input', 'ag-as-range');
    input.id = id;
    input.type = 'range';
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.addEventListener('input', () => onInput(Number(input.value)));
    const val = el('span', 'ag-as-value');
    row.append(lbl, input, val);
    return { row, input, val };
  }

  private buildModalShell() {
    const t = this.t();
    this.modal.replaceChildren();

    // Header
    const header = el('div', 'ag-as-header');
    const titleWrap = el('div', 'ag-as-title-wrap');
    const icon = el('span', 'ag-as-logo');
    icon.innerHTML = SHARK_SVG;
    const titleText = el('div');
    titleText.append(el('h2', 'ag-as-title', t.title), el('p', 'ag-as-subtitle', t.subtitle));
    titleWrap.append(icon, titleText);
    const closeBtn = el('button', 'ag-as-icon-btn', '×');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', t.close);
    closeBtn.addEventListener('click', () => this.closeModal());
    header.append(titleWrap, closeBtn);

    const body = el('div', 'ag-as-body');

    // 1. Ocean Life section
    const secOcean = el('section', 'ag-as-section');
    const oceanHead = el('div', 'ag-as-section-head');
    oceanHead.append(el('span', 'ag-as-section-title', t.oceanSection));
    const oceanToggle = el('input', 'ag-as-checkbox');
    oceanToggle.type = 'checkbox';
    oceanToggle.setAttribute('aria-label', t.oceanSection);
    oceanToggle.addEventListener('change', () => this.store.set({ ocean: oceanToggle.checked }));
    oceanHead.append(oceanToggle);
    const fish = this.makeSliderRow('ag-as-fish', t.fishDensity, 0, DENSITY_MAX * 100, 5, (v) =>
      this.store.set({ fishDensity: v / 100 }),
    );
    secOcean.append(oceanHead, fish.row);
    this.refs.oceanToggle = oceanToggle;
    this.refs.fishRow = fish.row;
    this.refs.fishInput = fish.input;
    this.refs.fishValue = fish.val;

    // 2. Sharks section
    const secSharks = el('section', 'ag-as-section');
    const sharksHead = el('div', 'ag-as-section-head');
    const sharksTitle = el('span', 'ag-as-section-title');
    const addWrap = el('div', 'ag-as-add-wrap');
    const addBtn = el('button', 'ag-as-btn');
    addBtn.type = 'button';
    addBtn.setAttribute('aria-haspopup', 'listbox');
    addBtn.setAttribute('aria-expanded', 'false');
    addBtn.innerHTML = `${t.addShark}<span aria-hidden="true" style="font-size:11px;opacity:.65">▾</span>`;
    const addMenu = el('div', 'ag-as-menu');
    addMenu.setAttribute('role', 'listbox');
    addMenu.hidden = true;
    for (const kind of SHARK_KINDS) {
      const opt = el('button', 'ag-as-menu-item', t.kinds[kind]);
      opt.type = 'button';
      opt.setAttribute('role', 'option');
      opt.addEventListener('click', () => {
        this.addMenuOpen = false;
        addMenu.hidden = true;
        addBtn.setAttribute('aria-expanded', 'false');
        const cur = this.store.get();
        if (cur.sharks.length >= MAX_SHARKS) return;
        const entry: SharkEntry = {
          id: nextSharkId(cur.sharks),
          kind,
          size: 1,
          tone: 'auto',
        };
        this.openSharkId = entry.id;
        this.store.set({ sharks: [...cur.sharks, entry] });
      });
      addMenu.append(opt);
    }
    addBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.addMenuOpen = !this.addMenuOpen;
      addMenu.hidden = !this.addMenuOpen;
      addBtn.setAttribute('aria-expanded', String(this.addMenuOpen));
    });
    addWrap.append(addBtn, addMenu);
    sharksHead.append(sharksTitle, addWrap);
    const sharkList = el('div', 'ag-as-shark-list');
    secSharks.append(sharksHead, sharkList);
    this.refs.sharksTitle = sharksTitle;
    this.refs.addBtn = addBtn;
    this.refs.addMenu = addMenu;
    this.refs.sharkList = sharkList;

    // 3. Appearance section
    const secApp = el('section', 'ag-as-section');
    const appHead = el('div', 'ag-as-section-head');
    appHead.append(el('span', 'ag-as-section-title', t.appearanceSection));
    const strength = this.makeSliderRow('ag-as-strength', t.opacity, 0, 100, 1, (v) =>
      this.store.set({ oceanStrength: v / 100 }),
    );
    const inkRow = el('div', 'ag-as-ink-row');
    inkRow.append(el('span', 'ag-as-label', t.inkColor));
    const inkSwatches = el('div', 'ag-as-swatches');
    const inkButtons: Array<{ value: string | null; btn: HTMLButtonElement }> = [];
    for (const preset of t.inkPresets) {
      const btn = el('button', 'ag-as-swatch');
      btn.type = 'button';
      btn.title = preset.name;
      btn.setAttribute('aria-label', preset.name);
      btn.style.background = preset.swatch;
      btn.addEventListener('click', () => this.store.set({ inkColor: preset.value }));
      inkSwatches.append(btn);
      inkButtons.push({ value: preset.value, btn });
    }
    const inkPicker = el('input', 'ag-as-color-picker');
    inkPicker.type = 'color';
    inkPicker.title = t.customColor;
    inkPicker.setAttribute('aria-label', t.customColor);
    inkPicker.addEventListener('input', () => this.store.set({ inkColor: inkPicker.value }));
    inkSwatches.append(inkPicker);
    inkRow.append(inkSwatches);

    const speed = this.makeSliderRow(
      'ag-as-speed',
      t.speed,
      SPEED_MIN * 100,
      SPEED_MAX * 100,
      5,
      (v) => this.store.set({ speed: v / 100 }),
    );
    const grain = this.makeSliderRow(
      'ag-as-grain',
      t.grain,
      GRAIN_MIN * 100,
      GRAIN_MAX * 100,
      5,
      (v) => this.store.set({ grain: v / 100 }),
    );
    secApp.append(appHead, strength.row, inkRow, speed.row, grain.row);
    this.refs.strengthRow = strength.row;
    this.refs.strengthInput = strength.input;
    this.refs.strengthValue = strength.val;
    this.refs.inkRow = inkRow;
    this.refs.inkButtons = inkButtons;
    this.refs.inkPicker = inkPicker;
    this.refs.speedRow = speed.row;
    this.refs.speedInput = speed.input;
    this.refs.speedValue = speed.val;
    this.refs.grainRow = grain.row;
    this.refs.grainInput = grain.input;
    this.refs.grainValue = grain.val;

    // 4. Click Ripple section
    const secRipple = el('section', 'ag-as-section');
    const rippleHead = el('div', 'ag-as-section-head');
    rippleHead.append(el('span', 'ag-as-section-title', t.rippleSection));
    const rippleToggle = el('input', 'ag-as-checkbox');
    rippleToggle.type = 'checkbox';
    rippleToggle.setAttribute('aria-label', t.rippleSection);
    rippleToggle.addEventListener('change', () => this.store.set({ ripple: rippleToggle.checked }));
    rippleHead.append(rippleToggle);
    const rippleSlider = this.makeSliderRow(
      'ag-as-ripple-strength',
      t.rippleStrength,
      0,
      100,
      1,
      (v) => this.store.set({ rippleStrength: v / 100 }),
    );
    const prismTip = el('div', 'ag-as-hint', t.prismRippleTip);
    prismTip.hidden = true;
    secRipple.append(rippleHead, rippleSlider.row, prismTip);
    this.refs.rippleToggle = rippleToggle;
    this.refs.rippleRow = rippleSlider.row;
    this.refs.rippleInput = rippleSlider.input;
    this.refs.rippleValue = rippleSlider.val;
    this.refs.prismTip = prismTip;

    body.append(secOcean, secSharks, secApp, secRipple);

    // Footer
    const footer = el('div', 'ag-as-footer');
    const hint = el('span', 'ag-as-footer-hint', t.shortcutHint);
    const actions = el('div', 'ag-as-footer-actions');
    const resetBtn = el('button', 'ag-as-btn', t.reset);
    resetBtn.type = 'button';
    resetBtn.addEventListener('click', () => {
      this.openSharkId = null;
      this.store.reset();
    });
    const doneBtn = el('button', 'ag-as-btn ag-as-btn-primary', t.done);
    doneBtn.type = 'button';
    doneBtn.addEventListener('click', () => this.closeModal());
    actions.append(resetBtn, doneBtn);
    footer.append(hint, actions);
    this.refs.resetBtn = resetBtn;

    this.modal.append(header, body, footer);
  }

  private syncModal(s: SharkSettings) {
    const t = this.t();
    const off = !s.ocean;

    if (this.refs.oceanToggle) this.refs.oceanToggle.checked = s.ocean;
    if (this.refs.fishRow) this.refs.fishRow.classList.toggle('is-disabled', off);
    if (this.refs.fishInput) {
      this.refs.fishInput.disabled = off;
      this.refs.fishInput.value = String(Math.round(s.fishDensity * 100));
    }
    if (this.refs.fishValue) this.refs.fishValue.textContent = pct(s.fishDensity);

    if (this.refs.sharksTitle) {
      this.refs.sharksTitle.textContent = t.sharksSection(s.sharks.length, MAX_SHARKS);
    }
    if (this.refs.addBtn) {
      this.refs.addBtn.disabled = off || s.sharks.length >= MAX_SHARKS;
    }

    this.syncSharkList(s, off);

    if (this.refs.strengthRow) this.refs.strengthRow.classList.toggle('is-disabled', off);
    if (this.refs.strengthInput) {
      this.refs.strengthInput.disabled = off;
      this.refs.strengthInput.value = String(Math.round(s.oceanStrength * 100));
    }
    if (this.refs.strengthValue) this.refs.strengthValue.textContent = pct(s.oceanStrength);

    if (this.refs.inkRow) this.refs.inkRow.classList.toggle('is-disabled', off);
    for (const item of this.refs.inkButtons || []) {
      item.btn.disabled = off;
      const active = s.inkColor === item.value;
      item.btn.classList.toggle('is-active', active);
      item.btn.setAttribute('aria-pressed', String(active));
    }
    if (this.refs.inkPicker) {
      this.refs.inkPicker.disabled = off;
      this.refs.inkPicker.value = s.inkColor ?? '#6b7280';
    }

    if (this.refs.speedRow) this.refs.speedRow.classList.toggle('is-disabled', off);
    if (this.refs.speedInput) {
      this.refs.speedInput.disabled = off;
      this.refs.speedInput.value = String(Math.round(s.speed * 100));
    }
    if (this.refs.speedValue) this.refs.speedValue.textContent = pct(s.speed);

    if (this.refs.grainRow) this.refs.grainRow.classList.toggle('is-disabled', off);
    if (this.refs.grainInput) {
      this.refs.grainInput.disabled = off;
      this.refs.grainInput.value = String(Math.round(s.grain * 100));
    }
    if (this.refs.grainValue) this.refs.grainValue.textContent = pct(s.grain);

    if (this.refs.rippleToggle) this.refs.rippleToggle.checked = s.ripple;
    if (this.refs.rippleRow) this.refs.rippleRow.classList.toggle('is-disabled', !s.ripple);
    if (this.refs.rippleInput) {
      this.refs.rippleInput.disabled = !s.ripple;
      this.refs.rippleInput.value = String(Math.round(s.rippleStrength * 100));
    }
    if (this.refs.rippleValue) this.refs.rippleValue.textContent = pct(s.rippleStrength);
    if (this.refs.prismTip) {
      this.refs.prismTip.hidden = !(s.ripple && isObsidianPrismRippleActive());
    }

    if (this.refs.resetBtn) {
      const defaults: SharkSettings = {
        ...DEFAULT_SETTINGS,
        sharks: DEFAULT_SETTINGS.sharks.map((e) => ({ ...e })),
      };
      this.refs.resetBtn.disabled = settingsEqual(s, defaults);
    }
  }

  private syncSharkList(s: SharkSettings, off: boolean) {
    const list = this.refs.sharkList;
    if (!list) return;
    list.classList.toggle('is-disabled', off);

    const struct = `${s.sharks.map((e) => `${e.id}:${e.kind}`).join('|')}#${this.openSharkId || ''}`;
    if (struct !== this.lastRosterStruct) {
      this.lastRosterStruct = struct;
      this.rebuildSharkList(s, off);
      return;
    }

    // Update live values in-place without rebuilding DOM during size slider drag
    for (const entry of s.sharks) {
      const row = list.querySelector<HTMLElement>(`[data-shark-id="${CSS.escape(entry.id)}"]`);
      if (!row) continue;
      const dot = row.querySelector<HTMLElement>('.ag-as-dot');
      if (dot) {
        dot.style.background =
          entry.tone === 'auto' ? 'var(--ag-as-dot-auto)' : TONE_SWATCH[entry.tone];
      }
      const sizeText = row.querySelector<HTMLElement>('.ag-as-shark-pct');
      if (sizeText) sizeText.textContent = pct(entry.size);
      const slider = row.querySelector<HTMLInputElement>('.ag-as-shark-size-input');
      if (slider) {
        slider.disabled = off;
        slider.value = String(Math.round(entry.size * 100));
      }
      const sliderVal = row.querySelector<HTMLElement>('.ag-as-shark-size-val');
      if (sliderVal) sliderVal.textContent = pct(entry.size);
      row.querySelectorAll<HTMLButtonElement>('[data-tone]').forEach((btn) => {
        btn.disabled = off;
        const active = btn.dataset.tone === entry.tone;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', String(active));
      });
      row.querySelectorAll<HTMLButtonElement>('.ag-as-shark-action').forEach((btn) => {
        btn.disabled = off;
      });
    }
  }

  private rebuildSharkList(s: SharkSettings, off: boolean) {
    const list = this.refs.sharkList;
    if (!list) return;
    const t = this.t();
    list.replaceChildren();

    if (s.sharks.length === 0) {
      list.append(el('div', 'ag-as-empty', t.noSharks));
      return;
    }

    s.sharks.forEach((entry, index) => {
      const wrap = el('div', index === 0 ? 'ag-as-shark-item is-first' : 'ag-as-shark-item');
      wrap.dataset.sharkId = entry.id;
      const isOpen = this.openSharkId === entry.id;

      const row = el('div', 'ag-as-shark-row');
      const dot = el('span', 'ag-as-dot');
      dot.style.background =
        entry.tone === 'auto' ? 'var(--ag-as-dot-auto)' : TONE_SWATCH[entry.tone];

      const nameBtn = el('button', 'ag-as-shark-name ag-as-shark-action', t.kinds[entry.kind]);
      nameBtn.type = 'button';
      nameBtn.disabled = off;
      nameBtn.setAttribute('aria-expanded', String(isOpen));
      const toggle = () => {
        this.openSharkId = this.openSharkId === entry.id ? null : entry.id;
        this.lastRosterStruct = '';
        this.syncModal(this.store.get());
      };
      nameBtn.addEventListener('click', toggle);

      const pctSpan = el('span', 'ag-as-value ag-as-shark-pct', pct(entry.size));

      const chevBtn = el('button', 'ag-as-icon-btn ag-as-shark-action');
      chevBtn.type = 'button';
      chevBtn.disabled = off;
      chevBtn.innerHTML = `<span style="display:inline-block;font-size:11px;transform:${isOpen ? 'rotate(180deg)' : 'none'};transition:transform .14s ease">▾</span>`;
      chevBtn.addEventListener('click', toggle);

      const rmBtn = el('button', 'ag-as-icon-btn ag-as-shark-action', '×');
      rmBtn.type = 'button';
      rmBtn.disabled = off;
      rmBtn.addEventListener('click', () => {
        const cur = this.store.get();
        if (this.openSharkId === entry.id) this.openSharkId = null;
        this.store.set({ sharks: cur.sharks.filter((item) => item.id !== entry.id) });
      });

      row.append(dot, nameBtn, pctSpan, chevBtn, rmBtn);
      wrap.append(row);

      if (isOpen) {
        const detail = el('div', 'ag-as-shark-detail');
        const sizeRow = el('div', 'ag-as-slider-row');
        const sizeLbl = el('label', 'ag-as-label', t.size);
        const sizeId = `ag-as-size-${entry.id}`;
        sizeLbl.htmlFor = sizeId;
        const sizeInput = el('input', 'ag-as-range ag-as-shark-size-input');
        sizeInput.id = sizeId;
        sizeInput.type = 'range';
        sizeInput.min = String(SIZE_MIN * 100);
        sizeInput.max = String(SIZE_MAX * 100);
        sizeInput.step = '2';
        sizeInput.disabled = off;
        sizeInput.value = String(Math.round(entry.size * 100));
        sizeInput.addEventListener('input', () => {
          const val = Number(sizeInput.value) / 100;
          const cur = this.store.get();
          this.store.set({
            sharks: cur.sharks.map((item) => (item.id === entry.id ? { ...item, size: val } : item)),
          });
        });
        const sizeVal = el('span', 'ag-as-value ag-as-shark-size-val', pct(entry.size));
        sizeRow.append(sizeLbl, sizeInput, sizeVal);

        const toneRow = el('div', 'ag-as-ink-row');
        toneRow.append(el('span', 'ag-as-label', t.tone));
        const swatches = el('div', 'ag-as-swatches');
        for (const tone of SHARK_TONES) {
          const btn = el('button', 'ag-as-swatch');
          btn.type = 'button';
          btn.dataset.tone = tone;
          btn.title = t.tones[tone];
          btn.setAttribute('aria-label', t.tones[tone]);
          btn.disabled = off;
          btn.style.background = TONE_SWATCH[tone];
          const active = entry.tone === tone;
          btn.classList.toggle('is-active', active);
          btn.setAttribute('aria-pressed', String(active));
          btn.addEventListener('click', () => {
            const cur = this.store.get();
            this.store.set({
              sharks: cur.sharks.map((item) => (item.id === entry.id ? { ...item, tone } : item)),
            });
          });
          swatches.append(btn);
        }
        toneRow.append(swatches);
        detail.append(sizeRow, toneRow);
        wrap.append(detail);
      }

      list.append(wrap);
    });
  }

  /**
   * Mounts a lightweight native-style entry card inside Antigravity's
   * Settings → Appearance dialog panel (same safe hook pattern as Obsidian Prism).
   */
  private mountOrSyncAppearanceCard() {
    if (this.disposed) return;
    const targetTitles = ['Appearance', '外观', '外觀', '外観'];
    let panel: HTMLElement | null = null;
    for (const h2 of document.querySelectorAll<HTMLElement>('[role="dialog"] h2')) {
      if (targetTitles.includes((h2.textContent || '').trim())) {
        panel = (h2.closest('div.p-6') || h2.parentElement?.parentElement) as HTMLElement | null;
        if (panel) break;
      }
    }
    if (!panel) return;
    if (panel.querySelector('#ag-as-settings-card')) {
      this.syncAppearanceCard();
      return;
    }

    const t = this.t();
    const card = el('div', 'ag-as-settings-card');
    card.id = 'ag-as-settings-card';

    const left = el('div', 'ag-as-card-left');
    const icon = el('span', 'ag-as-logo');
    icon.innerHTML = SHARK_SVG;
    const info = el('div');
    const title = el('div', 'ag-as-card-title', t.title);
    const summary = el('div', 'ag-as-card-summary');
    summary.id = 'ag-as-card-summary';
    info.append(title, summary);
    left.append(icon, info);

    const right = el('div', 'ag-as-card-right');
    const quickToggle = el('input', 'ag-as-checkbox');
    quickToggle.id = 'ag-as-card-toggle';
    quickToggle.type = 'checkbox';
    quickToggle.setAttribute('aria-label', t.title);
    quickToggle.addEventListener('change', () => this.store.set({ ocean: quickToggle.checked }));

    const openBtn = el('button', 'ag-as-btn', t.customize);
    openBtn.type = 'button';
    openBtn.addEventListener('click', () => this.openModal());

    right.append(quickToggle, openBtn);
    card.append(left, right);
    panel.appendChild(card);
    this.syncAppearanceCard();
  }

  private syncAppearanceCard() {
    const s = this.store.get();
    const summary = document.getElementById('ag-as-card-summary');
    if (summary) summary.textContent = this.t().summary(s);
    const toggle = document.getElementById('ag-as-card-toggle') as HTMLInputElement | null;
    if (toggle) toggle.checked = s.ocean;
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    window.clearTimeout(this.toastTimer);
    window.clearTimeout(this.dialogScanTimer);
    this.settingsDialogObserver.disconnect();
    window.removeEventListener('keydown', this.onKeyDown, true);
    document.removeEventListener('mousedown', this.onDocMouseDown, true);
    this.offSettings();
    document.getElementById('ag-as-settings-card')?.remove();
    this.backdrop.remove();
    this.toast.remove();
  }
}
