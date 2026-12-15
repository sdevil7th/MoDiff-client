import { nanoid } from 'nanoid';
import config from '../../app.config';
import { useFlowStore } from '../stores/useFlowStore';
import { useNodesStore } from '../stores/useNodeStore';
import { useSettingsStore } from '../stores/useSettingsStore';
import {
  assertWorkflowOperationContext,
  captureWorkflowOperationContext,
  useStudioStore,
} from '../stores/useStudioStore';
import { parseQueueResponse } from '../stores/useTaskStore';
import { useWebsocketStore } from '../stores/useWebsocketStore';
import { isRecord } from '../utils/isRecord';
import { RequestError, requestJson, requestWithResponse } from '../utils/requestJson';
import { cancelQueuedTask, deleteNodeCache } from '../utils/serverActions';
import { runGraph } from '../utils/runGraph';
import { syncManagedNodeControlChange } from './managedControlSync';
import { acknowledgementRequiredForRepository, usagePolicyAcknowledgementKey } from './modelUsagePolicies';
import { captionProvider, planCaptionPreview } from './pipelinePromptPreview';
import { getStudioRunInputHash } from './runPreparation';
import { stableStringify } from './stableHash';

function promptField(id: string) {
  const flow = useFlowStore.getState();
  const owner = flow.nodes.find((n) => n.id === id)?.data;
  const prompt = owner?.params.prompt;
  if (
    !owner ||
    owner.blockInstanceV2 ||
    owner.blockProjectionOwnerId ||
    !prompt ||
    prompt.disabled ||
    prompt.isConnected ||
    flow.edges.some((e) => e.target === id && e.targetHandle === 'prompt')
  )
    throw Error('Open the editable prompt on the original image card.');
  return { owner, prompt, value: prompt.value ?? prompt.default };
}

function previousPrompt(id: string) {
  const { prompt, value } = promptField(id);
  const saved = prompt.promptBeforeEnhancement;
  return saved &&
    saved.applied === value &&
    typeof saved.original === 'string' &&
    saved.original.trim() &&
    saved.original.length <= 131072 &&
    Number.isSafeInteger(saved.proposalSeed)
    ? saved
    : undefined;
}

export function prepareCaption(ownerId: string, id = 'caption-' + nanoid(), proposalSeed?: number) {
  const { owner, value } = promptField(ownerId);
  const registry = useNodesStore.getState();
  const provider = captionProvider(registry.nodesRegistry, owner);
  if (!provider) throw Error('This model no longer has an enabled prompt tool. Reopen the card.');
  if (useStudioStore.getState().form.resourceMode !== 'expert')
    throw Error('Choose Custom memory to use this local prompt tool. Automatic memory cannot plan a custom extension.');
  const socket = useWebsocketStore.getState();
  if (!socket.isConnected || !socket.sid) throw Error('Connect to the worker before requesting a preview.');
  const api = useFlowStore.getState().exportGraph(socket.sid, ownerId, { randomizeSeeds: false });
  const prior = previousPrompt(ownerId);
  const field = api.nodes[ownerId]?.params.prompt;
  if (!field || field.value !== value) throw Error('Reopen this image card to refresh its prompt.');
  if (prior) field.value = prior.original;
  const seed = proposalSeed ?? (prior ? (prior.proposalSeed + 1) >>> 0 : undefined);
  const planned = planCaptionPreview(api, ownerId, provider, id, seed);
  const extension = registry.customModules.find((m) => m.moduleKey === provider.module);
  if (extension && (!extension.enabled || extension.status !== 'enabled'))
    throw Error('Check this extension in Custom nodes before previewing.');
  // Capture values rather than reactive object references. Positions, focus, progress
  // and unrelated branches do not affect the request.
  const key = stableStringify([
    extension?.codeHash,
    provider,
    value,
    planned.graph.nodes,
    api.nodes[ownerId]?.params.seed,
  ]);
  return {
    ...planned,
    id,
    ownerId,
    value,
    key,
    instance: registry.instance,
    provider,
    context: captureWorkflowOperationContext(),
  };
}
export type CaptionRequest = ReturnType<typeof prepareCaption>;

