/**
 * 2026-11-27: settings page for the full-window ocean. Every control writes
 * through to the running scene immediately and is persisted by the plugin.
 *
 * The shark roster is a list of individual sharks: pick a species to add one,
 * tune size and skin tone in place, or drop it again. Styles are inline except
 * for the pieces that need :hover / :focus-visible.
 */
import * as React from 'react';
import {
  DENSITY_MAX,
  DEFAULT_SETTINGS,
  GRAIN_MAX,
  GRAIN_MIN,
  getSettings,
  MAX_SHARKS,
  nextSharkId,
  resetSettings,
  setSettings,
  SHARK_KINDS,
  SHARK_TONES,
  SIZE_MAX,
  SIZE_MIN,
  SPEED_MAX,
  SPEED_MIN,
  subscribeSettings,
  type SharkEntry,
  type SharkKind,
  type SharkSettings,
  type SharkTone,
} from './settings';

const KIND_LABEL: Record<SharkKind, string> = {
  classic: '经典鲨',
  hammerhead: '锤头鲨',
  greathammer: '双髻鲨',
  tiger: '虎鲨',
  zebra: '斑马鲨',
  mako: '尖吻鲭鲨',
  thresher: '长尾鲨',
  nurse: '护士鲨',
};

const TONE_LABEL: Record<SharkTone, string> = {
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

const INK_PRESETS: { value: string | null; name: string; swatch: string }[] = [
  { value: null, name: '跟随主题', swatch: 'linear-gradient(135deg, #10151b 0 50%, #f4f7fa 50% 100%)' },
  { value: '#59c9d6', name: '青碧', swatch: '#59c9d6' },
  { value: '#7f96ff', name: '靛蓝', swatch: '#7f96ff' },
  { value: '#b58cff', name: '紫', swatch: '#b58cff' },
  { value: '#e0a760', name: '琥珀', swatch: '#e0a760' },
  { value: '#e08a8a', name: '珊瑚', swatch: '#e08a8a' },
];

const HAIRLINE = '1px solid color-mix(in oklab, currentColor 14%, transparent)';

const CSS = `
.ashark-btn {
  display: inline-flex; align-items: center; gap: 4px;
  font: inherit; font-size: 12px; line-height: 1.2;
  padding: 5px 9px; border-radius: 6px;
  border: 1px solid color-mix(in oklab, currentColor 18%, transparent);
  background: transparent; color: inherit; cursor: pointer;
  transition: background-color .12s ease, border-color .12s ease;
}
.ashark-btn:hover:not(:disabled) { background: color-mix(in oklab, currentColor 7%, transparent); }
.ashark-btn[aria-expanded="true"] { background: color-mix(in oklab, currentColor 8%, transparent); }
.ashark-btn:disabled { opacity: .4; cursor: default; }
.ashark-icon {
  display: inline-flex; align-items: center; justify-content: center;
  width: 22px; height: 22px; padding: 0; border: 0; border-radius: 5px;
  background: transparent; color: inherit; opacity: .5;
  font: inherit; font-size: 12px; line-height: 1; cursor: pointer;
  transition: opacity .12s ease, background-color .12s ease;
}
.ashark-icon:hover { opacity: 1; background: color-mix(in oklab, currentColor 8%, transparent); }
.ashark-btn:focus-visible, .ashark-icon:focus-visible {
  outline: 2px solid #2563EB; outline-offset: 2px;
}
.ashark-menu {
  position: absolute; right: 0; top: calc(100% + 6px); min-width: 168px;
  padding: 4px; border-radius: 8px;
  border: 1px solid color-mix(in oklab, CanvasText 16%, transparent);
  background: Canvas; color: CanvasText;
  box-shadow: 0 12px 28px -14px rgba(0,0,0,.5), 0 2px 6px -2px rgba(0,0,0,.22);
  z-index: 40; max-height: 264px; overflow: auto;
}
.ashark-menu button {
  display: block; width: 100%; padding: 6px 8px; border: 0; border-radius: 5px;
  background: transparent; color: inherit; font: inherit; font-size: 13px;
  text-align: left; cursor: pointer;
}
.ashark-menu button:hover { background: color-mix(in oklab, CanvasText 8%, transparent); }
.ashark-menu button:focus-visible { outline: 2px solid #2563EB; outline-offset: -2px; }
`;

const groupStyle: React.CSSProperties = {
  display: 'grid',
  gap: 10,
  padding: '16px 0',
  borderTop: HAIRLINE,
};
const sectionHeadStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 16,
  minHeight: 26,
};
const sectionTitleStyle: React.CSSProperties = {
  fontSize: 12,
  fontWeight: 600,
  letterSpacing: '0.02em',
  opacity: 0.62,
};
const labelStyle: React.CSSProperties = {
  fontSize: 13,
  fontWeight: 500,
  lineHeight: 1.4,
};
const valueStyle: React.CSSProperties = {
  fontSize: 12,
  fontVariantNumeric: 'tabular-nums',
  textAlign: 'right',
  opacity: 0.72,
};
const rangeStyle: React.CSSProperties = {
  width: '100%',
  accentColor: '#2563EB',
  cursor: 'pointer',
};
const checkboxStyle: React.CSSProperties = {
  width: 16,
  height: 16,
  accentColor: '#2563EB',
  cursor: 'pointer',
};
const sliderRowStyle: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: '86px minmax(0, 1fr) 46px',
  alignItems: 'center',
  gap: 12,
  minHeight: 30,
};
const toggleRowStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 16,
  minHeight: 26,
};
const swatchStyle: React.CSSProperties = {
  width: 22,
  height: 22,
  padding: 0,
  borderRadius: 6,
  border: '1px solid color-mix(in oklab, currentColor 22%, transparent)',
  cursor: 'pointer',
};

