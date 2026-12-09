import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { canonicalJsonHash as observationJsonHash } from './canonical-json.mjs';

import { normalizeResourceRouteBinding, resourceRouteBindingHash } from './resource-route-binding.mjs';
import { createAppliedAdapterProof, validateAppliedAdapterProof } from './applied-adapter-provenance.mjs';
import {
  assertCanonicalAccountingGraphEnvelope,
  canonicalDdimRuntimeHintAccounting,
  canonicalPixArtSigmaPagRuntimeHintAccounting,
  canonicalRetainedUnconditionalRuntimeHintAccounting,
  directImagePromptRuntimeHintAccounting,
} from './canonical-runtime-hints.mjs';
import {
  capturedNativeGraphSubmission,
  executedNativeMediaPlan,
  OBSERVED_NATIVE_AUTO_VIDEO_SOURCE,
  observedNativeAutoVideoPlan,
  observedNativeAutoVideoResourceId,
  observedNativeAutoVideoProofMatches,
} from './executed-native-media-resource.mjs';
import {
  OBSERVED_WORKFLOW_AUTO_SOURCE,
  OBSERVED_WORKFLOW_AUTO_LORA_SOURCE,
  OBSERVED_WORKFLOW_AUTO_AUDIO_SOURCE,
  OBSERVED_WORKFLOW_AUTO_IMAGE_SOURCE,
  OBSERVED_WORKFLOW_AUTO_LEGACY_SOURCE,
  isObservedWorkflowAutoSource,
  observedWorkflowAutoLoraProofMatches,
  observedWorkflowAutoAudioProofMatches,
  observedWorkflowAutoImageProofMatches,
  observedWorkflowAutoLegacyProofMatches,
  observedWorkflowAutoTextGeometryProofMatches,
  observedWorkflowAutoPlan,
  observedWorkflowAutoResourceId,
  workerGraphHash,
} from './observed-workflow-auto-resource.mjs';
import {
  OBSERVED_WORKFLOW_AUTO_VIDEO_SOURCE,
  observedWorkflowAutoVideoPlan,
  observedWorkflowAutoVideoProofMatches,
  observedWorkflowAutoVideoResourceId,
} from './observed-workflow-auto-video-resource.mjs';
import {
  OBSERVED_WORKFLOW_AUTO_CONTROL_SOURCE,
  observedWorkflowAutoControlPlan,
  observedWorkflowAutoControlProofMatches,
  observedWorkflowAutoControlResourceId,
} from './observed-workflow-auto-control-resource.mjs';
import {
  OBSERVED_WORKFLOW_AUTO_MASKED_IMAGE_SOURCE,
  observedWorkflowAutoMaskedImagePlan,
  observedWorkflowAutoMaskedImageProofMatches,
  observedWorkflowAutoMaskedImageResourceId,
} from './observed-workflow-auto-masked-image-resource.mjs';
import {
  OBSERVED_RETAINED_EXPERT_TEXT_SOURCE,
  observedRetainedExpertTextPlan,
  observedRetainedExpertTextProofMatches,
  observedRetainedExpertTextResourceId,
} from './retained-native-text-resource.mjs';
import {
  OBSERVED_RETAINED_DIRECT_IMAGE_SOURCE,
  observedRetainedDirectImagePlan,
  observedRetainedDirectImageProofMatches,
  observedRetainedDirectImageResourceId,
} from './retained-native-direct-image-resource.mjs';
import {
  OBSERVED_RETAINED_MODULAR_IMAGE_SOURCE,
  observedRetainedModularImagePlan,
  observedRetainedModularImageProofMatches,
  observedRetainedModularImageResourceId,
} from './retained-native-modular-image-resource.mjs';
import {
  OBSERVED_NATIVE_MODULAR_IMAGE_SOURCE,
  assertFreshExpertImageConditioning,
  assertQwenInpaintInputs,
  observedNativeModularImagePlan,
  observedNativeModularImageProofMatches,
  observedNativeModularImageResourceId,
} from './observed-native-modular-image-resource.mjs';
export { validateAppliedAdapterProof } from './applied-adapter-provenance.mjs';

export const LIVE_PROOF_PROVENANCE_SCHEMA_VERSION = 2;
export const LIVE_PROOF_PROVENANCE_FORMAT = 'modiff.live-proof.provenance.v2';
export const CANONICAL_GRAPH_SCHEMA_VERSION = 1;

const RUNTIME_TORCH_FIELDS = [
  'cuda_available',
  'cuda_device_count',
  'cuda_device_name',
  'cudnn_version',
  'cudnn_deterministic',
  'cudnn_benchmark',
  'deterministic_algorithms',
  'cuda_device_total_memory_bytes',
  'cuda_memory_total_bytes',
  'cuda_device_capability',
];

const EXECUTION_PLAN_FIELDS = [
  'source',
  'device',
  'cudaIndex',
  'modelType',
  'modelRepo',
  'resolvedModelRepo',
  'resolvedArtifact',
  'modelDependencies',
  'executionPath',
  'pipelineClass',
  'dtype',
  'resourceMode',
  'resolvedResourceMode',
  'quantizationMode',
  'quantizedComponents',
  'autoOffload',
  'offloadMode',
  'deviceMap',
  'attentionBackend',
  'regionalCompile',
  'denoiserCache',
  'channelsLast',
  'layerwiseCasting',
  'autoResourceCandidateId',
  'resourceRetryAttempt',
];

const CONTRACT_PARAM_FIELDS = [
  'type',
  'display',
  'default',
  'min',
  'max',
  'step',
  'options',
  'fieldOptions',
  'dataSource',
  'cache',
];

function orderedValue(value) {
  if (Array.isArray(value)) return value.map(orderedValue);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, entryValue]) => [key, orderedValue(entryValue)]),
  );
}

export function stableStringify(value) {
  return JSON.stringify(orderedValue(value));
}

export function sha256Value(prefix, value) {
  const digest = createHash('sha256').update(stableStringify(value)).digest('hex');
  return `sha256:${prefix}:${digest}`;
}

function outputCollectionItemIdentity(item) {
  return {
    index: item.index,
    mediaType: item.mediaType,
    width: item.width,
    height: item.height,
    frames: item.frames,
    durationSeconds: item.durationSeconds,
    sampleRate: item.sampleRate,
    channels: item.channels,
    decodedSha256: item.decodedSha256,
    ...(item.decodedAudioSha256 ? { decodedAudioSha256: item.decodedAudioSha256 } : {}),
    ...(item.audiovisualSha256 ? { audiovisualSha256: item.audiovisualSha256 } : {}),
  };
}

export function liveProofLockHash(provenance) {
  const proofLock = {
    format: provenance?.format,
    templateRevisionHash: provenance?.template?.revisionHash,
    resolvedTemplateLockHash: provenance?.template?.resolvedTemplateLockHash,
    graphHash: provenance?.graph?.hash,
    executionPlanHash: provenance?.graph?.executionPlanHash,
    modelRevision: provenance?.model?.modelRevision,
    modelFingerprint: provenance?.model?.fingerprint,
    modelSetHash: provenance?.models?.hash,
    inputArtifactsHash: provenance?.inputArtifactsHash,
    runtimeFingerprint: provenance?.runtime?.lockFingerprint,
    backendSourceFingerprint: provenance?.runtime?.backendSource?.fingerprint,
    backendContractFingerprint: provenance?.runtime?.backendContract?.fingerprint,
    deterministicFingerprint: provenance?.runtime?.deterministic?.fingerprint,
    outputCollectionHash: provenance?.output?.collectionHash,
    ...(provenance?.routeBindingHash ? { routeBindingHash: provenance.routeBindingHash } : {}),
    ...(provenance?.adapterApplicationsHash !== undefined
      ? { adapterApplicationsHash: provenance.adapterApplicationsHash }
      : {}),
  };
  return sha256Value('live-proof-lock-v1', proofLock);
}

export function repairDuplicateOutputItems(provenance, executedOutput) {
  const backendItems = executedOutput?.backendProvenance?.mediaItems ?? executedOutput?.mediaItems ?? [];
  const uniqueItems = [];
  const seenEncodedHashes = new Set();
  for (const item of provenance?.output?.items ?? []) {
    if (!item?.encodedSha256 || seenEncodedHashes.has(item.encodedSha256)) continue;
    seenEncodedHashes.add(item.encodedSha256);
    uniqueItems.push(item);
  }
  if (uniqueItems.length !== backendItems.length) {
    throw new Error(
      `Cannot repair output collection: ${uniqueItems.length} unique captured item(s) do not match ${backendItems.length} backend item(s).`,
    );
  }
  const items = uniqueItems.map((item, index) => ({
    ...item,
    index,
    backendMediaHash: backendItems[index]?.mediaHash ?? null,
  }));
  const collectionPayload = items.map(outputCollectionItemIdentity);
  const output = {
    ...provenance.output,
    count: items.length,
    collectionHash: sha256Value('decoded-output-collection-v1', collectionPayload),
    backendCollectionHash: executedOutput?.mediaCollectionHash ?? null,
    items,
  };
  const repaired = {
    ...provenance,
    output,
  };
  return { ...repaired, proofLockHash: liveProofLockHash(repaired) };
}

function nodeEntries(apiGraph) {
  if (Array.isArray(apiGraph?.nodes)) {
    return apiGraph.nodes.map((node) => [String(node?.id ?? ''), node]);
  }
  return Object.entries(apiGraph?.nodes ?? {});
}

function graphNodeOrder(apiGraph, entries) {
  const available = new Set(entries.map(([id]) => id));
  const ordered = [];
  for (const nodeId of (apiGraph?.paths ?? []).flat()) {
    const normalized = String(nodeId);
    if (available.has(normalized) && !ordered.includes(normalized)) ordered.push(normalized);
  }

  const remaining = entries
    .filter(([id]) => !ordered.includes(id))
    .sort(([, left], [, right]) => {
      const leftKey = `${left?.module ?? ''}.${left?.action ?? ''}:${stableStringify(left?.params ?? {})}`;
      const rightKey = `${right?.module ?? ''}.${right?.action ?? ''}:${stableStringify(right?.params ?? {})}`;
      return leftKey.localeCompare(rightKey);
    })
    .map(([id]) => id);
  return [...ordered, ...remaining];
}

function canonicalGraphValue(value, idMap) {
  if (Array.isArray(value)) return value.map((item) => canonicalGraphValue(item, idMap));
  if (!value || typeof value !== 'object') return value;

  return Object.fromEntries(
    Object.entries(value)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, entryValue]) => {
        if ((key === 'sourceId' || key === 'targetId') && typeof entryValue === 'string') {
          return [key, idMap.get(entryValue) ?? entryValue];
        }
        return [key, canonicalGraphValue(entryValue, idMap)];
      }),
  );
}

function canonicalGraphParams(params, idMap) {
  return Object.fromEntries(
    Object.entries(params ?? {})
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, rawParam]) => {
        if (
          rawParam &&
          typeof rawParam === 'object' &&
          !Array.isArray(rawParam) &&
          typeof rawParam.display === 'string' &&
          rawParam.display.startsWith('ui_')
        ) {
          const stableParam = { ...rawParam };
          delete stableParam.value;
          return [key, canonicalGraphValue(stableParam, idMap)];
        }
        return [key, canonicalGraphValue(rawParam, idMap)];
      }),
  );
}

export function canonicalizeApiGraph(apiGraph) {
  const entries = nodeEntries(apiGraph);
  const byId = new Map(entries);
  const orderedIds = graphNodeOrder(apiGraph, entries);
  const actionCounts = new Map();
  const idMap = new Map();

  for (const nodeId of orderedIds) {
    const node = byId.get(nodeId) ?? {};
    const actionKey = `${node.module ?? 'unknown'}.${node.action ?? 'unknown'}`;
    const ordinal = (actionCounts.get(actionKey) ?? 0) + 1;
    actionCounts.set(actionKey, ordinal);
    idMap.set(nodeId, `${actionKey}#${ordinal}`);
  }

  const nodes = orderedIds.map((nodeId) => {
    const node = byId.get(nodeId) ?? {};
    return {
      key: idMap.get(nodeId),
      module: node.module ?? null,
      action: node.action ?? null,
      params: canonicalGraphParams(node.params ?? {}, idMap),
    };
  });
  const paths = (apiGraph?.paths ?? []).map((nodePath) =>
    nodePath.map((nodeId) => idMap.get(String(nodeId)) ?? String(nodeId)),
  );

  return orderedValue({
    schemaVersion: CANONICAL_GRAPH_SCHEMA_VERSION,
    nodes,
    paths,
    deterministicMode: apiGraph?.deterministicMode ?? null,
  });
}

export function canonicalGraphIdentity(apiGraph) {
  const canonicalGraph = canonicalizeApiGraph(apiGraph);
  return {
    schemaVersion: CANONICAL_GRAPH_SCHEMA_VERSION,
    hash: sha256Value('canonical-graph-v1', canonicalGraph),
    canonicalGraph,
  };
}

function apiParamValue(node, key) {
  const param = node?.params?.[key];
  if (!param || typeof param !== 'object' || Array.isArray(param)) return undefined;
  return Object.hasOwn(param, 'value') ? param.value : undefined;
}

function hubRepository(value) {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (
    value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    value.source === 'hub' &&
    typeof value.value === 'string' &&
    value.value.trim()
  ) {
    return value.value.trim();
  }
  return null;
}

function connectedParamSource(node, key) {
  const param = node?.params?.[key];
  if (
    !param ||
    typeof param !== 'object' ||
    Array.isArray(param) ||
    typeof param.sourceId !== 'string' ||
    !param.sourceId ||
    typeof param.sourceKey !== 'string' ||
    !param.sourceKey
  ) {
    return null;
  }
  return { nodeId: param.sourceId, field: param.sourceKey };
}

/**
 * Recover the minimal manual resource identity for a retained Expert Studio
 * execution whose old submission omitted Studio runtime hints. This is not a
 * generic form fallback: every claimed resource value must agree across the
 * durable Studio snapshot and the concrete loader/recipe/quantization nodes on
 * an executed API path. Any ambiguity or mismatch returns null.
 */
export function executedExpertPlanFromGraph(apiGraph) {
  const runtimeHints = apiGraph?.runtimeHints;
  const snapshot = runtimeHints?.workflowSnapshot;
  const form = snapshot?.studioForm;
  const binding = snapshot?.studioGraphBinding;
  if (
    !form ||
    typeof form !== 'object' ||
    Array.isArray(form) ||
    !binding ||
    typeof binding !== 'object' ||
    Array.isArray(binding) ||
    form.resourceMode !== 'expert' ||
    typeof form.modelType !== 'string' ||
    !form.modelType ||
    binding.modelType !== form.modelType ||
    typeof form.dtype !== 'string' ||
    typeof form.quantizationMode !== 'string' ||
    typeof form.offloadMode !== 'string' ||
    typeof form.autoOffload !== 'boolean' ||
    typeof form.device !== 'string'
  ) {
    return null;
  }

  const entries = nodeEntries(apiGraph);
  const byId = new Map(entries);
  const executedIds = new Set((apiGraph?.paths ?? []).flat().map(String));
  const executedLoaders = entries.filter(([id, node]) => {
    if (!executedIds.has(id)) return false;
    const repo = hubRepository(apiParamValue(node, 'model_id') ?? apiParamValue(node, 'repo_id'));
    return (
      repo &&
      String(node?.action ?? '')
        .toLowerCase()
        .includes('load') &&
      typeof apiParamValue(node, 'dtype') === 'string' &&
      typeof apiParamValue(node, 'quantization_mode') === 'string' &&
      typeof apiParamValue(node, 'offload_mode') === 'string' &&
      typeof apiParamValue(node, 'auto_offload') === 'boolean' &&
      typeof apiParamValue(node, 'device') === 'string' &&
      connectedParamSource(node, 'execution_recipe')?.field === 'execution_recipe'
    );
  });
  if (executedLoaders.length !== 1) return null;
  const [, loader] = executedLoaders[0];
  const recipeSource = connectedParamSource(loader, 'execution_recipe');
  const recipe = recipeSource ? byId.get(recipeSource.nodeId) : null;
  if (
    !recipe ||
    !executedIds.has(recipeSource.nodeId) ||
    recipe.module !== 'modules.DiffusersRuntime' ||
    recipe.action !== 'DiffusersExecutionRecipe'
  ) {
    return null;
  }
  const quantSource = connectedParamSource(recipe, 'quantization_config');
  const quant = quantSource ? byId.get(quantSource.nodeId) : null;
  if (
    !quant ||
    quantSource.field !== 'quantization_config' ||
    !executedIds.has(quantSource.nodeId) ||
    quant.module !== 'modules.DiffusersRuntime' ||
    quant.action !== 'PipelineQuantizationConfigV2'
  ) {
    return null;
  }

  const dtype = apiParamValue(loader, 'dtype');
  const quantizationMode = apiParamValue(loader, 'quantization_mode');
  const offloadMode = apiParamValue(loader, 'offload_mode');
  const autoOffload = apiParamValue(loader, 'auto_offload');
  const device = apiParamValue(loader, 'device');
  const deviceMap = apiParamValue(loader, 'device_map');
  const quantizedComponents = apiParamValue(loader, 'quantized_components');
  if (
    dtype !== form.dtype ||
    dtype !== apiParamValue(quant, 'dtype') ||
    quantizationMode !== form.quantizationMode ||
    quantizationMode !== apiParamValue(quant, 'backend') ||
    offloadMode !== form.offloadMode ||
    offloadMode !== apiParamValue(recipe, 'offload_mode') ||
    autoOffload !== form.autoOffload ||
    device !== form.device ||
    device !== apiParamValue(recipe, 'device') ||
    deviceMap !== apiParamValue(recipe, 'device_map') ||
    !Array.isArray(quantizedComponents) ||
    (quantizationMode === 'none' && quantizedComponents.length !== 0)
  ) {
    return null;
  }
  if (
    quantizationMode !== 'none' &&
    stableStringify(quantizedComponents) !== stableStringify(apiParamValue(quant, 'components'))
  ) {
    return null;
  }

  const modelRepo = hubRepository(apiParamValue(loader, 'model_id') ?? apiParamValue(loader, 'repo_id'));
  const pipelineClass = apiParamValue(loader, 'pipeline_class');
  if (!modelRepo || typeof pipelineClass !== 'string' || !pipelineClass) return null;
  return orderedValue({
    source: 'executed-expert-diffusers-graph-v1',
    device,
    modelType: form.modelType,
    modelRepo,
    resolvedModelRepo: modelRepo,
    resolvedArtifact: modelRepo,
    pipelineClass,
    dtype,
    resourceMode: 'expert',
    resolvedResourceMode: 'expert',
    quantizationMode,
    quantizedComponents,
    autoOffload,
    offloadMode,
    deviceMap,
    attentionBackend: apiParamValue(recipe, 'attention_backend'),
    regionalCompile: apiParamValue(recipe, 'regional_compile'),
    denoiserCache: apiParamValue(recipe, 'denoiser_cache'),
    channelsLast: apiParamValue(recipe, 'channels_last'),
    layerwiseCasting: apiParamValue(recipe, 'layerwise_casting'),
  });
}

/**
 * Ordinary modular Run has no managed Studio plan. Recover only the reviewed
 * BF16/FP8r or freshly captured native BF16 CPU-loading Expert contract from its executed owner and durable
 * authoring context. This records a recipe, never runtime or fit qualification.
 */
