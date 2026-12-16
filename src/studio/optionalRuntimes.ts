import {
  invalidRuntimeContract as invalid,
  runtimeRecord as record,
  runtimeText as string,
} from './runtimeOptimizations';
import { isStudioArtifactId, REPO_ID } from './executionSpecs';
import type { StudioExecutionProfile, StudioImageAdapterAuthoringPolicy, StudioAdapterAuthoringPolicy } from './types';

export type OptionalRuntimeRequirement = {
  schemaVersion: 1;
  delivery: 'base' | 'optional_overlay';
  requiredNow: boolean;
  profileIds: string[];
  executionProfileIds: string[];
  state:
    | 'active'
    | 'base_satisfied'
    | 'busy_recovery_only'
    | 'missing'
    | 'present_unqualified'
    | 'repair_required'
    | 'restart_required'
    | 'staged'
    | 'unavailable'
    | 'wrong_version';
  reason: string;
};

export type OptionalRuntimeProfileStatus = {
  id: string;
  label: string;
  platform: 'linux' | 'macos' | 'windows';
  machine: 'arm64' | 'x86_64';
  specDigest: string;
  contractState: string;
  cutoverReady: boolean;
  installActionAvailable: boolean;
  activationAvailable: boolean;
  status: 'missing' | 'present_unqualified' | 'wrong_version';
  overlayStatus: 'active' | 'missing' | 'repair_required' | 'staged' | 'staged_unchecked';
  satisfiesProfiles: Array<{ profileId: string; specDigest: string }>;
  baseIncluded: boolean;
  packages?: Array<{
    distribution: string;
    requiredVersion: string;
    installedVersion?: string;
    status: 'missing' | 'present_unqualified' | 'wrong_version';
  }>;
};

export type OptionalRuntimeCatalog = {
  profiles: OptionalRuntimeProfileStatus[];
  processLoadStatus: 'active' | 'base' | 'busy_recovery_only' | 'repair_required' | 'restart_required';
  activeOptionalRuntimeSpecs: Array<{ profileId: string; specDigest: string }>;
  stagedEnvironmentIds: Record<string, string>;
  activeEnvironmentId: string | null;
  previousEnvironmentId: string | null;
  installBusy: boolean;
  latestJob: OptionalRuntimeJob | null;
};

export type OptionalRuntimeJob = {
  id: string;
  profileId: string;
  specDigest: string;
  operation: 'install' | 'activate';
  createdAt: number;
  updatedAt: number;
  status: 'queued' | 'running' | 'cancelling' | 'cancelled' | 'failed' | 'ready' | 'restarting' | 'verifying';
  progress: {
    phase:
      | 'queued'
      | 'copying'
      | 'downloading'
      | 'installing'
      | 'validating'
      | 'activating'
      | 'restarting'
      | 'restart_required'
      | 'verifying'
      | 'promoting'
      | 'ready'
      | 'cancelling'
      | 'cancelled'
      | 'failed';
    message: string;
  };
  result?: {
    environmentId: string;
    requiresActivation: boolean;
    restartRequired?: boolean;
  };
};

export type OptionalRuntimeMutation = {
  restartRequired: boolean;
  restarting: boolean;
  message?: string;
};

type StudioRuntimeDtype = 'float32' | 'float16' | 'bfloat16';
type StudioRuntimeQuantization = 'bnb_4bit' | 'bnb_8bit' | 'quanto_float8' | 'torchao_float8';

export type StudioExpertCudaPolicy = {
  schema_version: 1;
  blocked_dtypes: StudioRuntimeDtype[];
  recommended_dtype: StudioRuntimeDtype;
  offloaded_vram_bytes: number;
  resident_vram_bytes: number;
  quantized_resident_vram_bytes: Array<[StudioRuntimeQuantization, number]>;
};

type PackedDiskQuantizationPolicy = {
  schema_version: 1;
  quantization_mode: 'quanto_float8' | 'torchao_float8';
  offload_mode: 'group_disk';
  modular_node: 'modules.ModularDiffusers.QuantizationConfigNode';
  subfolder: 'transformer';
  component: 'transformer';
  preserve_modules?: never;
};

export type StudioExpertQuantizationPolicy =
  | PackedDiskQuantizationPolicy
  | {
      schema_version: 1;
      quantization_mode: 'bnb_4bit';
      offload_mode: 'model_cpu' | 'sequential_cpu' | 'group_cpu' | 'group_disk';
      modular_node: string;
      subfolder: string;
      component: string;
      four_bit_quant_type: 'nf4' | 'fp4';
      compute_dtype: StudioRuntimeDtype;
      double_quant: boolean;
      preserve_modules?: string[];
    };

export type StudioExpertMpsPolicy = {
  schema_version: 1;
  qualification: 'unqualified' | 'experimental';
  fallback_action: 'open_setup' | 'switch_to_z_image';
};

