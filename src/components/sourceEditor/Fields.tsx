import { ModiffFieldShell, ModiffSelect, ModiffNumberInput } from '../../ui';

export function Choice({
  label,
  value,
  values,
  change,
}: {
  label: string;
  value: string;
  values: (string | [string, string])[];
  change: (value: string) => void;
}) {
  return (
    <ModiffFieldShell label={label}>
      <ModiffSelect
        aria-label={label}
        value={value}
        options={values.map((entry) =>
          typeof entry === 'string' ? { value: entry, label: entry } : { value: entry[0], label: entry[1] },
        )}
        onValueChange={change}
      />
    </ModiffFieldShell>
  );
}
export function Numeric({
  label,
  value,
  min = 0,
  max,
  step = 1,
  change,
}: {
  label: string;
  value: number;
  min?: number;
  max: number;
  step?: number;
  change: (n: number) => void;
}) {
  return (
    <ModiffFieldShell label={label}>
      <ModiffNumberInput
        aria-label={label}
        value={value}
        min={min}
        max={max}
        step={step}
        onValueChange={(v) => {
          if (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max) change(v);
        }}
      />
    </ModiffFieldShell>
  );
}