function executedModularExpertPlanFromGraph(apiGraph, executionContext) {
  const snapshot = apiGraph?.runtimeHints?.workflowSnapshot;
  const form = snapshot?.studioForm;
  if (
    form?.resourceMode !== 'expert' ||
    form.dtype !== 'bfloat16' ||
    ![undefined, 'native', 'fp8r'].includes(form.weightFormat) ||
    form.quantizationMode !== 'none' ||
    form.trustRemoteCode !== false ||
    typeof form.autoOffload !== 'boolean' ||
    typeof form.offloadMode !== 'string' ||
    typeof form.device !== 'string' ||
    typeof form.modelType !== 'string' ||
    !Array.isArray(snapshot.nodes)
  )
    return null;

  const entries = nodeEntries(apiGraph);
  const byId = new Map(entries);
  const executedIds = new Set((apiGraph?.paths ?? []).flat().map(String));
  const owners = entries.filter(
    ([id, node]) =>
      executedIds.has(id) && node?.module === 'modules.ModularDiffusers' && node.action === 'ModelsLoader',
  );
  if (owners.length !== 1) return null;
  const [ownerId, owner] = owners[0];
  for (const field of [
    'repo_id',
    'revision',
    'model_type',
    'dtype',
    'weight_format',
    'device',
    'offload_mode',
    'auto_offload',
    'weight_loading_mode',
    'trust_remote_code',
  ]) {
    if (owner.params?.[field]?.sourceId != null || owner.params?.[field]?.sourceKey != null) return null;
  }
  const repo = apiParamValue(owner, 'repo_id');
  const revision = apiParamValue(owner, 'revision');
  const weightFormat = apiParamValue(owner, 'weight_format');
  if (
    !repo ||
    typeof repo !== 'object' ||
    Array.isArray(repo) ||
    repo.source !== 'hub' ||
    typeof repo.value !== 'string' ||
    !repo.value ||
    // Normal template forms retain model type and controls; the immutable
    // repository lives on the executed loader. A retained optional form
    // repository must agree, but its absence cannot erase that actual owner.
    (form.modelRepo !== undefined && repo.value !== form.modelRepo) ||
    typeof revision !== 'string' ||
    !/^[0-9a-f]{40}$/u.test(revision) ||
    (weightFormat === 'fp8r' && apiParamValue(owner, 'model_type') !== form.modelType) ||
    apiParamValue(owner, 'dtype') !== form.dtype ||
    !['native', 'fp8r'].includes(weightFormat) ||
    (weightFormat === 'fp8r' ? form.weightFormat !== 'fp8r' : ![undefined, 'native'].includes(form.weightFormat)) ||
    apiParamValue(owner, 'device') !== form.device ||
    apiParamValue(owner, 'offload_mode') !== form.offloadMode ||
    apiParamValue(owner, 'auto_offload') !== form.autoOffload ||
    apiParamValue(owner, 'weight_loading_mode') !== 'cpu' ||
    apiParamValue(owner, 'trust_remote_code') !== false
  )
    return null;
  // A borrowed component or a quantization node changes the loading contract.
  for (const field of [
    'quant_config',
    'unet',
    'vae',
    'controlnet',
    'text_encoders',
    'pipeline_components',
    'image_encoder',
  ]) {
    const param = owner.params?.[field];
    if (param?.sourceId != null || param?.sourceKey != null || apiParamValue(owner, field) != null) return null;
  }

  if (weightFormat === 'native') {
    // Keep historical chooser aliases in the original form. The captured concrete
    // loader names this manual recipe; ordered adapters are verified separately.
    if (!nativeExpertOwnerCaptureMatches(apiGraph, executionContext, ownerId, owner)) return null;
    // Older ordinary native graphs need not retain an ancillary Studio profile.
    // The completed native owner supplies this manual loading recipe; absent
    // authoring/profile identifiers remain absent instead of being inferred.
    return orderedValue({
      source: 'executed-expert-modular-graph-v1',
      device: form.device,
      modelType: apiParamValue(owner, 'model_type'),
      modelRepo: repo.value,
      resolvedModelRepo: repo.value,
      resolvedArtifact: repo.value,
      modelRevision: revision,
      pipelineClass: apiParamValue(owner, 'model_type'),
      dtype: form.dtype,
      weightFormat,
      weightLoadingMode: 'cpu',
      resourceMode: 'expert',
      resolvedResourceMode: 'expert',
      quantizationMode: 'none',
      quantizedComponents: [],
      autoOffload: form.autoOffload,
      offloadMode: form.offloadMode,
    });
  }

  // Read active durable leaves only, not definition snapshots or projected UI
  // duplicates. Local Block roles use semantic IDs; external roles already use
  // exported IDs. This is the blockProjectionNodeIdV2 identity format, not a
  // reconstruction of graph execution or socket expansion.
  const leaves = [];
  const visit = (nodes, localIds = null) => {
    for (const node of nodes) {
      const data = node?.data;
      if (!data || data.blockProjectionOwnerId) continue;
      if (data.blockInstanceV2) {
        const instance = data.blockInstanceV2;
        const children = instance.effectiveGraph?.nodes;
        if (localIds || typeof instance.instanceId !== 'string' || !Array.isArray(children)) return false;
        const ids = new Map(
          children.map((child) => [
            child.nodeId,
            `block-v2-node:${instance.instanceId.length}:${instance.instanceId}:${child.nodeId?.length}:${child.nodeId}`,
          ]),
        );
        if (ids.size !== children.length || children.some((child) => typeof child.nodeId !== 'string')) return false;
        if (!visit(children, ids)) return false;
      } else {
        const context = data.operationAuthoring?.ancillaryParent;
        const roles = context?.parentRoleNodes;
        leaves.push({
          data,
          id: localIds?.get(node.nodeId) ?? node.id,
          roles:
            roles && Object.fromEntries(Object.entries(roles).map(([role, id]) => [role, localIds?.get(id) ?? id])),
        });
      }
    }
    return true;
  };
  if (!visit(snapshot.nodes)) return null;
  const contexts = leaves.filter(
    ({ data, id, roles }) =>
      data.module === 'modules.ModularDiffusers' &&
      data.action === 'EncodePrompt' &&
      roles?.models === ownerId &&
      roles.prompt === id,
  );
  if (contexts.length !== 1) return null;
  const hint = contexts[0].data.operationAuthoring;
  const context = hint.ancillaryParent;
  const parent = context.parent;
  const roles = contexts[0].roles;
  if (
    context.schemaVersion !== 1 ||
    parent?.pipelineClass !== form.modelType ||
    parent.task !== form.mode ||
    hint.operation?.pipelineClass !== form.modelType ||
    hint.operation.task !== form.mode ||
    typeof parent.executionProfileId !== 'string' ||
    !parent.executionProfileId ||
    typeof parent.authoringRecipeId !== 'string' ||
    !parent.authoringRecipeId ||
    typeof parent.baseSpecId !== 'string' ||
    !parent.baseSpecId.startsWith(`${parent.executionProfileId}:`) ||
    !/^studio-spec-v1-[0-9a-f]{8}$/u.test(parent.baseSpecContentHash ?? '') ||
    !/^studio-authoring-v1-[0-9a-f]{8}$/u.test(parent.authoringContentHash ?? '') ||
    new Set(Object.values(roles)).size !== Object.values(roles).length
  )
    return null;
  for (const [role, action] of [
    ['prompt', 'EncodePrompt'],
    ['denoise', 'Denoise'],
    ['decode', 'DecodeLatents'],
  ]) {
    const node = byId.get(roles[role]);
    if (!executedIds.has(roles[role]) || node?.module !== 'modules.ModularDiffusers' || node.action !== action)
      return null;
  }
  for (const [role, field, sourceRole, sourceField] of [
    ['prompt', 'text_encoders', 'models', 'text_encoders'],
    ['denoise', 'unet', 'models', 'unet_out'],
    ['denoise', 'scheduler', 'models', 'scheduler'],
    ['denoise', 'embeddings', 'prompt', 'embeddings'],
    ['decode', 'vae', 'models', 'vae_out'],
    ['decode', 'latents', 'denoise', 'latents'],
  ]) {
    const source = connectedParamSource(byId.get(roles[role]), field);
    if (source?.nodeId !== roles[sourceRole] || source.field !== sourceField) return null;
  }
  return orderedValue({
    source: 'executed-expert-modular-graph-v1',
    device: form.device,
    modelType: form.modelType,
    modelRepo: repo.value,
    resolvedModelRepo: repo.value,
    resolvedArtifact: repo.value,
    modelRevision: revision,
    pipelineClass: form.modelType,
    executionProfileId: parent.executionProfileId,
    authoringRecipeId: parent.authoringRecipeId,
    dtype: form.dtype,
    weightFormat,
    weightLoadingMode: 'cpu',
    resourceMode: 'expert',
    resolvedResourceMode: 'expert',
    quantizationMode: 'none',
    quantizedComponents: [],
    autoOffload: form.autoOffload,
    offloadMode: form.offloadMode,
  });
}

// Native Expert recovery needs the original completed task and fresh consumed
// owner, not an authored graph alone. Uncaptured optional controls stay in the
// immutable graph; this identity grants neither fit nor per-control telemetry.
function nativeExpertOwnerCaptureMatches(apiGraph, context, ownerId, owner) {
  try {
    const { executionReceipt: task, executedOutput: output, taskId, modelIdentities } = context ?? {};
    const hints = apiGraph.runtimeHints,
      snapshot = hints.workflowSnapshot;
    const imageInpaint =
      snapshot.studioForm.mode === 'inpaint' && apiParamValue(owner, 'model_type') === 'QwenImageEditModularPipeline';
    const imageEdit = imageInpaint || snapshot.studioForm.mode === 'edit_image';
    if (!imageEdit) assert.equal(snapshot.studioForm.mode, 'text_to_image');
    assert.equal(task.status, 'completed');
    assert.equal(task.attempt_index, 0);
    assert.equal(output.attemptIndex, 0);
    assert.equal(task.resourceCandidateId, null);
    assert.equal(task.runtimePreparation.resourceMode, 'expert');
    assert.equal(task.runtimePreparation.performed, false);
    assert.equal(task.runtimePreparation.residentRecipeReusable, false);
    assert.equal(task.runtimePreparation.cleanup, null);
    assert.equal(typeof task.task_id, 'string');
    assert(task.task_id);
    if (taskId !== undefined) assert.equal(taskId, task.task_id);
    assert.equal(output.taskId, task.task_id);
    for (const [key, taskKey, outputKey] of [
      ['sid', 'sid', 'sid'],
      ['workflowTabId', 'workflow_tab_id', 'workflowTabId'],
      ['clientRunId', 'client_run_id', 'clientRunId'],
      ['runInputHash', 'run_input_hash', 'runInputHash'],
    ]) {
      const v = key === 'sid' ? apiGraph.sid : hints[key];
      assert(typeof v === 'string' && v.length > 0);
      assert.equal(task[taskKey], v);
      assert.equal(output[outputKey], v);
    }
    same(output.apiGraphSnapshot, apiGraph);
    same(task.workflow_snapshot, snapshot);
    same(output.formSnapshot, snapshot.studioForm);
    const entries = nodeEntries(apiGraph),
      ids = new Set(entries.map(([id]) => id));
    const guardedCosmos = apiParamValue(owner, 'model_type') === 'Cosmos3OmniModularPipeline';
    const stages = guardedCosmos
      ? ['WorkflowCosmos3OmniTextEncode', 'WorkflowCosmos3OmniDenoise', 'WorkflowCosmos3OmniDecode']
      : ['EncodePrompt', 'Denoise', 'DecodeLatents'];
    const scopedActions = [
      'ModelsLoader',
      ...stages,
      ...(guardedCosmos ? [] : ['Guider', 'Lora']),
      ...(imageEdit ? ['ImageEncode'] : []),
    ];
    same([...new Set(apiGraph.paths.flat())].sort(), [...ids].sort());
    const byScope = new Map();
    for (const [id, node] of entries) {
      const kind = node.module + '.' + node.action;
      assert(
        scopedActions
          .map((a) => 'modules.ModularDiffusers.' + a)
          .concat(
            'modules.Image.Preview',
            ...(guardedCosmos ? [] : ['modules.Spandrel.Upscaler']),
            ...(imageEdit ? ['modules.Image.Load'] : []),
          )
          .includes(kind),
      );
      const list = byScope.get(kind) ?? [];
      list.push({ id, node });
      byScope.set(kind, list);
      for (const param of Object.values(node.params)) if (param.sourceId) assert(ids.has(param.sourceId));
    }
    for (const action of ['ModelsLoader', ...stages])
      assert.equal(byScope.get('modules.ModularDiffusers.' + action)?.length, 1);
    assert((byScope.get('modules.ModularDiffusers.Guider')?.length ?? 0) <= 1);
    assert((byScope.get('modules.Spandrel.Upscaler')?.length ?? 0) <= 1);
    const previews = byScope.get('modules.Image.Preview');
    assert(previews?.length >= 1 && previews.length <= 2);
    const [encode, denoise, decode] = stages.map((stage) => byScope.get('modules.ModularDiffusers.' + stage)[0]);
    const connections = guardedCosmos
      ? [
          ...[encode, denoise, decode].map((stage) => [stage, 'pipeline_components', ownerId, 'pipeline_components']),
          [denoise, 'state_in', encode.id, 'state_out'],
          [decode, 'state_in', denoise.id, 'state_out'],
        ]
      : [
          [encode, 'text_encoders', ownerId, 'text_encoders'],
          [denoise, 'unet', ownerId, 'unet_out'],
          [denoise, 'scheduler', ownerId, 'scheduler'],
          [denoise, 'embeddings', encode.id, 'embeddings'],
          [decode, 'vae', ownerId, 'vae_out'],
          [decode, 'latents', denoise.id, 'latents'],
        ];
    for (const [role, field, producer, port] of connections)
      same(connectedParamSource(role.node, field), { nodeId: producer, field: port });
    const guider = byScope.get('modules.ModularDiffusers.Guider')?.[0];
    if (guider) same(connectedParamSource(denoise.node, 'guider'), { nodeId: guider.id, field: 'guider_out' });
    const upscaler = byScope.get('modules.Spandrel.Upscaler')?.[0];
    if (upscaler) same(connectedParamSource(upscaler.node, 'image'), { nodeId: decode.id, field: 'images' });
    assert(previews.some((p) => p.id === output.nodeId));
    for (const p of previews) {
      const expected =
        p.id === output.nodeId && upscaler
          ? { nodeId: upscaler.id, field: 'output' }
          : { nodeId: decode.id, field: guardedCosmos ? 'image' : 'images' };
      same(connectedParamSource(p.node, 'image'), expected);
    }
    const receipt = output.resolvedExecutionInputs;
    assert.equal(receipt.schemaVersion, 1);
    assert.equal(receipt.source, 'backend-execution');
    assert.equal(receipt.taskId, task.task_id);
    assert.equal(receipt.attemptIndex, 0);
    assert.equal(receipt.nodeId, output.nodeId);
    assert.equal(receipt.truncated, false);
    same(receipt.uncapturedNodeIds, []);
    const rows = new Map(receipt.nodes.map((row) => [row.nodeId, row]));
    assert.equal(rows.size, receipt.nodes.length);
    const capturedIds = entries
      .filter(([id, node]) => node.module !== 'modules.Image' || node.action !== 'Preview' || id === output.nodeId)
      .map(([id]) => id);
    same([...rows.keys()].sort(), capturedIds.sort());
    for (const [id, row] of rows) {
      assert.equal(row.module, apiGraph.nodes[id].module);
      assert.equal(row.action, apiGraph.nodes[id].action);
    }
    if (imageInpaint) assertQwenInpaintInputs(apiGraph, context.inputArtifacts, rows);
    else if (imageEdit) assertFreshExpertImageConditioning(apiGraph, context.inputArtifacts, rows);
    same(receipt.graphTasks, [
      {
        loaderId: ownerId,
        pipelineClass: apiParamValue(owner, 'model_type'),
        task: snapshot.studioForm.mode === 'edit_image' ? null : snapshot.studioForm.mode,
      },
    ]);
    for (const key of [
      'repo_id',
      'revision',
      'model_type',
      'dtype',
      'device',
      'offload_mode',
      'auto_offload',
      'weight_loading_mode',
      'attention_backend',
      'vae_slicing',
      'vae_tiling',
      'quant_config',
    ]) {
      const field = rows.get(ownerId).fields[key];
      assert.equal(field.source, 'literal');
      const expected =
        key === 'repo_id'
          ? apiParamValue(owner, key).value
          : key === 'quant_config' && apiParamValue(owner, key) == null
            ? null
            : apiParamValue(owner, key);
      same(field.value, expected, 'Native Expert consumed ' + key);
      assert(!Object.hasOwn(rows.get(ownerId).omittedFields ?? {}, key));
    }
    if (guardedCosmos) {
      // Cosmos owns prompt and output safety in the connected component bundle.
      // Only its exact guarded text-to-image profile can use this receipt path.
      assert.equal(previews.length, 1);
      same(apiGraph.paths, [[ownerId, encode.id, denoise.id, decode.id, previews[0].id]]);
      const wiredFields = [...connections, [previews[0], 'image', decode.id, 'image']];
      for (const [id, node] of entries) {
        same(
          Object.keys(node.params)
            .filter((key) => connectedParamSource(node, key))
            .sort(),
          wiredFields
            .filter(([stage]) => stage.id === id)
            .map(([, field]) => field)
            .sort(),
        );
      }
      same(apiParamValue(owner, 'reviewed_variant'), 'nvidia/Cosmos3-Super-Text2Image');
      same(apiParamValue(owner, 'workflow_id'), 'text2image');
      same(
        modelSetIdentity(modelIdentities).items.map(({ repoId, selectedRevision }) => [repoId, selectedRevision]),
        [
          ['nvidia/Cosmos-Guardrail1', 'd6d4bfa899a71454a700907664f3e88f503950cf'],
          ['nvidia/Cosmos3-Super-Text2Image', 'daf3d374804be4c512c2135568a7cb95d4341d79'],
          ['Qwen/Qwen3Guard-Gen-0.6B', 'fada3b2f655b89601929198343c94cd2f64d93cc'],
        ],
      );
      assert(
        modelIdentities.every(
          (model) => model.fingerprint && model.modelRevision === model.repoId + '@' + model.selectedRevision,
        ),
      );
      same(apiParamValue(owner, 'repo_id')?.value, 'nvidia/Cosmos3-Super-Text2Image');
      same(apiParamValue(owner, 'revision'), 'daf3d374804be4c512c2135568a7cb95d4341d79');
      for (const [stage, block] of [
        [encode, 'text_encoder'],
        [denoise, 'denoise'],
        [decode, 'decode'],
      ]) {
        same(apiParamValue(stage.node, 'pipeline_class'), 'Cosmos3OmniModularPipeline');
        same(apiParamValue(stage.node, 'workflow_id'), 'text2image');
        same(apiParamValue(stage.node, 'block_path'), block);
      }
      for (const [stage, fields] of [
        [encode, ['prompt', 'negative_prompt', 'width', 'height', 'num_frames', 'fps']],
        [denoise, ['num_inference_steps', 'guidance_scale', 'seed']],
      ]) {
        for (const key of fields) {
          same(rows.get(stage.id).fields[key], { source: 'literal', value: apiParamValue(stage.node, key) });
          assert(!Object.hasOwn(rows.get(stage.id).omittedFields ?? {}, key));
        }
      }
      assert.equal(apiParamValue(encode.node, 'num_frames'), 1);
      return true;
    }
    if (upscaler)
      for (const key of ['model_id', 'device']) {
        const param = upscaler.node.params[key];
        assert(!param?.sourceId && !param?.sourceKey);
        const raw = apiParamValue(upscaler.node, key),
          field = rows.get(upscaler.id).fields[key];
        if (key === 'model_id' && raw && typeof raw === 'object') assert.equal(raw.source, 'hub');
        assert.equal(field.source, 'literal');
        same(field.value, key === 'model_id' && typeof raw === 'object' ? raw.value : raw);
        assert(!Object.hasOwn(rows.get(upscaler.id).omittedFields ?? {}, key));
      }
    const applied = createAppliedAdapterProof({
      apiGraph,
      canonicalGraph: canonicalizeApiGraph(apiGraph),
      executedOutput: output,
      executionReceipt: task,
      taskId: task.task_id,
    });
    assert.equal(applied.proof.truncated, false);
    assert.equal(applied.proof.owners.length, 1);
    const application = applied.proof.owners[0].application;
    assert.equal(application.status, 'complete');
    assert.equal(application.observation, 'activated');
    const adapterNodes = byScope.get('modules.ModularDiffusers.Lora') ?? [];
    assert(adapterNodes.length <= 32);
    assert.equal(application.adapters.length, adapterNodes.length);
    assert(Array.isArray(modelIdentities));
    same(modelIdentities.map((m) => m.repoId).sort(), resolvedModelReposFromOutput(output).sort());
    for (const m of modelIdentities) {
      assert.match(m.selectedRevision, /^[a-f0-9]{40}$/u);
      assert.equal(m.modelRevision, m.repoId + '@' + m.selectedRevision);
      assert(m.fingerprint);
    }
    const model = modelIdentities.find((m) => m.repoId === apiParamValue(owner, 'repo_id').value);
    assert.equal(model.selectedRevision, apiParamValue(owner, 'revision'));
    assert.match(apiParamValue(owner, 'model_type'), /^[A-Za-z]\w*ModularPipeline$/u);
    validateAppliedAdapterProof(
      {
        taskId: task.task_id,
        graph: { canonicalGraph: canonicalizeApiGraph(apiGraph) },
        models: { items: modelIdentities },
        adapterApplications: applied.proof,
        adapterApplicationsHash: applied.hash,
      },
      { required: true },
    );
    return true;
  } catch {
    return false;
  }
}

