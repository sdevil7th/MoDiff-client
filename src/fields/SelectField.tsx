// Derived from cubiq/Mellon-client and modified by the MoDiff project.

import { FieldProps } from '../components/NodeContent';
import { lazy, Suspense } from 'react';

import fieldAction from '../utils/fieldAction';
import { LoaderCircle } from 'lucide-react';
import { useInitialFieldAction } from '../utils/useInitialFieldAction';
import { FieldFrame, ModiffFieldShell, ModiffMultiSelect, ModiffSelect, type ModiffSelectOption } from '../ui';
import { useNodesStore } from '../stores/useNodeStore';
import {
  attentionBackendLabel,
  runtimeOptionEntries,
  workflowDeviceLabel,
  type RuntimeOptionEntry,
} from '../studio/runtimeOptions';

const AttentionField = lazy(() => import('./AttentionField'));

const OFFLOAD_LABELS: Record<string, string> = {
  none: 'Off',
  model_cpu: 'RAM/CPU model offload',
  sequential_cpu: 'RAM/CPU sequential offload',
  group_cpu: 'RAM/CPU group offload',
  group_disk: 'SSD group offload',
};

function productOptionLabel(fieldKey: string, value: string, fallback: string) {
  if (fieldKey === 'offload_mode') return OFFLOAD_LABELS[value] ?? fallback;
  if (fieldKey === 'weight_loading_mode') {
    if (value === 'cpu') return 'Load in system RAM (CPU)';
    if (value === 'cuda') return 'Load in GPU memory';
  }
  if (fieldKey === 'attention_backend') return attentionBackendLabel(value, fallback);
  return fallback;
}

function asString(value: unknown, fallback = '') {
  return typeof value === 'string' ? value : fallback;
}