const runtimeId = /^[a-z0-9][a-z0-9._-]{0,127}$/;
const executionId = /^[a-z0-9][a-z0-9._:-]{0,127}$/;
const environmentId = /^runtime-[0-9]{1,16}-[0-9a-f]{8}$/;
const jobId = /^optjob-[A-Za-z0-9_-]{12}$/;
const specDigest = /^sha256:[0-9a-f]{64}$/;
const delivery = /^(?:base|optional_overlay)$/;
const requirementState =
  /^(?:active|base_satisfied|busy_recovery_only|missing|present_unqualified|repair_required|restart_required|staged|unavailable|wrong_version)$/;
const runtimeDtype = /^(?:float32|float16|bfloat16)$/;
const runtimeQuantization = /^(?:bnb_4bit|bnb_8bit|quanto_float8|torchao_float8)$/;
const EXPERT_CUDA_POLICY_KEYS =
  'blocked_dtypes,offloaded_vram_bytes,quantized_resident_vram_bytes,recommended_dtype,resident_vram_bytes,schema_version';
const EXPERT_QUANTIZATION_POLICY_KEYS =
  'component,compute_dtype,double_quant,four_bit_quant_type,modular_node,offload_mode,quantization_mode,schema_version,subfolder';
const EXPERT_MPS_POLICY_KEYS = 'fallback_action,qualification,schema_version';

function ids(value: unknown, pattern: RegExp, allowEmpty: boolean) {
  if (!Array.isArray(value) || value.length > 32 || (!allowEmpty && !value.length)) invalid();
  const result = value.map((id) => string(id, pattern));
  if (new Set(result).size !== result.length) invalid();
  return result;
}

function contractKey(requirement: OptionalRuntimeRequirement) {
  return `${requirement.delivery}|${requirement.requiredNow}|${[...requirement.profileIds].sort().join(',')}|${requirement.state}|${requirement.reason}`;
}

export function parseRuntimeModes<T extends string>(value: unknown, isMode: (value: unknown) => value is T) {
  if (!Array.isArray(value) || value.length > 32 || value.some((mode) => typeof mode !== 'string')) invalid();
  const modes = value.filter(isMode);
  if (new Set(modes).size !== modes.length) invalid();
  return modes;
}

export function parseOptionalRuntimeRequirement(value: unknown): OptionalRuntimeRequirement {
  const item = record(value);
  if (Object.keys(item).length !== 7 || item.schemaVersion !== 1 || typeof item.requiredNow !== 'boolean') invalid();
  string(item.delivery, delivery);
  const base = item.delivery === 'base';
  ids(item.profileIds, runtimeId, base);
  ids(item.executionProfileIds, executionId, base);
  string(item.state, requirementState);
  if (
    (base && (item.requiredNow || item.state !== 'base_satisfied')) ||
    (!base && (!item.requiredNow || item.state === 'base_satisfied'))
  )
    invalid();
  string(item.reason, /^[a-z][a-z0-9_]{0,127}$/);
  return item as unknown as OptionalRuntimeRequirement;
}

function runtimeBytes(value: unknown) {
  if (!Number.isSafeInteger(value) || (value as number) <= 0 || (value as number) > 1024 ** 4) invalid();
  return value as number;
}

function parseExpertCudaPolicy(value: unknown): StudioExpertCudaPolicy {
  const item = record(value);
  if (Object.keys(item).sort().join() !== EXPERT_CUDA_POLICY_KEYS || item.schema_version !== 1) invalid();
  if (!Array.isArray(item.blocked_dtypes) || !item.blocked_dtypes.length || item.blocked_dtypes.length > 3) invalid();
  const blocked = item.blocked_dtypes.map((dtype) => string(dtype, runtimeDtype) as StudioRuntimeDtype);
  const recommended = string(item.recommended_dtype, runtimeDtype) as StudioRuntimeDtype;
  if (new Set(blocked).size !== blocked.length || blocked.includes(recommended)) invalid();
  if (!Array.isArray(item.quantized_resident_vram_bytes) || item.quantized_resident_vram_bytes.length > 4) invalid();
  const quantized = item.quantized_resident_vram_bytes.map((entry) => {
    if (!Array.isArray(entry) || entry.length !== 2) invalid();
    return [string(entry[0], runtimeQuantization), runtimeBytes(entry[1])] as [StudioRuntimeQuantization, number];
  });
  if (new Set(quantized.map(([mode]) => mode)).size !== quantized.length) invalid();
  return {
    schema_version: 1,
    blocked_dtypes: blocked,
    recommended_dtype: recommended,
    offloaded_vram_bytes: runtimeBytes(item.offloaded_vram_bytes),
    resident_vram_bytes: runtimeBytes(item.resident_vram_bytes),
    quantized_resident_vram_bytes: quantized,
  };
}

