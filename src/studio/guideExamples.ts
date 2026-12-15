import { nanoid } from 'nanoid';
import type { NodeData, NodesStore } from '../stores/useNodeStore';
import { connectionTypes } from '../theme/connectionTypeCompatibility';
import { createNodeFromRegistry } from '../workflow/nodeFactory';
import { operationOwnsModel } from '../workflow/operationContracts';
import { workflowTaskLabel } from '../workflow/workflowChoices';
import type { GuideTopic } from './userGuide';
import { stageDefinition } from './visualNodeCatalog';

type Media = 'image' | 'audio' | 'video';
type Registry = Pick<NodesStore, 'nodesRegistry' | 'visualNodeCatalog' | 'operationContracts'>;

// Keep this short. A search for a specialist operation must never offer an
// unrelated exercise just because it belongs to the same generic stage.
const exercises = [
  { media: 'image', operation: 'Resize', topic: 'first' },
  { media: 'audio', operation: 'Trim audio', topic: 'audio' },
  { media: 'video', operation: 'Trim clip', topic: 'video' },
  { media: 'image', operation: 'Crop' },
  { media: 'image', operation: 'Gaussian blur' },
  { media: 'video', operation: 'Reverse clip' },
] as const;

const stageExamples = exercises.flatMap(({ media, operation }) => {
  const label = media[0]!.toUpperCase() + media.slice(1);
  return [
    { topic: 'stage-media-input', action: 'Load ' + label, media, operation },
    { topic: 'stage-preview', action: 'Preview ' + label, media, operation },
    { topic: 'stage-export', action: exportAction(media), media, operation },
    { topic: 'stage-process-' + media, action: operation, media, operation },
  ];
});

const starters = [
  { topic: 'memory', task: 'unconditional_image' },
  { topic: 'images', task: 'text_to_image' },
  { topic: 'mask', task: 'inpaint' },
  { topic: 'source-guides', task: 'control_image' },
  { topic: 'references', task: 'control_image' },
  { topic: 'stage-generate-image', task: 'text_to_image', action: 'Text to image' },
  { topic: 'stage-generate-image', task: 'unconditional_image', action: 'Sample without a prompt' },
  { topic: 'stage-generate-image', task: 'control_image', action: 'Generate with a control guide' },
  { topic: 'stage-edit-image', task: 'edit_image', action: 'Edit source image' },
  { topic: 'stage-edit-image', task: 'control_edit_image', action: 'Edit with a control guide' },
  { topic: 'stage-inpaint-image', task: 'inpaint', action: 'Edit masked area' },
  { topic: 'stage-inpaint-image', task: 'control_inpaint', action: 'Inpaint with a control guide' },
  { topic: 'stage-generate-video', task: 'text_to_video', action: 'Generate video frames' },
  { topic: 'stage-generate-video', task: 'text_to_video_with_audio', action: 'Generate video with synchronized sound' },
  { topic: 'stage-generate-audio', task: 'text_to_audio', action: 'Generate a soundtrack' },
  { topic: 'stage-render-3d', task: 'text_to_3d', action: 'Diffusers 3D Rendered Generate' },
];

function action({ visualNodeCatalog, nodesRegistry }: Registry, stage: string, name: string, key: string) {
  const mode = visualNodeCatalog?.stages
    .find((item) => item.id === stage)
    ?.modes.find((item) => item.label === name && item.node === key);
  return mode && stageDefinition(mode, nodesRegistry);
}

type ExerciseWire = [from: number, output: string, to: number, input: string];

function exerciseGraph(title: string, definitions: NodeData[], wires: ExerciseWire[]) {
  return {
    kind: 'exercise' as const,
    title,
    build() {
      const nodes = definitions.map((data, index) => {
        const key = data.module + '.' + data.action;
        return createNodeFromRegistry(key, { [key]: data }, { x: 80 + index * 480, y: 120 })!;
      });
      const edges = wires.map(([from, sourceHandle, to, targetHandle]) => ({
        id: 'edge-' + nanoid(),
        source: nodes[from]!.id,
        sourceHandle,
        target: nodes[to]!.id,
        targetHandle,
      }));
      return { nodes, edges };
    },
  };
}

function textExample(registry: Registry) {
  const process = action(registry, 'text-data', 'Process Text/Data', 'modules.Text.ProcessText');
  const viewer = action(registry, 'preview', 'Data Viewer', 'modules.Primitive.DataViewer');
  if (!process || !viewer) return;
  const { source, operation, output } = process.params;
  const input = viewer.params.value;
  if (
    !source ||
    source.hidden ||
    source.disabled ||
    source.display !== 'textarea' ||
    (operation?.value ?? operation?.default) !== 'text_select' ||
    !output ||
    output.hidden ||
    output.disabled ||
    output.display !== 'output' ||
    output.type !== 'any' ||
    !input ||
    input.hidden ||
    input.disabled ||
    input.display !== 'input' ||
    input.type !== 'any'
  )
    return;
  const sample = { ...process, params: { ...process.params, source: { ...source, value: 'Sunrise\nNoon\nSunset' } } };
  return exerciseGraph('Process Text/Data → Data Viewer', [sample, viewer], [[0, 'output', 1, 'value']]);
}

