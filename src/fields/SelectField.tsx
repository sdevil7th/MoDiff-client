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

// Restrict captions to known settings. A repository, path or user-authored
// display label can contain the same words and must remain verbatim.
const namedChoices = new Set([
  'mode',
  'device_map',
  'quantization_mode',
  'backend',
  'quant_type',
  'quantized_components',
  'component',
  'components',
  'output_type',
  'depth_convention',
  'layout',
  'scope',
  'boundary',
  'fit',
  'sync',
  'preference',
  'reference_policy',
  'strategy',
  'out_of_range',
  'merge_method',
  'denoiser_cache',
  'generation_mode',
  'task',
  'timestamps',
  'format',
  'range_mode',
  'clip_audio',
]);
const choiceNames = new Map([
  ['bnb_4bit', '4-bit BnB'],
  ['bnb_8bit', '8-bit BnB'],
  ['quanto_float8', 'Quanto float8'],
  ['quanto_int8', 'Quanto int8'],
  ['torchao_float8', 'TorchAO float8'],
  ['torchao_mxfp8', 'TorchAO MXFP8'],
  ['torchao_nvfp4', 'TorchAO NVFP4'],
  ['torchao_int8_weight_only', 'TorchAO int8 weights only'],
  ['cuda', 'CUDA'],
  ['cpu', 'CPU'],
  ['balanced_low_0', 'Balanced, less on GPU 0'],
  ['vae', 'VAE'],
  ['unet', 'UNet'],
  ['qwen_low_vram', 'Qwen low VRAM'],
  ['pil', 'Pillow image'],
  ['pt', 'PyTorch tensor'],
  ['np', 'NumPy array'],
  ['json', 'JSON'],
  ['near_is_larger', 'Larger values are closer'],
  ['far_is_larger', 'Larger values are farther'],
  ['longest_hold', 'Hold last frames to match longest'],
  ['zip', 'Pair by position'],
  ['cartesian', 'All combinations'],
  ['framepack_continuous', 'FramePack continuous'],
  ['ltx_continuation', 'LTX continuation'],
  ['wan_continuation', 'Wan continuation'],
  ['multi_shot', 'Multiple shots'],
  ['cat', 'Concatenate'],
  ['svd', 'SVD'],
  ['ties', 'TIES'],
  ['ties_svd', 'TIES with SVD'],
  ['dare_ties', 'DARE TIES'],
  ['dare_linear', 'DARE linear'],
  ['text_kv', 'Text KV'],
  ['magcache', 'MagCache'],
  ['taylorseer', 'TaylorSeer'],
  ['fastercache', 'FasterCache'],
  ['pab', 'PAB'],
]);

function productOptionLabel(identity: string, fieldKey: string, value: string, fallback: string) {
  if (fieldKey === 'offload_mode')
    return Object.prototype.hasOwnProperty.call(OFFLOAD_LABELS, value) ? OFFLOAD_LABELS[value]! : fallback;
  if (fieldKey === 'weight_loading_mode') {
    if (value === 'cpu') return 'Load in system RAM (CPU)';
    if (value === 'cuda') return 'Load in GPU memory';
  }
  if (!identity.startsWith('modules.') || fallback !== value) return fallback;
  if (fieldKey === 'attention_backend') return attentionBackendLabel(value, fallback);
  if (!value) {
    if (identity === 'modules.ModularDiffusers.AutoModelLoader') {
      if (fieldKey === 'model_type') return 'Choose a component…';
      if (fieldKey === 'variant') return 'Default weights';
    }
    if (identity === 'modules.ModularDiffusers.QuantizationConfigNode' && fieldKey === 'bnb_4bit_compute_dtype')
      return 'Default precision';
    if (identity === 'modules.ModularDiffusers.Layers' && fieldKey === 'blocks_select')
      return 'Connect Layers to a compatible guidance stage to list blocks.';
  }
  if (namedChoices.has(fieldKey) && /^[a-z][a-z0-9_]*$/.test(value)) {
    if (value === 'none' && (fieldKey === 'quantization_mode' || fieldKey === 'backend')) return 'No quantization';
    return (
      choiceNames.get(value) ??
      value[0]!.toUpperCase() +
        value
          .slice(1)
          .replace(/_/g, ' ')
          .replace(/\b3d\b/g, '3D')
    );
  }
  return fallback;
}

function asString(value: unknown, fallback = '') {
  return typeof value === 'string' ? value : fallback;
}

export default function SelectField(props: FieldProps) {
  const identity = props.boundIdentity ?? props.module + '.' + props.action;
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
  const layerPicker = identity === 'modules.ModularDiffusers.Layers' && fieldKey === 'blocks_select';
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
            disabled: entry.disabled || (layerPicker && !entry.value),
            label: deviceField
              ? workflowDeviceLabel(entry.value, entry.label, torch)
              : productOptionLabel(identity, fieldKey, entry.value, entry.label),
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
          disabledReason,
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

  const layerHint =
    layerPicker && optionEntries.length === 1 && optionEntries[0]?.value === '' && optionEntries[0].label;
  return (
    <FieldFrame
      dataKey={props.fieldKey}
      hidden={props.hidden}
      disabled={props.disabled && !layerHint}
      layoutStyle={props.style}
      className="modiff-field relative"
    >
      <ModiffFieldShell
        htmlFor={props.inputId ?? props.nodeId + '-' + props.fieldKey}
        label={props.label}
        layout="inline"
        disabled={props.disabled && !layerHint}
        labelClassName="text-modiff-control max-w-[50%] pr-1 font-normal"
        className="flex w-full items-center justify-between gap-2 overflow-visible rounded-modiff-compact bg-modiff-bg px-2 py-1"
      >
        {layerHint ? (
          <span
            id={props.inputId ?? props.nodeId + '-' + props.fieldKey}
            className="min-w-0 flex-1 text-modiff-control"
          >
            {layerHint}
          </span>
        ) : multiple ? (
          <ModiffMultiSelect
            id={props.inputId ?? props.nodeId + '-' + props.fieldKey}
            value={Array.isArray(fieldValue) ? fieldValue : []}
            onValueChange={handleMultiChange}
            options={selectOptions}
            disabled={props.disabled}
            placeholder={placeholder || 'Select…'}
            title={
              optionEntries
                .filter((entry) => currentValues.includes(entry.value))
                .map((entry) => entry.label)
                .join(', ') || props.description
            }
            size="dense"
            className="min-w-0 flex-1"
            buttonClassName="h-auto min-h-8 border-transparent bg-transparent px-1 font-normal hover:border-modiff-border"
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