function parseExpertQuantizationPolicy(value: unknown): StudioExpertQuantizationPolicy {
  const item = record(value);
  if (item.quantization_mode === 'quanto_float8' || item.quantization_mode === 'torchao_float8') {
    if (
      Object.keys(item).sort().join() !==
        'component,modular_node,offload_mode,quantization_mode,schema_version,subfolder' ||
      item.schema_version !== 1 ||
      item.offload_mode !== 'group_disk' ||
      item.modular_node !== 'modules.ModularDiffusers.QuantizationConfigNode' ||
      item.component !== 'transformer' ||
      item.subfolder !== 'transformer'
    )
      invalid();
    return item as PackedDiskQuantizationPolicy;
  }
  const { preserve_modules: preserve, ...required } = item;
  if (
    Object.keys(required).sort().join() !== EXPERT_QUANTIZATION_POLICY_KEYS ||
    item.schema_version !== 1 ||
    item.quantization_mode !== 'bnb_4bit' ||
    typeof item.double_quant !== 'boolean'
  )
    invalid();
  return {
    schema_version: 1,
    quantization_mode: 'bnb_4bit',
    offload_mode: string(
      item.offload_mode,
      /^(?:model_cpu|sequential_cpu|group_cpu|group_disk)$/,
    ) as StudioExpertQuantizationPolicy['offload_mode'],
    modular_node: string(item.modular_node, /^modules\.[A-Za-z\d_]+\.[A-Za-z\d_]+$/)!,
    subfolder: string(item.subfolder, /^[a-z][a-z\d_]{0,63}$/)!,
    component: string(item.component, /^[a-z][a-z\d_]{0,63}$/)!,
    four_bit_quant_type: string(item.four_bit_quant_type, /^(?:nf4|fp4)$/) as 'nf4' | 'fp4',
    compute_dtype: string(item.compute_dtype, runtimeDtype) as StudioRuntimeDtype,
    double_quant: item.double_quant,
    ...(preserve !== undefined && {
      preserve_modules: ids(
        preserve,
        /^(?=.{1,128}$)[a-zA-Z][a-zA-Z\d_]*(?:\.(?:[a-zA-Z][a-zA-Z\d_]*|\d+))*$/,
        false,
      ) as string[],
    }),
  };
}

function parseExpertMpsPolicy(value: unknown): StudioExpertMpsPolicy {
  const item = record(value);
  if (Object.keys(item).sort().join() !== EXPERT_MPS_POLICY_KEYS || item.schema_version !== 1) invalid();
  return {
    schema_version: 1,
    qualification: string(
      item.qualification,
      /^(?:unqualified|experimental)$/,
    ) as StudioExpertMpsPolicy['qualification'],
    fallback_action: string(
      item.fallback_action,
      /^(?:open_setup|switch_to_z_image)$/,
    ) as StudioExpertMpsPolicy['fallback_action'],
  };
}