// Ordinary direct-audio graphs have no managed Studio binding. Record only
// their unique connected recipe. Expert records that authored structure; Auto
// additionally requires the native joins below. Neither grants fit qualification.
// Do not substitute stale form/model aliases for the loader.
function executedDirectAudioPlanFromGraph(apiGraph, resourceMode = 'expert') {
  const form = apiGraph?.runtimeHints?.workflowSnapshot?.studioForm;
  if (
    !['expert', 'auto'].includes(resourceMode) ||
    form?.resourceMode !== resourceMode ||
    form.quantizationMode !== 'none'
  )
    return null;
  const entries = nodeEntries(apiGraph);
  const paths = apiGraph?.paths;
  if (
    entries.some(
      ([id, node]) =>
        !id ||
        !node ||
        typeof node !== 'object' ||
        Array.isArray(node) ||
        !node.params ||
        typeof node.params !== 'object' ||
        Array.isArray(node.params),
    ) ||
    ![5, 6, 8].includes(entries.length) ||
    !Array.isArray(paths) ||
    paths.length !== 1 ||
    !Array.isArray(paths[0]) ||
    paths[0].length !== entries.length ||
    new Set(paths[0]).size !== entries.length ||
    entries.some(([id]) => !paths[0].includes(id))
  )
    return null;
  const role = (module, action) => {
    const matches = entries.filter(([, node]) => node.module === module && node.action === action);
    return matches.length === 1 ? matches[0] : null;
  };
  const loader = role('modules.DiffusersAudio', 'LoadPipeline');
  const generate = role('modules.DiffusersAudio', 'Generate');
  const recipe = role('modules.DiffusersRuntime', 'DiffusersExecutionRecipe');
  const quant = role('modules.DiffusersRuntime', 'PipelineQuantizationConfigV2');
  const output = role('modules.Audio', 'Export');
  if (!loader || !generate || !recipe || !quant || !output) return null;
  const source = role('modules.Audio', 'Load');
  const match = role('modules.Audio', 'MatchLoudness');
  const join = role('modules.Audio', 'Join');
  const roles = [loader, generate, recipe, quant, output, source, match, join].filter(Boolean);
  if (roles.length !== entries.length || Boolean(match) !== Boolean(join) || (join && !source)) return null;
  const literal = (entry, field) => {
    const param = entry?.[1]?.params?.[field];
    return param && !param.sourceId && !param.sourceKey ? apiParamValue(entry[1], field) : undefined;
  };
  const repo = hubRepository(literal(loader, 'model_id'));
  const revision = literal(loader, 'revision');
  const pipelineClass = literal(loader, 'pipeline_class');
  const mode = literal(loader, 'mode');
  const contract = literal(loader, 'audio_contract');
  if (
    !repo ||
    !/^[A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9][A-Za-z0-9._-]*$/u.test(repo) ||
    !/^[a-f0-9]{40}$/u.test(String(revision)) ||
    typeof pipelineClass !== 'string' ||
    !pipelineClass ||
    typeof mode !== 'string' ||
    !mode ||
    !contract ||
    Array.isArray(contract) ||
    contract.schemaVersion !== 1 ||
    contract.library !== 'diffusers' ||
    contract.mediaKind !== 'audio' ||
    contract.pipelineClass !== pipelineClass ||
    contract.repository !== repo ||
    contract.mode !== mode ||
    contract.referenceAudio !== 'forbidden' ||
    !Array.isArray(contract.actions?.Generate) ||
    !contract.actions.Generate.includes(mode) ||
    !['required', 'forbidden'].includes(contract.sourceAudio) ||
    (contract.sourceAudio === 'required') !== Boolean(source) ||
    stableStringify(literal(generate, 'audio_contract')) !== stableStringify(contract)
  )
    return null;
  const wires = new Map([
    [loader[0], { execution_recipe: [recipe[0], 'execution_recipe'] }],
    [recipe[0], { quantization_config: [quant[0], 'quantization_config'] }],
    [quant[0], {}],
    [generate[0], { pipeline: [loader[0], 'pipeline'], ...(source ? { source_audio: [source[0], 'audio'] } : {}) }],
    [output[0], { audio: join ? [join[0], 'output'] : [generate[0], 'audio'] }],
    ...(source ? [[source[0], {}]] : []),
    ...(match
      ? [
          [match[0], { audio: [generate[0], 'audio'], reference: [source[0], 'audio'] }],
          [join[0], { source: [source[0], 'audio'], continuation: [match[0], 'output'] }],
        ]
      : []),
  ]);
  const mediaValue = (value) => typeof value === 'string' && value.length <= 16_384;
  for (const [id, node] of entries) {
    const expected = wires.get(id);
    if (!expected) return null;
    const previewPort = id === output[0] ? 'file' : source && id === source[0] ? 'filename' : null;
    for (const [key, param] of Object.entries(node.params ?? {})) {
      const previewValue = param?.value;
      // These native preview references survive Save/reopen; sourceKey names
      // an output field here, not an additional graph connection.
      const presentation =
        key === 'preview' &&
        previewPort !== null &&
        param?.display === 'ui_audio' &&
        param.sourceKey === previewPort &&
        Object.keys(param).every((field) => ['display', 'sourceKey', 'value'].includes(field)) &&
        (previewValue == null ||
          mediaValue(previewValue) ||
          (Array.isArray(previewValue) && previewValue.length <= 16 && previewValue.every(mediaValue)));
      if ((param?.sourceId || param?.sourceKey) && !Object.hasOwn(expected, key) && !presentation) return null;
    }
    for (const [field, [producer, port]] of Object.entries(expected)) {
      const wire = connectedParamSource(node, field);
      if (wire?.nodeId !== producer || wire.field !== port || paths[0].indexOf(producer) >= paths[0].indexOf(id))
        return null;
    }
  }
  const dtype = literal(loader, 'dtype');
  const device = literal(loader, 'device');
  const autoOffload = literal(loader, 'auto_offload');
  const offloadMode = literal(loader, 'offload_mode');
  const deviceMap = literal(recipe, 'device_map');
  if (
    !['float32', 'float16', 'bfloat16'].includes(dtype) ||
    typeof device !== 'string' ||
    !device ||
    typeof autoOffload !== 'boolean' ||
    typeof offloadMode !== 'string' ||
    !offloadMode ||
    typeof deviceMap !== 'string' ||
    !deviceMap ||
    literal(quant, 'backend') !== 'none' ||
    literal(quant, 'dtype') !== dtype ||
    literal(recipe, 'device') !== device ||
    literal(recipe, 'offload_mode') !== offloadMode ||
    form.dtype !== dtype ||
    form.device !== device ||
    form.autoOffload !== autoOffload ||
    form.offloadMode !== offloadMode
  )
    return null;
  const extras = {};
  for (const [field, name, type] of [
    ['attention_backend', 'attentionBackend', 'string'],
    ['regional_compile', 'regionalCompile', 'boolean'],
    ['denoiser_cache', 'denoiserCache', 'string'],
    ['channels_last', 'channelsLast', 'boolean'],
    ['layerwise_casting', 'layerwiseCasting', 'boolean'],
  ]) {
    const value = literal(recipe, field);
    if (typeof value !== type) return null;
    extras[name] = value;
  }
  return orderedValue({
    ...(resourceMode === 'expert' ? { source: 'executed-expert-direct-audio-graph-v1' } : {}),
    modelType: pipelineClass,
    pipelineClass,
    modelRepo: repo,
    resolvedModelRepo: repo,
    resolvedArtifact: repo,
    modelRevision: revision,
    task: mode,
    dtype,
    device,
    deviceMap,
    autoOffload,
    offloadMode,
    quantizationMode: 'none',
    quantizedComponents: [],
    resourceMode,
    resolvedResourceMode: resourceMode,
    ...extras,
  });
}

// A retained whole-workflow audio run needs the same native joins as image Auto.
// Literal form values alone never supply this identity. Initial scope is one
// fresh unquantized Generate/Export owner, optionally with the ordinary joined
// continuation chain. Repaint, adapters, reuse, patches and other scopes stay held.
function observedWorkflowAutoAudioPlan(
  apiGraph,
  { executionReceipt: task, executedOutput: output, taskId, modelIdentities } = {},
) {
  try {
    const base = executedDirectAudioPlanFromGraph(apiGraph, 'auto');
    assert(base && ['text_to_audio', 'audio_continuation'].includes(base.task));
    const hints = apiGraph.runtimeHints,
      form = hints.workflowSnapshot.studioForm;
    assert.equal(hints.resourceMode, 'auto');
    assert.equal(form.mode, base.task);
    assert.equal(form.trustRemoteCode, false);
    assert.equal(task.status, 'completed');
    assert.equal(task.attempt_index, 0);
    assert.equal(task.resourceCandidateId ?? null, null);
    assert.equal(output.attemptIndex, 0);
    assert.equal(task.task_id, output.taskId);
    if (taskId !== undefined) assert.equal(taskId, task.task_id);
    for (const [key, taskKey, outputKey] of [
      ['sid', 'sid', 'sid'],
      ['workflowTabId', 'workflow_tab_id', 'workflowTabId'],
      ['clientRunId', 'client_run_id', 'clientRunId'],
      ['runInputHash', 'run_input_hash', 'runInputHash'],
    ]) {
      const identity = key === 'sid' ? apiGraph.sid : hints[key];
      assert.equal(typeof identity, 'string');
      assert(identity.length > 0);
      same(task[taskKey], identity, key);
      same(output[outputKey], identity, key);
    }
    same(output.apiGraphSnapshot, apiGraph);
    same(task.workflow_snapshot, hints.workflowSnapshot);
    same(output.formSnapshot, form);
    assert.equal(hints.workflowAutoPlan.schemaVersion, 1);
    assert.equal(hints.workflowAutoPlan.graphHash, workerGraphHash(apiGraph));
    assert(!Object.hasOwn(apiGraph, 'loops'));
    const entries = nodeEntries(apiGraph),
      byScope = new Map(entries.map(([id, node]) => [node.module + '.' + node.action, { id, node }]));
    assert.equal(byScope.size, entries.length);
    assert.equal(entries.length, base.task === 'text_to_audio' ? 5 : 8);
    const owner = byScope.get('modules.DiffusersAudio.LoadPipeline'),
      generate = byScope.get('modules.DiffusersAudio.Generate');
    const recipe = byScope.get('modules.DiffusersRuntime.DiffusersExecutionRecipe'),
      quant = byScope.get('modules.DiffusersRuntime.PipelineQuantizationConfigV2');
    const exported = byScope.get('modules.Audio.Export');
    assert.equal(output.nodeId, exported.id);
    const captured = output.resolvedExecutionInputs;
    assert.equal(captured.schemaVersion, 1);
    assert.equal(captured.source, 'backend-execution');
    assert.equal(captured.taskId, task.task_id);
    assert.equal(captured.attemptIndex, 0);
    assert.equal(captured.nodeId, exported.id);
    assert.equal(captured.truncated, false);
    same(captured.uncapturedNodeIds, []);
    const rows = new Map(captured.nodes.map((row) => [row.nodeId, row]));
    assert.equal(rows.size, entries.length);
    assert.equal(captured.nodes.length, entries.length);
    for (const [id, node] of entries) {
      assert.equal(rows.get(id).module, node.module);
      assert.equal(rows.get(id).action, node.action);
    }
    assert.equal(modelIdentities?.length, 1);
    assert.equal(modelIdentities[0].repoId, base.modelRepo);
    assert.equal(modelIdentities[0].selectedRevision, base.modelRevision);
    const prep = task.runtimePreparation;
    assert.equal(prep.resourceMode, 'auto');
    const auto = prep.workflowAuto;
    assert.equal(auto.strategy, 'dependency_order_retained_owners');
    assert.equal(auto.schedule, null);
    assert.equal(auto.cachePreparation, null);
    for (const field of ['reusedOwnerIds', 'preparedDataNodes', 'appliedUpdates', 'releases']) same(auto[field], []);
    const allowed = new Map([
      [owner.id, new Set('model_id pipeline_class revision dtype device offload_mode auto_offload mode'.split(' '))],
      [
        recipe.id,
        new Set(
          'attention_backend regional_compile layerwise_casting channels_last device_map denoiser_cache max_memory device_map_overrides vae_slicing vae_tiling offload_mode device'.split(
            ' ',
          ),
        ),
      ],
      [quant.id, new Set('backend component_overrides'.split(' '))],
      [generate.id, new Set('num_inference_steps guidance_scale audio_duration'.split(' '))],
    ]);
    same(Object.keys(auto.resolvedFields).sort(), [...allowed.keys()].sort());
    const controls = [];
    for (const [id, fields] of Object.entries(auto.resolvedFields)) {
      same(Object.keys(fields).sort(), [...allowed.get(id)].sort());
      const node = apiGraph.nodes[id];
      for (const [key, observed] of Object.entries(fields)) {
        assert(!node.params[key]?.sourceId && !node.params[key]?.sourceKey);
        same(apiParamValue(node, key), observed);
        const field = rows.get(id).fields[key];
        if (field) {
          assert.equal(field.source, 'literal');
          // Continuation resolves the requested source-duration control plus
          // its extension into the library's full target duration. Check that
          // actual value below, rather than conflating admission and call data.
          if (!(id === generate.id && key === 'audio_duration' && base.task === 'audio_continuation'))
            same(field.value, key === 'model_id' ? base.modelRepo : observed);
        }
      }
      controls.push({ scope: node.module + '.' + node.action, fields: structuredClone(fields) });
    }
    controls.sort((a, b) => a.scope.localeCompare(b.scope));
    const native = (entry, key, expected) => {
      const field = rows.get(entry.id).fields[key];
      assert.equal(field.source, 'literal');
      same(field.value, expected);
    };
    if (base.task === 'audio_continuation') {
      const source = byScope.get('modules.Audio.Load');
      const file = source.node.params.file;
      assert(!file?.sourceId && !file?.sourceKey);
      assert.equal(typeof file?.value, 'string');
      assert(file.value.length > 0 && file.value.length <= 16_384);
      same(file.value, form.sourceAudio);
    }
    for (const key of [
      'model_id',
      'pipeline_class',
      'revision',
      'dtype',
      'device',
      'auto_offload',
      'offload_mode',
      'enable_vae_tiling',
    ])
      native(owner, key, key === 'model_id' ? base.modelRepo : apiParamValue(owner.node, key));
    for (const key of ['device', 'offload_mode', 'attention_backend', 'vae_slicing', 'vae_tiling'])
      native(recipe, key, apiParamValue(recipe.node, key));
    native(quant, 'dtype', base.dtype);
    assert.equal(base.attentionBackend, 'auto');
    for (const key of ['regional_compile', 'layerwise_casting', 'channels_last'])
      assert.equal(apiParamValue(recipe.node, key), false);
    assert.equal(apiParamValue(recipe.node, 'denoiser_cache'), 'none');
    for (const key of ['max_memory', 'device_map_overrides']) assert.equal(apiParamValue(recipe.node, key), '{}');
    assert.equal(apiParamValue(quant.node, 'component_overrides'), '{}');
    const duration = apiParamValue(generate.node, 'audio_duration'),
      extension = base.task === 'audio_continuation' ? apiParamValue(generate.node, 'extension_duration') : null;
    assert(Number.isFinite(duration) && duration > 0);
    same(duration, form.audioDuration);
    if (extension !== null) {
      assert(Number.isFinite(extension) && extension > 0);
      same(extension, form.extensionDuration);
      assert.equal(apiParamValue(generate.node, 'return_continuation_tail'), true);
    }
    const effective = duration + (extension ?? 0);
    for (const [key, formKey] of [
      ['prompt', 'prompt'],
      ['lyrics', 'lyrics'],
      ['vocal_language', 'vocalLanguage'],
      ['num_inference_steps', 'steps'],
      ['guidance_scale', 'guidanceScale'],
      ['shift', 'shift'],
      ['seed', 'seed'],
      ['bpm', 'bpm'],
      ['keyscale', 'keyscale'],
      ['timesignature', 'timesignature'],
    ]) {
      const value = apiParamValue(generate.node, key);
      same(value, form[formKey]);
      native(generate, key, value);
    }
    native(generate, 'audio_duration', effective);
    const sampleRate = apiParamValue(generate.node, 'sample_rate');
    assert(Number.isInteger(sampleRate) && sampleRate > 0);
    native(generate, 'sample_rate', sampleRate);
    native(exported, 'sample_rate', sampleRate);
    const observation = {
      schemaVersion: 1,
      strategy: auto.strategy,
      modelType: base.modelType,
      repo: base.modelRepo,
      revision: base.modelRevision,
      task: base.task,
      dtype: base.dtype,
      device: base.device,
      offloadMode: base.offloadMode,
      autoOffload: base.autoOffload,
      deviceMap: base.deviceMap,
      attentionBackend: base.attentionBackend,
      workload: {
        requestedAudioDuration: duration,
        effectiveAudioDuration: effective,
        extensionDuration: extension,
        steps: apiParamValue(generate.node, 'num_inference_steps'),
        guidanceScale: apiParamValue(generate.node, 'guidance_scale'),
        sampleRate,
      },
      controls,
    };
    const plan = { ...base, source: OBSERVED_WORKFLOW_AUTO_AUDIO_SOURCE, resourceObservation: observation };
    plan.observedResourceCandidateId = plan.source + ':' + observationJsonHash(observation);
    assert(observedWorkflowAutoResourceId(plan));
    return plan;
  } catch {
    return null;
  }
}

function observedAdapterProofContext(apiGraph, context) {
  try {
    if (
      !Object.values(apiGraph.nodes).some(
        (node) => node.module === 'modules.ModularDiffusers' && node.action === 'Lora',
      )
    )
      return null;
    const canonicalGraph = canonicalizeApiGraph(apiGraph);
    const taskId = context?.taskId ?? context?.executionReceipt?.task_id;
    const application = createAppliedAdapterProof({
      apiGraph,
      canonicalGraph,
      executedOutput: context?.executedOutput,
      executionReceipt: context?.executionReceipt,
      taskId,
    });
    if (!application) return null;
    return {
      taskId,
      graph: { canonicalGraph },
      models: modelSetIdentity(context?.modelIdentities ?? []),
      adapterApplications: application.proof,
      adapterApplicationsHash: application.hash,
    };
  } catch {
    return null;
  }
}

export function executionPlanIdentity(apiGraph, executionContext) {
  const runtimeHints = apiGraph?.runtimeHints ?? {};
  const declaredPlan = Object.fromEntries(
    EXECUTION_PLAN_FIELDS.filter((field) => runtimeHints[field] !== undefined).map((field) => [
      field,
      runtimeHints[field],
    ]),
  );
  const fields = Object.keys(declaredPlan);
  const expertOnly = fields.every(
    (field) => ['resourceMode', 'resolvedResourceMode'].includes(field) && declaredPlan[field] === 'expert',
  );
  const modularPlan = expertOnly ? executedModularExpertPlanFromGraph(apiGraph, executionContext) : null;
  const nativeImagePlan =
    executionContext?.retainedNativeEvidence === undefined
      ? observedNativeModularImagePlan(apiGraph, executionContext)
      : null;
  const observedAutoPlan =
    fields.length === 1 && declaredPlan.resourceMode === 'auto'
      ? (observedWorkflowAutoPlan(apiGraph, {
          ...executionContext,
          adapterProofContext: observedAdapterProofContext(apiGraph, executionContext),
        }) ??
        observedWorkflowAutoAudioPlan(apiGraph, executionContext) ??
        observedWorkflowAutoVideoPlan(apiGraph, executionContext) ??
        observedWorkflowAutoControlPlan(apiGraph, executionContext) ??
        observedWorkflowAutoMaskedImagePlan(apiGraph, executionContext) ??
        observedNativeAutoVideoPlan(apiGraph, {
          ...executionContext,
          resolvedModelRepos: resolvedModelReposFromOutput(
            executionContext?.executedOutput,
            executionContext?.nativeGraphSubmission ? apiGraph : undefined,
          ),
          nativeAutoBindings: {
            canonicalGraphHash: canonicalGraphIdentity(apiGraph).hash,
            modelSetHash: modelSetIdentity(executionContext?.modelIdentities ?? []).hash,
            inputArtifactsHash: inputArtifactsIdentity(executionContext?.inputArtifacts ?? []).hash,
            backendSourceFingerprint: executionContext?.backendSource?.fingerprint,
          },
        }))
      : null;
  const retainedPlan =
    executionContext?.retainedNativeEvidence === undefined
      ? null
      : Object.values(apiGraph?.nodes ?? {}).some(
            (node) => node.module === 'modules.DiffusersImage' && node.action === 'LoadPipeline',
          )
        ? observedRetainedDirectImagePlan(apiGraph, executionContext)
        : (observedRetainedModularImagePlan(apiGraph, executionContext) ??
          observedRetainedExpertTextPlan(apiGraph, executionContext));
  const plan =
    executionContext?.retainedNativeEvidence !== undefined
      ? (retainedPlan ?? {})
      : (nativeImagePlan ??
        observedAutoPlan ??
        modularPlan ??
        (fields.length > 0
          ? declaredPlan
          : (executedExpertPlanFromGraph(apiGraph) ??
            executedDirectAudioPlanFromGraph(apiGraph) ??
            executedNativeMediaPlan(apiGraph, {
              ...executionContext,
              resolvedModelRepos: resolvedModelReposFromOutput(executionContext?.executedOutput),
            }) ??
            {})));
  return {
    hash: sha256Value('execution-plan-v1', plan),
    plan: orderedValue(plan),
  };
}

export function sampledMpsPeak(measurement) {
  if (
    measurement?.backend !== 'mps' ||
    measurement.device !== 'mps:0' ||
    measurement.memoryPeakMethod !== 'mps-periodic-samples-v1' ||
    measurement.memorySampleError ||
    !Number.isSafeInteger(measurement.memorySampleCount) ||
    measurement.memorySampleCount < 2 ||
    !Number.isSafeInteger(measurement.memorySampleIntervalMs) ||
    measurement.memorySampleIntervalMs <= 0 ||
    !Number.isSafeInteger(measurement.sampledPeakAllocatedBytes) ||
    measurement.sampledPeakAllocatedBytes <= 0
  )
    return null;
  return measurement.sampledPeakAllocatedBytes;
}

export function executionReceiptIdentity(executionReceipt, executionPlan) {
  const measurement = executionReceipt?.runtimeMeasurement;
  const hints = executionReceipt?.runtimeHints;
  const peakMemoryBytes =
    measurement?.backend === 'mps'
      ? sampledMpsPeak(measurement)
      : (measurement?.peakAllocatedBytes ??
        measurement?.peakReservedBytes ??
        measurement?.driverAllocatedBytes ??
        measurement?.processRssBytes ??
        null);
  const manualResourceCandidateId =
    !isObservedWorkflowAutoSource(executionPlan?.source) &&
    executionPlan?.source !== OBSERVED_WORKFLOW_AUTO_VIDEO_SOURCE &&
    executionPlan?.source !== OBSERVED_NATIVE_AUTO_VIDEO_SOURCE &&
    executionPlan?.source !== OBSERVED_WORKFLOW_AUTO_MASKED_IMAGE_SOURCE &&
    executionPlan?.source !== OBSERVED_RETAINED_EXPERT_TEXT_SOURCE &&
    executionPlan?.source !== OBSERVED_RETAINED_DIRECT_IMAGE_SOURCE &&
    executionPlan?.source !== OBSERVED_RETAINED_MODULAR_IMAGE_SOURCE &&
    executionPlan?.source !== OBSERVED_NATIVE_MODULAR_IMAGE_SOURCE &&
    executionPlan?.modelType &&
    executionPlan?.dtype
      ? `manual-resource-v1:${[
          executionPlan.modelType,
          executionPlan.dtype,
          executionPlan.offloadMode ?? 'none',
          executionPlan.quantizationMode ?? 'none',
        ].join('|')}`
      : null;
  return {
    resourceCandidateId:
      hints?.autoResourceCandidateId ??
      executionPlan?.autoResourceCandidateId ??
      observedWorkflowAutoResourceId(executionPlan) ??
      observedWorkflowAutoVideoResourceId(executionPlan) ??
      observedNativeAutoVideoResourceId(executionPlan) ??
      observedWorkflowAutoControlResourceId(executionPlan) ??
      observedWorkflowAutoMaskedImageResourceId(executionPlan) ??
      observedRetainedExpertTextResourceId(executionPlan) ??
      observedRetainedDirectImageResourceId(executionPlan) ??
      observedRetainedModularImageResourceId(executionPlan) ??
      observedNativeModularImageResourceId(executionPlan) ??
      manualResourceCandidateId,
    elapsedSeconds:
      Number.isFinite(measurement?.elapsedSeconds) && measurement.elapsedSeconds >= 0
        ? measurement.elapsedSeconds
        : null,
    peakMemoryBytes: Number.isFinite(peakMemoryBytes) && peakMemoryBytes > 0 ? Math.trunc(peakMemoryBytes) : null,
    measurement: measurement && typeof measurement === 'object' ? orderedValue(measurement) : null,
  };
}

