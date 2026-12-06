/**
 * 2026-12-06: Antigravity ASCII Shark settings modal + Settings → Appearance card.
 * Full feature parity with DSH (0–8 sharks, 8 species, 6 tones, fish density, opacity,
 * ink presets + color picker, speed, glyph scale, click ripples, Obsidian Prism tip,
 * hotkeys Ctrl+Alt+Shift+S / O, zh/en i18n).
 * Fix: replaced document.body subtree MutationObserver (which stormed during AI token
 * streaming) with shallow body childList observation + click-triggered dialog check.
 */
import type { SharkKind } from '../../core/ascii-sharks/world';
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
  type SharkSettings,
  type SharkTone,
} from '../../core/settings';
import { isObsidianPrismRippleActive } from './scene';

const SHARK_SVG = `<svg viewBox="0 0 128 128" width="22" height="22" fill="none" shape-rendering="crispEdges" aria-hidden="true"><rect x="6" y="6" width="116" height="116" rx="18" fill="#0D1117" stroke="#475569" stroke-width="4"/><path d="M8 24C8 14 14 8 24 8H104C114 8 120 14 120 24V30H8V24Z" fill="#161B22"/><rect x="8" y="30" width="112" height="2" fill="#2A3444"/><rect x="19" y="17" width="4" height="4" fill="#4E5B6E"/><rect x="27" y="17" width="4" height="4" fill="#4E5B6E"/><rect x="35" y="17" width="4" height="4" fill="#4E5B6E"/><rect x="59" y="42" width="10" height="5" fill="#79C0FF"/><rect x="54" y="47" width="15" height="5" fill="#79C0FF"/><rect x="49" y="52" width="20" height="5" fill="#58A6FF"/><rect x="104" y="52" width="5" height="5" fill="#79C0FF"/><rect x="99" y="57" width="10" height="5" fill="#58A6FF"/><rect x="94" y="62" width="10" height="5" fill="#58A6FF"/><rect x="94" y="77" width="10" height="5" fill="#2F81F7"/><rect x="99" y="82" width="10" height="5" fill="#2F81F7"/><rect x="39" y="57" width="40" height="5" fill="#79C0FF"/><rect x="29" y="62" width="60" height="5" fill="#58A6FF"/><rect x="24" y="67" width="75" height="5" fill="#58A6FF"/><rect x="19" y="72" width="80" height="5" fill="#388BFD"/><rect x="34" y="67" width="5" height="5" fill="#0D1117"/><rect x="24" y="77" width="55" height="5" fill="#DCEEFF"/><rect x="79" y="77" width="10" height="5" fill="#388BFD"/><rect x="34" y="82" width="40" height="5" fill="#BFDFFF"/><rect x="54" y="82" width="10" height="5" fill="#2F81F7"/><rect x="49" y="87" width="15" height="5" fill="#1F6FEB"/><rect x="19" y="102" width="12" height="3" fill="#388BFD" fill-opacity="0.8"/><rect x="44" y="102" width="12" height="3" fill="#58A6FF" fill-opacity="0.85"/><rect x="70" y="102" width="12" height="3" fill="#388BFD" fill-opacity="0.8"/><rect x="94" y="102" width="12" height="3" fill="#58A6FF" fill-opacity="0.85"/></svg>`;

const TONE_SWATCH: Record<SharkTone, string> = {
  auto: 'linear-gradient(135deg, #1b2027 0 50%, #e9eef5 50% 100%)',
  teal: '#57b8c2', indigo: '#6383e0', violet: '#a173dd', amber: '#d9a054', coral: '#d98383',
};

const INK_SWATCHES: readonly { value: string | null; swatch: string; zh: string; en: string }[] = [
  { value: null, swatch: 'linear-gradient(135deg, #10151b 0 50%, #f4f7fa 50% 100%)', zh: '跟随主题', en: 'Follow Theme' },
  { value: '#59c9d6', swatch: '#59c9d6', zh: '青碧', en: 'Teal' },
  { value: '#7f96ff', swatch: '#7f96ff', zh: '靛蓝', en: 'Indigo' },
  { value: '#b58cff', swatch: '#b58cff', zh: '紫', en: 'Violet' },
  { value: '#e0a760', swatch: '#e0a760', zh: '琥珀', en: 'Amber' },
  { value: '#e08a8a', swatch: '#e08a8a', zh: '珊瑚', en: 'Coral' },
];

