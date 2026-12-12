import type { FlowStore } from '../../stores/useFlowStore';
import { blockV2ConnectionScopeIsAllowed } from '../../studio/nodeConnectorResolution';
import { useNodesStore } from '../../stores/useNodeStore';
import { connectionTypesAreCompatible } from '../../theme/connectionTypeCompatibility';
import { nodeConnectionSemanticsAreCompatible } from '../../workflow/nodeConnectionMatching';
import type { Recipe } from './types';

type Graph = Pick<FlowStore, 'nodes' | 'edges'>;
type Binding = readonly [output: string, input: string, artifact: string];
type Route = readonly Binding[];
const routes: Record<string, Route[]> = {
  outline: [[['structure_guide', 'control_image', 'guide']]],
  depth: [[['depth_map', 'control_image', 'depth']]],
  mask: ['mask', 'edit_mask', 'mask_image', 'restoration_mask'].map((input) => [['edit_mask', input, 'mask']]),
  track: ['mask', 'mask_video'].map((input) => [['mask_video', input, 'mask']]),
  'regional-prompt': [[['region_layout', 'layout_conditioning', 'layout']]],
  keyframes: [
    [
      ['reference_frames', 'reference_images', 'reference-00'],
      ['reference_times', 'reference_times', 'reference-00'],
    ],
  ],
  performance: [
    [
      ['pose_video', 'pose_video', 'pose'],
      ['face_video', 'face_video', 'face'],
    ],
  ],
  'audio-stems': [[['selected_sound', 'layer', 'selected_sound']]],
  'audio-foley': [[['sound_layer', 'layer', 'sound_layer']]],
  'audio-speech': [[['edited_speech', 'audio', 'edited_speech']]],
};

// A control image socket cannot distinguish outlines from depth. Inspect the loader
// connected to this consumer. Guide pixels of the wrong kind may still be type-compatible.
function supportsConditioning(graph: Graph, target: string, tool: string) {
  if (tool !== 'outline' && tool !== 'depth') return true;
  const loaders = graph.edges
    .filter(
      (edge) =>
        edge.target === target && ['pipeline', 'controlnet', 'pipeline_components'].includes(edge.targetHandle ?? ''),
    )
    .map((edge) => edge.source);
  const kinds = new Set<string>();
  for (const node of graph.nodes.filter((node) => loaders.includes(node.id) || node.id === target)) {
    for (const key of ['model_id', 'conditioning_model_id']) {
      const field = node.data.params[key];
      const raw: unknown = field?.value ?? field?.default;
      const id = raw && typeof raw === 'object' && 'value' in raw ? raw.value : raw;
      const role = typeof id === 'string' ? useNodesStore.getState().sourceControlKinds.get(id) : undefined;
      if (role) kinds.add(role);
    }
  }
  return kinds.size === 1 && kinds.has(tool);
}
export function restorationEnabled(node: Graph['nodes'][number]) {
  const field = node.data.params.snapback;
  return !!field && !field.disabled && !field.hidden && !field.isConnected && (field.value ?? field.default) === true;
}

export function sourceDestinations(graph: Graph, owner: string | undefined, tool: string, recipe?: Recipe) {
  const source = graph.nodes.find((node) => node.id === owner);
  if (!source) return [];
  if (
    recipe &&
    ((tool === 'outline' && recipe.guide === 'none') ||
      (tool === 'depth' && !recipe.depth) ||
      (tool === 'regional-prompt' &&
        (!recipe.regionLayout || !recipe.regions.some((region) => region.role === 'edit' && region.prompt?.trim()))))
  )
    return [];
  const targets = new Set(graph.edges.filter((edge) => edge.source === owner).map((edge) => edge.target));
  return graph.nodes
    .filter((node) => targets.has(node.id))
    .flatMap((target) => {
      if (
        !blockV2ConnectionScopeIsAllowed(graph.nodes, source.id, target.id) ||
        !supportsConditioning(graph, target.id, tool)
      )
        return [];
      let options = routes[tool] ?? [];
      if (tool === 'audio-cover') {
        const role = recipe?.audioGuidance?.reference?.role;
        const mode =
          target.data.params.task_type?.value ?? target.data.params.task?.value ?? target.data.params.mode?.value;
        if (role === 'timbre') options = [[['reference_audio', 'reference_audio', 'reference_audio']]];
        else if (role && role === mode) options = [[['reference_audio', 'source_audio', 'reference_audio']]];
      }
      return options.flatMap((route) => {
        const bindings = route.flatMap(([output, input, artifact]) => {
          const port = source.data.params[output],
            param = target.data.params[input];
          if (
            port?.display !== 'output' ||
            !param ||
            (param.display !== 'input' && !param.isInput) ||
            (input === 'restoration_mask' && !restorationEnabled(target)) ||
            param.disabled ||
            param.hidden ||
            !connectionTypesAreCompatible(port.type, param.type) ||
            !nodeConnectionSemanticsAreCompatible(source.data, output, target.data, input)
          )
            return [];
          const wire = graph.edges.find((edge) => edge.target === target.id && edge.targetHandle === input);
          if (wire && wire.source !== owner) return [];
          return [
            {
              target: target.id,
              input,
              output,
              artifact,
              wire,
              label: input === 'restoration_mask' ? 'Keep edit mask' : param.label || input,
            },
          ];
        });
        if (bindings.length !== route.length) return [];
        const replacing = bindings.some((binding) => binding.wire && binding.wire.sourceHandle !== binding.output);
        return [
          {
            id: JSON.stringify(bindings.map((b) => [b.target, b.input, b.output, b.wire?.id, b.wire?.sourceHandle])),
            bindings,
            label:
              (replacing ? 'Replace wire to ' : 'Use for ') +
              target.data.label +
              ' · ' +
              bindings.map((b) => b.label).join(' + '),
          },
        ];
      });
    });
}
export type SourceDestination = ReturnType<typeof sourceDestinations>[number];

// A suggestion only changes the initial tool. Applying a wire always needs an
// explicit destination and a fresh compatibility check against the current graph.
export function connectedTool(graph: Graph, owner: string | undefined, kind: string) {
  const links = graph.edges.filter((edge) => edge.source === owner);
  if (
    kind === 'audio' &&
    links.some((edge) => graph.nodes.some((n) => n.id === edge.target && n.data.action === 'MixLayer'))
  )
    return 'audio-layers';
  const choices =
    kind === 'image' ? ['outline', 'mask', 'depth'] : kind === 'video' ? ['track', 'performance', 'keyframes'] : [];
  const connected = choices.filter((tool) => sourceDestinations(graph, owner, tool).length);
  if (connected.length === 1) return connected[0];
}