export function resolvedModelReposFromOutput(output, capturedSubmissionGraph) {
  const graph = output?.apiGraphSnapshot ?? capturedSubmissionGraph;
  const loaderRepos = nodeEntries(graph).flatMap(([, node]) => {
    const params = node?.params ?? {};
    const action = String(node?.action ?? '').toLowerCase();
    const modelParam =
      params.model_id ??
      params.repo_id ??
      (action.includes('adapter') ? params.adapter_path : undefined) ??
      (action === 'lora' ? params.model : undefined);
    if (!modelParam || (!action.includes('load') && action !== 'lora' && action !== 'upscaler')) return [];
    const loaderValue = modelParam?.value;
    const rawRepo = typeof loaderValue === 'object' ? loaderValue?.value : loaderValue;
    if (typeof rawRepo !== 'string' || !rawRepo.trim()) return [];
    const repoOrFile = rawRepo.trim();
    const segments = repoOrFile.split('/');
    const repo =
      segments.length > 2 && /\.(?:safetensors|pt|pth|ckpt|pkl|bin)$/i.test(repoOrFile)
        ? segments.slice(0, 2).join('/')
        : repoOrFile;
    return [repo];
  });
  const fallbacks = [
    graph?.runtimeHints?.resolvedArtifact,
    graph?.runtimeHints?.resolvedModelRepo,
    output?.provenance?.resourcePlan?.resolvedArtifact,
    output?.repo,
  ].filter((value) => typeof value === 'string' && value.trim());
  const dependencyRepos = Array.isArray(graph?.runtimeHints?.modelDependencies)
    ? graph.runtimeHints.modelDependencies
        .map((dependency) => dependency?.repo)
        .filter((value) => typeof value === 'string' && value.trim())
    : [];
  return [...new Set([...(loaderRepos.length > 0 ? loaderRepos : fallbacks), ...dependencyRepos])];
}

export function resolvedModelRepoFromOutput(output) {
  return resolvedModelReposFromOutput(output)[0] ?? null;
}

export function selectInstalledModelIdentity(payload, repoId) {
  const models = Array.isArray(payload?.models) ? payload.models : [];
  const model = models.find(
    (item) => item?.installed && String(item?.repoId ?? '').toLowerCase() === String(repoId ?? '').toLowerCase(),
  );
  if (!model?.selectedRevision || !model?.modelRevision) {
    return null;
  }
  return {
    repoId: model.repoId,
    selectedRevision: model.selectedRevision,
    modelRevision: model.modelRevision,
    fingerprint: model.fingerprint ?? null,
    revisions: (model.revisions ?? []).map((revision) => ({
      hash: revision.hash,
      size: revision.size ?? 0,
      lastModified: revision.lastModified ?? null,
    })),
  };
}

export function modelSetIdentity(modelIdentities = []) {
  const items = modelIdentities
    .filter(Boolean)
    .map((model) => orderedValue(model))
    .sort((left, right) => String(left.repoId).localeCompare(String(right.repoId)));
  const revisionLock = items.map((item) => item.modelRevision).join(' | ');
  const commitLock = items.map((item) => `${item.repoId}@${item.selectedRevision}`).join(' | ');
  return {
    count: items.length,
    hash: sha256Value('model-set-v1', items),
    revisionLock,
    commitLock,
    items,
  };
}

export function inputArtifactsIdentity(inputArtifacts = []) {
  const items = inputArtifacts
    .map((item) =>
      orderedValue({
        role: item.role ?? null,
        path: item.path ?? null,
        contentHash: item.contentHash ?? item.sha256 ?? null,
        byteSize: item.byteSize ?? null,
      }),
    )
    .sort((left, right) => `${left.role}:${left.path}`.localeCompare(`${right.role}:${right.path}`));
  return {
    count: items.length,
    hash: sha256Value('input-artifacts-v1', items),
    items,
  };
}

export function normalizeBackendRuntime(runtimeFingerprint, deterministicMode = null) {
  if (!runtimeFingerprint || typeof runtimeFingerprint !== 'object') {
    return {
      reportedFingerprint: typeof runtimeFingerprint === 'string' ? runtimeFingerprint : null,
      lockFingerprint: null,
      payload: null,
    };
  }

  const torch = Object.fromEntries(
    RUNTIME_TORCH_FIELDS.filter((field) => runtimeFingerprint.torch?.[field] !== undefined).map((field) => [
      field,
      runtimeFingerprint.torch[field],
    ]),
  );
  const applied = deterministicMode?.settings ?? {};
  if (deterministicMode?.enabled) {
    if (typeof applied.cudnn_benchmark === 'boolean') torch.cudnn_benchmark = applied.cudnn_benchmark;
    if (typeof applied.cudnn_deterministic === 'boolean') {
      torch.cudnn_deterministic = applied.cudnn_deterministic;
    }
    if (typeof applied.torch_deterministic_algorithms === 'boolean') {
      torch.deterministic_algorithms = applied.torch_deterministic_algorithms;
    }
  }
  const payload = orderedValue({
    packages: runtimeFingerprint.packages ?? {},
    torch,
    workDir: runtimeFingerprint.work_dir ?? null,
    dataDir: runtimeFingerprint.data_dir ?? null,
  });
  return {
    reportedFingerprint: runtimeFingerprint.fingerprint ?? null,
    lockFingerprint: sha256Value('stable-runtime-v1', payload),
    payload,
  };
}

function completeRuntimeFingerprintObject(value) {
  return Boolean(
    value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    typeof value.fingerprint === 'string' &&
    value.fingerprint.startsWith('sha256:') &&
    value.packages &&
    typeof value.packages === 'object' &&
    !Array.isArray(value.packages) &&
    Object.keys(value.packages).length > 0 &&
    value.torch &&
    typeof value.torch === 'object' &&
    !Array.isArray(value.torch) &&
    Object.keys(value.torch).length > 0 &&
    typeof value.work_dir === 'string' &&
    value.work_dir.length > 0 &&
    typeof value.data_dir === 'string' &&
    value.data_dir.length > 0,
  );
}

/**
 * Select a complete backend runtime receipt without letting a compact queue
 * fingerprint replace the richer graph-completion payload. Multiple complete
 * receipts may differ in volatile memory observations, but their normalized
 * locks must agree. Scalar fingerprints are corroborating claims only and
 * must match one of those complete receipts.
 */
export function selectBackendRuntimeFingerprintEvidence(values, deterministicMode = null) {
  const candidates = values.filter(completeRuntimeFingerprintObject);
  if (candidates.length === 0) return null;
  const locks = new Set(
    candidates.map((candidate) => normalizeBackendRuntime(candidate, deterministicMode).lockFingerprint),
  );
  if (locks.size !== 1 || locks.has(null)) return null;

  const objectFingerprints = new Set(candidates.map((candidate) => candidate.fingerprint));
  const scalarClaims = values.filter((value) => typeof value === 'string' && value.trim()).map((value) => value.trim());
  if (scalarClaims.some((claim) => !objectFingerprints.has(claim))) return null;
  return candidates[0];
}

export function runtimeLockFromProvenance(provenance) {
  const deterministic = provenance?.runtime?.deterministic?.settings;
  return normalizeBackendRuntime(
    {
      fingerprint: provenance?.runtime?.reportedFingerprint,
      packages: provenance?.runtime?.payload?.packages,
      torch: provenance?.runtime?.payload?.torch,
      work_dir: provenance?.runtime?.payload?.workDir,
      data_dir: provenance?.runtime?.payload?.dataDir,
    },
    deterministic,
  ).lockFingerprint;
}

function normalizedContractParam(param) {
  if (!param || typeof param !== 'object') return param;
  return Object.fromEntries(
    CONTRACT_PARAM_FIELDS.filter((field) => param[field] !== undefined).map((field) => [field, param[field]]),
  );
}

export function backendContractIdentity(nodesPayload, canonicalGraph) {
  const contracts = nodesPayload?.nodes ?? nodesPayload ?? {};
  const used = (canonicalGraph?.nodes ?? []).map((node) => {
    const contract = contracts?.[`${node.module}.${node.action}`] ?? {};
    return {
      key: `${node.module}.${node.action}`,
      module: contract.module ?? node.module,
      action: contract.action ?? node.action,
      type: contract.type ?? null,
      cache: contract.cache ?? null,
      skipParamsCheck: contract.skipParamsCheck ?? null,
      params: Object.fromEntries(
        Object.entries(contract.params ?? {})
          .sort(([left], [right]) => left.localeCompare(right))
          .map(([key, param]) => [key, normalizedContractParam(param)]),
      ),
    };
  });
  const payload = orderedValue(used);
  return {
    fingerprint: sha256Value('backend-contract-v1', payload),
    contracts: payload,
  };
}

function sourceFilesUnder(target) {
  if (!existsSync(target)) return [];
  const stats = statSync(target);
  if (stats.isFile()) return [target];
  return readdirSync(target, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === '__pycache__' || entry.name.startsWith('.')) return [];
    const child = path.join(target, entry.name);
    if (entry.isDirectory()) return sourceFilesUnder(child);
    return /\.(py|toml|ini)$/i.test(entry.name) ? [child] : [];
  });
}

function gitCommit(root) {
  const topLevel = spawnSync('git', ['rev-parse', '--show-toplevel'], {
    cwd: root,
    encoding: 'utf8',
    windowsHide: true,
  });
  if (topLevel.status !== 0 || !topLevel.stdout.trim()) return null;
  try {
    if (realpathSync(topLevel.stdout.trim()) !== realpathSync(root)) return null;
  } catch {
    return null;
  }
  const result = spawnSync('git', ['rev-parse', 'HEAD'], {
    cwd: root,
    encoding: 'utf8',
    windowsHide: true,
  });
  return result.status === 0 ? result.stdout.trim() : null;
}

export function backendSourceIdentity(backendRoot) {
  const targets = [
    path.join(backendRoot, 'main.py'),
    path.join(backendRoot, 'pyproject.toml'),
    path.join(backendRoot, 'modiff'),
    path.join(backendRoot, 'modules'),
    path.join(backendRoot, 'utils'),
  ];
  const files = [...new Set(targets.flatMap(sourceFilesUnder))]
    // The Python worker sorts POSIX paths before imports. Normalize separators
    // before sorting: on Windows a backslash orders Image after ImageFilters.
    .map((file) => ({
      file,
      relativePath: path.relative(backendRoot, file).replaceAll('\\', '/'),
    }))
    .sort((left, right) =>
      left.relativePath < right.relativePath ? -1 : left.relativePath > right.relativePath ? 1 : 0,
    )
    .map(({ file, relativePath }) => ({
      path: relativePath,
      sha256: createHash('sha256').update(readFileSync(file)).digest('hex'),
    }));
  const payload = {
    gitCommit: gitCommit(backendRoot),
    files,
  };
  return {
    gitCommit: payload.gitCommit,
    fingerprint: sha256Value('backend-source-v1', payload),
    files,
  };
}

function processBackendSourceAttestation(runtimeFingerprint) {
  const value = runtimeFingerprint?.backendSource;
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    value.schemaVersion !== 1 ||
    value.claim !== 'process_start_backend_source_identity' ||
    !/^sha256:backend-source-v1:[a-f0-9]{64}$/u.test(String(value.fingerprint ?? '')) ||
    !(value.gitCommit === null || /^[a-f0-9]{40}$/u.test(String(value.gitCommit ?? ''))) ||
    !Number.isInteger(value.fileCount) ||
    value.fileCount <= 0 ||
    typeof value.capturedAt !== 'string' ||
    !value.capturedAt
  ) {
    return null;
  }
  return orderedValue({
    schemaVersion: 1,
    claim: value.claim,
    gitCommit: value.gitCommit,
    fingerprint: value.fingerprint,
    fileCount: value.fileCount,
    capturedAt: value.capturedAt,
  });
}

function backendSourceInventoryBlockers(identity, label) {
  const blockers = [];
  if (!identity || typeof identity !== 'object' || Array.isArray(identity)) {
    return [`${label} is missing or malformed.`];
  }
  const gitCommit = identity.gitCommit;
  if (!(gitCommit === null || /^[a-f0-9]{40}$/u.test(String(gitCommit ?? '')))) {
    blockers.push(`${label} Git commit is malformed.`);
  }
  const files = identity.files;
  if (!Array.isArray(files) || files.length === 0) {
    blockers.push(`${label} file inventory is missing or empty.`);
    return blockers;
  }
  const paths = [];
  for (const [index, file] of files.entries()) {
    if (
      !file ||
      typeof file !== 'object' ||
      Array.isArray(file) ||
      typeof file.path !== 'string' ||
      !file.path ||
      !/^[a-f0-9]{64}$/u.test(String(file.sha256 ?? ''))
    ) {
      blockers.push(`${label} file inventory entry ${index} is malformed.`);
      continue;
    }
    paths.push(file.path);
  }
  if (new Set(paths).size !== paths.length) blockers.push(`${label} file inventory contains duplicate paths.`);
  if (blockers.length === 0) {
    const expectedFingerprint = sha256Value('backend-source-v1', { gitCommit, files });
    if (identity.fingerprint !== expectedFingerprint) {
      blockers.push(`${label} fingerprint does not match its retained file inventory.`);
    }
  }
  return blockers;
}

/**
 * Bind a filesystem before/after inventory to the identity captured by the
 * actual worker before it imported executable backend modules. A reused
 * worker is acceptable only while that process-start claim still matches both
 * inventories; old or stale workers fail closed.
 */
export function backendSourceEvidence({ before, after, runtimeFingerprint }) {
  const blockers = [];
  const attestation = processBackendSourceAttestation(runtimeFingerprint);
  blockers.push(...backendSourceInventoryBlockers(before, 'pre-run backend source identity'));
  blockers.push(...backendSourceInventoryBlockers(after, 'post-run backend source identity'));
  if (!attestation) {
    blockers.push('the executing worker did not emit a valid process-start backend source attestation.');
  }
  if (before?.fingerprint && after?.fingerprint && before.fingerprint !== after.fingerprint) {
    blockers.push('backend source files changed while the proof was running.');
  }
  if (attestation && before?.fingerprint && attestation.fingerprint !== before.fingerprint) {
    blockers.push('the executing worker loaded a different backend source identity than the pre-run snapshot.');
  }
  if (attestation && after?.fingerprint && attestation.fingerprint !== after.fingerprint) {
    blockers.push('the executing worker backend source identity does not match the post-run snapshot.');
  }
  if (
    attestation &&
    before?.gitCommit !== undefined &&
    (attestation.gitCommit !== before.gitCommit || attestation.gitCommit !== after?.gitCommit)
  ) {
    blockers.push('the executing worker Git commit does not match both source snapshots.');
  }
  if (
    attestation &&
    Array.isArray(before?.files) &&
    Array.isArray(after?.files) &&
    (attestation.fileCount !== before.files.length || attestation.fileCount !== after.files.length)
  ) {
    blockers.push('the executing worker source-file count does not match both source snapshots.');
  }
  return {
    identity: blockers.length === 0 ? before : null,
    attestation,
    blockers,
  };
}

function deterministicIdentity(deterministicMode) {
  const payload = orderedValue(deterministicMode ?? null);
  return {
    fingerprint: sha256Value('deterministic-settings-v1', payload),
    settings: payload,
  };
}

function templateIdentity({
  templateId,
  lockedSettings,
  promptSettingsHash,
  catalogTemplateLockHash,
  resolvedTemplateLockHash,
  modelRevision,
}) {
  const revisionPayload = {
    templateId,
    lockedSettings,
    promptSettingsHash,
    catalogTemplateLockHash,
    resolvedTemplateLockHash,
    modelRevision,
  };
  return {
    id: templateId,
    promptSettingsHash,
    catalogTemplateLockHash,
    resolvedTemplateLockHash,
    revisionHash: sha256Value('template-revision-v1', revisionPayload),
    lockedSettings: orderedValue(lockedSettings),
  };
}

function outputIdentity(outputAnalysis, executedOutput) {
  const backendItems = executedOutput?.backendProvenance?.mediaItems ?? executedOutput?.mediaItems ?? [];
  const items = (outputAnalysis?.analyses ?? []).map((analysis, index) => {
    const mediaType = analysis.mediaType ?? executedOutput?.displayType ?? 'image';
    return {
      index,
      mediaType,
      width: analysis.width ?? null,
      height: analysis.height ?? null,
      frames: analysis.frames ?? null,
      durationSeconds: analysis.durationSeconds ?? null,
      sampleRate: analysis.sampleRate ?? null,
      channels: analysis.channels ?? null,
      byteSize: analysis.byteSize ?? null,
      encodedSha256: analysis.encodedSha256 ?? null,
      decodedSha256: analysis.decodedSha256 ?? analysis.hash ?? null,
      hasAudio: analysis.hasAudio ?? null,
      decodedAudioSha256: analysis.embeddedAudio?.hash ?? analysis.decodedAudioHash ?? null,
      audiovisualSha256: analysis.audiovisualMediaHash ?? null,
      backendMediaHash: backendItems[index]?.mediaHash ?? (index === 0 ? (executedOutput?.mediaHash ?? null) : null),
    };
  });
  const collectionPayload = items.map(outputCollectionItemIdentity);
  return {
    count: items.length,
    collectionHash: sha256Value('decoded-output-collection-v1', collectionPayload),
    backendCollectionHash: executedOutput?.mediaCollectionHash ?? null,
    items,
  };
}

