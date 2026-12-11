import type { StudioExecutionProfile } from '../studio/types';
import type { useNodesStore, NodeData, NodeParams } from '../stores/useNodeStore';
import type { Edge } from '@xyflow/react';
import type { BlockInstanceV2 } from '../studio/blockSchemaV2';
import { blockMemberHasExternalWireV2 } from '../studio/blockCrossingConnectionsV2';

export const EXECUTION_RECIPE_NODE = 'modules.DiffusersRuntime.DiffusersExecutionRecipe';
export const recipeSwitches = {
  layerwise_casting: ['layerwise_casting_components', 'layerwise_storage_dtype', 'layerwise_compute_dtype'],
  channels_last: ['channels_last_components'],
  regional_compile: ['compile_components', 'compile_backend', 'compile_mode', 'compile_fullgraph', 'compile_dynamic'],
  denoiser_cache: { inactive: ['none'], controls: ['cache_threshold', 'cache_options'] },
  device_map: {
    inactive: ['none', 'cuda', 'auto', 'balanced', 'balanced_low_0', 'cpu'],
    controls: ['device_map_overrides'],
  },
};
const secondaryGuidanceSwitches = { use_guidance_scale_2: ['guidance_scale_2'] };
const restorationSettings = ['restoration_threshold', 'restoration_blur', 'restoration_feather', 'restoration_shading'];
const shotSeedSwitches = { use_seed_override: ['seed_override'] };
const attentionScaleSwitches = { enable_lora_scale: ['lora_scale'] };
const secondaryGuidanceActions = new Set([
  ...['Generate', 'Edit', 'Inpaint', 'ControlGenerate', 'ControlEdit', 'ControlInpaint'].map(
    (name) => `modules.DiffusersImage.${name}`,
  ),
  ...['Generate', 'Denoise', 'GenerateSequence', 'GenerateVideoAudio', 'GenerateLTX2'].map(
    (name) => `modules.DiffusersVideo.${name}`,
  ),
]);
const samplingSwitches = { do_sample: ['temperature', 'top_p', 'top_k'] };
const textGenerators = new Set(
  ['GenerateText', 'GenerateImageVideoText', 'GenerateAnyToAny'].map(
    (name) => `modules.HuggingFaceTransformers.${name}`,
  ),
);

function mediaOptionSwitches(identity: string) {
  if (identity === 'modules.DiffusersImage.Edit')
    return {
      ...secondaryGuidanceSwitches,
      edit_size: { inactive: ['Match first image'], controls: ['width', 'height'] },
      snapback: ['restoration_advanced', ...restorationSettings],
      restoration_advanced: restorationSettings,
    };
  if (secondaryGuidanceActions.has(identity)) return secondaryGuidanceSwitches;
  if (identity === 'modules.VideoConditioning.ShotInputs') return shotSeedSwitches;
  if (identity === 'modules.Tensor.AttentionArguments') return attentionScaleSwitches;
}

export function nodeControlSwitches(identity: string) {
  if (identity === EXECUTION_RECIPE_NODE || identity === 'modules.DiffusersRuntime.ApplyPipelineRuntimeConfig')
    return recipeSwitches;
  return textGenerators.has(identity) ? samplingSwitches : mediaOptionSwitches(identity);
}

/** A compact stage binds its editors to member fields. Keep authored, shared and wired controls available. */
export function visibleStageMediaOptions(
  instance: BlockInstanceV2,
  displayed: Record<string, NodeParams>,
  edges: readonly Edge[],
) {
  let visible = displayed;
  for (const { nodeId, data } of instance.effectiveGraph.nodes) {
    const switches = mediaOptionSwitches(`${data.module}.${data.action}`);
    if (!switches) continue;
    const fieldIds = new Map(
      instance.effectiveInterface.controls
        .filter((c) => c.binding.nodeId === nodeId && !c.sealed && !c.mirrorBindings?.length)
        .map((c) => [c.binding.fieldId, c.controlId]),
    );
    const fields = Object.fromEntries(
      [...fieldIds].flatMap(([key, id]) => (displayed[id] ? [[key, displayed[id]]] : [])),
    );
    visible = visibleGatedNodeControls(
      switches,
      visible,
      fields,
      (key) =>
        instance.effectiveGraph.edges.some((edge) => edge.targetNodeId === nodeId && edge.targetPortId === key) ||
        blockMemberHasExternalWireV2(instance, nodeId, [key], 'input', edges),
      (key) => fieldIds.get(key),
    );
  }
  return visible;
}

