import { rememberDepth } from './depthResult';
import { expertTab } from '../../studio/expertTemplates';
import config from '../../../app.config';
import { useNodesStore } from '../../stores/useNodeStore';
import { useSettingsStore } from '../../stores/useSettingsStore';
import {
  assertWorkflowOperationContext,
  captureWorkflowOperationContext,
  useStudioStore,
} from '../../stores/useStudioStore';
import { requestJson } from '../../utils/requestJson';
import { createNodeFromRegistry } from '../../workflow/nodeFactory';
import { requestOperationStarter } from '../../workflow/operationStarterRequest';
import { openImportedWorkflow } from '../../workflow/readWorkflowJson';
import { createWorkflowDraft } from '../../workflow/workflowDraft';
import type { Recipe, Revision } from './types';

/** Prepare the normal model workflow; starting inference remains a separate Run action. */
export async function openSourceDepthWorkflow(
  source: string | null,
  recipe: Recipe,
  signal: AbortSignal,
  returnKey?: string,
) {
  const origin = captureWorkflowOperationContext();
  const { operationContracts, nodesRegistry } = useNodesStore.getState();
  const predictor = operationContracts.find(
    (op) => op.task === 'depth_estimation' && op.nodeKey === 'modules.DiffusersImage.PredictMap',
  );
  if (!predictor)
    throw new Error('Predict Map is unavailable in the connected runtime. You can import a prepared depth map.');
  const starter = await requestOperationStarter(
    predictor.pipelineClass,
    'depth_estimation',
    operationContracts,
    signal,
  );
  const { graph } = createWorkflowDraft(starter, nodesRegistry);
  const predict = graph.nodes.find(
    (node) => node.data.operationAuthoring?.operation.operationId === predictor.operationId,
  );
  const input = graph.edges.find((edge) => edge.target === predict?.id && edge.targetHandle === 'image');
  const reader = graph.nodes.find((node) => node.id === input?.source);
  const preview = graph.edges.find((edge) => edge.source === predict?.id && edge.sourceHandle === 'preview_images');
  const destination = graph.nodes.find((node) => node.id === preview?.target);
  if (
    !predict ||
    !reader?.data.params.file ||
    input?.sourceHandle !== 'image' ||
    !destination ||
    !preview ||
    destination.data.module !== 'modules.Image' ||
    destination.data.action !== 'Preview'
  ) {
    throw new Error('The depth workflow does not expose a source image and a grayscale prediction.');
  }
  // Export replaces the terminal preview in this new draft. Save Image includes its own image preview.
  const save = createNodeFromRegistry('modules.Image.Save', nodesRegistry, destination.position);
  if (!save?.data.params.filename || !save.data.params.image)
    throw new Error('Save Image is unavailable in the connected runtime.');
  save.data.label = 'Save depth PNG';
  save.data.params.filename.value = '{PATH:images}/depth_{HASH:6}.png';
  graph.nodes.splice(graph.nodes.indexOf(destination), 1, save);
  preview.target = save.id;
  preview.targetHandle = 'image';
  assertWorkflowOperationContext(origin, { includeForm: false });
  const revision = await requestJson<Revision>(config.serverAddress + '/media/source-edit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({ source, recipe: { ...recipe, editorTool: 'depth' } }),
    timeoutMs: 60000,
  });
  reader.data.params.file.value = [revision.file];
  assertWorkflowOperationContext(origin, { includeForm: false });
  signal.throwIfAborted();
  let tab: string | undefined;
  const opened = await openImportedWorkflow(
    () => graph,
    'Depth from source',
    'Image source editor',
    useSettingsStore.getState().edgeType,
    (title, snapshot, source, label) => {
      if (!snapshot) throw new Error('Missing depth workflow.');
      tab = useStudioStore.getState().createWorkflowTab(title, expertTab(snapshot), source, label);
      return tab;
    },
  );
  if (opened && tab && returnKey && revision.renderedSha256) {
    rememberDepth(returnKey, {
      tab,
      output: save.id,
      reader: reader.id,
      predictor: predict.id,
      digest: revision.renderedSha256,
    });
  }
  return opened;
}