export function captionPolicies(request: CaptionRequest) {
  // The planner has verified both identifiers against the connected loader.
  // Studio's top-level form can refer to a different model in a custom graph.
  const { modelId, revision } = request.provider.declaration;
  return acknowledgementRequiredForRepository(modelId, revision);
}

function assertCurrent(request: CaptionRequest, afterCancellation = false) {
  assertWorkflowOperationContext(request.context, { includeForm: false });
  const current = prepareCaption(request.ownerId, request.id, request.seed);
  if (!afterCancellation && (current.instance !== request.instance || current.graph.sid !== request.graph.sid))
    throw Error('The worker changed. Close this preview and request a new one.');
  if (current.key !== request.key)
    throw Error('The model, prompt or source changed. Close this preview and request a new one.');
}

export function retryCaption(request: CaptionRequest) {
  assertCurrent(request);
  return prepareCaption(request.ownerId, undefined, (request.seed + 1) >>> 0);
}

function queue() {
  return requestJson(config.serverAddress + '/queue', { cache: 'no-store', parse: parseQueueResponse });
}

export function workerUnavailable(e: unknown) {
  return (
    e instanceof RequestError &&
    (e.kind === 'network' || e.kind === 'timeout' || (e.status !== undefined && e.status >= 500))
  );
}

async function readyWorker() {
  const url = config.serverAddress + '/runtime/status';
  const worker = await requestJson(url, {
    cache: 'no-store',
    timeoutMs: 5000,
    parse: (data) =>
      isRecord(data) && data.ready === true && typeof data.instance === 'string' ? data.instance : null,
  });
  const socket = useWebsocketStore.getState();
  if (!worker || worker !== useNodesStore.getState().instance || !socket.isConnected || !socket.sid)
    throw new RequestError('Waiting for the worker to reconnect.', { url, kind: 'network' });
  return worker;
}

export async function startCaption(request: CaptionRequest) {
  const key = usagePolicyAcknowledgementKey(captionPolicies(request));
  if (key && !useSettingsStore.getState().modelTermsAcknowledgements[key])
    throw Error('Review the model terms before previewing.');
  await readyWorker();
  const { current, queued } = await queue();
  if (current || Object.keys(queued).length) throw Error('Wait for the current queue to finish before previewing.');
  assertCurrent(request);
  const clientRunId = nanoid();
  const runInputHash = getStudioRunInputHash(useStudioStore.getState().form, request.graph);
  const graph = {
    ...request.graph,
    runtimeHints: {
      clientRunId,
      runInputHash,
      resourceMode: 'expert' as const,
      workflowTitle: request.provider.declaration.label,
      workflowCanvasEpoch: request.context.canvasEpoch,
      workflowTabId: request.context.workflowTabId ?? undefined,
      nodeId: request.id,
    },
  };
  const result = await runGraph(graph.sid, undefined, graph);
  if (result.error || typeof result.task_id !== 'string' || !/^[-_a-zA-Z0-9]{1,128}$/u.test(result.task_id))
    throw Error(result.message || 'No preview task was returned. Check Queue before trying again.');
  return { request, taskId: result.task_id, clientRunId, runInputHash };
}
export type CaptionJob = Awaited<ReturnType<typeof startCaption>>;

export async function stopCaption(job: CaptionJob) {
  const { current, queued } = await queue();
  if (queued[job.taskId]) return cancelQueuedTask(job.taskId);
  if (current?.task_id !== job.taskId) return;
  // The ordinary Stop action also clears queued work. This route refuses
  // to interrupt another task, including when the worker changes mid-click.
  return requestJson(config.serverAddress + '/stop/' + encodeURIComponent(job.taskId), {
    method: 'POST',
    parse: (value) => {
      if (!isRecord(value) || value.error || value.task_id !== job.taskId)
        throw Error('Could not confirm the stop request. Check Queue.');
    },
  });
}