// Both JSON editors are parsed by the runtime even when their feature is off.
// Leave a broken saved value editable until the user can correct it.
function invalidRuntimeJson(key: string, field: NodeParams | undefined) {
  if (key !== 'cache_options' && key !== 'device_map_overrides') return false;
  const value = field?.value ?? field?.default;
  if (value === undefined || value === null || value === '') return false;
  try {
    const parsed: unknown = typeof value === 'string' ? JSON.parse(value) : value;
    return !parsed || typeof parsed !== 'object' || Array.isArray(parsed);
  } catch {
    return true;
  }
}

/** Project the built-in action's literal switches. Control keys can be raw fields or bound stage control IDs. */
export function visibleGatedNodeControls(
  switches: Record<string, string[] | { inactive: string[]; controls: string[] }>,
  displayed: Record<string, NodeParams>,
  fields: Record<string, NodeParams>,
  connected: (key: string) => boolean,
  controlId: (key: string) => string | undefined = (key) => key,
) {
  const parent = new Map<string, string>();
  const hidden = new Set<string>();
  const supplied = (key: string) =>
    fields[key]?.dataSource || fields[key]?.isConnected || fields[key]?.signal || connected(key);
  for (const [gate, rule] of Object.entries(switches)) {
    const toggleId = controlId(gate);
    const toggle = fields[gate];
    if (
      !toggleId ||
      !displayed[toggleId] ||
      displayed[toggleId].hidden ||
      !toggle ||
      !(Array.isArray(rule) ? ['bool', 'boolean'] : ['string']).includes(String(toggle.type))
    )
      continue;
    const options = Array.isArray(rule) ? rule : rule.controls;
    const inactive = Array.isArray(rule)
      ? literalControlIsOff(toggle)
      : rule.inactive.includes(String(toggle.value ?? toggle.default));
    const off = inactive && !supplied(gate);
    for (const key of options) {
      const id = controlId(key);
      if (!id || !displayed[id]) continue;
      parent.set(id, toggleId);
      if (off && !supplied(key) && !invalidRuntimeJson(key, fields[key])) hidden.add(id);
    }
  }
  if (!parent.size) return displayed;
  const visible: Record<string, NodeParams> = {};
  for (const [id, field] of Object.entries(displayed)) {
    const toggleId = parent.get(id);
    if (toggleId && !hidden.has(toggleId)) visible[toggleId] = displayed[toggleId]!;
    if (!hidden.has(id)) visible[id] = field;
  }
  return visible;
}

export function nodeControlGate(identity: string) {
  if (identity === 'modules.ModularDiffusers.Guider') return 'enabled';
  if (identity === 'modules.ModularDiffusers.ModelsLoader' || identity === 'modules.ModularDiffusers.AutoModelLoader')
    return 'auto_offload';
  return undefined;
}

export function literalControlIsOff(field: NodeParams | undefined) {
  return (field?.value ?? field?.default) === false && !field?.isConnected && !field?.signal;
}

