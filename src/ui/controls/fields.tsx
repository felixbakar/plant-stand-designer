import { useEffect, useId, useRef, useState, type JSX, type PointerEvent, type ReactNode } from 'react';
import { clamp, round } from '../../core/math';
import { Icon } from './Icon';

const show = (v: number, d = 2): string => round(v, d).toString().replace('.', ',');

/**
 * Reads what people actually type: decimal commas, units and small sums such
 * as "200+18" or "360/2".
 */
export function parseNumber(input: string): number | null {
  const s = input.replace(/\s|mm|kg|°|%/gi, '').replace(/,/g, '.').replace(/−/g, '-').replace(/×/g, '*');
  if (!/^[-+*/().\d]+$/.test(s)) return null;
  let i = 0;
  const factor = (): number => {
    if (s[i] === '-') {
      i++;
      return -factor();
    }
    if (s[i] === '+') {
      i++;
      return factor();
    }
    if (s[i] === '(') {
      i++;
      const v = sum();
      if (s[i] === ')') i++;
      return v;
    }
    const m = /^\d*\.?\d*/.exec(s.slice(i))![0];
    if (!m || m === '.') return Number.NaN;
    i += m.length;
    return Number.parseFloat(m);
  };
  const product = (): number => {
    let v = factor();
    while (s[i] === '*' || s[i] === '/') v = s[i++] === '*' ? v * factor() : v / factor();
    return v;
  };
  const sum = (): number => {
    let v = product();
    while (s[i] === '+' || s[i] === '-') v = s[i++] === '+' ? v + product() : v - product();
    return v;
  };
  const v = sum();
  return i === s.length && Number.isFinite(v) ? v : null;
}

interface NumberFieldProps {
  label: string;
  value: number;
  /** Shown instead of the value when several parts differ. */
  mixed?: boolean;
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  hint?: string;
  disabled?: boolean;
  onChange: (value: number) => void;
}

/** Number input with steppers. Dragging the label sideways changes the value. */
export function NumberField({ label, value, mixed, unit, min = -Infinity, max = Infinity, step = 1, hint, disabled, onChange }: NumberFieldProps): JSX.Element {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const scrub = useRef<{ x: number; value: number; moved: boolean } | null>(null);
  const text = draft ?? (mixed ? '' : show(value));

  const commit = (): void => {
    if (draft === null) return;
    const v = parseNumber(draft);
    setDraft(null);
    if (v !== null) onChange(clamp(v, min, max));
  };
  const nudge = (dir: number): void => onChange(clamp(round(Math.round((value + dir * step) / step) * step, 4), min, max));

  const drag = {
    onPointerDown: (e: PointerEvent<HTMLElement>): void => {
      if (disabled || e.pointerType !== 'mouse') return;
      scrub.current = { x: e.clientX, value, moved: false };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: PointerEvent<HTMLElement>): void => {
      const s = scrub.current;
      if (!s) return;
      const steps = Math.round((e.clientX - s.x) / 3);
      if (steps === 0 && !s.moved) return;
      s.moved = true;
      onChange(clamp(round(s.value + steps * step, 4), min, max));
    },
    onPointerUp: (): void => {
      scrub.current = null;
    },
  };

  return (
    <div className="field">
      <label htmlFor={id} className="scrub" {...drag}>{label}</label>
      <div className="number">
        <button type="button" tabIndex={-1} aria-label={`Minska ${label.toLowerCase()}`} disabled={disabled || value <= min} onClick={() => nudge(-1)}>
          <Icon name="minus" size={14} />
        </button>
        <input
          id={id}
          type="text"
          inputMode="decimal"
          enterKeyHint="done"
          autoComplete="off"
          disabled={disabled}
          value={text}
          placeholder={mixed ? 'Olika' : undefined}
          aria-describedby={hint ? `${id}-h` : undefined}
          onFocus={(e) => {
            const el = e.currentTarget;
            requestAnimationFrame(() => el.select());
          }}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
            else if (e.key === 'Escape') {
              setDraft(null);
              e.stopPropagation();
            } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
              e.preventDefault();
              setDraft(null);
              nudge((e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1));
            }
          }}
        />
        {unit && <span className="unit">{unit}</span>}
        <button type="button" tabIndex={-1} aria-label={`Öka ${label.toLowerCase()}`} disabled={disabled || value >= max} onClick={() => nudge(1)}>
          <Icon name="plus" size={14} />
        </button>
      </div>
      {hint && <p className="hint" id={`${id}-h`}>{hint}</p>}
    </div>
  );
}

interface SelectFieldProps {
  label: string;
  value: string;
  mixed?: boolean;
  options: { value: string; label: string }[];
  disabled?: boolean;
  hint?: string;
  onChange: (value: string) => void;
}

export function SelectField({ label, value, mixed, options, disabled, hint, onChange }: SelectFieldProps): JSX.Element {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="select">
        <select id={id} value={mixed ? '' : value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
          {mixed && <option value="" disabled>Olika</option>}
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <Icon name="chevron" size={12} />
      </div>
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
}

export function ToggleField({ label, value, disabled, hint, onChange }: { label: string; value: boolean; disabled?: boolean; hint?: string; onChange: (v: boolean) => void }): JSX.Element {
  const id = useId();
  return (
    <div className="field toggle-field">
      <label htmlFor={id}>{label}</label>
      <input id={id} type="checkbox" role="switch" checked={value} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
}

export function TextField({ label, value, onCommit, autoFocus }: { label: string; value: string; onCommit: (v: string) => void; autoFocus?: boolean }): JSX.Element {
  const id = useId();
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <div className="field text-field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="text"
        value={draft}
        maxLength={80}
        autoFocus={autoFocus}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => draft.trim() && draft !== value ? onCommit(draft.trim()) : setDraft(value)}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      />
    </div>
  );
}

export function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }): JSX.Element {
  const id = useId();
  return (
    <div className="field color-field">
      <label htmlFor={id}>{label}</label>
      <input id={id} type="color" value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

export function RangeField({ label, value, min, max, step, format, onChange }: { label: string; value: number; min: number; max: number; step: number; format: (v: number) => string; onChange: (v: number) => void }): JSX.Element {
  const id = useId();
  return (
    <div className="field range-field">
      <label htmlFor={id}>{label}</label>
      <output htmlFor={id}>{format(value)}</output>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </div>
  );
}

export function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T | null; options: { value: T; label: ReactNode; title?: string }[]; onChange: (v: T) => void }): JSX.Element {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value} title={o.title} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Section({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }): JSX.Element {
  return (
    <section className="section">
      <header>
        <h3>{title}</h3>
        {aside}
      </header>
      {children}
    </section>
  );
}