export function parseAdapterAuthoringPolicy(
  value: unknown,
  modes: readonly string[],
  repositoryRevisions: readonly { repo: string; revision: string }[] | undefined,
  context: Pick<StudioExecutionProfile, 'loader_module' | 'loader_action' | 'execution_path'> | undefined,
): StudioAdapterAuthoringPolicy {
  const item = record(value);
  if (
    ![Object.prototype, null].includes(Object.getPrototypeOf(item)) ||
    Object.getOwnPropertySymbols(item).length ||
    Object.values(Object.getOwnPropertyDescriptors(item)).some(
      (descriptor) => !descriptor.enumerable || !Object.prototype.hasOwnProperty.call(descriptor, 'value'),
    )
  )
    invalid();
  if (
    Object.keys(item)
      .filter((key) => key !== 'requiredControls')
      .sort()
      .join() !== 'adapterNodeKey,maxOwnedAdapters,mediaKind,repositoryRevisions,schemaVersion,tasks' ||
    item.schemaVersion !== 1 ||
    (item.mediaKind !== 'image' && item.mediaKind !== 'audio') ||
    (item.mediaKind === 'audio'
      ? item.adapterNodeKey !== 'modules.DiffusersAudio.LoadAdapter' || item.maxOwnedAdapters !== 1
      : item.adapterNodeKey !== 'modules.ModularDiffusers.Lora' &&
        item.adapterNodeKey !== 'modules.DiffusersImage.LoadAdapter') ||
    !Number.isInteger(item.maxOwnedAdapters) ||
    (item.maxOwnedAdapters as number) < 1 ||
    (item.maxOwnedAdapters as number) > 32
  )
    invalid();
  if (
    !context ||
    !['loader_module', 'loader_action', 'execution_path'].every((key) =>
      Object.prototype.hasOwnProperty.call(context, key),
    )
  )
    invalid();
  const native =
    context.loader_module === 'modules.ModularDiffusers' &&
    context.loader_action === 'ModelsLoader' &&
    context.execution_path === 'modular-diffusers';
  const direct =
    context.loader_module === 'modules.DiffusersImage' &&
    context.loader_action === 'LoadPipeline' &&
    context.execution_path === 'direct-diffusers-image';
  const audio =
    context.loader_module === 'modules.DiffusersAudio' &&
    context.loader_action === 'LoadPipeline' &&
    context.execution_path === 'direct-diffusers-audio';
  if (item.mediaKind === 'audio' ? !audio : item.adapterNodeKey === 'modules.ModularDiffusers.Lora' ? !native : !direct)
    invalid();
  const tasks = ids(item.tasks, /^[a-z][a-z0-9_]{0,63}$/u, false) as string[];
  if (tasks.some((task) => !modes.includes(task))) invalid();
  const pairs = item.repositoryRevisions;
  if (!Array.isArray(pairs) || !pairs.length || pairs.length > 32) invalid();
  const seen = new Set<string>();
  const parsedPairs = pairs.map((raw) => {
    const pair = record(raw);
    if (Object.keys(pair).sort().join() !== 'repo,revision') invalid();
    const repo = string(pair.repo, /^[A-Za-z\d_][A-Za-z\d_.-]{0,95}\/[A-Za-z\d_][A-Za-z\d_.-]{0,95}$/u)!;
    const revision = string(pair.revision, /^[a-f0-9]{40}$/u)!;
    if (
      seen.has(repo.toLowerCase()) ||
      !repositoryRevisions?.some((declared) => declared.repo === repo && declared.revision === revision)
    )
      invalid();
    seen.add(repo.toLowerCase());
    return { repo, revision };
  });
  let requiredControls: StudioImageAdapterAuthoringPolicy['requiredControls'];
  if ('requiredControls' in item && !Object.prototype.hasOwnProperty.call(item, 'requiredControls')) invalid();
  if (Object.prototype.hasOwnProperty.call(item, 'requiredControls')) {
    const controls = record(item.requiredControls);
    if (
      ![Object.prototype, null].includes(Object.getPrototypeOf(controls)) ||
      Object.getOwnPropertySymbols(controls).length
    )
      invalid();
    const entries = Object.getOwnPropertyDescriptors(controls);
    const keys = Object.keys(entries);
    if (!keys.length || keys.length > 32) invalid();
    requiredControls = {};
    for (const key of keys) {
      if (!/^[a-z][a-z0-9_]{0,63}$/u.test(key) || ['constructor', 'prototype'].includes(key)) invalid();
      const descriptor = entries[key]!;
      if (!Object.prototype.hasOwnProperty.call(descriptor, 'value') || !descriptor.enumerable) invalid();
      const scalar: unknown = descriptor.value;
      if (
        scalar !== null &&
        typeof scalar !== 'boolean' &&
        !(
          typeof scalar === 'string' &&
          scalar.length > 0 &&
          scalar === scalar.trim() &&
          scalar.length <= 128 &&
          !/[\p{Cc}\u2028\u2029]/u.test(scalar)
        )
      )
        invalid();
      requiredControls[key] = scalar as string | boolean | null;
    }
  }
  const common = {
    schemaVersion: 1 as const,
    tasks,
    repositoryRevisions: parsedPairs,
    ...(requiredControls ? { requiredControls } : {}),
  };
  return item.mediaKind === 'audio'
    ? { ...common, mediaKind: 'audio', adapterNodeKey: 'modules.DiffusersAudio.LoadAdapter', maxOwnedAdapters: 1 }
    : {
        ...common,
        mediaKind: 'image',
        adapterNodeKey: item.adapterNodeKey as StudioImageAdapterAuthoringPolicy['adapterNodeKey'],
        maxOwnedAdapters: item.maxOwnedAdapters as number,
      };
}

/** Retained image-only boundary for existing callers. */
export function parseImageAdapterAuthoringPolicy(
  value: unknown,
  modes: readonly string[],
  repositoryRevisions: readonly { repo: string; revision: string }[] | undefined,
  context: Pick<StudioExecutionProfile, 'loader_module' | 'loader_action' | 'execution_path'> | undefined,
): StudioImageAdapterAuthoringPolicy {
  const policy = parseAdapterAuthoringPolicy(value, modes, repositoryRevisions, context);
  if (policy.mediaKind !== 'image') invalid();
  return policy;
}

