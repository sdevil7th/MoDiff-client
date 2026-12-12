// Derived from cubiq/Mellon-client and modified by the MoDiff project.

import { FieldProps } from '../components/NodeContent';
import { useEffect, useRef, useState } from 'react';
import { FieldFrame, ModiffCheckbox, ModiffFieldShell, RangeSliderFrame } from '../ui';
import { GraphControlInput } from '../ui/GraphControls';

type LayerConfigValue = {
  dropout?: unknown;
  dropout_visible?: unknown;
  skip_checkboxes_visible?: unknown;
  indices?: unknown;
  skip_attention?: unknown;
  skip_attention_scores?: unknown;
  skip_ff?: unknown;
};

function asLayerConfig(value: unknown): LayerConfigValue {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as LayerConfigValue) : {};
}

const skipOptions = [
  ['skip_attention', 'Skip attention'],
  ['skip_attention_scores', 'Skip attention scores'],
  ['skip_ff', 'Skip feed-forward blocks'],
] as const;

function dropoutText(percent: number) {
  return Math.min(1, Math.max(0.01, percent / 100)).toFixed(2);
}

export default function LayerConfigField(props: FieldProps) {
  const { fieldKey, updateStore } = props;
  const inputId = props.inputId ?? `${props.nodeId}-${fieldKey}`;
  const fieldValue = asLayerConfig(props.value);
  const fallbackValue = Number.isFinite(Number(props.default)) ? Number(props.default) : 1.0;

  const dropout = Number(fieldValue.dropout ?? fallbackValue);
  const currentSliderValue = 100 * Math.min(1, Math.max(0.01, Number.isNaN(dropout) ? fallbackValue : dropout));
  const currentIndices = typeof fieldValue.indices === 'string' ? fieldValue.indices : '';
  const [draftDropout, setDraftDropout] = useState(currentSliderValue);
  const [draftIndices, setDraftIndices] = useState(currentIndices);
  const skipNextIndicesCommitRef = useRef(false);

  useEffect(() => {
    setDraftDropout(currentSliderValue);
  }, [currentSliderValue]);

  useEffect(() => {
    setDraftIndices(currentIndices);
  }, [currentIndices]);

  function commitIndices(indices: string) {
    if (indices !== currentIndices) updateStore(fieldKey, { ...fieldValue, indices });
  }

  const dropoutVisible = fieldValue.dropout_visible ?? true;
  const skipCheckboxesVisible = fieldValue.skip_checkboxes_visible ?? true;

  return (
    <FieldFrame
      dataKey={props.fieldKey}
      hidden={props.hidden}
      disabled={props.disabled}
      layoutStyle={props.style}
      className="modiff-field"
    >
      <ModiffFieldShell
        htmlFor={inputId}
        label={props.label}
        disabled={props.disabled}
        labelClassName="font-normal text-modiff-text"
        className="nodrag nowheel rounded-modiff-compact border border-modiff-border-subtle px-2 py-1"
      >
        {dropoutVisible && (
          <div className="flex w-full items-center gap-2">
            <RangeSliderFrame
              id={`${inputId}-dropout`}
              aria-label={`${props.label || 'Layer'} dropout`}
              className="min-w-0 flex-1 px-0 py-0"
              value={draftDropout}
              onChange={(value) => setDraftDropout(Array.isArray(value) ? value[0] : value)}
              onCommit={(value) =>
                updateStore(fieldKey, {
                  ...fieldValue,
                  dropout: Number(dropoutText(Array.isArray(value) ? value[0] : value)),
                })
              }
              disabled={props.disabled}
              min={1}
              max={100}
            />
            <span className="w-9 text-right text-xs text-modiff-subtle-text">{dropoutText(draftDropout)}</span>
          </div>
        )}

        <div className="flex w-full items-center">
          <GraphControlInput
            id={inputId}
            value={draftIndices}
            onChange={(event) => setDraftIndices(event.target.value)}
            onBlur={(event) => {
              if (skipNextIndicesCommitRef.current) {
                skipNextIndicesCommitRef.current = false;
                return;
              }
              commitIndices(event.currentTarget.value);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.currentTarget.blur();
              }
              if (event.key === 'Escape') {
                skipNextIndicesCommitRef.current = true;
                setDraftIndices(currentIndices);
                event.currentTarget.blur();
              }
            }}
            placeholder="Indices"
            title="Layer Indices"
            disabled={props.disabled}
            className="text-modiff-tiny min-w-0 flex-1 rounded-modiff-compact border border-modiff-border bg-modiff-bg px-2 py-1 text-modiff-text outline-none focus:border-modiff-focus disabled:cursor-not-allowed disabled:opacity-50"
          />
        </div>
        {skipCheckboxesVisible && (
          <div className="flex flex-wrap gap-x-2 gap-y-1">
            {skipOptions.map(([key, label]) => (
              <ModiffCheckbox
                key={key}
                checked={Boolean(fieldValue[key])}
                disabled={props.disabled}
                label={label}
                onCheckedChange={(checked) => updateStore(fieldKey, { ...fieldValue, [key]: checked })}
                className="gap-0.5 text-modiff-label"
              />
            ))}
          </div>
        )}
      </ModiffFieldShell>
    </FieldFrame>
  );
}