async function readCaption(request: CaptionRequest) {
  const limit = request.provider.declaration.maxCaptionCharacters;
  return requestWithResponse(
    config.serverAddress + '/cache/' + encodeURIComponent(request.id) + '/caption/0',
    { cache: 'no-store' },
    async (response) => {
      const length = Number(response.headers.get('Content-Length'));
      if (
        response.status !== 200 ||
        !/^text\/plain(?:;|$)/iu.test(response.headers.get('Content-Type') ?? '') ||
        !Number.isSafeInteger(length) ||
        length <= 0 ||
        length > limit * 4 ||
        response.headers.has('Content-Encoding')
      ) {
        await response.body?.cancel();
        throw Error('The preview is unavailable or too long. Request a new preview.');
      }
      const bytes = await response.arrayBuffer();
      const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      if (bytes.byteLength !== length || !text.trim() || Array.from(text).length > limit)
        throw Error('The preview is incomplete or too long.');
      return text;
    },
  );
}

export async function checkCaption(job: CaptionJob) {
  const { request, taskId } = job;
  const { current, queued, recent } = await queue();
  if (queued[taskId]) return { status: 'waiting' as const, message: 'Queued' };
  if (current?.task_id === taskId)
    return { status: 'waiting' as const, message: current.message || 'Writing a suggestion…' };
  const task = recent.find((t) => t.task_id === taskId);
  const worker = await readyWorker();
  if (!task) throw Error('Lost track of this preview. Check Queue before requesting another one.');
  if (
    task.client_run_id !== job.clientRunId ||
    task.run_input_hash !== job.runInputHash ||
    task.sid !== request.graph.sid
  )
    throw Error('Could not verify this preview. Request a new one.');
  if (worker !== request.instance && task.status !== 'cancelled')
    throw Error('The worker restarted. Close this preview and request a new one.');
  try {
    if (task.status === 'cancelled') {
      // Cancellation may replace the worker and the websocket. Only after its
      // exact terminal receipt may a new, unsubmitted request use that session.
      assertCurrent(request, true);
      return { status: 'cancelled' as const, request: prepareCaption(request.ownerId, undefined, request.seed) };
    }
    if (task.status !== 'completed') throw Error(task.message || 'Preview failed.');
    const caption = await readCaption(request);
    assertCurrent(request);
    return { status: 'ready' as const, caption };
  } finally {
    // Only this disposable consumer is retired. Keep the original loader and inputs.
    if (worker === request.instance) await deleteNodeCache([request.id]);
  }
}

function changePrompt(id: string, text: string, prior?: { original: string; applied: string; proposalSeed: number }) {
  const flow = useFlowStore.getState();
  if (flow.historyTransaction) throw Error('Finish the current edit first.');
  flow.beginHistoryTransaction(prior ? 'Apply prompt preview' : 'Restore original prompt');
  try {
    flow.setParamWithHistory(id, 'prompt', text);
    flow.setParamWithHistory(id, 'prompt', prior, 'promptBeforeEnhancement');
    syncManagedNodeControlChange(id, 'prompt', text);
    flow.commitHistoryTransaction();
  } catch (e) {
    flow.cancelHistoryTransaction();
    throw e;
  }
}
export function applyCaption(request: CaptionRequest, caption: string) {
  assertCurrent(request);
  changePrompt(request.ownerId, caption, { original: request.prompt, applied: caption, proposalSeed: request.seed });
}
export function restoreCaption(id: string) {
  const prior = previousPrompt(id);
  if (!prior) throw Error('The current prompt has changed. Reopen this card.');
  changePrompt(id, prior.original);
}