export function parseOptionalRuntimeExecutionProfiles<T extends string>(
  value: unknown,
  aggregate: OptionalRuntimeRequirement | undefined,
  isMode: (value: unknown) => value is T,
) {
  if (!Array.isArray(value) || value.length > 32) invalid();
  const profiles = value.map((raw) => {
    const profile = record(raw);
    const id = string(profile.id, executionId);
    const modes = parseRuntimeModes(profile.modes, isMode);
    for (const repo of [profile.default_repo, profile.fallback_repo]) {
      if (repo != null && (typeof repo !== 'string' || !isStudioArtifactId(repo))) invalid();
    }
    if (profile.compatible_repos !== undefined) ids(profile.compatible_repos, REPO_ID, true);
    if (profile.repository_revisions !== undefined) {
      const pairs = profile.repository_revisions;
      if (!Array.isArray(pairs) || pairs.length > 32) invalid();
      const declared = [profile.default_repo, profile.fallback_repo, ...((profile.compatible_repos as string[]) ?? [])];
      const seen = new Set<string>();
      profile.repository_revisions = pairs.map((raw) => {
        const pair = record(raw);
        if (Object.keys(pair).sort().join() !== 'repo,revision') invalid();
        const repo = string(pair.repo, REPO_ID)!;
        const revision = string(pair.revision, /^[a-f0-9]{40}$/u)!;
        if (!declared.includes(repo) || seen.has(repo)) invalid();
        seen.add(repo);
        return { repo, revision };
      });
    }
    if (Object.prototype.hasOwnProperty.call(profile, 'adapterAuthoring'))
      profile.adapterAuthoring = parseAdapterAuthoringPolicy(
        profile.adapterAuthoring,
        modes,
        profile.repository_revisions as StudioImageAdapterAuthoringPolicy['repositoryRevisions'] | undefined,
        {
          loader_module: string(profile.loader_module)!,
          loader_action: string(profile.loader_action)!,
          execution_path: string(profile.execution_path)!,
        },
      );
    if (profile.optionalRuntimeRequirement !== undefined && profile.optional_runtime_requirement !== undefined)
      invalid();
    const rawRequirement = profile.optionalRuntimeRequirement ?? profile.optional_runtime_requirement;
    const requirement = rawRequirement === undefined ? undefined : parseOptionalRuntimeRequirement(rawRequirement);
    const expertCudaPolicy =
      profile.expert_cuda_policy === undefined ? undefined : parseExpertCudaPolicy(profile.expert_cuda_policy);
    const expertQuantizationPolicy =
      profile.expert_quantization_policy === undefined
        ? undefined
        : parseExpertQuantizationPolicy(profile.expert_quantization_policy);
    const expertMpsPolicy =
      profile.expert_mps_policy === undefined ? undefined : parseExpertMpsPolicy(profile.expert_mps_policy);
    const expertQuantizationModes =
      profile.expert_quantization_modes === undefined
        ? undefined
        : (ids(profile.expert_quantization_modes, runtimeQuantization, false) as StudioRuntimeQuantization[]);
    if (expertQuantizationModes && expertQuantizationModes.length > 4) invalid();
    const availableExpertQuantizationModes =
      profile.available_expert_quantization_modes === undefined
        ? expertQuantizationModes
        : (ids(profile.available_expert_quantization_modes, runtimeQuantization, true) as StudioRuntimeQuantization[]);
    if (
      availableExpertQuantizationModes &&
      (!expertQuantizationModes ||
        availableExpertQuantizationModes.some((mode) => !expertQuantizationModes.includes(mode)))
    )
      invalid();
    if (
      (profile.optional_runtime_delivery !== undefined &&
        !delivery.test(profile.optional_runtime_delivery as string)) ||
      (requirement &&
        (requirement.executionProfileIds.length !== 1 ||
          requirement.executionProfileIds[0] !== id ||
          (profile.optional_runtime_delivery !== undefined &&
            profile.optional_runtime_delivery !== requirement.delivery)))
    )
      invalid();
    if (Object.prototype.hasOwnProperty.call(profile, 'required_diffusers_provider')) {
      const provider = profile.required_diffusers_provider;
      if (typeof provider !== 'string' || !runtimeId.test(provider)) invalid();
      const declared = ids(profile.optional_runtime_profiles, runtimeId, false);
      if (
        profile.optional_runtime_delivery !== 'optional_overlay' ||
        !declared.includes(provider) ||
        requirement?.delivery !== 'optional_overlay' ||
        requirement.requiredNow !== true ||
        !requirement.profileIds.includes(provider)
      )
        invalid();
    }
    delete profile.optional_runtime_requirement;
    profile.modes = modes;
    profile.optionalRuntimeRequirement = requirement;
    if (expertCudaPolicy) profile.expert_cuda_policy = expertCudaPolicy;
    if (expertQuantizationPolicy) profile.expert_quantization_policy = expertQuantizationPolicy;
    if (expertMpsPolicy) profile.expert_mps_policy = expertMpsPolicy;
    if (expertQuantizationModes) profile.expert_quantization_modes = expertQuantizationModes;
    if (availableExpertQuantizationModes)
      profile.available_expert_quantization_modes = availableExpertQuantizationModes;
    return profile as Record<string, unknown> & {
      id: string;
      modes: T[];
      adapterAuthoring?: StudioImageAdapterAuthoringPolicy;
      optionalRuntimeRequirement?: OptionalRuntimeRequirement;
      expert_cuda_policy?: StudioExpertCudaPolicy;
      expert_quantization_policy?: StudioExpertQuantizationPolicy;
      expert_mps_policy?: StudioExpertMpsPolicy;
      expert_quantization_modes?: StudioRuntimeQuantization[];
      available_expert_quantization_modes?: StudioRuntimeQuantization[];
    };
  });
  if (new Set(profiles.map(({ id }) => id)).size !== profiles.length) invalid();
  const withRequirement = profiles.filter((profile) => profile.optionalRuntimeRequirement).length;
  if (
    (withRequirement > 0 && withRequirement < profiles.length) ||
    (aggregate && (!profiles.length || !withRequirement))
  )
    invalid();
  if (aggregate) {
    const actualIds = profiles.map(({ id }) => id).sort();
    if (actualIds.join('|') !== [...aggregate.executionProfileIds].sort().join('|')) invalid();
  }
  const contracts = profiles.map(({ optionalRuntimeRequirement }) =>
    optionalRuntimeRequirement ? contractKey(optionalRuntimeRequirement) : '',
  );
  if (aggregate && new Set(contracts).size === 1 && contracts[0] !== contractKey(aggregate)) invalid();
  for (const mode of new Set(profiles.flatMap(({ modes }) => modes))) {
    if (
      new Set(profiles.flatMap((profile, index) => (profile.modes.includes(mode) ? [contracts[index]] : []))).size > 1
    )
      invalid();
  }
  return profiles;
}