export function validateRunProvenance(provenance) {
  const blockers = [];
  try {
    validateAppliedAdapterProof(provenance);
  } catch (error) {
    blockers.push(`Applied adapter evidence is invalid: ${error.message}`);
  }
  const required = [
    ['template.resolvedTemplateLockHash', provenance?.template?.resolvedTemplateLockHash],
    ['template.revisionHash', provenance?.template?.revisionHash],
    ['graph.hash', provenance?.graph?.hash],
    ['graph.executionPlanHash', provenance?.graph?.executionPlanHash],
    ['model.modelRevision', provenance?.model?.modelRevision],
    ['model.selectedRevision', provenance?.model?.selectedRevision],
    ['model.fingerprint', provenance?.model?.fingerprint],
    ['runtime.lockFingerprint', provenance?.runtime?.lockFingerprint],
    ['runtime.backendSourceFingerprint', provenance?.runtime?.backendSource?.fingerprint],
    ['runtime.backendContractFingerprint', provenance?.runtime?.backendContract?.fingerprint],
    ['runtime.deterministicFingerprint', provenance?.runtime?.deterministic?.fingerprint],
    ['output.collectionHash', provenance?.output?.collectionHash],
  ];
  for (const [field, value] of required) {
    if (!value || String(value).includes('pin-required') || String(value).includes('unverified')) {
      blockers.push(`${field} is not pinned.`);
    }
  }
  if (provenance?.proofLockHash !== liveProofLockHash(provenance)) {
    blockers.push('proofLockHash does not match the immutable provenance identity.');
  }
  const modelItems = provenance?.models?.items;
  if (
    !Array.isArray(modelItems) ||
    provenance?.models?.count !== modelItems.length ||
    provenance?.models?.hash !== sha256Value('model-set-v1', modelItems)
  ) {
    blockers.push('models.hash does not match the complete executed model set.');
  } else {
    const revisionLock = modelItems.map((item) => item.modelRevision).join(' | ');
    const commitLock = modelItems.map((item) => `${item.repoId}@${item.selectedRevision}`).join(' | ');
    if (provenance.models.revisionLock !== undefined && provenance.models.revisionLock !== revisionLock) {
      blockers.push('models.revisionLock does not match the complete executed model set.');
    }
    if (provenance.models.commitLock !== undefined && provenance.models.commitLock !== commitLock) {
      blockers.push('models.commitLock does not match the complete executed model set.');
    }
  }
  if (Number(provenance?.schemaVersion) >= 2) {
    const sourceIdentity = provenance?.runtime?.backendSource;
    const sourceAttestation = provenance?.runtime?.backendSourceAttestation;
    blockers.push(...backendSourceInventoryBlockers(sourceIdentity, 'runtime.backendSource'));
    const normalizedSourceAttestation = processBackendSourceAttestation({ backendSource: sourceAttestation });
    if (!normalizedSourceAttestation) {
      blockers.push('runtime.backendSourceAttestation is missing or invalid.');
    } else {
      if (normalizedSourceAttestation.fingerprint !== sourceIdentity?.fingerprint) {
        blockers.push('runtime.backendSourceAttestation does not match the retained backend source identity.');
      }
      if (normalizedSourceAttestation.gitCommit !== sourceIdentity?.gitCommit) {
        blockers.push('runtime.backendSourceAttestation Git commit does not match the retained source identity.');
      }
      if (
        !Array.isArray(sourceIdentity?.files) ||
        normalizedSourceAttestation.fileCount !== sourceIdentity.files.length
      ) {
        blockers.push('runtime.backendSourceAttestation file count does not match the retained source inventory.');
      }
    }
    if (!provenance?.execution?.resourceCandidateId) {
      blockers.push('execution.resourceCandidateId is missing.');
    }
    if (
      provenance?.graph?.executionPlan?.source === OBSERVED_NATIVE_MODULAR_IMAGE_SOURCE &&
      (provenance.execution?.resourceCandidateId !==
        observedNativeModularImageResourceId(provenance.graph.executionPlan) ||
        !observedNativeModularImageProofMatches(provenance.graph.executionPlan, provenance))
    ) {
      blockers.push(
        'execution native image observation does not match its original graph/model/input/output/source bindings.',
      );
    }
    if (
      isObservedWorkflowAutoSource(provenance?.graph?.executionPlan?.source) &&
      (!observedWorkflowAutoResourceId(provenance.graph.executionPlan) ||
        provenance.execution?.resourceCandidateId !== observedWorkflowAutoResourceId(provenance.graph.executionPlan))
    ) {
      blockers.push('execution.resourceCandidateId does not match the retained workflow Auto observation.');
    }
    if (
      provenance?.graph?.executionPlan?.source === OBSERVED_WORKFLOW_AUTO_LORA_SOURCE &&
      !observedWorkflowAutoLoraProofMatches(provenance.graph.executionPlan, provenance)
    ) {
      blockers.push('execution LoRA resource observation does not match the original applied adapter proof.');
    }
    if (
      provenance?.graph?.executionPlan?.source === OBSERVED_WORKFLOW_AUTO_AUDIO_SOURCE &&
      !observedWorkflowAutoAudioProofMatches(provenance.graph.executionPlan, provenance)
    ) {
      blockers.push('execution audio resource observation does not match the original graph/model/output proof.');
    }
    if (
      provenance?.graph?.executionPlan?.source === OBSERVED_WORKFLOW_AUTO_LEGACY_SOURCE &&
      !observedWorkflowAutoLegacyProofMatches(provenance.graph.executionPlan, provenance)
    ) {
      blockers.push(
        'execution legacy resource observation does not match the original graph/source/contract/model/output proof.',
      );
    }
    if (
      [OBSERVED_WORKFLOW_AUTO_SOURCE, OBSERVED_WORKFLOW_AUTO_LORA_SOURCE].includes(
        provenance?.graph?.executionPlan?.source,
      ) &&
      (provenance.graph.executionPlan.resourceObservation?.decoderGeometryRoute !== undefined ||
        provenance.graph.canonicalGraph?.nodes?.some(
          (node) =>
            node.module === 'modules.ModularDiffusers' &&
            node.action === 'DecodeLatents' &&
            ['width', 'height'].some((field) => node.params?.[field]?.sourceId || node.params?.[field]?.sourceKey),
        )) &&
      !observedWorkflowAutoTextGeometryProofMatches(provenance.graph.executionPlan, provenance)
    ) {
      blockers.push(
        'execution text decoder geometry observation does not match the original connected graph/output proof.',
      );
    }
    if (
      provenance?.graph?.executionPlan?.source === OBSERVED_WORKFLOW_AUTO_CONTROL_SOURCE &&
      (provenance.execution?.resourceCandidateId !==
        observedWorkflowAutoControlResourceId(provenance.graph.executionPlan) ||
        !observedWorkflowAutoControlProofMatches(provenance.graph.executionPlan, provenance))
    ) {
      blockers.push(
        'execution control resource observation does not match the original graph/model/input/output proof.',
      );
    }
    if (
      provenance?.graph?.executionPlan?.source === OBSERVED_WORKFLOW_AUTO_MASKED_IMAGE_SOURCE &&
      (provenance.execution?.resourceCandidateId !==
        observedWorkflowAutoMaskedImageResourceId(provenance.graph.executionPlan) ||
        !observedWorkflowAutoMaskedImageProofMatches(provenance.graph.executionPlan, provenance))
    ) {
      blockers.push(
        'execution masked-image resource observation does not match the original graph/model/source/mask/output proof.',
      );
    }
    if (
      provenance?.graph?.executionPlan?.source === OBSERVED_WORKFLOW_AUTO_VIDEO_SOURCE &&
      (provenance.execution?.resourceCandidateId !==
        observedWorkflowAutoVideoResourceId(provenance.graph.executionPlan) ||
        !observedWorkflowAutoVideoProofMatches(provenance.graph.executionPlan, provenance))
    ) {
      blockers.push('execution video resource observation does not match the original graph/model/output proof.');
    }
    if (
      provenance?.graph?.executionPlan?.source === OBSERVED_NATIVE_AUTO_VIDEO_SOURCE &&
      (provenance.execution?.resourceCandidateId !==
        observedNativeAutoVideoResourceId(provenance.graph.executionPlan) ||
        !observedNativeAutoVideoProofMatches(provenance.graph.executionPlan, provenance, {
          submittedGraphIdentity: provenance.graph.executionPlan.observation?.graphSubmission
            ? canonicalGraphIdentity(
                capturedNativeGraphSubmission(provenance.graph.executionPlan.observation.graphSubmission).api,
              )
            : undefined,
        }))
    ) {
      blockers.push('Native video Auto observation differs from its graph, models, inputs or backend source.');
    }
    if (
      provenance?.graph?.executionPlan?.source === OBSERVED_RETAINED_DIRECT_IMAGE_SOURCE &&
      (provenance.execution?.resourceCandidateId !==
        observedRetainedDirectImageResourceId(provenance.graph.executionPlan) ||
        !observedRetainedDirectImageProofMatches(provenance.graph.executionPlan, provenance))
    ) {
      blockers.push(
        'execution retained direct-image observation does not match the original source/contract/graph/model/input/output bindings.',
      );
    }
    if (
      provenance?.graph?.executionPlan?.source === OBSERVED_RETAINED_MODULAR_IMAGE_SOURCE &&
      (provenance.execution?.resourceCandidateId !==
        observedRetainedModularImageResourceId(provenance.graph.executionPlan) ||
        !observedRetainedModularImageProofMatches(provenance.graph.executionPlan, provenance))
    ) {
      blockers.push(
        'execution retained modular-image observation does not match the original source/contract/graph/model/input/output bindings.',
      );
    }
    if (
      provenance?.graph?.executionPlan?.source === OBSERVED_RETAINED_EXPERT_TEXT_SOURCE &&
      (provenance.execution?.resourceCandidateId !==
        observedRetainedExpertTextResourceId(provenance.graph.executionPlan) ||
        !observedRetainedExpertTextProofMatches(provenance.graph.executionPlan, provenance))
    ) {
      blockers.push(
        'execution retained native text observation does not match the original source/contract/graph/model/output bindings.',
      );
    }
    if (
      provenance?.graph?.executionPlan?.source === OBSERVED_WORKFLOW_AUTO_IMAGE_SOURCE &&
      !observedWorkflowAutoImageProofMatches(provenance.graph.executionPlan, provenance)
    ) {
      blockers.push('execution image resource observation does not match the original graph/model/input/output proof.');
    }
    if (!Number.isFinite(provenance?.execution?.elapsedSeconds) || provenance.execution.elapsedSeconds < 0) {
      blockers.push('execution.elapsedSeconds is invalid.');
    }
    if (!Number.isInteger(provenance?.execution?.peakMemoryBytes) || provenance.execution.peakMemoryBytes <= 0) {
      blockers.push('execution.peakMemoryBytes is invalid.');
    }
  }
  if ((provenance?.output?.items?.length ?? 0) === 0) blockers.push('output.items is empty.');
  const expectedOutput = provenance?.template?.expectedOutput;
  const primaryOutput = provenance?.output?.items?.[0];
  if (expectedOutput && primaryOutput) {
    for (const field of ['width', 'height', 'frames']) {
      if (
        Number.isInteger(expectedOutput[field]) &&
        expectedOutput[field] > 0 &&
        primaryOutput[field] !== expectedOutput[field]
      ) {
        blockers.push(
          `output.items.0.${field} does not match the template contract: expected ${expectedOutput[field]}, got ${String(primaryOutput[field])}.`,
        );
      }
    }
    if (expectedOutput.requiresAudio === true && primaryOutput.hasAudio !== true) {
      blockers.push('output.items.0.hasAudio does not match the template contract: audio is required.');
    }
  }
  for (const [index, item] of (provenance?.output?.items ?? []).entries()) {
    if (!item.decodedSha256) blockers.push(`output.items.${index}.decodedSha256 is missing.`);
    if (item.mediaType === 'video' && item.hasAudio === true) {
      if (!item.decodedAudioSha256) blockers.push(`output.items.${index}.decodedAudioSha256 is missing.`);
      if (!item.audiovisualSha256) blockers.push(`output.items.${index}.audiovisualSha256 is missing.`);
    }
    if (item.mediaType === 'audio') {
      if (!Number.isInteger(item.sampleRate) || item.sampleRate <= 0) {
        blockers.push(`output.items.${index}.sampleRate is invalid.`);
      }
      if (!Number.isInteger(item.channels) || item.channels <= 0) {
        blockers.push(`output.items.${index}.channels is invalid.`);
      }
      if (!Number.isFinite(item.durationSeconds) || item.durationSeconds <= 0) {
        blockers.push(`output.items.${index}.durationSeconds is invalid.`);
      }
    } else if (item.mediaType !== 'json') {
      if (!Number.isInteger(item.width) || item.width <= 0) blockers.push(`output.items.${index}.width is invalid.`);
      if (!Number.isInteger(item.height) || item.height <= 0) blockers.push(`output.items.${index}.height is invalid.`);
      if (item.mediaType === 'video' && (!Number.isInteger(item.frames) || item.frames <= 0)) {
        blockers.push(`output.items.${index}.frames is invalid.`);
      }
    }
  }
  for (const [index, item] of (provenance?.inputs?.items ?? []).entries()) {
    if (!item.role) blockers.push(`inputs.items.${index}.role is missing.`);
    if (!item.contentHash) blockers.push(`inputs.items.${index}.contentHash is missing.`);
    if (!Number.isInteger(item.byteSize) || item.byteSize <= 0) {
      blockers.push(`inputs.items.${index}.byteSize is invalid.`);
    }
  }
  const hasRouteBinding = provenance?.routeBinding !== undefined && provenance?.routeBinding !== null;
  const hasRouteBindingHash = provenance?.routeBindingHash !== undefined && provenance?.routeBindingHash !== null;
  if (hasRouteBinding !== hasRouteBindingHash) {
    blockers.push('routeBinding and routeBindingHash must either both be present or both be absent.');
  } else if (hasRouteBinding) {
    try {
      const routeBinding = normalizeResourceRouteBinding(provenance.routeBinding);
      const expectedHash = resourceRouteBindingHash(routeBinding);
      if (provenance.routeBindingHash !== expectedHash) {
        blockers.push('routeBindingHash does not match the exact registered route binding.');
      }
    } catch (error) {
      blockers.push(error instanceof Error ? error.message : 'routeBinding is malformed.');
    }
  }
  return blockers;
}

const same = (actual, expected, label) => assert.equal(stableStringify(actual), stableStringify(expected), label);
const immutableRevision = (value) => typeof value === 'string' && /^[a-f0-9]{40,64}$/i.test(value);

const pixArtSigmaPag = {
  workflowId: 'PixArtSigmaPAGPipeline:text_to_image',
  modelType: 'PixArtSigmaPAGPipeline',
  modelSet: [
    { repoId: 'PixArt-alpha/PixArt-Sigma-XL-2-1024-MS', revision: 'e102b3591cc82e97071b8b4cb90d834d0c487207' },
  ],
  active:
    'prompt negative_prompt seed width height num_inference_steps guidance_scale pag_scale pag_adaptive_scale max_sequence_length output_type'.split(
      ' ',
    ),
  inactive:
    'cfg_normalize control_guidance_end control_guidance_start image_guidance_scale layers padding_mask_crop resolution strength use_en_prompt'.split(
      ' ',
    ),
};
const plainImageActive = 'prompt seed width height num_inference_steps guidance_scale output_type'.split(' ');
const plainImageInactive =
  'image_guidance_scale pag_adaptive_scale pag_scale cfg_normalize control_guidance_end control_guidance_start layers padding_mask_crop resolution strength use_en_prompt'.split(
    ' ',
  );
