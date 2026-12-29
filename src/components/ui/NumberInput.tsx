import { type ChangeEvent } from 'react';

export interface NumberInputProps {
  id?: string;
  label?: string;
  value: number | null;
  onChange: (value: number | null) => void;
  unit?: string;
  min?: number;
  max?: number;
  step?: number | 'any';
  placeholder?: string;
  disabled?: boolean;
  hint?: string;
  allowEmpty?: boolean;
  highlightEmpty?: boolean;
  className?: string;
}

export function NumberInput({
  id,
  label,
  value,
  onChange,
  unit,
  min,
  max,
  step = 'any',
  placeholder,
  disabled = false,
  hint,
  allowEmpty = true,
  highlightEmpty = false,
  className = '',
}: NumberInputProps) {
  const displayValue =
    value === null || Number.isNaN(value) || !Number.isFinite(value)
      ? ''
      : String(value);

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.trim();
    if (raw === '') {
      onChange(allowEmpty ? null : 0);
      return;
    }
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) {
      return;
    }
    let next = parsed;
    if (min !== undefined && next < min) next = min;
    if (max !== undefined && next > max) next = max;
    onChange(next);
  };

  const isEmptyWarning = highlightEmpty && value === null;

  return (
    <div className={`flex flex-col gap-1 ${className}`.trim()}>
      {label && (
        <label htmlFor={id} className="text-xs font-medium text-slate-700">
          {label}
        </label>
      )}
      <div className="relative flex items-center">
        <input
          id={id}
          type="number"
          inputMode="decimal"
          value={displayValue}
          onChange={handleChange}
          min={min}
          max={max}
          step={step}
          placeholder={placeholder}
          disabled={disabled}
          className={`w-full rounded-lg border px-3 py-1.5 text-sm text-slate-800 shadow-sm transition-colors focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400 ${
            unit ? 'pr-16' : ''
          } ${
            isEmptyWarning
              ? 'border-amber-400 bg-amber-50/40 focus:border-amber-500 focus:ring-amber-200'
              : 'border-slate-300 bg-white focus:border-emerald-500 focus:ring-emerald-200'
          }`}
        />
        {unit && (
          <span className="pointer-events-none absolute right-2.5 text-xs font-medium text-slate-500">
            {unit}
          </span>
        )}
      </div>
      {hint && <p className="text-[11px] text-slate-500">{hint}</p>}
    </div>
  );
}
