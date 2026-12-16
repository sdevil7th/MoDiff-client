import type { CustomNodeType } from '../stores/useFlowStore';
import type { NodeData } from '../stores/useNodeStore';
import { connectionTypesAreCompatible } from '../theme/connectionTypeCompatibility';
import { createNodeFromRegistry } from '../workflow/nodeFactory';
import type { OperationGraph } from '../workflow/operationAuthoring';
import type { StudioFormState, StudioTemplateWorkflowBlockSettings } from './types';

export function createRetainedSoundMix(
  settings: NonNullable<StudioTemplateWorkflowBlockSettings['retainedSoundMix']>,
  form: Pick<StudioFormState, 'sourceVideo' | 'sourceAudio' | 'referenceAudio'>,
  registry: Record<string, NodeData>,
): OperationGraph {
  const graph: OperationGraph = { nodes: [], edges: [] };
  function stage(key: string, label: string, x: number, y: number, values: Record<string, unknown> = {}) {
    const node = createNodeFromRegistry(key, registry, { x, y });
    if (!node) throw new Error(`The backend is missing ${key}.`);
    node.data.label = label;
    for (const [field, value] of Object.entries(values)) {
      const parameter = node.data.params[field];
      if (!parameter) throw new Error(`${label} is missing its ${field} field.`);
      parameter.value = value;
    }
    graph.nodes.push(node);
    return node;
  }
  function connect(source: CustomNodeType, output: string, target: CustomNodeType, input: string) {
    const from = source.data.params[output];
    const to = target.data.params[input];
    if (
      from?.display !== 'output' ||
      !to ||
      !(to.display === 'input' || to.isInput) ||
      !connectionTypesAreCompatible(from.type, to.type)
    )
      throw new Error(`Cannot connect ${source.data.label} to ${target.data.label} through ${input}.`);
    graph.edges.push({
      id: `edge-${target.id}-${input}`,
      source: source.id,
      sourceHandle: output,
      target: target.id,
      targetHandle: input,
      type: 'default',
    });
  }
  const picture = stage('modules.Video.Load', 'Performance video', 40, 40, { file: form.sourceVideo });
  const track = stage('modules.Audio.Load', 'Main recording', 40, 570, { file: form.sourceAudio });
  const layer = stage('modules.Audio.Load', 'Sound layer', 480, 1040, { file: form.referenceAudio });
  const trim = stage('modules.Audio.TrimPad', 'Fit recording to picture', 480, 570, {
    start_seconds: 0,
    duration_seconds: settings.durationSeconds,
    target_sample_rate: settings.sampleRate,
    normalize_peak: false,
  });
  const mix = stage('modules.Audio.MixLayer', 'Mix sound layer', 920, 570, {
    level_db: settings.levelDb,
    start_seconds: settings.startSeconds,
  });
  const exportVideo = stage('modules.Video.MuxAudioAsset', 'Export video with sound', 1360, 40, {
    fit: 'match_video',
    pin: true,
  });
  connect(track, 'audio', trim, 'audio');
  connect(trim, 'output', mix, 'main');
  connect(layer, 'audio', mix, 'layer');
  connect(picture, 'filename', exportVideo, 'video');
  connect(mix, 'output', exportVideo, 'audio');
  return graph;
}