const plainImageLegacyNull = ['control_guidance_start', 'conditioning_scale', 'strength', 'control_guidance_end'];
const pagScalars = ['pag_scale', 'pag_adaptive_scale'];
const retainedDreamLiteMobileDefaults = {
  workflowId: 'DreamLiteMobilePipeline:text_to_image',
  modelType: 'DreamLiteMobilePipeline',
  modelRepo: 'carlofkl/DreamLite-mobile',
  modelRevision: '6695c3f4be230f0493fa5dbf78be3bc4d3bb2ab4',
  retainedDefaultPrompt: '',
  active: [...plainImageActive.filter((field) => field !== 'guidance_scale'), 'max_sequence_length'],
  inactive: [...plainImageInactive, 'guidance_scale', 'negative_prompt'],
  legacyNull: [...plainImageLegacyNull, 'guidance_scale', 'negative_prompt'],
  savedGenerateBlock: true,
  retainedObservationSource:
    'sha256:backend-source-v1:fd16f3acc76e08525b28215b603104d281e8ab26169b03076a112edbb7d100bb',
  dtype: 'bfloat16',
  offload: 'model_cpu',
  deviceMap: 'none',
  generation: {
    width: 1024,
    height: 1024,
    num_inference_steps: 4,
    max_sequence_length: 200,
    seed: 42,
  },
};
export const directImagePromptRoutes = [
  {
    format: 'modiff.private.dreamlite-base-prompt-variant.v1',
    workflowId: 'DreamLitePipeline:text_to_image',
    modelType: 'DreamLitePipeline',
    modelRepo: 'carlofkl/DreamLite-base',
    modelRevision: '751cb8dbb9072a8c8ffd8684e0f254b50f20531b',
    active: [...plainImageActive, 'negative_prompt', 'max_sequence_length', 'image_guidance_scale'],
    inactive: plainImageInactive.filter((field) => field !== 'image_guidance_scale'),
    typedOnly: ['image_guidance_scale'],
    legacyNull: plainImageLegacyNull,
    platform: /^Linux-/u,
    backend: 'rocm',
    dtype: 'bfloat16',
    offload: 'model_cpu',
    deviceMap: 'none',
    replayedRuntimeContract: '8cbe038eeeb6d4a4c079783b8d7e4915d9f78faad9495cb8e354504c66925cf5',
    generation: {
      width: 1024,
      height: 1024,
      num_inference_steps: 28,
      guidance_scale: 3.5,
      max_sequence_length: 200,
      image_guidance_scale: 1.5,
      seed: 42,
      negative_prompt: '',
    },
  },
  {
    format: 'modiff.private.joyimage-base-prompt-variant.v1',
    workflowId: 'JoyImageEditPipeline:text_to_image',
    modelType: 'JoyImageEditPipeline',
    modelRepo: 'jdopensource/JoyAI-Image-Edit-Diffusers',
    modelRevision: '4b41fb25d961f37668750178ccbb380da326201c',
    previousExpertFamily: 'ChromaImg2ImgPipeline',
    sourceFingerprint: 'sha256:backend-source-v1:b29a5b0d317aaa781ae2a5205b46b518eea5a3d68a214eb0968dba4ac0660af7',
    active: [...plainImageActive, 'negative_prompt', 'max_sequence_length'],
    inactive: plainImageInactive,
    legacyNull: plainImageLegacyNull,
    platform: /^Linux-/u,
    backend: 'rocm',
    dtype: 'bfloat16',
    offload: 'model_cpu',
    deviceMap: 'none',
    generation: {
      width: 1024,
      height: 1024,
      num_inference_steps: 40,
      guidance_scale: 4,
      max_sequence_length: 2048,
      seed: 42,
      negative_prompt: '',
    },
  },
  {
    format: 'modiff.private.longcat-image-florist-prompt-variant.v1',
    workflowId: 'LongCatImagePipeline:text_to_image',
    modelType: 'LongCatImagePipeline',
    modelRepo: 'meituan-longcat/LongCat-Image',
    modelRevision: 'd2ea50b79a930074c37b9b97ce45e3b2ea8cf4d8',
    previousExpertFamily: 'JoyImageEditPipeline',
    retainedObservationSource:
      'sha256:backend-source-v1:b29a5b0d317aaa781ae2a5205b46b518eea5a3d68a214eb0968dba4ac0660af7',
    active: [...plainImageActive, 'negative_prompt', 'max_sequence_length'],
    inactive: plainImageInactive,
    typedOnly: ['max_sequence_length'],
    legacyNull: [...plainImageLegacyNull, 'max_sequence_length'],
    platform: /^Linux-/u,
    backend: 'rocm',
    dtype: 'bfloat16',
    offload: 'model_cpu',
    deviceMap: 'none',
    generation: {
      width: 1024,
      height: 1024,
      num_inference_steps: 50,
      guidance_scale: 4,
      max_sequence_length: 512,
      seed: 42,
      negative_prompt: '',
    },
  },
  {
    format: 'modiff.private.pixart-sigma-text-to-image-prompt-variant.v1',
    workflowId: 'PixArtSigmaPipeline:text_to_image',
    modelType: 'PixArtSigmaPipeline',
    modelRepo: 'PixArt-alpha/PixArt-Sigma-XL-2-1024-MS',
    modelRevision: 'e102b3591cc82e97071b8b4cb90d834d0c487207',
    active: [...plainImageActive, 'negative_prompt', 'max_sequence_length'],
    inactive: plainImageInactive,
    legacyNull: plainImageLegacyNull,
    platform: /^Linux-/u,
    backend: 'rocm',
    dtype: 'float32',
    offload: 'model_cpu',
    deviceMap: 'none',
    replayedRuntimeContract: '8cbe038eeeb6d4a4c079783b8d7e4915d9f78faad9495cb8e354504c66925cf5',
    generation: {
      width: 1024,
      height: 1024,
      num_inference_steps: 20,
      guidance_scale: 4.5,
      max_sequence_length: 300,
      seed: 42,
      negative_prompt: '',
    },
  },
  {
    format: 'modiff.private.lumina2-prompt-variant.v1',
    workflowId: 'Lumina2Pipeline:text_to_image',
    modelType: 'Lumina2Pipeline',
    modelRepo: 'Alpha-VLLM/Lumina-Image-2.0',
    modelRevision: '53504abd8178b30685b6c4c7a4cd181ff78b73e9',
    retainedObservationSource:
      'sha256:backend-source-v1:057b165c6ef6225461649a47077562dffad098a2d37d639a13bf0e73088d79ab',
    active: [...plainImageActive, 'negative_prompt', 'max_sequence_length'],
    inactive: plainImageInactive,
    legacyNull: plainImageLegacyNull,
    platform: /^Linux-/u,
    backend: 'rocm',
    dtype: 'bfloat16',
    offload: 'model_cpu',
    deviceMap: 'none',
    generation: {
      width: 1024,
      height: 1024,
      num_inference_steps: 50,
      guidance_scale: 4,
      max_sequence_length: 256,
      seed: 42,
      negative_prompt: '',
    },
  },
  {
    format: 'modiff.private.hunyuan-dit-prompt-variant.v1',
    workflowId: 'HunyuanDiTPipeline:text_to_image',
    modelType: 'HunyuanDiTPipeline',
    modelRepo: 'Tencent-Hunyuan/HunyuanDiT-v1.2-Diffusers-Distilled',
    modelRevision: 'ba991d1546d8c50936c4c16398ed0a87b9b99fb1',
    retainedObservationSource:
      'sha256:backend-source-v1:371fd754663a95b1b06900df9a838042048466464b4bd5cfa7033c1b6eebe0e3',
    active: [...plainImageActive, 'negative_prompt'],
    inactive: [...plainImageInactive, 'max_sequence_length'],
    legacyNull: [...plainImageLegacyNull, 'max_sequence_length'],
    platform: /^Linux-/u,
    backend: 'rocm',
    dtype: 'float16',
    offload: 'model_cpu',
    deviceMap: 'none',
    generation: {
      width: 1024,
      height: 1024,
      num_inference_steps: 25,
      guidance_scale: 5,
      max_sequence_length: 256,
      seed: 42,
      negative_prompt: '',
    },
  },
  {
    format: 'modiff.private.hunyuan-dit-pag-prompt-variant.v1',
    workflowId: 'HunyuanDiTPAGPipeline:text_to_image',
    modelType: 'HunyuanDiTPAGPipeline',
    modelRepo: 'Tencent-Hunyuan/HunyuanDiT-v1.2-Diffusers-Distilled',
    modelRevision: 'ba991d1546d8c50936c4c16398ed0a87b9b99fb1',
    retainedObservationSource:
      'sha256:backend-source-v1:371fd754663a95b1b06900df9a838042048466464b4bd5cfa7033c1b6eebe0e3',
    active: [...plainImageActive, 'negative_prompt', ...pagScalars],
    inactive: [...plainImageInactive.filter((key) => !pagScalars.includes(key)), 'max_sequence_length'],
    legacyNull: [...plainImageLegacyNull, 'max_sequence_length'],
    typedOnly: pagScalars,
    platform: /^Linux-/u,
    backend: 'rocm',
    dtype: 'float16',
    offload: 'model_cpu',
    deviceMap: 'none',
    generation: {
      width: 1024,
      height: 1024,
      num_inference_steps: 25,
      guidance_scale: 5,
      max_sequence_length: 256,
      seed: 42,
      negative_prompt: '',
      pag_scale: 3,
      pag_adaptive_scale: 0,
    },
  },
  {
    format: 'modiff.private.omnigen-prompt-variant.v1',
    workflowId: 'OmniGenPipeline:text_to_image',
    modelType: 'OmniGenPipeline',
    modelRepo: 'Shitao/OmniGen-v1-diffusers',
    modelRevision: '016e2f61d12a98303f6bbdf122687694d7984268',
    retainedObservationSource:
      'sha256:backend-source-v1:371fd754663a95b1b06900df9a838042048466464b4bd5cfa7033c1b6eebe0e3',
    active: plainImageActive,
    inactive: [...plainImageInactive, 'negative_prompt', 'max_sequence_length'],
    legacyNull: [...plainImageLegacyNull, 'negative_prompt', 'max_sequence_length'],
    platform: /^Linux-/u,
    backend: 'rocm',
    dtype: 'bfloat16',
    offload: 'model_cpu',
    deviceMap: 'none',
    generation: {
      width: 1024,
      height: 1024,
      num_inference_steps: 50,
      guidance_scale: 2.5,
      max_sequence_length: 256,
      seed: 42,
      negative_prompt: '',
    },
  },
  {
    format: 'modiff.private.kandinsky3-cpu-prompt-variant.v1',
    workflowId: 'Kandinsky3Pipeline:text_to_image',
    modelType: 'Kandinsky3Pipeline',
    modelRepo: 'kandinsky-community/kandinsky-3',
    modelRevision: 'bf79e6c219da8a94abb50235fdc4567eb8fb4632',
    active: [...plainImageActive, 'negative_prompt'],
    inactive: [...plainImageInactive, 'max_sequence_length'],
    legacyNull: [...plainImageLegacyNull, 'max_sequence_length'],
    platform: /^Linux-/u,
    backend: 'rocm',
    executionDevice: 'cpu:0',
    dtype: 'float32',
    offload: 'none',
    deviceMap: 'none',
    generation: {
      width: 1024,
      height: 1024,
      num_inference_steps: 25,
      guidance_scale: 3,
      max_sequence_length: 128,
      seed: 42,
      negative_prompt: '',
    },
  },
  {
    format: 'modiff.private.lumina-prompt-variant.v1',
    workflowId: 'LuminaPipeline:text_to_image',
    modelType: 'LuminaPipeline',
    modelRepo: 'Alpha-VLLM/Lumina-Next-SFT-diffusers',
    modelRevision: '0ee5ec90043acf5cb41fe96274af36eb7fad8d95',
    active: [...plainImageActive, 'negative_prompt', 'max_sequence_length'],
    inactive: plainImageInactive,
    legacyNull: plainImageLegacyNull,
    platform: /^Windows-/u,
    backend: 'cuda',
    dtype: 'bfloat16',
    offload: 'model_cpu',
    deviceMap: 'none',
    generation: {
      width: 1024,
      height: 1024,
      num_inference_steps: 30,
      guidance_scale: 4,
      max_sequence_length: 256,
      seed: 42,
      negative_prompt: '',
    },
  },
  {
    format: 'modiff.private.sana-text-to-image-prompt-variant.v1',
    workflowId: 'SanaPipeline:text_to_image',
    modelType: 'SanaPipeline',
    modelRepo: 'Efficient-Large-Model/Sana_600M_1024px_diffusers',
    modelRevision: '28f3af7689de15f3883d5863059a2fca0aa9b829',
    active: [...plainImageActive, 'negative_prompt', 'max_sequence_length'],
    inactive: plainImageInactive,
    legacyNull: plainImageLegacyNull,
    platform: /^Linux-/u,
    backend: 'rocm',
    previousExpertFamily: 'AnimateDiffPipeline',
    dtype: 'float16',
    offload: 'model_cpu',
    deviceMap: 'none',
    generation: {
      width: 1024,
      height: 1024,
      num_inference_steps: 20,
      guidance_scale: 4.5,
      max_sequence_length: 300,
      seed: 42,
      negative_prompt: '',
    },
  },
  {
    format: 'modiff.private.sana-sprint-text-to-image-prompt-variant.v1',
    workflowId: 'SanaSprintPipeline:text_to_image',
    modelType: 'SanaSprintPipeline',
    modelRepo: 'Efficient-Large-Model/Sana_Sprint_0.6B_1024px_diffusers',
    modelRevision: 'aa76e7f4f4928f378716b6716a2130fba3caf5b1',
    active: [...plainImageActive, 'max_sequence_length'],
    inactive: [...plainImageInactive, 'negative_prompt'],
    legacyNull: [...plainImageLegacyNull, 'negative_prompt'],
    platform: /^Linux-/u,
    backend: 'rocm',
    dtype: 'bfloat16',
    offload: 'model_cpu',
    deviceMap: 'none',
    generation: {
      width: 1024,
      height: 1024,
      num_inference_steps: 2,
      guidance_scale: 4.5,
      max_sequence_length: 300,
      seed: 42,
      negative_prompt: '',
    },
  },
  {
    format: 'modiff.private.chroma-text-to-image-prompt-variant.v1',
    workflowId: 'ChromaPipeline:text_to_image',
    modelType: 'ChromaPipeline',
    modelRepo: 'lodestones/Chroma1-HD',
    modelRevision: '0e0c60ece1e82b17cb7f77342d765ba5024c40c0',
    previousExpertFamily: 'ChromaPipeline',
    active: [...plainImageActive, 'negative_prompt', 'max_sequence_length'],
    inactive: plainImageInactive,
    legacyNull: plainImageLegacyNull,
    platform: /^Linux-/u,
    backend: 'rocm',
    dtype: 'bfloat16',
    offload: 'model_cpu',
    deviceMap: 'none',
    generation: {
      width: 1024,
      height: 1024,
      num_inference_steps: 40,
      guidance_scale: 3,
      max_sequence_length: 512,
      seed: 42,
      negative_prompt: '',
    },
  },
  {
    format: 'modiff.private.sdxl-pag-prompt-variant.v1',
    workflowId: 'StableDiffusionXLPAGPipeline:text_to_image',
    modelType: 'StableDiffusionXLPAGPipeline',
    modelRepo: 'stabilityai/stable-diffusion-xl-base-1.0',
    modelRevision: '462165984030d82259a11f4367a4eed129e94a7b',
    active: [...plainImageActive, 'negative_prompt', ...pagScalars],
    inactive: [...plainImageInactive.filter((field) => !pagScalars.includes(field)), 'max_sequence_length'],
    legacyNull: [...plainImageLegacyNull, 'max_sequence_length'],
    typedOnly: pagScalars,
    platform: /^Linux-/u,
    backend: 'rocm',
    dtype: 'float16',
    offload: 'model_cpu',
    deviceMap: 'none',
    generation: {
      width: 1024,
      height: 1024,
      num_inference_steps: 50,
      guidance_scale: 5,
      max_sequence_length: 512,
      seed: 42,
      negative_prompt: '',
      pag_scale: 3,
      pag_adaptive_scale: 0,
    },
  },
  {
    format: 'modiff.private.sdxl-turbo-prompt-variant.v1',
    workflowId: 'StableDiffusionXLTurboPipeline:text_to_image',
    modelType: 'StableDiffusionXLTurboPipeline',
    modelRepo: 'stabilityai/sdxl-turbo',
    modelRevision: '71153311d3dbb46851df1931d3ca6e939de83304',
    active: [...plainImageActive, 'negative_prompt'],
    inactive: [...plainImageInactive, 'max_sequence_length'],
    legacyNull: [...plainImageLegacyNull, 'max_sequence_length'],
    platform: /^Linux-/u,
    backend: 'rocm',
    dtype: 'float16',
    offload: 'model_cpu',
    deviceMap: 'none',
    generation: {
      width: 512,
      height: 512,
      num_inference_steps: 1,
      guidance_scale: 0,
      max_sequence_length: 512,
      seed: 42,
      negative_prompt: '',
    },
  },
  {
    format: 'modiff.private.sana-pag-prompt-variant.v1',
    workflowId: 'SanaPAGPipeline:text_to_image',
    modelType: 'SanaPAGPipeline',
    modelRepo: 'Efficient-Large-Model/Sana_600M_1024px_diffusers',
    modelRevision: '28f3af7689de15f3883d5863059a2fca0aa9b829',
    active: [...plainImageActive, 'negative_prompt', 'max_sequence_length', ...pagScalars],
    inactive: plainImageInactive.filter((field) => !pagScalars.includes(field)),
    legacyNull: plainImageLegacyNull,
    typedOnly: pagScalars,
    platform: /^Linux-/u,
    backend: 'rocm',
    dtype: 'float16',
    offload: 'model_cpu',
    deviceMap: 'none',
    generation: {
      width: 1024,
      height: 1024,
      num_inference_steps: 20,
      guidance_scale: 4.5,
      max_sequence_length: 300,
      seed: 42,
      negative_prompt: '',
      pag_scale: 3,
      pag_adaptive_scale: 0,
    },
  },
  {
    format: 'modiff.private.auraflow-prompt-variant.v1',
    workflowId: 'AuraFlowPipeline:text_to_image',
    modelType: 'AuraFlowPipeline',
    modelRepo: 'fal/AuraFlow-v0.3',
    modelRevision: '2cd8588f04c886002be4571697d84654a50e3af3',
    active: [...plainImageActive, 'negative_prompt', 'max_sequence_length'],
    inactive: plainImageInactive,
    legacyNull: plainImageLegacyNull,
    platform: /^Linux-/u,
    backend: 'rocm',
    dtype: 'float16',
    offload: 'model_cpu',
    deviceMap: 'none',
    generation: {
      width: 1536,
      height: 768,
      num_inference_steps: 50,
      guidance_scale: 3.5,
      max_sequence_length: 256,
      seed: 42,
      negative_prompt: '',
    },
  },
  {
    format: 'modiff.private.lcm-text-to-image-prompt-variant.v1',
    workflowId: 'LatentConsistencyModelPipeline:text_to_image',
    modelType: 'LatentConsistencyModelPipeline',
    modelRepo: 'SimianLuo/LCM_Dreamshaper_v7',
    modelRevision: 'a85df6a8bd976cdd08b4fd8f3b73f229c9e54df5',
    active: plainImageActive,
    inactive: [...plainImageInactive, 'negative_prompt', 'max_sequence_length'],
    legacyNull: [...plainImageLegacyNull, 'negative_prompt', 'max_sequence_length'],
    platform: /^Windows-/u,
    backend: 'cuda',
    dtype: 'float32',
    offload: 'none',
    deviceMap: 'cuda',
    generation: {
      width: 512,
      height: 512,
      num_inference_steps: 4,
      guidance_scale: 8.5,
      max_sequence_length: 512,
      seed: 42,
      negative_prompt: '',
    },
  },
  {
    format: 'modiff.private.ernie-image-prompt-variant.v1',
    workflowId: 'ErnieImagePipeline:text_to_image',
    modelType: 'ErnieImagePipeline',
    modelRepo: 'baidu/ERNIE-Image-Turbo',
    modelRevision: 'bc68c81e2a1730a394d5fc9fae70713dee940140',
    active: [...plainImageActive, 'negative_prompt'],
    inactive: [...plainImageInactive, 'max_sequence_length'],
    legacyNull: [...plainImageLegacyNull, 'max_sequence_length'],
    platform: /^Linux-/u,
    backend: 'rocm',
    dtype: 'bfloat16',
    offload: 'model_cpu',
    deviceMap: 'none',
    generation: {
      width: 1024,
      height: 1024,
      num_inference_steps: 8,
      guidance_scale: 1,
      max_sequence_length: 2048,
      seed: 42,
      negative_prompt: '',
    },
  },
  {
    format: 'modiff.private.ovis-image-prompt-variant.v1',
    workflowId: 'OvisImagePipeline:text_to_image',
    modelType: 'OvisImagePipeline',
    modelRepo: 'ATH-MaaS/Ovis-Image-7B',
    modelRevision: '41be1c5821a92c970d63d7eb595a2fd3fe32b22e',
    active: [...plainImageActive, 'negative_prompt', 'max_sequence_length'],
    inactive: plainImageInactive,
    legacyNull: plainImageLegacyNull,
    platform: /^Linux-/u,
    backend: 'rocm',
    dtype: 'bfloat16',
    offload: 'model_cpu',
    deviceMap: 'none',
    generation: {
      width: 1024,
      height: 1024,
      num_inference_steps: 50,
      guidance_scale: 5,
      max_sequence_length: 256,
      seed: 42,
      negative_prompt: '',
    },
  },
  {
    format: 'modiff.private.cogview3-prompt-variant.v1',
    lateNativeSnapshot: true,
    workflowId: 'CogView3PlusPipeline:text_to_image',
    modelType: 'CogView3PlusPipeline',
    modelRepo: 'zai-org/CogView3-Plus-3B',
    modelRevision: '5d70e40732ac0efac98524c51a7fa9c82707f1e5',
    active: [...plainImageActive, 'negative_prompt', 'max_sequence_length'],
    inactive: plainImageInactive,
    legacyNull: plainImageLegacyNull,
    platform: /^Linux-/u,
    backend: 'rocm',
    dtype: 'bfloat16',
    offload: 'model_cpu',
    deviceMap: 'none',
    generation: {
      width: 1024,
      height: 1024,
      num_inference_steps: 50,
      guidance_scale: 7,
      max_sequence_length: 224,
      seed: 42,
      negative_prompt: '',
    },
  },
  {
    format: 'modiff.private.cogview4-prompt-variant.v1',
    workflowId: 'CogView4Pipeline:text_to_image',
    modelType: 'CogView4Pipeline',
    modelRepo: 'zai-org/CogView4-6B',
    modelRevision: '63a52b7f6dace7033380cd6da14d0915eab3e6b5',
    active: [...plainImageActive, 'negative_prompt', 'max_sequence_length'],
    inactive: plainImageInactive,
    legacyNull: plainImageLegacyNull,
    platform: /^Linux-/u,
    backend: 'rocm',
    dtype: 'bfloat16',
    offload: 'model_cpu',
    deviceMap: 'none',
    generation: {
      width: 1024,
      height: 1024,
      num_inference_steps: 50,
      guidance_scale: 3.5,
      max_sequence_length: 1024,
      seed: 42,
      negative_prompt: '',
    },
  },
  {
    format: 'modiff.private.nucleus-image-prompt-variant.v1',
    workflowId: 'NucleusMoEImagePipeline:text_to_image',
    modelType: 'NucleusMoEImagePipeline',
    modelRepo: 'NucleusAI/Nucleus-Image',
    modelRevision: '5e963db4fd0a65c7e4faf53ca2d4eca567c4dcfa',
    active: [...plainImageActive, 'negative_prompt', 'max_sequence_length'],
    inactive: plainImageInactive,
    legacyNull: plainImageLegacyNull,
    platform: /^Linux-/u,
    backend: 'rocm',
    dtype: 'bfloat16',
    offload: 'model_cpu',
    deviceMap: 'none',
    generation: {
      width: 1024,
      height: 1024,
      num_inference_steps: 50,
      guidance_scale: 4,
      max_sequence_length: 1024,
      seed: 42,
      negative_prompt: '',
    },
  },
  {
    format: 'modiff.private.glm-image-prompt-variant.v1',
    workflowId: 'GlmImagePipeline:text_to_image',
    modelType: 'GlmImagePipeline',
    modelRepo: 'zai-org/GLM-Image',
    modelRevision: '2c433cc0cbc293bde2ac8ca9624f279b5d23fcf4',
    active: [...plainImageActive, 'max_sequence_length'],
    inactive: [...plainImageInactive, 'negative_prompt'],
    legacyNull: [...plainImageLegacyNull, 'negative_prompt'],
    platform: /^Linux-/u,
    backend: 'rocm',
    dtype: 'bfloat16',
    offload: 'model_cpu',
    deviceMap: 'none',
    generation: {
      width: 1024,
      height: 1024,
      num_inference_steps: 50,
      guidance_scale: 1.5,
      max_sequence_length: 2048,
      seed: 42,
    },
  },
  {
    format: 'modiff.private.prx-prompt-variant.v1',
    workflowId: 'PRXPipeline:text_to_image',
    modelType: 'PRXPipeline',
    modelRepo: 'Photoroom/prx-512-t2i-sft',
    modelRevision: '2996423bc26e8eaca48774fac1797484214dfea0',
    active: [...plainImageActive, 'negative_prompt', 'max_sequence_length'],
    inactive: plainImageInactive,
    legacyNull: plainImageLegacyNull,
    platform: /^Linux-/u,
    backend: 'rocm',
    dtype: 'bfloat16',
    offload: 'model_cpu',
    deviceMap: 'none',
    generation: {
      width: 512,
      height: 512,
      num_inference_steps: 28,
      guidance_scale: 5,
      max_sequence_length: 256,
      seed: 42,
      negative_prompt: '',
    },
  },
  {
    format: 'modiff.private.sd15-prompt-variant.v1',
    savedGenerateBlock: true,
    workflowId: 'StableDiffusionPipeline:text_to_image',
    modelType: 'StableDiffusionPipeline',
    modelRepo: 'stable-diffusion-v1-5/stable-diffusion-v1-5',
    modelRevision: '451f4fe16113bff5a5d2269ed5ad43b0592e9a14',
    active: [...plainImageActive, 'negative_prompt'],
    inactive: [...plainImageInactive, 'max_sequence_length'],
    legacyNull: [...plainImageLegacyNull, 'max_sequence_length'],
    platform: /^Windows-/u,
    backend: 'cuda',
    dtype: 'float32',
    offload: 'none',
    deviceMap: 'cuda',
    generation: {
      width: 512,
      height: 512,
      num_inference_steps: 30,
      guidance_scale: 7.5,
      seed: 8319,
      negative_prompt: '',
    },
  },
  {
    format: 'modiff.private.sdxl-base-prompt-variant.v1',
    workflowId: 'StableDiffusionXLPipeline:text_to_image',
    modelType: 'StableDiffusionXLPipeline',
    modelRepo: 'stabilityai/stable-diffusion-xl-base-1.0',
    modelRevision: '462165984030d82259a11f4367a4eed129e94a7b',
    active: [...plainImageActive, 'negative_prompt'],
    inactive: [...plainImageInactive, 'max_sequence_length'],
    legacyNull: [...plainImageLegacyNull, 'max_sequence_length'],
    platform: /^Linux-/u,
    backend: 'rocm',
    dtype: 'bfloat16',
    offload: 'model_cpu',
    deviceMap: 'none',
    generation: {
      width: 1024,
      height: 1024,
      num_inference_steps: 30,
      guidance_scale: 5,
      max_sequence_length: 512,
      seed: 42,
      negative_prompt: '',
    },
  },
  {
    format: 'modiff.private.sd15-pag-prompt-variant.v1',
    workflowId: 'StableDiffusionPAGPipeline:text_to_image',
    modelType: 'StableDiffusionPAGPipeline',
    modelRepo: 'stable-diffusion-v1-5/stable-diffusion-v1-5',
    modelRevision: '451f4fe16113bff5a5d2269ed5ad43b0592e9a14',
    active: [...plainImageActive, 'negative_prompt', ...pagScalars],
    inactive: [...plainImageInactive.filter((key) => !pagScalars.includes(key)), 'max_sequence_length'],
    legacyNull: [...plainImageLegacyNull, 'max_sequence_length'],
    // These effective settings are present only in typed field accounting.
    typedOnly: pagScalars,
    platform: /^Windows-/u,
    backend: 'cuda',
    dtype: 'float32',
    offload: 'none',
    deviceMap: 'cuda',
    generation: {
      width: 512,
      height: 512,
      num_inference_steps: 30,
      guidance_scale: 7.5,
      seed: 42,
      negative_prompt: '',
      pag_scale: 3,
      pag_adaptive_scale: 0,
    },
  },
];
const retainedUnconditionalRecipes = {
  DDPMPipeline: {
    repoId: 'google/ddpm-cifar10-32',
    revision: '267b167dc01f0e4e61923ea244e8b988f84deb80',
    size: 32,
    steps: 1000,
    platform: /^Windows-/u,
    backend: 'cuda',
  },
  ConsistencyModelPipeline: {
    repoId: 'openai/diffusers-cd_imagenet64_l2',
    revision: '5f462e4403fc37b72ec6004e806c71805db22387',
    size: 64,
    steps: 1,
    platform: /^Linux-/u,
    backend: 'rocm',
  },
};
// The older receipt includes unset conditioning kwargs, and omits PAG knobs.
const pixArtLegacyNullFields = ['control_guidance_start', 'conditioning_scale', 'strength', 'control_guidance_end'];
const pixArtLegacyFields = [
  ...pixArtSigmaPag.active.filter((key) => !['pag_scale', 'pag_adaptive_scale'].includes(key)),
  'executed_task',
  ...pixArtLegacyNullFields,
];

const accountingFields = {
  LoadPipeline: `model_id pipeline_class mode revision conditioning_kind conditioning_model_id conditioning_revision
    dtype device quantization_mode quantized_components device_map auto_offload offload_mode enable_vae_slicing
    enable_vae_tiling low_cpu_mem_usage`.split(/\s+/u),
  PipelineQuantizationConfigV2: 'backend components dtype excluded_modules component_overrides'.split(' '),
  DiffusersExecutionRecipe: `device_map max_memory device_map_overrides offload_mode device attention_backend
    attention_components vae_slicing vae_tiling layerwise_casting layerwise_casting_components layerwise_storage_dtype
    layerwise_compute_dtype channels_last channels_last_components regional_compile compile_components compile_backend
    compile_mode compile_fullgraph compile_dynamic denoiser_cache cache_threshold cache_options`.split(/\s+/u),
  UnconditionalGenerate: 'image_contract batch_size seed num_inference_steps eta class_label output_type'.split(' '),
  Generate: ['image_contract', ...pixArtSigmaPag.active, ...pixArtSigmaPag.inactive],
  Preview: ['device', 'export'],
};
const accountingModules = {
  LoadPipeline: 'modules.DiffusersImage',
  UnconditionalGenerate: 'modules.DiffusersImage',
  Generate: 'modules.DiffusersImage',
  PipelineQuantizationConfigV2: 'modules.DiffusersRuntime',
  DiffusersExecutionRecipe: 'modules.DiffusersRuntime',
  Preview: 'modules.Image',
};
const accountingScalar = (value) =>
  value === null ||
  typeof value === 'boolean' ||
  (typeof value === 'string' && value.length <= 16_384) ||
  (typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER);
const accountingValue = (value) =>
  accountingScalar(value) || (Array.isArray(value) && value.length <= 16 && value.every(accountingScalar));