export default function SelectField(props: FieldProps) {
  const binding = props.fieldOptions?.blockBindingV2;
  const fieldKey =
    binding &&
    typeof binding === 'object' &&
    'schemaVersion' in binding &&
    binding.schemaVersion === 2 &&
    'fieldOrPortId' in binding &&
    typeof binding.fieldOrPortId === 'string'
      ? binding.fieldOrPortId
      : props.fieldKey;
  const deviceField = fieldKey === 'device' || fieldKey.endsWith('_device');
  const torch = useNodesStore((state) => (deviceField ? state.runtimeStatus?.packages?.torch : undefined));
  const multiple = Boolean(props.fieldOptions?.multiple);
  const placeholder = asString(props.fieldOptions?.placeholder);
  const savedValue = multiple
    ? !Array.isArray(props.value)
      ? props.value !== undefined && props.value !== null
        ? [props.value]
        : []
      : props.value
    : fieldKey === 'offload_mode' && props.value === 'auto_cpu'
      ? 'model_cpu'
      : props.value;

  const entries: RuntimeOptionEntry[] = runtimeOptionEntries(props.options)
    .map((entry) =>
      entry.type === 'option'
        ? {
            ...entry,
            label: deviceField
              ? workflowDeviceLabel(entry.value, entry.label, torch)
              : productOptionLabel(fieldKey, entry.value, entry.label),
          }
        : entry,
    )
    .filter((entry) => fieldKey !== 'offload_mode' || entry.type === 'header' || entry.value !== 'auto_cpu');

  const configuredOptionEntries = entries.filter(
    (entry): entry is Extract<RuntimeOptionEntry, { type: 'option' }> => entry.type === 'option',
  );
  const configuredValues = configuredOptionEntries.map((entry) => entry.value);
  const metalAlias = savedValue === 'mps' ? 'mps:0' : savedValue === 'mps:0' ? 'mps' : undefined;
  // Show the installed spelling for imported graphs without rewriting the saved device.
  const currValue =
    deviceField &&
    metalAlias &&
    !configuredValues.includes(String(savedValue)) &&
    configuredOptionEntries.some((entry) => entry.value === metalAlias && entry.descriptor && !entry.disabled)
      ? metalAlias
      : savedValue;
  const currentValues = multiple
    ? Array.isArray(currValue)
      ? currValue.map(String)
      : []
    : String(currValue ?? '')
      ? [String(currValue)]
      : [];
  const unavailableEntries = currentValues
    .filter((value, index, values) => value && !configuredValues.includes(value) && values.indexOf(value) === index)
    .map((value) => ({
      type: 'option' as const,
      value,
      label: `${value} (unavailable)`,
      group: 'Unavailable saved value',
      disabled: true,
      disabledReason: 'This saved value is not available for the current node connections and runtime.',
    }));
  const optionEntries = [...configuredOptionEntries, ...unavailableEntries];
  const validOptions = optionEntries.map((entry) => entry.value);
  const selectOptions = [...entries, ...unavailableEntries].reduce<{ group?: string; options: ModiffSelectOption[] }>(
    (result, entry) => {
      if (entry.type === 'header') {
        result.group = entry.label;
      } else {
        const disabledReason = entry.disabledReason;
        result.options.push({
          value: entry.value,
          label: disabledReason ? <span title={disabledReason}>{entry.label}</span> : entry.label,
          group: entry.group ?? result.group,
          disabled: entry.disabled,
        });
      }
      return result;
    },
    { options: [] },
  ).options;

  const fieldValue = multiple
    ? Array.isArray(currValue)
      ? currValue.map(String).filter((v) => validOptions.includes(v))
      : []
    : validOptions.includes(String(currValue))
      ? String(currValue)
      : '';

  const handleOnChange = (value: string) => {
    const nextValue =
      fieldKey === 'sample_rate' && props.dataType === 'int' && /^\d+$/.test(value) ? Number(value) : value;
    props.updateStore(props.fieldKey, nextValue);
    fieldAction(props, nextValue);
  };

  const handleMultiChange = (newValue: string[]) => {
    props.updateStore(props.fieldKey, newValue);
    fieldAction(props, newValue);
  };

  useInitialFieldAction(props);

  if (!multiple && fieldKey === 'attention_backend' && props.fieldOptions?.attentionControl === true) {
    return (
      <Suspense
        fallback={
          <FieldFrame dataKey={props.fieldKey} hidden={props.hidden}>
            <span data-node-layout-pending role="status">
              Loading attention settings…
            </span>
          </FieldFrame>
        }
      >
        <AttentionField
          nodeId={props.nodeId}
          id={props.inputId ?? props.nodeId + '-' + props.fieldKey}
          fieldKey={props.fieldKey}
          value={String(fieldValue)}
          choices={selectOptions}
          onChange={handleOnChange}
          disabled={props.disabled}
          device={
            typeof props.fieldOptions.attentionDevice === 'string' ? props.fieldOptions.attentionDevice : undefined
          }
          sourceId={
            typeof props.fieldOptions.attentionSourceId === 'string' ? props.fieldOptions.attentionSourceId : undefined
          }
          hidden={props.hidden}
        />
      </Suspense>
    );
  }

  return (
    <FieldFrame
      dataKey={props.fieldKey}
      hidden={props.hidden}
      disabled={props.disabled}
      layoutStyle={props.style}
      className="modiff-field relative"
    >
      <ModiffFieldShell
        htmlFor={props.inputId ?? props.nodeId + '-' + props.fieldKey}
        label={props.label}
        layout="inline"
        disabled={props.disabled}
        labelClassName="text-modiff-control pointer-events-none max-w-[50%] pr-1 font-normal"
        className="flex w-full items-center justify-between gap-2 overflow-visible rounded-modiff-compact bg-modiff-bg px-2 py-1"
      >
        {multiple ? (
          <ModiffMultiSelect
            id={props.inputId ?? props.nodeId + '-' + props.fieldKey}
            value={Array.isArray(fieldValue) ? fieldValue : []}
            onValueChange={handleMultiChange}
            options={selectOptions}
            disabled={props.disabled}
            placeholder={placeholder || 'Select…'}
            size="dense"
            className="min-w-0 flex-1"
            buttonClassName="border-transparent bg-transparent px-1 font-normal hover:border-modiff-border"
            optionsClassName="z-[110]"
            renderValue={(selectedOptions) => (
              <span className="flex min-w-0 flex-wrap gap-1">
                {selectedOptions.map((option) => (
                  <span
                    key={option.value}
                    className="max-w-32 truncate rounded-modiff-compact bg-modiff-panel px-2 py-0.5 text-xs"
                  >
                    {option.label}
                  </span>
                ))}
              </span>
            )}
          />
        ) : optionEntries.length === 1 ? (
          <span
            id={props.inputId ?? props.nodeId + '-' + props.fieldKey}
            className="min-w-0 flex-1 truncate px-1 py-1 text-sm text-modiff-text"
            title={optionEntries[0]?.label}
          >
            {optionEntries[0]?.label}
          </span>
        ) : (
          <ModiffSelect
            id={props.inputId ?? props.nodeId + '-' + props.fieldKey}
            value={String(fieldValue)}
            disabled={props.disabled}
            onValueChange={handleOnChange}
            options={selectOptions}
            placeholder={placeholder || 'Select…'}
            size="dense"
            className="min-w-0 flex-1"
            title={optionEntries.find((entry) => entry.value === String(fieldValue))?.label}
            buttonClassName="border-transparent bg-transparent px-1 hover:border-modiff-border"
          />
        )}
      </ModiffFieldShell>
      {props.disabled && Boolean(props.fieldOptions?.loading) && (
        <LoaderCircle size={16} className="absolute right-1.5 top-1.5 animate-spin bg-modiff-bg text-hf-yellow" />
      )}
    </FieldFrame>
  );
}
