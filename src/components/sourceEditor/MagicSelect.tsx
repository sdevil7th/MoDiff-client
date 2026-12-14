import { useEffect, useRef } from 'react';
import { ModiffCheckbox, ModiffNumberInput, ModiffSlider, StudioButton, StudioChip } from '../../ui';
import { modiffColors } from '../../theme/designTokens';
import { Choice } from './Fields';
import type { SelectionOperation, SelectionSettings } from './magicSelection';

export function SelectionToolbar({
  mode,
  choose,
  reset,
}: {
  mode: SelectionOperation;
  choose: (op: SelectionOperation) => void;
  reset: () => void;
}) {
  return (
    <div role="group" aria-label="Selection mode" className="ml-auto flex flex-wrap items-center gap-1">
      {(['replace', 'add', 'subtract'] as const).map((op) => (
        <StudioChip key={op} active={mode === op} aria-pressed={mode === op} onClick={() => choose(op)}>
          {{ replace: 'Replace', add: 'Add', subtract: 'Subtract' }[op]}
        </StudioChip>
      ))}
      <StudioButton title="Clear the active region, including its imported mask and object estimate" onClick={reset}>
        Reset region
      </StudioButton>
    </div>
  );
}

function Adjustment({
  label,
  value,
  max,
  onChange,
}: {
  label: string;
  value: number;
  max: number;
  onChange: (value: number, gesture?: symbol) => void;
}) {
  const gesture = useRef<symbol | undefined>(undefined);
  return (
    <div className="space-y-1">
      <div className="grid grid-cols-[minmax(0,1fr)_5rem] items-center gap-2">
        <span className="text-sm font-semibold">{label}</span>
        <ModiffNumberInput
          className="w-full"
          aria-label={label + ' value'}
          min={0}
          max={max}
          step={1}
          value={value}
          onValueChange={(n) => {
            if (typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= max) onChange(n);
          }}
        />
      </div>
      <ModiffSlider
        aria-label={label}
        className="block w-full accent-hf-yellow"
        min={0}
        max={max}
        step={1}
        value={value}
        onPointerDown={() => {
          gesture.current = Symbol();
        }}
        onPointerUp={() => {
          gesture.current = undefined;
        }}
        onPointerCancel={() => {
          gesture.current = undefined;
        }}
        onBlur={() => {
          gesture.current = undefined;
        }}
        onValueChange={(n) => onChange(n, gesture.current)}
      />
    </div>
  );
}
export function MagicSelectSettings({
  value,
  change,
  hasClick,
}: {
  value: SelectionSettings;
  change: (value: SelectionSettings, gesture?: symbol) => void;
  hasClick: boolean;
}) {
  return (
    <>
      <Choice
        label="Selection method"
        value={value.method}
        values={[
          ['edge', 'Edge-aware'],
          ['colour', 'Colour'],
        ]}
        change={(method) => change({ ...value, method: method === 'colour' ? 'colour' : 'edge', contiguous: true })}
      />
      <Adjustment
        label="Colour tolerance"
        value={value.tolerance}
        max={255}
        onChange={(tolerance, g) => change({ ...value, tolerance }, g)}
      />
      {value.method === 'edge' ? (
        <Adjustment
          label="Edge sensitivity"
          value={value.sensitivity}
          max={100}
          onChange={(sensitivity, g) => change({ ...value, sensitivity }, g)}
        />
      ) : (
        <ModiffCheckbox
          label="Include disconnected areas"
          checked={!value.contiguous}
          onCheckedChange={(all) => change({ ...value, contiguous: !all })}
        />
      )}
      <ModiffCheckbox
        label="Smooth edges"
        checked={value.smooth}
        onCheckedChange={(smooth) => change({ ...value, smooth })}
      />
      <p className="text-sm text-modiff-subtle-text">
        {hasClick ? 'Settings adjust the last Magic Select click in this region.' : 'Click the subject to select it.'}
        {value.method === 'edge' ? ' Raise edge sensitivity to stop at smaller colour changes.' : ''}
      </p>
    </>
  );
}

// Tint the server's grayscale selection only for display. The server alone
// computes and persists the full-size mask.
export function SelectionOverlay({ url, protect }: { url: string; protect: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d', { willReadFrequently: true });
    if (!canvas || !ctx) return;
    const image = new Image();
    image.onload = () => {
      canvas.width = image.width;
      canvas.height = image.height;
      ctx.drawImage(image, 0, 0);
      const data = ctx.getImageData(0, 0, image.width, image.height);
      const source = data.data;
      const out = ctx.createImageData(image.width, image.height);
      const colour = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
      const tint = colour(protect ? modiffColors.connectionInvalid : modiffColors.connectionValid);
      const outline = colour(modiffColors.primary);
      const stride = image.width * 4;
      for (let i = 0; i < source.length; i += 4) {
        const v = source[i]!;
        if (!v) continue;
        const border =
          v >= 128 &&
          (i < stride ||
            i >= source.length - stride ||
            i % stride === 0 ||
            i % stride === stride - 4 ||
            source[i - 4]! < 128 ||
            source[i + 4]! < 128 ||
            source[i - stride]! < 128 ||
            source[i + stride]! < 128);
        out.data.set(border ? outline : tint, i);
        out.data[i + 3] = border ? 255 : Math.round(v * 0.42);
      }
      ctx.putImageData(out, 0, 0);
    };
    image.src = url;
    return () => {
      image.onload = null;
    };
  }, [url, protect]);
  return (
    <canvas
      ref={ref}
      aria-label={protect ? 'Protected selection' : 'Editable selection'}
      role="img"
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  );
}
