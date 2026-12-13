import { useEffect, useState } from 'react';

interface Props {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  hint?: string;
  onChange: (v: number) => void;
}

/** macOS-style slider row with an editable number field. */
export function ParamRow({ label, value, min, max, step, unit = 'mm', hint, onChange }: Props) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(fmt(value, step)), [value, step]);
  const pct = ((Math.min(max, Math.max(min, value)) - min) / (max - min)) * 100;

  const commit = (raw: string) => {
    const v = parseFloat(raw.replace(',', '.'));
    if (Number.isFinite(v)) onChange(clamp(v, min, max * 4));
    else setText(fmt(value, step));
  };

  return (
    <div className="row param" title={hint}>
      <div className="param-head">
        <label>{label}</label>
        <div className="numfield">
          <input
            inputMode="decimal"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onBlur={(e) => commit(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
              if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                e.preventDefault();
                const d = (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1);
                onChange(clamp(round(value + d, step), min, max * 4));
              }
            }}
          />
          <span className="unit">{unit}</span>
        </div>
      </div>
      <input
        type="range"
        className="slider"
        min={min}
        max={max}
        step={step}
        value={Math.min(max, value)}
        style={{ ['--pct' as any]: `${pct}%` }}
        onChange={(e) => onChange(parseFloat(e.target.value))}
      />
    </div>
  );
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const round = (v: number, step: number) => Math.round(v / step) * step;
function fmt(v: number, step: number) {
  const d = step >= 1 ? 0 : step >= 0.1 ? 1 : 2;
  return v.toFixed(d);
}