const I18N = {
  zh: {
    title: 'ASCII 海洋', subtitle: '整窗字符海洋与鲨鱼群设置，修改即时生效',
    oceanSection: '海洋生物', fishDensity: '鱼群密度',
    sharksSection: (n: number, max: number) => `鲨鱼 ${n}/${max}`,
    addShark: '添加鲨鱼', noSharks: '还没有鲨鱼，点击右上角添加一条',
    size: '体型', tone: '配色', appearanceSection: '外观', opacity: '不透明度',
    inkColor: '墨色', customColor: '自定义墨色', speed: '速度', grain: '字符大小',
    rippleSection: '点击水波', rippleStrength: '水波强度',
    prismRippleTip: '检测到 Obsidian Prism 水波已开启，可按需关闭此处水波以避免两层波纹叠加。',
    reset: '恢复默认', done: '完成', close: '关闭', customize: '自定义设置…',
    shortcutHint: 'Ctrl+Alt+Shift+S 打开设置 · Ctrl+Alt+Shift+O 暂停/继续',
    toastPaused: 'ASCII 海洋已暂停', toastResumed: 'ASCII 海洋已恢复',
    summary: (s: SharkSettings) => s.ocean
      ? `${s.sharks.length} 条鲨鱼 · ${Math.round(s.oceanStrength * 100)}% 不透明度 · 水波${s.ripple ? '开' : '关'}`
      : `海洋已暂停 · 水波${s.ripple ? '开' : '关'}`,
    kinds: { classic: '经典鲨', hammerhead: '锤头鲨', greathammer: '双髻鲨', tiger: '虎鲨', zebra: '斑马鲨', mako: '尖吻鲭鲨', thresher: '长尾鲨', nurse: '护士鲨' } as Record<SharkKind, string>,
    tones: { auto: '原色', teal: '青碧', indigo: '靛蓝', violet: '紫', amber: '琥珀', coral: '珊瑚' } as Record<SharkTone, string>,
  },
  en: {
    title: 'ASCII Ocean', subtitle: 'Full-window ASCII ocean & shark school controls (live preview)',
    oceanSection: 'Ocean Life', fishDensity: 'Fish School',
    sharksSection: (n: number, max: number) => `Sharks ${n}/${max}`,
    addShark: 'Add Shark', noSharks: 'No sharks yet — click Add Shark above',
    size: 'Body Size', tone: 'Tone', appearanceSection: 'Appearance', opacity: 'Opacity',
    inkColor: 'Ink Tint', customColor: 'Custom ink color', speed: 'Speed', grain: 'Glyph Scale',
    rippleSection: 'Click Ripple', rippleStrength: 'Ripple Intensity',
    prismRippleTip: 'Obsidian Prism click ripple is active; disable this toggle if you prefer not to stack two ripple layers.',
    reset: 'Reset Defaults', done: 'Done', close: 'Close', customize: 'Customize…',
    shortcutHint: 'Ctrl+Alt+Shift+S Settings · Ctrl+Alt+Shift+O Pause/Resume',
    toastPaused: 'ASCII Ocean paused', toastResumed: 'ASCII Ocean resumed',
    summary: (s: SharkSettings) => s.ocean
      ? `${s.sharks.length} sharks · ${Math.round(s.oceanStrength * 100)}% opacity · Ripple ${s.ripple ? 'On' : 'Off'}`
      : `Ocean paused · Ripple ${s.ripple ? 'On' : 'Off'}`,
    kinds: { classic: 'Classic Shark', hammerhead: 'Hammerhead', greathammer: 'Great Hammerhead', tiger: 'Tiger Shark', zebra: 'Zebra Shark', mako: 'Shortfin Mako', thresher: 'Thresher Shark', nurse: 'Nurse Shark' } as Record<SharkKind, string>,
    tones: { auto: 'Original', teal: 'Teal', indigo: 'Indigo', violet: 'Violet', amber: 'Amber', coral: 'Coral' } as Record<SharkTone, string>,
  },
};

const pct = (v: number) => `${Math.round(v * 100)}%`;