function parseProfile(value: unknown): OptionalRuntimeProfileStatus {
  const item = record(value);
  if (
    item.schemaVersion !== 1 ||
    ['cutoverReady', 'installActionAvailable', 'activationAvailable'].some((key) => typeof item[key] !== 'boolean')
  )
    invalid();
  string(item.id, runtimeId);
  string(item.label);
  string(item.platform, /^(?:linux|macos|windows)$/);
  string(item.machine, /^(?:arm64|x86_64)$/);
  string(item.specDigest, specDigest);
  string(item.contractState);
  string(item.status, /^(?:missing|present_unqualified|wrong_version)$/);
  string(item.overlayStatus, /^(?:active|missing|repair_required|staged|staged_unchecked)$/);
  if (item.baseIncluded !== undefined && typeof item.baseIncluded !== 'boolean') invalid();
  const rawSatisfiedProfiles = item.satisfiesProfiles ?? [];
  if (!Array.isArray(rawSatisfiedProfiles) || rawSatisfiedProfiles.length > 32) invalid();
  const satisfiesProfiles = rawSatisfiedProfiles.map((rawProfile) => {
    const profile = record(rawProfile);
    return {
      profileId: string(profile.id, runtimeId)!,
      specDigest: string(profile.specDigest, specDigest)!,
    };
  });
  if (
    new Set(satisfiesProfiles.map(({ profileId, specDigest: digest }) => profileId + digest)).size !==
    satisfiesProfiles.length
  )
    invalid();
  const rawPackages = item.packages ?? [];
  if (!Array.isArray(rawPackages) || rawPackages.length > 256) invalid();
  const packages = rawPackages.map((rawPackage) => {
    const pkg = record(rawPackage);
    return {
      distribution: string(pkg.distribution)!,
      requiredVersion: string(pkg.requiredVersion)!,
      installedVersion: pkg.installedVersion === undefined ? undefined : string(pkg.installedVersion)!,
      status: string(pkg.status, /^(?:missing|present_unqualified|wrong_version)$/) as
        'missing' | 'present_unqualified' | 'wrong_version',
    };
  });
  return {
    ...(item as unknown as OptionalRuntimeProfileStatus),
    packages,
    satisfiesProfiles,
    baseIncluded: item.baseIncluded === true,
  };
}

function nullableId(value: unknown, pattern: RegExp) {
  return value === null ? null : string(value, pattern)!;
}