/** Resolve the same catalog actions and typed ports as manual insertion.
 * In particular Resize is the built-in operation, not a model upscaler. */
function mediaExample(media: Media, operation: string, registry: Registry, save = false) {
  const label = media[0]!.toUpperCase() + media.slice(1);
  const source = action(registry, 'media-input', 'Load ' + label, 'modules.' + label + '.Load');
  const process = action(
    registry,
    'process-' + media,
    operation,
    media === 'image' ? 'modules.ImageOperations.ProcessImage' : 'modules.' + label + '.Process' + label,
  );
  const destination = save
    ? action(registry, 'export', exportAction(media), 'modules.' + label + (media === 'image' ? '.Save' : '.Export'))
    : action(registry, 'preview', 'Preview ' + label, 'modules.' + label + '.Preview');
  if (!source || !process?.params.operation?.value || !destination) return;
  const input = media === 'image' ? 'image' : 'source';
  const output = media === 'video' ? 'video' : 'output';
  const ports = [source.params[media], process.params[input], process.params[output], destination.params[media]];
  if (
    ports.some(
      (p, i) =>
        !p ||
        p.hidden ||
        p.disabled ||
        p.display !== (i % 2 ? 'input' : 'output') ||
        !connectionTypes(p.type).includes(media),
    )
  )
    return;
  const title = ['Load ' + label, operation, save ? exportAction(media) : 'Preview ' + label].join(' → ');
  const definitions = [source, process, destination];
  const wires: ExerciseWire[] = [
    [0, media, 1, input],
    [1, output, 2, media],
  ];
  if (media === 'video') {
    // Load decodes the clip into frames. Trim and Reverse need their rate
    // to preserve time. Export re-encodes, while Preview plays the file as is.
    const rate = source.params.fps;
    if (rate?.display !== 'output' || rate.type !== 'float' || rate.hidden || rate.disabled || rate.signal) return;
    for (const to of save ? [1, 2] : [1]) {
      const node = definitions[to]!;
      const fps = node.params.fps;
      if (fps?.type !== 'float' || fps.display === 'output' || fps.hidden || fps.disabled || fps.signal) return;
      definitions[to] = { ...node, params: { ...node.params, fps: { ...fps, isInput: true } } };
      wires.push([0, 'fps', to, 'fps']);
    }
  }
  return exerciseGraph(title, definitions, wires);
}

function exportAction(media: Media) {
  return media === 'image' ? 'Save Image' : media === 'video' ? 'Export Video' : 'Export Audio';
}

export function guideExample(topic: Pick<GuideTopic, 'id' | 'matchedAction'>, registry: Registry) {
  if (
    topic.id === 'text' ||
    (topic.id === 'stage-text-data' && (!topic.matchedAction || topic.matchedAction === 'Process Text/Data')) ||
    (topic.id === 'stage-preview' && topic.matchedAction === 'Data Viewer')
  )
    return textExample(registry);
  if (topic.id === 'nodes' || topic.id === 'files')
    return mediaExample('image', 'Resize', registry, topic.id === 'files');
  const matches = (item: { topic: string; action?: string }) =>
    item.topic === topic.id && (!topic.matchedAction || topic.matchedAction === item.action);
  const exercise = exercises.find((entry) => 'topic' in entry && matches(entry)) ?? stageExamples.find(matches);
  if (exercise) return mediaExample(exercise.media, exercise.operation, registry, topic.id === 'stage-export');
  const task = starters.find(matches)?.task;
  if (task && registry.operationContracts.some((op) => op.task === task && operationOwnsModel(op)))
    return { kind: 'starter' as const, task, title: workflowTaskLabel(task) };
}

/** The launcher resolves a model only when the reader asks for a draft. */
export async function prepareGuideExample(
  example: NonNullable<ReturnType<typeof guideExample>>,
  registry: Registry,
  resourceMode: 'auto' | 'expert',
  signal: AbortSignal,
) {
  signal.throwIfAborted();
  if (example.kind === 'exercise') return { title: example.title, graph: example.build() };
  const [{ requestTaskStarter }, { createWorkflowDraft }, { preferredTaskModel }] = await Promise.all([
    import('../workflow/operationStarterRequest'),
    import('../workflow/workflowDraft'),
    import('../workflow/taskModelPreferences'),
  ]);
  signal.throwIfAborted();
  const { starter, unbound, message } = await requestTaskStarter(example.task, registry.operationContracts, {
    resourceMode,
    preferredProfileId: preferredTaskModel(example.task),
    signal,
  });
  signal.throwIfAborted();
  const { graph, notices } = createWorkflowDraft(starter, registry.nodesRegistry);
  return { title: example.title, graph, notices: unbound ? [message, ...notices] : notices };
}
