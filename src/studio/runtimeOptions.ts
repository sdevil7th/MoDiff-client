import type { RuntimePackageStatus } from '../stores/useNodeStore';
import type { OptionDescriptor } from './types';
import type { NodeParamOptions, NodeParams } from '../stores/useNodeStore';
import type { CustomNodeType } from '../stores/useFlowStore';
import { blockControlBindingV2 } from './blockControlConnectionsV2';

type UnknownRecord = Record<string, unknown>;

export type RuntimeOptionEntry =
  | {
      key: string;
      label: string;
      raw: unknown;
      type: 'header';
    }
  | {
      key: string;
      value: string;
      label: string;
      group?: string;
      disabled: boolean;
      disabledReason?: string;
      descriptor?: OptionDescriptor;
      raw: unknown;
      type: 'option';
    };

function isRecord(value: unknown): value is UnknownRecord {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function primitiveText(value: unknown) {
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? String(value) : '';
}

function recordText(record: UnknownRecord, keys: readonly string[]) {
  for (const key of keys) {
    const value = primitiveText(record[key]);
    if (value) return value;
  }
  return '';
}

export function isOptionDescriptor(value: unknown): value is OptionDescriptor {
  if (!isRecord(value)) return false;
  return value.schemaVersion === 1 && typeof value.value === 'string' && typeof value.label === 'string';
}

export function optionDescriptorIsSelectable(descriptor: OptionDescriptor) {
  return (
    descriptor.compatibility === 'compatible' &&
    descriptor.availability === 'installed' &&
    descriptor.installationState === 'installed'
  );
}

function descriptorDisabledReason(descriptor: OptionDescriptor) {
  if (descriptor.disabledReason) return descriptor.disabledReason;
  if (descriptor.availability === 'remote' || descriptor.installationState === 'installable') {
    return 'Install this option before using it.';
  }
  if (descriptor.installationState === 'installing') {
    return 'This option is still being installed.';
  }
  if (descriptor.compatibility === 'unknown') {
    return 'Compatibility with the current node connections and runtime has not been established.';
  }
  return 'This option is not compatible with the current node connections and runtime.';
}

function normalizedOption(raw: unknown, fallbackValue?: string, fallbackKey?: string): RuntimeOptionEntry | null {
  if (isOptionDescriptor(raw)) {
    const disabled = !optionDescriptorIsSelectable(raw);
    return {
      type: 'option',
      key: fallbackKey ?? raw.value,
      value: raw.value,
      label: raw.label,
      group: raw.group,
      disabled,
      disabledReason: disabled ? descriptorDisabledReason(raw) : undefined,
      descriptor: raw,
      raw,
    };
  }

  if (isRecord(raw)) {
    const value = fallbackValue ?? recordText(raw, ['value', 'id', 'key']);
    if (!value) return null;
    const label = recordText(raw, ['label', 'name', 'title']) || value;
    return {
      type: 'option',
      key: fallbackKey ?? value,
      value,
      label,
      disabled: Boolean(raw.disabled),
      disabledReason: primitiveText(raw.disabledReason) || undefined,
      raw,
    };
  }

  const value = fallbackValue ?? primitiveText(raw);
  if (!value) return null;
  return {
    type: 'option',
    key: fallbackKey ?? value,
    value,
    label: primitiveText(raw) || value,
    disabled: false,
    raw,
  };
}

/**
 * Normalizes both the versioned backend option contract and legacy node option
 * declarations. Invalid object values are omitted instead of becoming
 * "[object Object]".
 */
export function runtimeOptionEntries(options: unknown, currentOptions?: unknown): RuntimeOptionEntry[] {
  if (currentOptions !== undefined) options = runtimeOptionPresentation(options, currentOptions);
  if (Array.isArray(options)) {
    return options
      .map((option, index) => normalizedOption(option, undefined, `option-${index}`))
      .filter((entry): entry is RuntimeOptionEntry => Boolean(entry));
  }

  if (!isRecord(options)) return [];

  return Object.entries(options)
    .map(([key, option]) => {
      if (key.startsWith('__')) {
        const label = isRecord(option)
          ? recordText(option, ['label', 'name', 'title']) || key
          : primitiveText(option) || key;
        return { type: 'header' as const, key, label, raw: option };
      }
      return normalizedOption(option, key, key);
    })
    .filter((entry): entry is RuntimeOptionEntry => Boolean(entry));
}

/** Current runtime status is presentation, not part of an imported document. */
export function runtimeOptionPresentation(options: unknown, currentOptions: unknown): NodeParamOptions {
  const saved = runtimeOptionEntries(options);
  const current = runtimeOptionEntries(currentOptions);
  if (![...saved, ...current].some((row) => row.type === 'option' && row.descriptor)) {
    return (options ?? []) as NodeParamOptions;
  }
  const present = (raw: unknown, key?: string) => {
    const entry = normalizedOption(raw, key, key);
    if (!entry || entry.type !== 'option') return raw;
    const matches = current.filter((row) => row.type === 'option' && row.value === entry.value);
    const match = matches.length === 1 ? matches[0] : undefined;
    const live = match?.type === 'option' ? match.descriptor : undefined;
    return {
      schemaVersion: 1,
      value: entry.value,
      label: entry.label,
      ...(entry.group ? { group: entry.group } : {}),
      compatibility: live?.compatibility ?? 'unknown',
      availability: live?.availability ?? 'unavailable',
      installationState: live?.installationState ?? 'unavailable',
      ...(live?.dependencies ? { dependencies: { ...live.dependencies } } : {}),
      ...(live?.disabledReason
        ? { disabledReason: live.disabledReason }
        : !live
          ? { disabledReason: 'This option is not declared by the current runtime.' }
          : {}),
    };
  };
  if (Array.isArray(options)) return options.map((raw) => present(raw));
  if (!isRecord(options)) return [];
  return Object.fromEntries(
    Object.entries(options).map(([key, raw]) => [key, key.startsWith('__') ? raw : present(raw, key)]),
  );
}

function actionCanSetOptions(action: unknown, fieldKey: string): boolean {
  if (Array.isArray(action)) return action.some((item) => actionCanSetOptions(item, fieldKey));
  if (typeof action === 'string') return true;
  if (!isRecord(action)) return false;
  return (
    action.action === 'exec' ||
    action.action === 'create' ||
    (action.action === 'value' && action.target === fieldKey && action.prop === 'options')
  );
}

/** Dynamic actions/optionsSource keep their existing authority and consent. */
export function registeredRuntimeOptionPresentation(
  options: NodeParamOptions,
  fieldKey: string,
  currentFields: Record<string, NodeParams> | undefined,
): NodeParamOptions {
  const current = currentFields?.[fieldKey];
  if (
    !current ||
    Object.prototype.hasOwnProperty.call(current, 'optionsSource') ||
    (current.runtimeOptions !== 'availability' &&
      current.runtimeOptions !== 'choices' &&
      Object.values(currentFields ?? {}).some(
        (field) => actionCanSetOptions(field.onChange, fieldKey) || actionCanSetOptions(field.onSignal, fieldKey),
      ))
  ) {
    return options;
  }
  const choices = current.runtimeOptions === 'choices' ? (current.options ?? []) : options;
  return runtimeOptionPresentation(choices, current.options ?? []);
}

/** Aliased controls retain authored choices; every declared consumer must agree. */
export function blockRuntimeOptionPresentation(
  options: NodeParamOptions,
  key: string,
  param: NodeParams,
  node: CustomNodeType | undefined,
  owner: CustomNodeType | undefined,
  registry: Record<string, { params?: Record<string, NodeParams> }>,
): NodeParamOptions | null {
  const source = blockControlBindingV2(node, key, param, owner ? [owner] : []);
  if (!source) return null;
  const { instance, control } = source;
  const presentations = [control.binding, ...(control.mirrorBindings ?? [])].flatMap((target) => {
    const suppliers = instance.effectiveGraph.nodes.filter((entry) => entry.nodeId === target.nodeId);
    const supplier = suppliers.length === 1 ? suppliers[0] : undefined;
    const fields = supplier ? registry[`${supplier.data.module}.${supplier.data.action}`]?.params : undefined;
    const field = fields?.[target.fieldId];
    // A declared free-form mirror adds no finite enum restriction.
    if (
      field &&
      !Object.prototype.hasOwnProperty.call(field, 'options') &&
      !Object.prototype.hasOwnProperty.call(field, 'optionsSource')
    )
      return [];
    return [registeredRuntimeOptionPresentation(options, target.fieldId, fields)];
  });
  // Dynamic field actions/optionsSource retain their existing authority.
  if (!presentations.length || presentations.some((presentation) => presentation === options)) return options;
  const entries = presentations.map((presentation) => runtimeOptionEntries(presentation));
  const combined = entries[0]!.flatMap((entry) => {
    if (entry.type !== 'option') return [];
    const matches = entries.flatMap((rows) => rows.filter((row) => row.type === 'option' && row.value === entry.value));
    const selected = matches.find((row) => row.type === 'option' && row.disabled) ?? matches[0];
    return selected?.type === 'option' && selected.descriptor ? [selected.descriptor] : [];
  });
  // Only the live registry may opt a physical-device selector into current
  // membership. Dtypes, formats and all other controls keep authored choices.
  const primary = instance.effectiveGraph.nodes.find((entry) => entry.nodeId === control.binding.nodeId);
  const current = primary
    ? registry[`${primary.data.module}.${primary.data.action}`]?.params?.[control.binding.fieldId]
    : undefined;
  const choices = current?.runtimeOptions === 'choices' ? presentations[0]! : options;
  return runtimeOptionPresentation(choices, combined);
}

export function runtimeOptionValues(options: unknown, { includeDisabled = false }: { includeDisabled?: boolean } = {}) {
  return runtimeOptionEntries(options)
    .filter(
      (entry): entry is Extract<RuntimeOptionEntry, { type: 'option' }> =>
        entry.type === 'option' && (includeDisabled || !entry.disabled),
    )
    .map((entry) => entry.value);
}

export const recipeAttentionChoices = ['mps_slice_4', 'metal_flash_hub', 'aiter_flash_hub'];

const ATTENTION_BACKEND_LABELS: Readonly<Record<string, string>> = {
  inherit: 'Use pipeline setting',
  auto: 'Automatic',
  native: 'PyTorch native',
  _native_math: 'PyTorch math SDPA',
  _native_flash: 'PyTorch flash SDPA',
  _native_efficient: 'PyTorch memory-efficient SDPA',
  _native_cudnn: 'PyTorch cuDNN SDPA',
  mps_slice_4: 'Metal · 4-head slicing',
  metal_flash_hub: 'Metal Flash (Hugging Face)',
  aiter_flash_hub: 'AMD AITER Flash (Hugging Face)',
  flex: 'PyTorch FlexAttention',
  flash: 'FlashAttention 2',
  flash_hub: 'FlashAttention 2 (Hub)',
  flash_varlen: 'FlashAttention 2 (variable length)',
  flash_varlen_hub: 'FlashAttention 2 (Hub, variable length)',
  _flash_3: 'FlashAttention 3',
  _flash_varlen_3: 'FlashAttention 3 (variable length)',
  _flash_3_hub: 'FlashAttention 3 (Hub)',
  _flash_3_varlen_hub: 'FlashAttention 3 (Hub, variable length)',
  flash_4_hub: 'FlashAttention 4 (Hub)',
  sage: 'SageAttention',
  sage_hub: 'SageAttention (Hub)',
  sage_varlen: 'SageAttention (variable length)',
  xformers: 'xFormers',
};

export function attentionBackendLabel(value: string, fallback: string) {
  const label = ATTENTION_BACKEND_LABELS[value];
  return fallback === value && typeof label === 'string' ? label : fallback;
}

/** Keep the PyTorch device ID intact on disk while naming the physical device in the picker. */
export function workflowDeviceLabel(value: string, fallback: string, torch: RuntimePackageStatus | undefined) {
  if (value === 'cpu') return 'CPU';
  if (value === 'cpu:0' && fallback === value) return 'CPU (cpu:0)';
  const match = /^(cuda|mps|xpu)(?::(\d+))?$/u.exec(value);
  if (!match || !torch) return fallback;
  const [, type = '', index] = match;
  const devices = type === 'cuda' ? torch.cuda_devices : type === 'mps' ? torch.mps_devices : torch.xpu_devices;
  const device = devices?.find((item) => item.index === Number(index ?? 0));
  const name = device?.name || (type === 'cuda' && Number(index ?? 0) === 0 ? torch.cuda_device_name : undefined);
  if (!name) return fallback;
  const backend = device && 'backend' in device && typeof device.backend === 'string' ? device.backend : '';
  const platform = type === 'cuda' && /amd|radeon|rocm|hip/iu.test(name + ' ' + backend) ? 'ROCm' : type.toUpperCase();
  return `${name} · ${platform} (${value})`;
}