export function parseOptionalRuntimeCatalog(value: unknown): OptionalRuntimeCatalog {
  const payload = record(value);
  const overlay = record(payload.overlay);
  const state = record(overlay.state);
  if (
    payload.schemaVersion !== 1 ||
    !Array.isArray(payload.profiles) ||
    payload.profiles.length > 32 ||
    !Array.isArray(overlay.environments) ||
    overlay.environments.length > 64
  )
    invalid();
  const profiles = payload.profiles.map(parseProfile);
  if (new Set(profiles.map(({ id }) => id)).size !== profiles.length) invalid();
  const activeEnvironmentId = nullableId(state.activeEnvironmentId, environmentId);
  const previousEnvironmentId = nullableId(state.previousEnvironmentId, environmentId);
  const activeOptionalRuntimeSpecs: Array<{ profileId: string; specDigest: string }> = [];
  const activeOptionalRuntimeSpecKeys = new Set<string>();
  const stagedEnvironmentIds: Record<string, string> = {};
  const ambiguousSpecs = new Set<string>();
  const seenEnvironments = new Set<string>();
  for (const rawEnvironment of overlay.environments) {
    const environment = record(rawEnvironment);
    const id = string(environment.id, environmentId)!;
    const status = string(
      environment.status,
      /^(?:legacy_unqualified|missing|ready|repair_required|staged_unchecked)$/,
    );
    const activeUsable = status === 'ready' || status === 'staged_unchecked';
    if (
      seenEnvironments.has(id) ||
      typeof environment.active !== 'boolean' ||
      !Array.isArray(environment.specs) ||
      environment.specs.length > 32
    )
      invalid();
    seenEnvironments.add(id);
    for (const rawSpec of environment.specs) {
      const spec = record(rawSpec);
      if (!['optimization', 'optional_runtime'].includes(spec.kind as string)) invalid();
      const profileId = string(spec.id, runtimeId)!;
      const digest = string(spec.specDigest, specDigest)!;
      if (spec.kind === 'optional_runtime' && environment.active && id === activeEnvironmentId && activeUsable) {
        const activeSpecs = [
          { profileId, specDigest: digest },
          ...(profiles.find((profile) => profile.id === profileId && profile.specDigest === digest)
            ?.satisfiesProfiles ?? []),
        ];
        for (const activeSpec of activeSpecs) {
          const key = activeSpec.profileId + activeSpec.specDigest;
          if (activeOptionalRuntimeSpecKeys.has(key)) continue;
          activeOptionalRuntimeSpecKeys.add(key);
          activeOptionalRuntimeSpecs.push(activeSpec);
        }
      }
      if (
        spec.kind === 'optional_runtime' &&
        !environment.active &&
        status === 'ready' &&
        id !== previousEnvironmentId
      ) {
        const key = profileId + digest;
        if (stagedEnvironmentIds[key]) {
          delete stagedEnvironmentIds[key];
          ambiguousSpecs.add(key);
        } else if (!ambiguousSpecs.has(key)) stagedEnvironmentIds[key] = id;
      }
    }
  }
  if (payload.activeInstallJob !== null) {
    const activeJob = record(payload.activeInstallJob);
    if (activeJob.ownerKind !== null && !['optional_runtime', 'optimization'].includes(activeJob.ownerKind as string))
      invalid();
    if (activeJob.ownerId !== null) string(activeJob.ownerId, runtimeId);
  }
  return {
    profiles,
    processLoadStatus: string(
      overlay.processLoadStatus,
      /^(?:active|base|busy_recovery_only|repair_required|restart_required)$/,
    ) as OptionalRuntimeCatalog['processLoadStatus'],
    activeOptionalRuntimeSpecs,
    stagedEnvironmentIds,
    activeEnvironmentId,
    previousEnvironmentId,
    installBusy: payload.activeInstallJob !== null,
    latestJob: payload.latestJob === undefined || payload.latestJob === null ? null : parseJob(payload.latestJob),
  };
}

function parseJob(value: unknown): OptionalRuntimeJob {
  const item = record(value);
  const progress = record(item.progress);
  const timestamp = (value: unknown) => {
    if (value === undefined || value === null) return 0;
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) invalid();
    return value as number;
  };
  const parsed: OptionalRuntimeJob = {
    id: string(item.id, jobId)!,
    profileId: string(item.profileId, runtimeId)!,
    specDigest: string(item.specDigest, specDigest)!,
    operation:
      item.operation === undefined
        ? 'install'
        : (string(item.operation, /^(?:install|activate)$/) as OptionalRuntimeJob['operation']),
    createdAt: timestamp(item.createdAt),
    updatedAt: timestamp(item.updatedAt),
    status: string(
      item.status,
      /^(?:queued|running|cancelling|cancelled|failed|ready|restarting|verifying)$/,
    ) as OptionalRuntimeJob['status'],
    progress: {
      phase: string(
        progress.phase,
        /^(?:queued|copying|downloading|installing|validating|activating|restarting|restart_required|verifying|promoting|ready|cancelling|cancelled|failed)$/,
      ) as OptionalRuntimeJob['progress']['phase'],
      message: string(progress.message)!,
    },
  };
  if (item.result !== undefined) {
    const result = record(item.result);
    if (typeof result.requiresActivation !== 'boolean') invalid();
    if (result.restartRequired !== undefined && typeof result.restartRequired !== 'boolean') invalid();
    parsed.result = {
      environmentId: string(result.environmentId, environmentId)!,
      requiresActivation: result.requiresActivation,
      ...(result.restartRequired === undefined ? {} : { restartRequired: result.restartRequired }),
    };
  }
  return parsed;
}

export function parseOptionalRuntimeJobResponse(value: unknown) {
  const payload = record(value);
  if (payload.error !== false) invalid();
  return parseJob(payload.job);
}

export function parseOptionalRuntimeMutation(value: unknown): OptionalRuntimeMutation {
  const payload = record(value);
  if (
    payload.error !== false ||
    typeof payload.restartRequired !== 'boolean' ||
    typeof payload.restarting !== 'boolean'
  )
    invalid();
  return {
    restartRequired: payload.restartRequired,
    restarting: payload.restarting,
    message: string(payload.message, undefined, true),
  };
}

export function stagedOptionalRuntimeEnvironment(
  catalog: OptionalRuntimeCatalog,
  profile: OptionalRuntimeProfileStatus,
) {
  return catalog.stagedEnvironmentIds[profile.id + profile.specDigest];
}