function accountingKeys(value, keys, label) {
  assert.ok(value && typeof value === 'object' && !Array.isArray(value), label);
  same(Object.keys(value).sort(), [...keys].sort(), label);
}
// The backend hashes sorted ASCII JSON, separately from existing v1 hashes.
function accountingDigest(kind, value) {
  const ordered = (item) =>
    Array.isArray(item)
      ? item.map(ordered)
      : item && typeof item === 'object'
        ? Object.fromEntries(
            Object.keys(item)
              .sort()
              .map((key) => [key, ordered(item[key])]),
          )
        : item;
  const ascii = JSON.stringify(ordered(value)).replace(
    /[\u007f-\uffff]/g,
    (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
  return createHash('sha256').update(`${kind}\n${ascii}`, 'ascii').digest('hex');
}

/** Independent accounting join; not a provenance factory or release grant.
 * Scope is the reviewed whole-pipeline canonical image creators.
 * The optional shared-factory hook binds this join to the original task/output.
 * Native acceptance remains separate; the default factory path stays unchanged.
 */
export function canonicalAccountingExecutionPlan({ expectedApiGraph, apiGraph, consumed, target, runtimeEvidence }) {
  const retainedDefaults =
    target.workflowId === retainedDreamLiteMobileDefaults.workflowId ? retainedDreamLiteMobileDefaults : undefined;
  return imageAccountingExecutionPlan(
    { expectedApiGraph, apiGraph, consumed, target, runtimeEvidence },
    retainedDefaults,
  );
}

export function directImagePromptAccountingExecutionPlan(args) {
  const profile = directImagePromptRoutes.find(({ workflowId }) => workflowId === args.target.workflowId);
  assert.ok(profile, 'Direct image prompt accounting route is outside the reviewed scope.');
  return imageAccountingExecutionPlan(args, profile);
}

function imageAccountingExecutionPlan(
  { expectedApiGraph, apiGraph, consumed, target, runtimeEvidence },
  promptVariant,
) {
  assertCanonicalAccountingGraphEnvelope(expectedApiGraph);
  assertCanonicalAccountingGraphEnvelope(apiGraph);
  same(
    canonicalGraphIdentity(apiGraph),
    canonicalGraphIdentity(expectedApiGraph),
    'Accounting graph is not the canonical export.',
  );
  const isPixArt = target.modelType === pixArtSigmaPag.modelType;
  const conditional = promptVariant ?? (isPixArt ? pixArtSigmaPag : null);
  const legacyNullFields = promptVariant?.legacyNull ?? (isPixArt ? pixArtLegacyNullFields : []);
  const retainedUnconditional = Object.hasOwn(retainedUnconditionalRecipes, target.modelType)
    ? retainedUnconditionalRecipes[target.modelType]
    : null;
  assert.ok(
    conditional || retainedUnconditional || target.modelType === 'DDIMPipeline',
    'Canonical accounting model is outside the reviewed scope.',
  );
  assert.equal(target.task, conditional ? 'text_to_image' : 'unconditional_image');
  if (conditional) {
    assert.equal(target.modelType, conditional.modelType);
    assert.equal(target.workflowId, conditional.workflowId);
    const modelSet = promptVariant
      ? [{ repoId: promptVariant.modelRepo, revision: promptVariant.modelRevision }]
      : conditional.modelSet;
    same(target.modelSet, modelSet, 'Conditional image model is outside the reviewed accounting scope.');
  }
  if (retainedUnconditional) {
    const { repoId, revision } = retainedUnconditional;
    assert.equal(target.workflowId, `${target.modelType}:unconditional_image`);
    same(target.modelSet, [{ repoId, revision }], 'Retained unconditional model is outside the reviewed scope.');
  }
  const generateAction = conditional ? 'Generate' : 'UnconditionalGenerate';
  const retainedGenerator = Boolean(
    promptVariant?.retainedObservationSource &&
    consumed?.nodes?.find((row) => row.action === 'Generate')?.fieldAccounting === undefined,
  );
  if (retainedGenerator) {
    assert.equal(
      promptVariant.retainedDefaultPrompt === undefined
        ? runtimeEvidence?.sourceFingerprint
        : runtimeEvidence?.run?.task?.runtimeFingerprint?.backendSource?.fingerprint,
      promptVariant.retainedObservationSource,
      'Retained image source differs from the reviewed adapter.',
    );
    same(consumed.ambiguousFields, ['device'], 'Unexpected ambiguity in retained image consumption.');
    same(consumed.unavailableFields, [], 'Required retained image controls are unavailable.');
  }
  const generationFields = conditional
    ? ['image_contract', ...conditional.active, ...conditional.inactive]
    : accountingFields[generateAction];
  assert.equal(consumed?.schemaVersion, 1);
  assert.equal(consumed.source, 'backend-execution');
  assert.equal(consumed.truncated, false);
  same(consumed.uncapturedNodeIds, [], 'Accounting ancestry is incomplete.');
  same(consumed.fieldAccountingStatus, { schemaVersion: 1, truncated: false }, 'Accounting extension is incomplete.');
  assert.ok(Array.isArray(consumed.nodes) && consumed.nodes.length === 5, 'Exact five-node accounting is required.');
  assert.equal(new Set(consumed.nodes.map((row) => row.nodeId)).size, 5, 'Accounting owner identities are ambiguous.');
  same(
    consumed.nodes.map((row) => row.nodeId).sort(),
    Object.keys(apiGraph.nodes).sort(),
    'Accounting graph scope differs.',
  );
  assert.ok(Array.isArray(apiGraph.paths) && apiGraph.paths.length === 1, 'One executed canonical path is required.');
  same([...apiGraph.paths[0]].sort(), Object.keys(apiGraph.nodes).sort(), 'Accounting contains an unexecuted owner.');
  const byAction = new Map();
  for (const row of consumed.nodes) {
    const node = apiGraph.nodes[row.nodeId];
    assert.ok(Object.hasOwn(accountingFields, row.action), 'Unknown accounting action.');
    if (['Generate', 'UnconditionalGenerate'].includes(row.action))
      assert.equal(row.action, generateAction, 'Generation action is outside the reviewed accounting scope.');
    assert.equal(row.module, accountingModules[row.action], 'Unknown accounting module.');
    assert.equal(node.module, row.module);
    assert.equal(node.action, row.action);
    assert.ok(!byAction.has(row.action), 'Accounting owner is not unique.');
    byAction.set(row.action, { row, node });
    same(row.omittedFields, {}, 'Legacy consumed fields were omitted.');
    if (retainedGenerator && row.action === generateAction) {
      accountingKeys(
        row.fields,
        [
          ...conditional.active.filter((key) => !conditional.typedOnly?.includes(key)),
          'executed_task',
          ...legacyNullFields,
        ],
        'Retained adapter controls are incomplete or unexpected.',
      );
      for (const [key, item] of Object.entries(row.fields)) {
        accountingKeys(item, ['value', 'source'], 'Retained control origin is incomplete.');
        assert.equal(item.source, 'literal');
        const expected =
          key === 'executed_task' ? target.task : legacyNullFields.includes(key) ? null : node.params[key]?.value;
        assert.notEqual(expected, undefined, 'Retained control is absent from the graph.');
        same(item.value, expected, `Retained adapter control differs: ${key}`);
      }
      continue;
    }
    const section = row.fieldAccounting;
    accountingKeys(
      section,
      [
        'schemaVersion',
        'fields',
        'inputProjections',
        'outputProjections',
        'unaccountedFields',
        'omittedFields',
        'complete',
      ],
      'Unknown or missing accounting section keys.',
    );
    assert.equal(section.schemaVersion, 1);
    assert.equal(section.complete, true, 'Incomplete field accounting.');
    same(section.omittedFields, {}, 'Accounting fields were omitted.');
    same(section.unaccountedFields, [], 'Unaccounted graph fields remain.');
    assert.ok(JSON.stringify(section).length <= 65_536, 'Accounting section exceeds its bound.');
    const expectedFields = [
      ...(row.action === generateAction ? generationFields : accountingFields[row.action]),
      ...(row.action === 'LoadPipeline' && Object.hasOwn(node.params, 'execution_profile_id')
        ? ['execution_profile_id']
        : []),
    ];
    accountingKeys(section.fields, expectedFields, 'Accounting literal field set differs.');
    for (const [key, field] of Object.entries(section.fields)) {
      const parameter = node.params[key];
      assert.ok(
        parameter && Object.hasOwn(parameter, 'value') && !parameter.sourceId && !parameter.sourceKey,
        `Accounting literal origin differs: ${row.nodeId}.${key}`,
      );
      assert.equal(field.source, 'literal', 'Connected or overridden scalar accounting is unsupported.');
      if (field.disposition === 'metadata') {
        accountingKeys(field, ['disposition', 'source', 'reason', 'sha256'], 'Unexpected metadata fields.');
        assert.equal(key, 'image_contract');
        assert.equal(field.reason, 'presentation-contract');
        assert.equal(
          field.sha256,
          accountingDigest('image-contract-v1', parameter.value),
          'Metadata contract hash differs.',
        );
      } else {
        accountingKeys(
          field,
          ['disposition', 'inputValue', 'value', 'source', ...(field.disposition === 'consumed' ? [] : ['reason'])],
          'Unexpected accounted scalar fields.',
        );
        assert.ok(
          ['consumed', 'inactive', 'superseded'].includes(field.disposition),
          'Unknown accounting disposition.',
        );
        assert.ok(accountingValue(field.inputValue) && accountingValue(field.value), 'Unbounded accounting scalar.');
        const requested = parameter.value?.source === 'hub' ? parameter.value.value : parameter.value;
        same(field.inputValue, requested, `Requested literal differs: ${row.nodeId}.${key}`);
      }
    }
    for (const [key, parameter] of Object.entries(node.params)) {
      if (Object.hasOwn(parameter, 'value') && !parameter.sourceId)
        assert.ok(Object.hasOwn(section.fields, key), `Unaccounted literal: ${row.nodeId}.${key}`);
    }
    for (const [key, field] of Object.entries(row.fields)) {
      assert.equal(field.source, 'literal', 'Legacy scalar origin differs.');
      accountingKeys(field, ['value', 'source'], 'Legacy scalar has contradictory origin fields.');
      if (key === 'executed_task') {
        assert.equal(row.action, generateAction);
        assert.equal(field.value, target.task);
        continue;
      }
      if (row.action === 'Generate' && legacyNullFields.includes(key)) {
        assert.equal(field.value, null, `Inactive legacy control was passed to the pipeline: ${key}`);
        continue;
      }
      const accounted = section.fields[key];
      assert.ok(accounted && accounted.disposition !== 'metadata', `Legacy scalar lacks accounting: ${key}`);
      let expected = row.action === 'LoadPipeline' ? accounted.inputValue : accounted.value;
      if (key === 'seed' && Number.isSafeInteger(expected) && typeof field.value === 'string')
        expected = String(expected);
      same(field.value, expected, `Legacy/new accounting contradicts: ${row.nodeId}.${key}`);
    }
  }
  const owner = byAction.get('LoadPipeline');
  const recipe = byAction.get('DiffusersExecutionRecipe');
  const quant = byAction.get('PipelineQuantizationConfigV2');
  const generate = byAction.get(generateAction);
  const preview = byAction.get('Preview');
  assert.ok(owner && recipe && quant && generate && preview, 'Canonical accounting roles are incomplete.');
  assert.equal(consumed.nodeId, preview.row.nodeId, 'Accounting output owner differs.');
  const fields = (entry) => entry.row.fieldAccounting.fields;
  const value = (entry, key) => {
    if (retainedGenerator && entry === generate)
      return conditional.active.includes(key) && !conditional.typedOnly?.includes(key)
        ? entry.row.fields[key].value
        : entry.node.params[key]?.value;
    return fields(entry)[key].value;
  };
  const check = (entry, key, disposition, effective, reason) => {
    const field = fields(entry)[key];
    assert.equal(field.disposition, disposition, `Wrong disposition: ${entry.row.nodeId}.${key}`);
    assert.equal(field.reason, reason, `Wrong disposition reason: ${entry.row.nodeId}.${key}`);
    same(field.value, effective, `Effective control differs: ${entry.row.nodeId}.${key}`);
  };
  const wires = new Map([
    [owner.row.nodeId, { execution_recipe: [recipe, 'execution_recipe'] }],
    [recipe.row.nodeId, { quantization_config: [quant, 'quantization_config'] }],
    [generate.row.nodeId, { pipeline: [owner, 'pipeline'] }],
    [preview.row.nodeId, { image: [generate, 'images'] }],
    [quant.row.nodeId, {}],
  ]);
  for (const entry of byAction.values()) {
    const expected = wires.get(entry.row.nodeId);
    // The normal exporter also retains Preview's UI output selector. It has
    // no source node and is never an execution input or producer connection.
    for (const [key, parameter] of Object.entries(entry.node.params)) {
      if (!parameter.sourceId && parameter.sourceKey) {
        assert.equal(entry, preview, 'A dangling input port is not accounted.');
        assert.equal(key, 'preview');
        same(parameter, { display: 'ui_image', sourceKey: 'output' }, 'Unknown output selector.');
      }
    }
    const connected = Object.entries(entry.node.params).filter(([, parameter]) => parameter.sourceId);
    same(connected.map(([key]) => key).sort(), Object.keys(expected).sort(), 'Unexpected connected runtime input.');
    for (const [key, [producer, port]] of Object.entries(expected)) {
      const parameter = entry.node.params[key];
      assert.equal(parameter.sourceId, producer.row.nodeId, 'Connected producer differs.');
      assert.equal(parameter.sourceKey, port, 'Connected producer port differs.');
      assert.ok(!Object.hasOwn(parameter, 'value'), 'Connected input also declares a literal.');
      assert.ok(
        apiGraph.paths[0].indexOf(producer.row.nodeId) < apiGraph.paths[0].indexOf(entry.row.nodeId),
        'Producer was not executed before its consumer.',
      );
    }
  }
  const disabled = { backend: 'none', disabled: true };
  const recipeValues = { schema_version: 1, quantization: 'none', device_map_strategy: value(recipe, 'device_map') };
  const componentFields = new Set([
    'attention_components',
    'layerwise_casting_components',
    'channels_last_components',
    'compile_components',
  ]);
  for (const key of accountingFields.DiffusersExecutionRecipe.filter((key) => key !== 'device_map_overrides')) {
    const item = value(recipe, key);
    if (componentFields.has(key)) {
      assert.ok(typeof item === 'string' || (Array.isArray(item) && item.every((part) => typeof part === 'string')));
      recipeValues[key] = [
        ...new Set(
          (Array.isArray(item) ? item : item.replaceAll('\n', ',').split(','))
            .map((part) => part.trim())
            .filter(Boolean),
        ),
      ];
    } else recipeValues[key] = item;
  }
  for (const key of ['max_memory', 'cache_options', 'device_map_overrides'])
    assert.equal(value(recipe, key), '{}', 'Mapping or cache configuration is outside the bounded accounting scope.');
  assert.equal(value(recipe, 'device_map'), 'none', 'Split/manual placement is outside the bounded accounting scope.');
  assert.equal(
    value(recipe, 'offload_mode'),
    promptVariant?.offload ?? (isPixArt ? 'model_cpu' : 'none'),
    'Offload is outside the reviewed accounting scope.',
  );
  const projection = (item, kind, values, producer) => {
    accountingKeys(
      item,
      ['kind', 'values', 'sha256', ...(producer ? ['source', 'sourceNodeId', 'sourcePortId'] : [])],
      'Projection shape differs.',
    );
    assert.equal(item.kind, kind);
    same(item.values, values, 'Projection differs from actual producer controls.');
    assert.equal(item.sha256, accountingDigest(kind, values), 'Projection hash differs.');
    if (producer) {
      assert.equal(item.source, 'connected');
      assert.equal(item.sourceNodeId, producer[0].row.nodeId);
      assert.equal(item.sourcePortId, producer[1]);
    }
  };
  for (const entry of byAction.values()) {
    if (retainedGenerator && entry === generate) continue;
    const section = entry.row.fieldAccounting;
    const inputPort = entry === owner ? 'execution_recipe' : entry === recipe ? 'quantization_config' : null;
    const outputPort = entry === recipe ? 'execution_recipe' : entry === quant ? 'quantization_config' : null;
    accountingKeys(section.inputProjections, inputPort ? [inputPort] : [], 'Unexpected input projections.');
    accountingKeys(section.outputProjections, outputPort ? [outputPort] : [], 'Unexpected output projections.');
    if (inputPort)
      projection(
        section.inputProjections[inputPort],
        entry === owner ? 'execution-recipe-v1' : 'disabled-quantization-v1',
        entry === owner ? recipeValues : disabled,
        entry === owner ? [recipe, inputPort] : [quant, inputPort],
      );
    if (outputPort)
      projection(
        section.outputProjections[outputPort],
        entry === recipe ? 'execution-recipe-v1' : 'disabled-quantization-v1',
        entry === recipe ? recipeValues : disabled,
      );
  }
  assert.equal(value(quant, 'backend'), 'none', 'Enabled quantization is unsupported.');
  for (const key of accountingFields.PipelineQuantizationConfigV2)
    check(
      quant,
      key,
      ['dtype', 'excluded_modules'].includes(key) ? 'inactive' : 'consumed',
      fields(quant)[key].inputValue,
      ['dtype', 'excluded_modules'].includes(key) ? 'feature-disabled' : undefined,
    );
  const inactiveRecipe = new Set(['device_map_overrides']);
  for (const [enabled, keys] of [
    [
      value(recipe, 'layerwise_casting'),
      ['layerwise_casting_components', 'layerwise_storage_dtype', 'layerwise_compute_dtype'],
    ],
    [value(recipe, 'channels_last'), ['channels_last_components']],
    [
      value(recipe, 'regional_compile'),
      ['compile_components', 'compile_backend', 'compile_mode', 'compile_fullgraph', 'compile_dynamic'],
    ],
    [value(recipe, 'denoiser_cache') !== 'none', ['cache_threshold', 'cache_options']],
  ])
    if (!enabled) for (const key of keys) inactiveRecipe.add(key);
  for (const key of accountingFields.DiffusersExecutionRecipe)
    check(
      recipe,
      key,
      inactiveRecipe.has(key) ? 'inactive' : 'consumed',
      fields(recipe)[key].inputValue,
      inactiveRecipe.has(key) ? 'feature-disabled' : undefined,
    );
  const superseded = {
    device: 'device',
    offload_mode: 'offload_mode',
    auto_offload: 'offload_mode',
    enable_vae_slicing: 'vae_slicing',
    enable_vae_tiling: 'vae_tiling',
  };
  for (const key of accountingFields.LoadPipeline) {
    if (Object.hasOwn(superseded, key)) {
      const effective =
        key === 'auto_offload' ? value(recipe, 'offload_mode') !== 'none' : value(recipe, superseded[key]);
      check(owner, key, 'superseded', effective, 'connected-recipe');
    } else if (
      key === 'device_map' &&
      value(recipe, 'offload_mode') === 'none' &&
      ['cuda', 'cuda:0'].includes(value(owner, 'device'))
    ) {
      assert.equal(fields(owner)[key].inputValue, 'none');
      check(owner, key, 'superseded', 'cuda', 'loader-normalization');
    } else if (['conditioning_model_id', 'conditioning_revision'].includes(key)) {
      check(owner, key, 'inactive', fields(owner)[key].inputValue, 'adapter-inactive');
    } else check(owner, key, 'consumed', fields(owner)[key].inputValue);
  }
  assert.equal(value(owner, 'pipeline_class'), target.modelType);
  assert.equal(value(owner, 'mode'), target.task);
  assert.equal(value(owner, 'conditioning_kind'), 'none');
  if (Object.hasOwn(fields(owner), 'execution_profile_id')) {
    assert.equal(value(owner, 'execution_profile_id'), '', 'Selected image stage routes need separate accounting.');
    check(owner, 'execution_profile_id', 'inactive', '', 'adapter-inactive');
  }
  assert.equal(value(owner, 'quantization_mode'), 'none');
  same(value(owner, 'quantized_components'), [], 'Quantized components are unsupported.');
  assert.ok(immutableRevision(value(owner, 'revision')), 'Executed loader pin is unresolved.');
  same(
    [{ repoId: value(owner, 'model_id'), revision: value(owner, 'revision') }],
    target.modelSet,
    'Executed model set differs.',
  );
  const inactive = new Set(conditional?.inactive ?? ['class_label', ...(retainedUnconditional ? ['eta'] : [])]);
  for (const key of retainedGenerator ? [] : generationFields) {
    if (key === 'image_contract') {
      assert.equal(fields(generate)[key].disposition, 'metadata');
      continue;
    }
    const inputValue = fields(generate)[key].inputValue;
    const effective = promptVariant && key === 'seed' ? Number(inputValue) : inputValue;
    check(
      generate,
      key,
      inactive.has(key) ? 'inactive' : 'consumed',
      effective,
      inactive.has(key) ? 'adapter-inactive' : undefined,
    );
  }
  assert.equal(value(generate, 'output_type'), 'pil', 'Only already-decoded output is accounted.');
  if (retainedUnconditional) {
    const { size, steps, platform, backend } = retainedUnconditional;
    accountingKeys(
      generate.row.fields,
      ['executed_task', 'num_inference_steps', 'output_type', 'seed'],
      'Retained unconditional controls are incomplete or unexpected.',
    );
    assert.equal(generate.node.params.image_contract.value.pipelineClass, target.modelType);
    assert.equal(generate.node.params.image_contract.value.mode, target.task);
    assert.equal(value(generate, 'num_inference_steps'), steps);
    assert.equal(value(generate, 'batch_size'), 1);
    assert.equal(value(generate, 'seed'), 42);
    assert.equal(value(generate, 'class_label'), -1);
    assert.equal(value(generate, 'eta'), 0);
    assert.equal(value(owner, 'dtype'), 'float32');
    assert.equal(value(owner, 'device'), 'cuda:0');
    assert.equal(value(owner, 'device_map'), 'cuda');
    assert.equal(recipeValues.attention_backend, 'auto', 'Retained unconditional attention differs.');
    same(recipeValues.attention_components, [], 'Unreviewed attention component selection.');
    for (const key of ['regional_compile', 'channels_last', 'layerwise_casting'])
      assert.equal(recipeValues[key], false);
    assert.equal(recipeValues.denoiser_cache, 'none');
    assert.ok(
      apiGraph.runtimeHints && Object.keys(apiGraph.runtimeHints).length > 0,
      'Retained unconditional output requires original submission and completion evidence.',
    );
    const { run, output } = runtimeEvidence ?? {};
    assert.match(run?.task?.runtimeFingerprint?.packages?.platform ?? '', platform, 'Retained platform differs.');
    assert.equal(run?.task?.runtimeMeasurement?.backend, backend, 'Retained measurement backend differs.');
    assert.equal(run?.task?.runtimeMeasurement?.device, 'cuda:0', 'Retained measurement device differs.');
    assert.equal(output?.formSnapshot?.resourceMode, 'expert', 'Retained run is outside Expert scope.');
    assert.equal(output?.fieldKey, 'preview', 'Retained unconditional output field differs.');
    assert.equal(output.mediaItems?.length, 1, 'Retained unconditional image is missing.');
    assert.equal(output.mediaItems[0].width, size, 'Retained unconditional output width differs.');
    assert.equal(output.mediaItems[0].height, size, 'Retained unconditional output height differs.');
  }
  if (isPixArt) {
    accountingKeys(generate.row.fields, pixArtLegacyFields, 'PixArt legacy controls are incomplete or unexpected.');
    const contract = generate.node.params.image_contract.value;
    assert.equal(contract.pipelineClass, target.modelType, 'PixArt metadata model differs.');
    assert.equal(contract.mode, target.task, 'PixArt metadata task differs.');
    for (const field of ['pag_scale', 'pag_adaptive_scale'])
      assert.equal(contract.fieldParams?.[field]?.hidden, false, 'PixArt PAG controls must be declared.');
    assert.equal(value(owner, 'dtype'), 'float32', 'PixArt dtype is outside the reviewed accounting scope.');
    assert.equal(value(owner, 'device'), 'cuda:0', 'PixArt device is outside the reviewed accounting scope.');
    assert.equal(
      value(owner, 'device_map'),
      'none',
      'PixArt split placement is outside the reviewed accounting scope.',
    );
    assert.equal(recipeValues.attention_backend, 'auto');
    for (const key of ['regional_compile', 'channels_last', 'layerwise_casting'])
      assert.equal(recipeValues[key], false);
    assert.equal(recipeValues.denoiser_cache, 'none');
    assert.ok(
      apiGraph.runtimeHints && Object.keys(apiGraph.runtimeHints).length > 0,
      'PixArt requires original submission and completion evidence.',
    );
    const output = runtimeEvidence?.output;
    assert.equal(output?.fieldKey, 'preview', 'PixArt output field differs.');
    assert.equal(output.mediaItems?.length, 1, 'PixArt must retain its single generated image.');
    assert.equal(output.mediaItems[0].width, value(generate, 'width'), 'PixArt output width differs from generation.');
    assert.equal(
      output.mediaItems[0].height,
      value(generate, 'height'),
      'PixArt output height differs from generation.',
    );
  }
  if (promptVariant) {
    const prompt = value(generate, 'prompt');
    if (promptVariant.retainedDefaultPrompt !== undefined) {
      assert.ok(retainedGenerator, 'The historical default route requires its retained sampler record.');
      assert.equal(prompt, promptVariant.retainedDefaultPrompt, 'The retained default prompt differs.');
    } else {
      assert.ok(typeof prompt === 'string' && prompt.trim(), 'Direct image accounting needs the authored prompt.');
    }
    accountingKeys(
      generate.row.fields,
      [
        ...promptVariant.active.filter((key) => !promptVariant.typedOnly?.includes(key)),
        'executed_task',
        ...legacyNullFields,
      ],
      'Direct image legacy controls are incomplete or unexpected.',
    );
    const contract = generate.node.params.image_contract.value;
    assert.equal(contract.pipelineClass, target.modelType);
    assert.equal(contract.mode, target.task);
    for (const [key, expected] of Object.entries(promptVariant.generation))
      assert.equal(value(generate, key), expected, `Direct image ${key} is outside the reviewed accounting scope.`);
    assert.ok(Number.isSafeInteger(value(generate, 'seed')) && value(generate, 'seed') >= 0);
    assert.equal(value(owner, 'dtype'), promptVariant.dtype);
    assert.equal(value(owner, 'device'), promptVariant.executionDevice ?? 'cuda:0');
    assert.equal(value(owner, 'device_map'), promptVariant.deviceMap);
    assert.equal(recipeValues.attention_backend, 'auto');
    same(recipeValues.attention_components, [], 'Direct image attention component scope differs.');
    for (const key of ['regional_compile', 'channels_last', 'layerwise_casting'])
      assert.equal(recipeValues[key], false);
    assert.equal(recipeValues.denoiser_cache, 'none');
    assert.ok(
      apiGraph.runtimeHints && Object.keys(apiGraph.runtimeHints).length > 0,
      'Direct image accounting requires original submission and completion evidence.',
    );
    const { output } = runtimeEvidence ?? {};
    assert.equal(output?.fieldKey, 'preview');
    assert.equal(output.mediaItems?.length, 1);
    same(
      [output.mediaItems[0].width, output.mediaItems[0].height],
      [value(generate, 'width'), value(generate, 'height')],
      'Native image dimensions differ from the dispatched recipe.',
    );
  }
  check(preview, 'device', 'inactive', fields(preview).device.inputValue, 'already-decoded-image');
  check(preview, 'export', 'consumed', fields(preview).export.inputValue);
  const plan = {
    source: 'executed-canonical-accounting-v1',
    resourceMode: 'expert',
    resolvedResourceMode: 'expert',
    modelType: target.modelType,
    pipelineClass: value(owner, 'pipeline_class'),
    modelRepo: value(owner, 'model_id'),
    resolvedModelRepo: value(owner, 'model_id'),
    resolvedArtifact: value(owner, 'model_id'),
    dtype: value(owner, 'dtype'),
    device: value(owner, 'device'),
    deviceMap: value(owner, 'device_map'),
    autoOffload: value(owner, 'auto_offload'),
    offloadMode: value(owner, 'offload_mode'),
    quantizationMode: 'none',
    quantizedComponents: [],
    attentionBackend: recipeValues.attention_backend,
    regionalCompile: recipeValues.regional_compile,
    denoiserCache: recipeValues.denoiser_cache,
    channelsLast: recipeValues.channels_last,
    layerwiseCasting: recipeValues.layerwise_casting,
  };
  if (apiGraph.runtimeHints && Object.keys(apiGraph.runtimeHints).length > 0) {
    const accountHints = promptVariant
      ? (args) => directImagePromptRuntimeHintAccounting(args, promptVariant)
      : retainedUnconditional
        ? canonicalRetainedUnconditionalRuntimeHintAccounting
        : isPixArt
          ? canonicalPixArtSigmaPagRuntimeHintAccounting
          : canonicalDdimRuntimeHintAccounting;
    plan.runtimeHintAccounting = accountHints({
      apiGraph,
      consumed,
      plan,
      runtimeEvidence,
      digest: sha256Value,
    });
  }
  return {
    ownerId: owner.row.nodeId,
    plan,
    hash: sha256Value('execution-plan-v1', plan),
    ...(retainedGenerator ? { retainedGenerator: true } : {}),
  };
}

function canonicalAccountingProofPlan({ apiGraph, executedOutput, executionReceipt, taskId, proof }) {
  accountingKeys(
    proof,
    ['expectedApiGraph', 'target', 'run', ...(Object.hasOwn(proof, 'graphCompleted') ? ['graphCompleted'] : [])],
    'Canonical proof accepts original evidence, not a supplied plan.',
  );
  const { run, target, expectedApiGraph } = proof;
  const task = run?.task;
  assert.ok(typeof taskId === 'string' && taskId.length > 0, 'Canonical task identity is missing.');
  assert.equal(task?.task_id, taskId, 'Canonical proof belongs to another task.');
  assert.equal(task.status, 'completed', 'Canonical task is not completed.');
  assert.equal(task.attempt_index, 0, 'Canonical retries are outside the reviewed scope.');
  same(task, executionReceipt, 'Canonical raw task differs from the measured task.');
  assert.ok(task.resourceCandidateId == null, 'Canonical Expert task retains an Auto resource candidate.');
  assert.ok(
    !task.runtimeHints || Object.keys(task.runtimeHints).length === 0,
    'Canonical task contains unreviewed runtime hints.',
  );
  assert.ok(
    executedOutput && typeof executedOutput.id === 'string' && executedOutput.id.length > 0,
    'Canonical output is missing.',
  );
  assert.equal(executedOutput.taskId, taskId, 'Canonical output belongs to another task.');
  assert.equal(executedOutput.attemptIndex, 0, 'Canonical output attempt differs.');
  assert.ok(typeof executedOutput.workflowTabId === 'string' && executedOutput.workflowTabId.length > 0);
  assert.equal(run.workflow_id, executedOutput.workflowTabId, 'Canonical output belongs to another workflow.');
  const persisted = (run.outputs ?? []).filter((item) => item.id === executedOutput.id && item.taskId === taskId);
  assert.equal(persisted.length, 1, 'Canonical output is not uniquely present in the raw task.');
  for (const key of [
    'taskId',
    'clientRunId',
    'runInputHash',
    'workflowTabId',
    'attemptIndex',
    'nodeId',
    'fieldKey',
    'apiGraphSnapshot',
    'resolvedExecutionInputs',
    'mediaHash',
    'mediaItems',
  ]) {
    assert.notEqual(executedOutput[key], undefined, `Canonical output is missing ${key}.`);
    same(executedOutput[key], persisted[0][key], `Canonical original output ${key} differs.`);
  }
  same(apiGraph, executedOutput.apiGraphSnapshot, 'Canonical factory graph differs from the original output.');
  const consumed = executedOutput.resolvedExecutionInputs;
  assert.equal(consumed?.taskId, taskId, 'Canonical consumed receipt belongs to another task.');
  assert.equal(consumed.attemptIndex, 0, 'Canonical consumed receipt attempt differs.');
  assert.equal(consumed.nodeId, executedOutput.nodeId, 'Canonical consumed receipt output owner differs.');
  return canonicalAccountingExecutionPlan({
    expectedApiGraph,
    apiGraph,
    consumed,
    target,
    runtimeEvidence: { run, output: executedOutput, graphCompleted: proof.graphCompleted },
  });
}

export function createRunProvenance({
  templateId,
  lockedSettings,
  promptSettingsHash,
  catalogTemplateLockHash,
  resolvedTemplateLockHash,
  apiGraph,
  nodesPayload,
  modelIdentity,
  modelIdentities,
  inputArtifacts = [],
  runtimeFingerprint,
  deterministicMode,
  backendSource,
  outputAnalysis,
  executedOutput,
  executionReceipt,
  taskId,
  expectedOutput,
  canonicalAccountingProof,
  retainedNativeEvidence,
  videoNormalizationEvidence,
  modelDependencyEvidence,
  nativeGraphSubmission,
  capturedAt = new Date().toISOString(),
}) {
  assert.ok(
    canonicalAccountingProof === undefined || retainedNativeEvidence === undefined,
    'Retained native records and canonical accounting proof must be reviewed separately.',
  );
  assert.ok(
    videoNormalizationEvidence === undefined ||
      (canonicalAccountingProof === undefined && retainedNativeEvidence === undefined),
    'Native video normalization evidence must be reviewed separately from retained or canonical accounting records.',
  );
  const rawRouteBinding = apiGraph?.provenance?.registeredBlockV2RouteBinding;
  const routeBinding =
    rawRouteBinding === undefined || rawRouteBinding === null ? null : normalizeResourceRouteBinding(rawRouteBinding);
  const routeBindingHash = routeBinding ? resourceRouteBindingHash(routeBinding) : null;
  const graph = canonicalGraphIdentity(apiGraph);
  const adapterApplications = createAppliedAdapterProof({
    apiGraph,
    canonicalGraph: graph.canonicalGraph,
    executedOutput,
    executionReceipt,
    taskId,
  });
  const executionPlan =
    canonicalAccountingProof === undefined
      ? executionPlanIdentity(apiGraph, {
          executionReceipt,
          executedOutput,
          templateId,
          taskId,
          modelIdentities: modelIdentities?.length ? modelIdentities : [modelIdentity].filter(Boolean),
          backendSource,
          backendContract: backendContractIdentity(nodesPayload, graph.canonicalGraph),
          retainedNativeEvidence,
          videoNormalizationEvidence,
          modelDependencyEvidence,
          nativeGraphSubmission,
          inputArtifacts,
        })
      : canonicalAccountingProofPlan({
          apiGraph,
          executedOutput,
          executionReceipt,
          taskId,
          proof: canonicalAccountingProof,
        });
  const execution = executionReceiptIdentity(executionReceipt, executionPlan.plan);
  const runtime = normalizeBackendRuntime(runtimeFingerprint, deterministicMode);
  const backendSourceAttestation = processBackendSourceAttestation(runtimeFingerprint);
  const backendContract = backendContractIdentity(nodesPayload, graph.canonicalGraph);
  const deterministic = deterministicIdentity(deterministicMode);
  const modelSet = modelSetIdentity(modelIdentities?.length ? modelIdentities : [modelIdentity].filter(Boolean));
  if (canonicalAccountingProof !== undefined) {
    same(
      modelSet.items
        .map((item) => ({ repoId: item.repoId, revision: item.selectedRevision }))
        .sort((left, right) => left.repoId.localeCompare(right.repoId)),
      canonicalAccountingProof.target.modelSet,
      'Canonical installed model identity differs from the executed model owner.',
    );
    same(runtimeFingerprint, executionReceipt.runtimeFingerprint, 'Canonical runtime differs from the raw task.');
    assert.ok(
      Number.isFinite(executionReceipt.started_at) &&
        Number.isFinite(executionReceipt.completed_at) &&
        executionReceipt.completed_at >= executionReceipt.started_at,
      'Canonical task duration is missing.',
    );
    assert.equal(
      capturedAt,
      new Date(executionReceipt.completed_at * 1000).toISOString(),
      'Canonical completion time differs.',
    );
  }
  const compatibilityModel =
    modelSet.count === 1
      ? modelSet.items[0]
      : {
          repoId: `model-set:${modelSet.hash}`,
          selectedRevision: modelSet.commitLock,
          modelRevision: modelSet.revisionLock,
          fingerprint: modelSet.hash,
          revisions: [],
        };
  const inputs = inputArtifactsIdentity(inputArtifacts);
  const template = templateIdentity({
    templateId,
    lockedSettings,
    promptSettingsHash,
    catalogTemplateLockHash,
    resolvedTemplateLockHash,
    modelRevision: compatibilityModel?.modelRevision,
  });
  const output = outputIdentity(outputAnalysis, executedOutput);
  const proofLock = {
    format: LIVE_PROOF_PROVENANCE_FORMAT,
    templateRevisionHash: template.revisionHash,
    resolvedTemplateLockHash: template.resolvedTemplateLockHash,
    graphHash: graph.hash,
    executionPlanHash: executionPlan.hash,
    modelRevision: compatibilityModel?.modelRevision ?? null,
    modelFingerprint: compatibilityModel?.fingerprint ?? null,
    modelSetHash: modelSet.hash,
    inputArtifactsHash: inputs.hash,
    runtimeFingerprint: runtime.lockFingerprint,
    backendSourceFingerprint: backendSource?.fingerprint ?? null,
    backendContractFingerprint: backendContract.fingerprint,
    deterministicFingerprint: deterministic.fingerprint,
    outputCollectionHash: output.collectionHash,
    ...(routeBindingHash ? { routeBindingHash } : {}),
    ...(adapterApplications ? { adapterApplicationsHash: adapterApplications.hash } : {}),
  };
  const firstOutput = output.items[0] ?? {};
  const provenance = {
    schemaVersion: LIVE_PROOF_PROVENANCE_SCHEMA_VERSION,
    format: LIVE_PROOF_PROVENANCE_FORMAT,
    capturedAt,
    taskId: taskId ?? null,
    proofLockHash: sha256Value('live-proof-lock-v1', proofLock),
    graphHash: graph.hash,
    runtimeFingerprint: runtime.lockFingerprint,
    backendReportedRuntimeFingerprint: runtime.reportedFingerprint,
    backendSourceFingerprint: backendSource?.fingerprint ?? null,
    backendContractFingerprint: backendContract.fingerprint,
    modelRevision: compatibilityModel?.modelRevision ?? null,
    modelCommit: compatibilityModel?.selectedRevision ?? null,
    inputArtifactsHash: inputs.hash,
    templateLockHash: template.resolvedTemplateLockHash,
    templateRevisionHash: template.revisionHash,
    mediaHash: firstOutput.decodedSha256 ?? null,
    decodedAudioHash: firstOutput.decodedAudioSha256 ?? null,
    audiovisualMediaHash: firstOutput.audiovisualSha256 ?? null,
    mediaType: firstOutput.mediaType ?? null,
    width: firstOutput.width ?? null,
    height: firstOutput.height ?? null,
    frames: firstOutput.frames ?? null,
    durationSeconds: firstOutput.durationSeconds ?? null,
    sampleRate: firstOutput.sampleRate ?? null,
    channels: firstOutput.channels ?? null,
    ...(routeBinding ? { routeBinding, routeBindingHash } : {}),
    ...(adapterApplications
      ? { adapterApplications: adapterApplications.proof, adapterApplicationsHash: adapterApplications.hash }
      : {}),
    template: {
      ...template,
      expectedOutput:
        expectedOutput && typeof expectedOutput === 'object'
          ? {
              ...(Number.isInteger(expectedOutput.width) ? { width: expectedOutput.width } : {}),
              ...(Number.isInteger(expectedOutput.height) ? { height: expectedOutput.height } : {}),
              ...(Number.isInteger(expectedOutput.frames) ? { frames: expectedOutput.frames } : {}),
              ...(expectedOutput.requiresAudio === true ? { requiresAudio: true } : {}),
            }
          : null,
    },
    graph: {
      ...graph,
      executionPlanHash: executionPlan.hash,
      executionPlan: executionPlan.plan,
    },
    execution,
    model: compatibilityModel ?? null,
    models: modelSet,
    inputs,
    runtime: {
      ...runtime,
      backendSource: backendSource ?? null,
      backendSourceAttestation,
      backendContract,
      deterministic,
    },
    output,
  };
  return {
    ...provenance,
    blockers: validateRunProvenance(provenance),
  };
}

function valueAt(root, pathExpression) {
  return pathExpression.split('.').reduce((value, key) => value?.[key], root);
}

export function compareRunProvenance(baseline, candidate) {
  const fields = [
    'schemaVersion',
    'format',
    'template.id',
    'template.promptSettingsHash',
    'template.resolvedTemplateLockHash',
    'template.revisionHash',
    'graph.hash',
    'graph.executionPlanHash',
    'model.repoId',
    'model.selectedRevision',
    'model.modelRevision',
    'model.fingerprint',
    'models.count',
    'models.hash',
    'inputs.count',
    'inputs.hash',
    'runtime.backendSource.fingerprint',
    'runtime.backendContract.fingerprint',
    'runtime.deterministic.fingerprint',
    'output.count',
    'output.collectionHash',
  ];
  if (baseline?.routeBindingHash || candidate?.routeBindingHash) fields.push('routeBindingHash');
  const maxOutputs = Math.max(baseline?.output?.items?.length ?? 0, candidate?.output?.items?.length ?? 0);
  for (let index = 0; index < maxOutputs; index += 1) {
    const mediaType =
      baseline?.output?.items?.[index]?.mediaType ?? candidate?.output?.items?.[index]?.mediaType ?? 'image';
    fields.push(`output.items.${index}.decodedSha256`);
    if (baseline?.output?.items?.[index]?.decodedAudioSha256 || candidate?.output?.items?.[index]?.decodedAudioSha256) {
      fields.push(`output.items.${index}.decodedAudioSha256`);
    }
    if (baseline?.output?.items?.[index]?.audiovisualSha256 || candidate?.output?.items?.[index]?.audiovisualSha256) {
      fields.push(`output.items.${index}.audiovisualSha256`);
    }
    if (mediaType === 'audio') {
      fields.push(
        `output.items.${index}.sampleRate`,
        `output.items.${index}.channels`,
        `output.items.${index}.durationSeconds`,
      );
    } else if (mediaType === 'video') {
      fields.push(
        `output.items.${index}.width`,
        `output.items.${index}.height`,
        `output.items.${index}.frames`,
        `output.items.${index}.durationSeconds`,
      );
    } else if (mediaType !== 'json') {
      fields.push(`output.items.${index}.width`, `output.items.${index}.height`);
    }
  }

  const mismatches = fields.flatMap((field) => {
    const expected = valueAt(baseline, field);
    const actual = valueAt(candidate, field);
    return stableStringify(expected) === stableStringify(actual) ? [] : [{ field, expected, actual }];
  });
  const baselineRuntimeLock = runtimeLockFromProvenance(baseline);
  const candidateRuntimeLock = runtimeLockFromProvenance(candidate);
  if (baselineRuntimeLock !== candidateRuntimeLock) {
    mismatches.push({
      field: 'runtime.lockFingerprint',
      expected: baselineRuntimeLock,
      actual: candidateRuntimeLock,
    });
  }
  const baselineBlockers = validateRunProvenance(baseline);
  const candidateBlockers = validateRunProvenance(candidate);
  return {
    matches: mismatches.length === 0,
    candidateExact: mismatches.length === 0 && baselineBlockers.length === 0 && candidateBlockers.length === 0,
    comparedFields: fields.length + 1,
    mismatches,
    baselineBlockers,
    candidateBlockers,
  };
}