function detectZh(): boolean {
  const lang = (document.documentElement.lang || '').toLowerCase();
  if (lang.startsWith('zh') || document.querySelector('[data-agy-hans-ui]')) return true;
  return (navigator.language || '').toLowerCase().startsWith('zh');
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  node.setAttribute('data-ag-as-owned', '1');
  return node;
}

type SliderRef = { row: HTMLDivElement; input: HTMLInputElement; value: HTMLSpanElement };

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
  private portalObserver: MutationObserver;
  private dialogScanTimer = 0;
  private disposed = false;

  private refs: {
    oceanToggle?: HTMLInputElement;
    fish?: SliderRef;
    sharksTitle?: HTMLSpanElement;
    addBtn?: HTMLButtonElement;
    addMenu?: HTMLDivElement;
    sharkList?: HTMLDivElement;
    strength?: SliderRef;
    inkRow?: HTMLDivElement;
    inkButtons?: Array<{ value: string | null; btn: HTMLButtonElement }>;
    inkPicker?: HTMLInputElement;
    speed?: SliderRef;
    grain?: SliderRef;
    rippleToggle?: HTMLInputElement;
    ripple?: SliderRef;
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
    this.backdrop.addEventListener('mousedown', (e) => { if (e.target === this.backdrop) this.closeModal(); });

    this.toast = el('div', 'ag-as-toast');
    this.toast.id = 'ag-as-toast';
    document.body.append(this.backdrop, this.toast);

    this.buildModalShell();
    this.syncModal(store.get());

    this.offSettings = store.subscribe((next) => {
      if (this.open) this.syncModal(next);
      this.syncAppearanceCard();
    });

    window.addEventListener('keydown', this.onKeyDown, true);
    document.addEventListener('mousedown', this.onDocMouseDown, true);
    document.addEventListener('click', this.onDocClick, true);

    // Shallow body observer (subtree: false) catches React portal dialog mounts with ZERO AI-streaming overhead
    this.portalObserver = new MutationObserver(() => this.scheduleDialogScan());
    this.portalObserver.observe(document.body, { childList: true, subtree: false });
    this.scheduleDialogScan();
  }

  private t() { return detectZh() ? I18N.zh : I18N.en; }

  private scheduleDialogScan() {
    if (this.disposed || this.dialogScanTimer) return;
    this.dialogScanTimer = window.setTimeout(() => {
      this.dialogScanTimer = 0;
      this.mountOrSyncAppearanceCard();
    }, 180);
  }

  private readonly onDocClick = (event: MouseEvent) => {
    const target = event.target as HTMLElement | null;
    if (target?.closest('[data-ag-as-owned="1"]')) return;
    if (document.querySelector('[role="dialog"]') || target?.closest('button, [role="tab"], [role="menuitem"]')) {
      this.scheduleDialogScan();
    }
  };

  private readonly onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      if (this.addMenuOpen) { this.setAddMenuOpen(false); return; }
      if (this.open) { event.preventDefault(); this.closeModal(); }
      return;
    }
    const mod = (event.ctrlKey || event.metaKey) && event.altKey && event.shiftKey;
    if (!mod) return;
    const code = event.code || '';
    const key = (event.key || '').toLowerCase();
    if (code === 'KeyS' || key === 's') {
      event.preventDefault(); event.stopPropagation(); this.toggleModal();
    } else if (code === 'KeyO' || key === 'o') {
      event.preventDefault(); event.stopPropagation();
      const next = this.store.set({ ocean: !this.store.get().ocean });
      this.showToast(next.ocean ? this.t().toastResumed : this.t().toastPaused);
    }
  };

  private readonly onDocMouseDown = (event: MouseEvent) => {
    if (!this.addMenuOpen || !this.refs.addMenu || !this.refs.addBtn) return;
    const target = event.target as Node | null;
    if (target && !this.refs.addMenu.contains(target) && !this.refs.addBtn.contains(target)) {
      this.setAddMenuOpen(false);
    }
  };

  showToast(message: string) {
    this.toast.textContent = message;
    this.toast.classList.add('is-visible');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toast.classList.remove('is-visible'), 1700);
  }

  openModal() {
    this.open = true;
    this.backdrop.hidden = false;
    this.syncModal(this.store.get());
  }

  closeModal() {
    this.open = false;
    this.setAddMenuOpen(false);
    this.backdrop.hidden = true;
  }

  toggleModal() {
    if (this.open) this.closeModal(); else this.openModal();
  }

  private setAddMenuOpen(next: boolean) {
    this.addMenuOpen = next;
    if (this.refs.addMenu) this.refs.addMenu.hidden = !next;
    if (this.refs.addBtn) this.refs.addBtn.setAttribute('aria-expanded', String(next));
  }

  private makeSection(titleText: string, control?: HTMLElement) {
    const sec = el('section', 'ag-as-section');
    const head = el('div', 'ag-as-section-head');
    const title = el('span', 'ag-as-section-title', titleText);
    head.append(title);
    if (control) head.append(control);
    sec.append(head);
    return { sec, title };
  }

  private makeSlider(id: string, label: string, min: number, max: number, step: number, onInput: (v: number) => void): SliderRef {
    const row = el('div', 'ag-as-slider-row');
    const lbl = el('label', 'ag-as-label', label);
    lbl.htmlFor = id;
    const input = el('input', 'ag-as-range');
    input.id = id; input.type = 'range';
    input.min = String(min); input.max = String(max); input.step = String(step);
    input.addEventListener('input', () => onInput(Number(input.value)));
    const value = el('span', 'ag-as-value');
    row.append(lbl, input, value);
    return { row, input, value };
  }

  private syncSlider(ref: SliderRef | undefined, val: number, disabled: boolean, display: string) {
    if (!ref) return;
    ref.row.classList.toggle('is-disabled', disabled);
    ref.input.disabled = disabled;
    ref.input.value = String(val);
    ref.value.textContent = display;
  }

  private buildModalShell() {
    const t = this.t();
    const isZh = detectZh();
    this.modal.replaceChildren();

    // Header
    const header = el('div', 'ag-as-header');
    const titleWrap = el('div', 'ag-as-title-wrap');
    const logo = el('span', 'ag-as-logo'); logo.innerHTML = SHARK_SVG;
    const titleText = el('div');
    titleText.append(el('h2', 'ag-as-title', t.title), el('p', 'ag-as-subtitle', t.subtitle));
    titleWrap.append(logo, titleText);
    const closeBtn = el('button', 'ag-as-icon-btn', '×');
    closeBtn.type = 'button'; closeBtn.setAttribute('aria-label', t.close);
    closeBtn.addEventListener('click', () => this.closeModal());
    header.append(titleWrap, closeBtn);

    const body = el('div', 'ag-as-body');

    // 1. Ocean life
    const oceanToggle = el('input', 'ag-as-checkbox');
    oceanToggle.type = 'checkbox'; oceanToggle.setAttribute('aria-label', t.oceanSection);
    oceanToggle.addEventListener('change', () => this.store.set({ ocean: oceanToggle.checked }));
    const fish = this.makeSlider('ag-as-fish', t.fishDensity, 0, DENSITY_MAX * 100, 5, (v) => this.store.set({ fishDensity: v / 100 }));
    const oceanSec = this.makeSection(t.oceanSection, oceanToggle);
    oceanSec.sec.append(fish.row);

    // 2. Sharks roster
    const addWrap = el('div', 'ag-as-add-wrap');
    const addBtn = el('button', 'ag-as-btn');
    addBtn.type = 'button'; addBtn.setAttribute('aria-haspopup', 'listbox'); addBtn.setAttribute('aria-expanded', 'false');
    addBtn.append(document.createTextNode(t.addShark), el('span', 'ag-as-caret', '▾'));
    addBtn.addEventListener('click', () => this.setAddMenuOpen(!this.addMenuOpen));

    const addMenu = el('div', 'ag-as-menu');
    addMenu.setAttribute('role', 'listbox'); addMenu.hidden = true;
    for (const kind of SHARK_KINDS) {
      const opt = el('button', 'ag-as-menu-item', t.kinds[kind]);
      opt.type = 'button'; opt.setAttribute('role', 'option');
      opt.addEventListener('click', () => {
        this.setAddMenuOpen(false);
        const cur = this.store.get();
        if (cur.sharks.length >= MAX_SHARKS) return;
        const entry = { id: nextSharkId(cur.sharks), kind, size: 1, tone: 'auto' as const };
        this.openSharkId = entry.id;
        this.store.set({ sharks: [...cur.sharks, entry] });
      });
      addMenu.append(opt);
    }
    addWrap.append(addBtn, addMenu);
    const sharksSec = this.makeSection(t.sharksSection(0, MAX_SHARKS), addWrap);
    const sharkList = el('div', 'ag-as-shark-list');
    sharksSec.sec.append(sharkList);

    // 3. Appearance
    const appSec = this.makeSection(t.appearanceSection);
    const strength = this.makeSlider('ag-as-strength', t.opacity, 0, 100, 1, (v) => this.store.set({ oceanStrength: v / 100 }));
    const inkRow = el('div', 'ag-as-ink-row');
    inkRow.append(el('span', 'ag-as-label', t.inkColor));
    const inkSwatches = el('div', 'ag-as-swatches');
    const inkButtons: Array<{ value: string | null; btn: HTMLButtonElement }> = [];
    for (const preset of INK_SWATCHES) {
      const name = isZh ? preset.zh : preset.en;
      const btn = el('button', 'ag-as-swatch');
      btn.type = 'button'; btn.title = name; btn.setAttribute('aria-label', name);
      btn.style.background = preset.swatch;
      btn.addEventListener('click', () => this.store.set({ inkColor: preset.value }));
      inkSwatches.append(btn);
      inkButtons.push({ value: preset.value, btn });
    }
    const inkPicker = el('input', 'ag-as-color-picker');
    inkPicker.type = 'color'; inkPicker.title = t.customColor; inkPicker.setAttribute('aria-label', t.customColor);
    inkPicker.addEventListener('input', () => this.store.set({ inkColor: inkPicker.value }));
    inkSwatches.append(inkPicker);
    inkRow.append(inkSwatches);

    const speed = this.makeSlider('ag-as-speed', t.speed, SPEED_MIN * 100, SPEED_MAX * 100, 5, (v) => this.store.set({ speed: v / 100 }));
    const grain = this.makeSlider('ag-as-grain', t.grain, GRAIN_MIN * 100, GRAIN_MAX * 100, 5, (v) => this.store.set({ grain: v / 100 }));
    appSec.sec.append(strength.row, inkRow, speed.row, grain.row);

    // 4. Click Ripple
    const rippleToggle = el('input', 'ag-as-checkbox');
    rippleToggle.type = 'checkbox'; rippleToggle.setAttribute('aria-label', t.rippleSection);
    rippleToggle.addEventListener('change', () => this.store.set({ ripple: rippleToggle.checked }));
    const ripple = this.makeSlider('ag-as-ripple-strength', t.rippleStrength, 0, 100, 1, (v) => this.store.set({ rippleStrength: v / 100 }));
    const prismTip = el('div', 'ag-as-hint', t.prismRippleTip);
    prismTip.hidden = true;
    const rippleSec = this.makeSection(t.rippleSection, rippleToggle);
    rippleSec.sec.append(ripple.row, prismTip);

    body.append(oceanSec.sec, sharksSec.sec, appSec.sec, rippleSec.sec);

    // Footer
    const footer = el('div', 'ag-as-footer');
    const actions = el('div', 'ag-as-footer-actions');
    const resetBtn = el('button', 'ag-as-btn', t.reset);
    resetBtn.type = 'button';
    resetBtn.addEventListener('click', () => { this.openSharkId = null; this.store.reset(); });
    const doneBtn = el('button', 'ag-as-btn ag-as-btn-primary', t.done);
    doneBtn.type = 'button';
    doneBtn.addEventListener('click', () => this.closeModal());
    actions.append(resetBtn, doneBtn);
    footer.append(el('span', 'ag-as-footer-hint', t.shortcutHint), actions);

    this.modal.append(header, body, footer);
    this.refs = {
      oceanToggle, fish, sharksTitle: sharksSec.title, addBtn, addMenu, sharkList,
      strength, inkRow, inkButtons, inkPicker, speed, grain, rippleToggle, ripple, prismTip, resetBtn,
    };
  }

  private syncModal(s: SharkSettings) {
    const t = this.t();
    const off = !s.ocean;
    if (this.refs.oceanToggle) this.refs.oceanToggle.checked = s.ocean;
    this.syncSlider(this.refs.fish, Math.round(s.fishDensity * 100), off, pct(s.fishDensity));
    if (this.refs.sharksTitle) this.refs.sharksTitle.textContent = t.sharksSection(s.sharks.length, MAX_SHARKS);
    if (this.refs.addBtn) this.refs.addBtn.disabled = off || s.sharks.length >= MAX_SHARKS;

    this.syncSlider(this.refs.strength, Math.round(s.oceanStrength * 100), off, pct(s.oceanStrength));
    this.refs.inkRow?.classList.toggle('is-disabled', off);
    for (const item of this.refs.inkButtons || []) {
      const active = s.inkColor === item.value;
      item.btn.disabled = off;
      item.btn.classList.toggle('is-active', active);
      item.btn.setAttribute('aria-pressed', String(active));
    }
    if (this.refs.inkPicker) {
      this.refs.inkPicker.disabled = off;
      this.refs.inkPicker.value = s.inkColor ?? '#6b7280';
    }
    this.syncSlider(this.refs.speed, Math.round(s.speed * 100), off, pct(s.speed));
    this.syncSlider(this.refs.grain, Math.round(s.grain * 100), off, pct(s.grain));
    if (this.refs.rippleToggle) this.refs.rippleToggle.checked = s.ripple;
    this.syncSlider(this.refs.ripple, Math.round(s.rippleStrength * 100), !s.ripple, pct(s.rippleStrength));
    if (this.refs.prismTip) this.refs.prismTip.hidden = !(s.ripple && isObsidianPrismRippleActive());
    if (this.refs.resetBtn) this.refs.resetBtn.disabled = settingsEqual(s, DEFAULT_SETTINGS);

    this.syncSharkList(s, off);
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
    for (const entry of s.sharks) {
      const row = list.querySelector<HTMLElement>(`[data-shark-id="${CSS.escape(entry.id)}"]`);
      if (!row) continue;
      const dot = row.querySelector<HTMLElement>('.ag-as-dot');
      if (dot) dot.style.background = entry.tone === 'auto' ? 'var(--ag-as-dot-auto)' : TONE_SWATCH[entry.tone];
      const sizeText = row.querySelector<HTMLElement>('.ag-as-shark-pct');
      if (sizeText) sizeText.textContent = pct(entry.size);
      const slider = row.querySelector<HTMLInputElement>('.ag-as-shark-size-input');
      if (slider) { slider.disabled = off; slider.value = String(Math.round(entry.size * 100)); }
      const sliderVal = row.querySelector<HTMLElement>('.ag-as-shark-size-val');
      if (sliderVal) sliderVal.textContent = pct(entry.size);
      row.querySelectorAll<HTMLButtonElement>('[data-tone]').forEach((btn) => {
        const active = btn.dataset.tone === entry.tone;
        btn.disabled = off; btn.classList.toggle('is-active', active); btn.setAttribute('aria-pressed', String(active));
      });
      row.querySelectorAll<HTMLButtonElement>('.ag-as-shark-action').forEach((btn) => { btn.disabled = off; });
    }
  }

  private rebuildSharkList(s: SharkSettings, off: boolean) {
    const list = this.refs.sharkList;
    if (!list) return;
    const t = this.t();
    list.replaceChildren();
    if (s.sharks.length === 0) { list.append(el('div', 'ag-as-empty', t.noSharks)); return; }

    s.sharks.forEach((entry, index) => {
      const wrap = el('div', index === 0 ? 'ag-as-shark-item is-first' : 'ag-as-shark-item');
      wrap.dataset.sharkId = entry.id;
      const isOpen = this.openSharkId === entry.id;
      const toggle = () => {
        this.openSharkId = this.openSharkId === entry.id ? null : entry.id;
        this.lastRosterStruct = '';
        this.syncModal(this.store.get());
      };

      const row = el('div', 'ag-as-shark-row');
      const dot = el('span', 'ag-as-dot');
      dot.style.background = entry.tone === 'auto' ? 'var(--ag-as-dot-auto)' : TONE_SWATCH[entry.tone];

      const nameBtn = el('button', 'ag-as-shark-name ag-as-shark-action', t.kinds[entry.kind]);
      nameBtn.type = 'button'; nameBtn.disabled = off; nameBtn.setAttribute('aria-expanded', String(isOpen));
      nameBtn.addEventListener('click', toggle);

      const chevBtn = el('button', 'ag-as-icon-btn ag-as-shark-action');
      chevBtn.type = 'button'; chevBtn.disabled = off;
      chevBtn.innerHTML = `<span style="display:inline-block;font-size:11px;transform:${isOpen ? 'rotate(180deg)' : 'none'};transition:transform .14s ease">▾</span>`;
      chevBtn.addEventListener('click', toggle);

      const rmBtn = el('button', 'ag-as-icon-btn ag-as-shark-action', '×');
      rmBtn.type = 'button'; rmBtn.disabled = off;
      rmBtn.addEventListener('click', () => {
        if (this.openSharkId === entry.id) this.openSharkId = null;
        this.store.set({ sharks: this.store.get().sharks.filter((item) => item.id !== entry.id) });
      });

      row.append(dot, nameBtn, el('span', 'ag-as-value ag-as-shark-pct', pct(entry.size)), chevBtn, rmBtn);
      wrap.append(row);

      if (isOpen) {
        const detail = el('div', 'ag-as-shark-detail');
        const sizeSlider = this.makeSlider(`ag-as-size-${entry.id}`, t.size, SIZE_MIN * 100, SIZE_MAX * 100, 2, (v) => {
          this.store.set({ sharks: this.store.get().sharks.map((item) => (item.id === entry.id ? { ...item, size: v / 100 } : item)) });
        });
        sizeSlider.input.classList.add('ag-as-shark-size-input');
        sizeSlider.value.classList.add('ag-as-shark-size-val');
        this.syncSlider(sizeSlider, Math.round(entry.size * 100), off, pct(entry.size));

        const toneRow = el('div', 'ag-as-ink-row');
        toneRow.append(el('span', 'ag-as-label', t.tone));
        const swatches = el('div', 'ag-as-swatches');
        for (const tone of SHARK_TONES) {
          const btn = el('button', 'ag-as-swatch');
          btn.type = 'button'; btn.dataset.tone = tone; btn.title = t.tones[tone];
          btn.setAttribute('aria-label', t.tones[tone]); btn.disabled = off;
          btn.style.background = TONE_SWATCH[tone];
          const active = entry.tone === tone;
          btn.classList.toggle('is-active', active); btn.setAttribute('aria-pressed', String(active));
          btn.addEventListener('click', () => {
            this.store.set({ sharks: this.store.get().sharks.map((item) => (item.id === entry.id ? { ...item, tone } : item)) });
          });
          swatches.append(btn);
        }
        toneRow.append(swatches);
        detail.append(sizeSlider.row, toneRow);
        wrap.append(detail);
      }
      list.append(wrap);
    });
  }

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
    if (panel.querySelector('#ag-as-settings-card')) { this.syncAppearanceCard(); return; }

    const t = this.t();
    const card = el('div', 'ag-as-settings-card'); card.id = 'ag-as-settings-card';
    const left = el('div', 'ag-as-card-left');
    const icon = el('span', 'ag-as-logo'); icon.innerHTML = SHARK_SVG;
    const info = el('div');
    const summary = el('div', 'ag-as-card-summary'); summary.id = 'ag-as-card-summary';
    info.append(el('div', 'ag-as-card-title', t.title), summary);
    left.append(icon, info);

    const right = el('div', 'ag-as-card-right');
    const quickToggle = el('input', 'ag-as-checkbox');
    quickToggle.id = 'ag-as-card-toggle'; quickToggle.type = 'checkbox'; quickToggle.setAttribute('aria-label', t.title);
    quickToggle.addEventListener('change', () => this.store.set({ ocean: quickToggle.checked }));
    const openBtn = el('button', 'ag-as-btn', t.customize);
    openBtn.type = 'button'; openBtn.addEventListener('click', () => this.openModal());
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
    this.portalObserver.disconnect();
    window.removeEventListener('keydown', this.onKeyDown, true);
    document.removeEventListener('mousedown', this.onDocMouseDown, true);
    document.removeEventListener('click', this.onDocClick, true);
    this.offSettings();
    document.getElementById('ag-as-settings-card')?.remove();
    this.backdrop.remove();
    this.toast.remove();
  }
}