export function offerOptionalRuntimeReset(catalog: OptionalRuntimeCatalog | null): boolean {
  // The first optional activation has no previous environment to roll back to.
  // Keep an unrelated optimization-only environment out of this recovery flow.
  return (
    catalog?.processLoadStatus === 'repair_required' ||
    (catalog?.processLoadStatus === 'active' &&
      !!catalog.activeEnvironmentId &&
      !catalog.previousEnvironmentId &&
      catalog.activeOptionalRuntimeSpecs.length > 0)
  );
}

export function optionalRuntimeSetupStatus(
  profile: OptionalRuntimeProfileStatus,
  catalog: OptionalRuntimeCatalog,
  workerReady: boolean,
  job: OptionalRuntimeJob | null = catalog.latestJob,
) {
  const matches = job?.profileId === profile.id && job.specDigest === profile.specDigest;
  if (
    matches &&
    job.operation === 'activate' &&
    ['restarting', 'verifying'].includes(job.status) &&
    catalog.processLoadStatus !== 'repair_required'
  )
    return 'waiting for the replacement worker to verify this runtime.';
  if (!['active', 'base'].includes(catalog.processLoadStatus))
    return `${catalog.processLoadStatus.replace(/_/g, ' ')}. Follow the existing setup operation or refresh status.`;
  if (profile.contractState === 'candidate_unqualified')
    return 'unavailable — this runtime has not yet been qualified for the target.';
  if (profile.contractState !== 'qualified' || !profile.cutoverReady)
    return 'unavailable — installation and activation have not been enabled for this target.';
  if (profile.overlayStatus === 'active') {
    const exact =
      catalog.processLoadStatus === 'active' &&
      catalog.activeOptionalRuntimeSpecs.some(
        (spec) => spec.profileId === profile.id && spec.specDigest === profile.specDigest,
      );
    return !exact
      ? 'unavailable — the current worker has not verified this exact runtime identity.'
      : workerReady
        ? 'active — verified in this worker.'
        : 'verifying worker readiness; not ready yet.';
  }
  if (matches && (profile.overlayStatus === 'staged_unchecked' || profile.overlayStatus === 'missing')) {
    if (job.status === 'queued' || job.status === 'running')
      return job.operation === 'install' ? 'installing and validating the package.' : 'activating the runtime.';
    if (
      job.operation === 'install' &&
      job.status === 'ready' &&
      profile.activationAvailable &&
      job.result?.requiresActivation &&
      job.result.environmentId
    )
      return 'installation verified and ready to activate. Activation restarts the worker.';
  }
  if (profile.overlayStatus === 'staged')
    return 'staged — installed; activation, restart and worker verification are still needed.';
  if (profile.overlayStatus === 'staged_unchecked')
    return 'staged unchecked — repair or validation is required before activation.';
  if (profile.overlayStatus === 'missing' && profile.status === 'wrong_version')
    return 'this option uses a different package version. Install it in a separate environment through Setup.';
  if (profile.overlayStatus === 'missing' && profile.status === 'present_unqualified')
    return 'present unqualified — visible packages do not establish a verified runtime.';
  return `${profile.overlayStatus.replace(/_/g, ' ')}.`;
}

export function optionalRuntimeBlockState(
  requirement: OptionalRuntimeRequirement | undefined,
  catalog: OptionalRuntimeCatalog | null,
): OptionalRuntimeRequirement['state'] | null {
  if (!requirement?.requiredNow) return null;
  if (requirement.state !== 'active') return requirement.state;
  if (!catalog || catalog.processLoadStatus === 'base') return 'unavailable';
  if (catalog.processLoadStatus !== 'active') return catalog.processLoadStatus;
  // Match the backend guard: every requested profile must be supplied by the
  // one active environment, including its explicitly declared satisfiesProfiles.
  // An installed or separately staged environment cannot complete the set.
  let fallback: OptionalRuntimeRequirement['state'] = 'unavailable';
  let missing = false;
  for (const profileId of requirement.profileIds) {
    const profile = catalog.profiles.find(({ id }) => id === profileId);
    if (!profile) {
      missing = true;
      continue;
    }
    if (
      profile.cutoverReady &&
      profile.contractState === 'qualified' &&
      profile.overlayStatus === 'active' &&
      (catalog.activeOptionalRuntimeSpecs ?? []).some(
        (spec) => spec.profileId === profile.id && spec.specDigest === profile.specDigest,
      )
    ) {
      continue;
    }
    missing = true;
    if (profile.overlayStatus === 'active' || !profile.cutoverReady || profile.contractState !== 'qualified') continue;
    if (profile.overlayStatus === 'staged' || profile.overlayStatus === 'repair_required') {
      fallback = profile.overlayStatus;
    } else {
      fallback = profile.status;
    }
  }
  return missing || requirement.profileIds.length === 0 ? fallback : null;
}