function SliderRow(props: {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  disabled: boolean;
  onChange: (value: number) => void;
}) {
  const { id, label, value, min, max, step, display, disabled, onChange } = props;
  return (
    <div style={{ ...sliderRowStyle, opacity: disabled ? 0.45 : 1 }}>
      <label htmlFor={id} style={labelStyle}>{label}</label>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(Number(event.target.value))}
        style={rangeStyle}
      />
      <span style={valueStyle}>{display}</span>
    </div>
  );
}

function Section(props: {
  title: string;
  control?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section style={groupStyle}>
      <div style={sectionHeadStyle}>
        <span style={sectionTitleStyle}>{props.title}</span>
        {props.control}
      </div>
      {props.children}
    </section>
  );
}

/** Species picker: a styled listbox instead of the platform <select>. */
function AddMenu(props: { disabled: boolean; onPick: (kind: SharkKind) => void }) {
  const [open, setOpen] = React.useState(false);
  const host = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (host.current && !host.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={host} style={{ position: 'relative' }}>
      <button
        type="button"
        className="ashark-btn"
        disabled={props.disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        添加鲨鱼
        <span aria-hidden="true" style={{ fontSize: 11, lineHeight: 1, opacity: 0.6 }}>▾</span>
      </button>
      {open && (
        <div className="ashark-menu" role="listbox" aria-label="鲨鱼种类">
          {SHARK_KINDS.map((kind) => (
            <button
              key={kind}
              type="button"
              role="option"
              aria-selected={false}
              onClick={() => {
                setOpen(false);
                props.onPick(kind);
              }}
            >
              {KIND_LABEL[kind]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function SharkRow(props: {
  entry: SharkEntry;
  index: number;
  disabled: boolean;
  open: boolean;
  onToggle: () => void;
  onRemove: () => void;
  onChange: (patch: Partial<SharkEntry>) => void;
}) {
  const { entry, index, disabled, open, onToggle, onRemove, onChange } = props;
  const percent = `${Math.round(entry.size * 100)}%`;
  return (
    <div style={{ borderTop: index === 0 ? 'none' : HAIRLINE }}>
      <div
        className="ashark-row"
        style={{
          display: 'grid',
          gridTemplateColumns: '7px minmax(0, 1fr) 46px 22px 22px',
          alignItems: 'center',
          gap: 8,
          minHeight: 34,
          opacity: disabled ? 0.45 : 1,
        }}
      >
        <span
          aria-hidden="true"
          style={{
            width: 7,
            height: 7,
            borderRadius: 2,
            background: entry.tone === 'auto'
              ? 'color-mix(in oklab, currentColor 30%, transparent)'
              : TONE_SWATCH[entry.tone],
          }}
        />
        <button
          type="button"
          onClick={onToggle}
          disabled={disabled}
          aria-expanded={open}
          style={{
            display: 'flex',
            alignItems: 'center',
            minWidth: 0,
            minHeight: 30,
            padding: 0,
            border: 0,
            background: 'transparent',
            color: 'inherit',
            font: 'inherit',
            textAlign: 'left',
            cursor: disabled ? 'default' : 'pointer',
          }}
        >
          <span style={{ ...labelStyle, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {KIND_LABEL[entry.kind]}
          </span>
        </button>
        <span style={valueStyle}>{percent}</span>
        <button
          type="button"
          className="ashark-icon"
          aria-label={open ? `收起${KIND_LABEL[entry.kind]}设置` : `展开${KIND_LABEL[entry.kind]}设置`}
          aria-expanded={open}
          disabled={disabled}
          onClick={onToggle}
        >
          <span
            aria-hidden="true"
            style={{
              display: 'block',
              fontSize: 11,
              lineHeight: 1,
              transform: open ? 'rotate(180deg)' : 'none',
              transition: 'transform .14s ease',
            }}
          >
            ▾
          </span>
        </button>
        <button
          type="button"
          className="ashark-icon"
          aria-label={`删除${KIND_LABEL[entry.kind]}`}
          disabled={disabled}
          onClick={onRemove}
        >
          <span aria-hidden="true" style={{ fontSize: 13 }}>×</span>
        </button>
      </div>

      {open && (
        <div style={{ display: 'grid', gap: 8, padding: '2px 0 12px 15px', opacity: disabled ? 0.45 : 1 }}>
          <SliderRow
            id={`ashark-size-${entry.id}`}
            label="体型"
            value={Math.round(entry.size * 100)}
            min={SIZE_MIN * 100}
            max={SIZE_MAX * 100}
            step={2}
            display={percent}
            disabled={disabled}
            onChange={(value) => onChange({ size: value / 100 })}
          />
          <div style={{ display: 'grid', gridTemplateColumns: '86px minmax(0, 1fr)', alignItems: 'center', gap: 12 }}>
            <span style={labelStyle}>配色</span>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {SHARK_TONES.map((tone) => {
                const active = entry.tone === tone;
                return (
                  <button
                    key={tone}
                    type="button"
                    className="ashark-btn"
                    aria-label={TONE_LABEL[tone]}
                    aria-pressed={active}
                    title={TONE_LABEL[tone]}
                    disabled={disabled}
                    onClick={() => onChange({ tone })}
                    style={{
                      width: 24,
                      height: 24,
                      padding: 0,
                      borderRadius: 6,
                      background: TONE_SWATCH[tone],
                      border: active
                        ? '2px solid color-mix(in oklab, currentColor 70%, transparent)'
                        : '1px solid color-mix(in oklab, currentColor 20%, transparent)',
                    }}
                  />
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function SettingsPage() {
  const [settings, setLocal] = React.useState<SharkSettings>(getSettings());
  const [openId, setOpenId] = React.useState<string | null>(null);
  React.useEffect(() => subscribeSettings(setLocal), []);
  React.useEffect(() => {
    if (document.getElementById('ascii-shark-settings-css')) return;
    const style = document.createElement('style');
    style.id = 'ascii-shark-settings-css';
    style.textContent = CSS;
    document.head.appendChild(style);
  }, []);

  const update = (patch: Partial<SharkSettings>) => setLocal(setSettings(patch));
  const off = !settings.ocean;
  const percent = (value: number) => `${Math.round(value * 100)}%`;
  const atDefaults = JSON.stringify(settings) === JSON.stringify({
    ...DEFAULT_SETTINGS,
    sharks: DEFAULT_SETTINGS.sharks,
  });

  const addShark = (kind: SharkKind) => {
    if (settings.sharks.length >= MAX_SHARKS) return;
    const entry: SharkEntry = { id: nextSharkId(settings.sharks), kind, size: 1, tone: 'auto' };
    update({ sharks: [...settings.sharks, entry] });
    setOpenId(entry.id);
  };
  const patchShark = (id: string, patch: Partial<SharkEntry>) => {
    update({ sharks: settings.sharks.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry)) });
  };
  const removeShark = (id: string) => {
    update({ sharks: settings.sharks.filter((entry) => entry.id !== id) });
    if (openId === id) setOpenId(null);
  };

  return (
    <div style={{ display: 'grid', maxWidth: 560, padding: '2px 0 20px' }}>
      <Section
        title="海洋生物"
        control={(
          <input
            id="ascii-shark-ocean"
            aria-label="海洋生物"
            type="checkbox"
            checked={settings.ocean}
            onChange={(event) => update({ ocean: event.target.checked })}
            style={checkboxStyle}
          />
        )}
      >
        <SliderRow
          id="ascii-shark-fish"
          label="鱼群密度"
          value={Math.round(settings.fishDensity * 100)}
          min={0}
          max={DENSITY_MAX * 100}
          step={5}
          display={percent(settings.fishDensity)}
          disabled={off}
          onChange={(value) => update({ fishDensity: value / 100 })}
        />
      </Section>

      <Section
        title={`鲨鱼 ${settings.sharks.length}/${MAX_SHARKS}`}
        control={(
          <AddMenu disabled={off || settings.sharks.length >= MAX_SHARKS} onPick={addShark} />
        )}
      >
        <div style={{ opacity: off ? 0.45 : 1 }}>
          {settings.sharks.length === 0 && (
            <div style={{ ...labelStyle, opacity: 0.55, padding: '6px 0' }}>还没有鲨鱼</div>
          )}
          {settings.sharks.map((entry, index) => (
            <SharkRow
              key={entry.id}
              entry={entry}
              index={index}
              disabled={off}
              open={openId === entry.id}
              onToggle={() => setOpenId(openId === entry.id ? null : entry.id)}
              onRemove={() => removeShark(entry.id)}
              onChange={(patch) => patchShark(entry.id, patch)}
            />
          ))}
        </div>
      </Section>

      <Section title="外观">
        <SliderRow
          id="ascii-shark-strength"
          label="不透明度"
          value={Math.round(settings.oceanStrength * 100)}
          min={0}
          max={100}
          step={1}
          display={percent(settings.oceanStrength)}
          disabled={off}
          onChange={(value) => update({ oceanStrength: value / 100 })}
        />
        <div style={{ ...toggleRowStyle, alignItems: 'flex-start', opacity: off ? 0.45 : 1 }}>
          <span style={labelStyle}>墨色</span>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end', paddingTop: 1 }}>
            {INK_PRESETS.map((preset) => {
              const active = settings.inkColor === preset.value;
              return (
                <button
                  key={preset.name}
                  type="button"
                  title={preset.name}
                  aria-label={preset.name}
                  aria-pressed={active}
                  disabled={off}
                  onClick={() => update({ inkColor: preset.value })}
                  style={{
                    ...swatchStyle,
                    background: preset.swatch,
                    outline: active ? '2px solid color-mix(in oklab, currentColor 62%, transparent)' : 'none',
                    outlineOffset: 2,
                  }}
                />
              );
            })}
            <input
              type="color"
              title="自定义"
              aria-label="自定义墨色"
              disabled={off}
              value={settings.inkColor ?? '#6b7280'}
              onChange={(event) => update({ inkColor: event.target.value })}
              style={{
                width: 28,
                height: 22,
                padding: 0,
                borderRadius: 6,
                border: '1px solid color-mix(in oklab, currentColor 22%, transparent)',
                background: 'transparent',
                cursor: 'pointer',
              }}
            />
          </div>
        </div>
        <SliderRow
          id="ascii-shark-speed"
          label="速度"
          value={Math.round(settings.speed * 100)}
          min={SPEED_MIN * 100}
          max={SPEED_MAX * 100}
          step={5}
          display={percent(settings.speed)}
          disabled={off}
          onChange={(value) => update({ speed: value / 100 })}
        />
        <SliderRow
          id="ascii-shark-grain"
          label="字符大小"
          value={Math.round(settings.grain * 100)}
          min={GRAIN_MIN * 100}
          max={GRAIN_MAX * 100}
          step={5}
          display={percent(settings.grain)}
          disabled={off}
          onChange={(value) => update({ grain: value / 100 })}
        />
      </Section>

      <Section
        title="点击水波"
        control={(
          <input
            id="ascii-shark-ripple"
            aria-label="点击水波"
            type="checkbox"
            checked={settings.ripple}
            onChange={(event) => update({ ripple: event.target.checked })}
            style={checkboxStyle}
          />
        )}
      >
        <SliderRow
          id="ascii-shark-ripple-strength"
          label="水波强度"
          value={Math.round(settings.rippleStrength * 100)}
          min={0}
          max={100}
          step={1}
          display={percent(settings.rippleStrength)}
          disabled={!settings.ripple}
          onChange={(value) => update({ rippleStrength: value / 100 })}
        />
      </Section>

      <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: 4 }}>
        <button
          type="button"
          className="ashark-btn"
          disabled={atDefaults}
          onClick={() => {
            setLocal(resetSettings());
            setOpenId(null);
          }}
          style={{ fontSize: 12, padding: '5px 12px' }}
        >
          恢复默认
        </button>
      </div>
    </div>
  );
}