/** The offload choice still has a consumer when a model's declared LoRA policy requires it. This is display only; adapter authoring performs the full review. */
export function adapterConsumesOffloadMode(
  params: Record<string, NodeParams>,
  catalog: Pick<ReturnType<typeof useNodesStore.getState>, 'workflowModelDescriptors' | 'studioModelCapabilities'>,
) {
  const repo = params.repo_id?.value ?? params.repo_id?.default;
  const pipeline = params.model_type?.value ?? params.model_type?.default;
  if (
    !repo ||
    typeof repo !== 'object' ||
    !('source' in repo) ||
    repo.source !== 'hub' ||
    !('value' in repo) ||
    typeof repo.value !== 'string' ||
    typeof pipeline !== 'string'
  )
    return false;
  const required = (
    profile: Pick<
      StudioExecutionProfile,
      'pipeline_class' | 'default_repo' | 'fallback_repo' | 'compatible_repos' | 'adapterAuthoring'
    >,
  ) =>
    profile.pipeline_class === pipeline &&
    [profile.default_repo, profile.fallback_repo, ...(profile.compatible_repos ?? [])].includes(repo.value as string) &&
    Object.prototype.hasOwnProperty.call(profile.adapterAuthoring?.requiredControls ?? {}, 'offload_mode');
  return (
    catalog.workflowModelDescriptors.some((d) => d.adapterAuthoringProfile && required(d.adapterAuthoringProfile)) ||
    catalog.studioModelCapabilities.some((c) => c.executionProfiles?.some(required))
  );
}

/** Canonical Studio JSON sorts object keys. Restore the registered control order only in its ordinary stock cards. */
export function savedStockControlOrder(
  node: NodeData | undefined,
  params: Record<string, NodeParams>,
  registered?: Record<string, NodeParams>,
) {
  if (
    !registered ||
    !node ||
    !(
      node.studioOwned ||
      (node.studioOwned === undefined &&
        node.studioRole &&
        node.operationAuthoring?.operation?.nodeKey === `${node.module}.${node.action}`)
    ) ||
    !node.module.startsWith('modules.') ||
    node.blockInstanceV2 ||
    node.blockProjectionOwnerId
  )
    return params;
  const keys = Object.keys(node.params);
  const firstAppended = keys.findIndex((key, index) => index > 0 && key < keys[index - 1]!);
  if (firstAppended >= 0) {
    // Hydration and connected-model callbacks can append optional registry fields
    // to an older alphabetized document. Preserve a handwritten control order.
    const appended = keys.slice(firstAppended);
    if (
      !appended.every((key) => {
        const field = registered[key];
        return field && (field.hidden || field.fieldOptions?.omitInactiveDefault || field.display?.startsWith('ui_'));
      })
    )
      return params;
    const exposed = appended.filter((key) => {
      const field = node.params[key]!;
      return (
        !field.hidden &&
        !field.isInput &&
        !(field.display === 'input' || field.display === 'output' || field.display?.startsWith('ui_'))
      );
    });
    const registryOrder = Object.keys(registered);
    if (
      exposed.some((key, index) => index > 0 && registryOrder.indexOf(key) < registryOrder.indexOf(exposed[index - 1]!))
    )
      return params;
  }
  const declared = Object.keys(registered).filter((key) => Object.prototype.hasOwnProperty.call(params, key));
  const extras = Object.keys(params).filter((key) => !Object.prototype.hasOwnProperty.call(registered, key));
  return Object.fromEntries([...declared, ...extras].map((key) => [key, params[key]!]));
}

/** Display only. Typed sockets and saved fallback settings keep their original identities. */
export function orderedActiveNodeControls(
  identity: string,
  params: Record<string, NodeParams>,
  fullParams: Record<string, NodeParams>,
  connectedGate: boolean,
  modeRequiredByAdapter = false,
) {
  const gate = nodeControlGate(identity);
  const entries = Object.entries(params);
  if (!gate || !fullParams[gate]) return entries;
  const off = !connectedGate && literalControlIsOff(fullParams[gate]);
  if (gate === 'auto_offload')
    return entries.filter(([key]) => key !== 'offload_mode' || !off || modeRequiredByAdapter);
  return [
    ...entries.filter(([key]) => key === gate),
    ...entries.filter(
      ([key, field]) =>
        key !== gate &&
        (!off ||
          field.isInput ||
          field.display === 'input' ||
          field.display === 'output' ||
          field.display?.startsWith('ui_')),
    ),
  ];
}
