import { attentionBackendLabel } from './runtimeOptions';
import type { SessionRun } from '../stores/useTaskStore';
import type { StudioOutput } from './types';
import { stableStringify } from './stableHash';

export type AttentionObservation = {
  nodeId: string;
  stage: 'denoiser';
  component: string;
  status: 'observed' | 'unverified' | 'cached';
  providers: string[];
  coverage: 'first_forward' | 'none';
  requested: string;
  sourceTaskId?: string;
};

const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const strings = (value: unknown): value is string[] =>
  Array.isArray(value) &&
  value.length <= 32 &&
  value.every((entry) => typeof entry === 'string' && entry.length <= 180);

function attentionOwner(node: unknown): unknown {
  if (!record(node) || !record(node.data)) return;
  const data = node.data;
  if (record(data.blockInstanceV2) && record(data.blockInstanceV2.effectiveGraph)) {
    const instance = data.blockInstanceV2;
    const graph = data.blockInstanceV2.effectiveGraph;
    if (
      !Array.isArray(graph.nodes) ||
      !graph.nodes.some((member: unknown) => record(member) && record(member.data) && isAttentionOwner(member.data))
    )
      return;
    return { values: instance.values, graph: graph.nodes, edges: graph.edges };
  }
  if (isAttentionOwner(data)) return data.params;
}

function isAttentionOwner(data: Record<string, unknown>) {
  return (
    (data.module === 'modules.ModularDiffusers' && data.action === 'ModelsLoader') ||
    (data.module === 'modules.DiffusersRuntime' && data.action === 'DiffusersExecutionRecipe')
  );
}

/** Attribute a workflow-wide trace only to an unchanged sole owner. Outside
 * suppliers and multi-model graphs retain their per-component history in Run details. */
export function singleAttentionOwnerMatches(
  id: string,
  snapshot: unknown,
  currentNodes: unknown[],
  edges: unknown[],
  samplerNodes: (string | null | undefined)[],
) {
  if (!record(snapshot) || !Array.isArray(snapshot.nodes) || !Array.isArray(snapshot.edges)) return false;
  const before = snapshot.nodes.filter(attentionOwner);
  const current = currentNodes.filter(attentionOwner);
  if (
    before.length !== 1 ||
    current.length !== 1 ||
    !record(before[0]) ||
    !record(current[0]) ||
    before[0].id !== id ||
    current[0].id !== id
  )
    return false;
  if ([...snapshot.edges, ...edges].some((edge: unknown) => record(edge) && edge.target === id)) return false;
  if (!samplerNodes.length || samplerNodes.some((node) => !node)) return false;
  const connections = (collection: unknown[]) =>
    collection
      .filter(record)
      .map(({ source, target, sourceHandle, targetHandle }) => [source, target, sourceHandle, targetHandle]);
  if (stableStringify(connections(snapshot.edges)) !== stableStringify(connections(edges))) return false;
  const reachable = new Set([id]);
  const pending = [id];
  const links = edges.filter(record);
  while (pending.length) {
    const source = pending.pop();
    for (const link of links)
      if (link.source === source && typeof link.target === 'string' && !reachable.has(link.target)) {
        reachable.add(link.target);
        pending.push(link.target);
      }
  }
  if (!samplerNodes.every((node) => node && reachable.has(node))) return false;
  return stableStringify(attentionOwner(before[0])) === stableStringify(attentionOwner(current[0]));
}

export function readAttentionObservations(value: unknown): AttentionObservation[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value
    .slice(0, 128)
    .filter(
      (item): item is AttentionObservation =>
        record(item) &&
        typeof item.nodeId === 'string' &&
        item.stage === 'denoiser' &&
        typeof item.component === 'string' &&
        typeof item.requested === 'string' &&
        strings(item.providers) &&
        (item.status === 'observed' || item.status === 'unverified' || item.status === 'cached') &&
        (item.coverage === 'first_forward' || item.coverage === 'none') &&
        (item.sourceTaskId === undefined || typeof item.sourceTaskId === 'string'),
    );
}

export function observedProviderName(provider: string) {
  return provider === 'cpu_flash' ? 'PyTorch CPU FlashAttention' : attentionBackendLabel(provider, provider);
}

export function attentionSummary(observations: AttentionObservation[] | undefined) {
  if (!observations?.length) return 'Exact kernel unverified';
  if (observations.every((row) => row.status === 'cached')) return 'Reused output · no fresh sampling';
  const traced = observations.filter((row) => row.status === 'observed' && row.coverage === 'first_forward');
  const providers = [...new Set(traced.flatMap((row) => row.providers))];
  if (!providers.length) return 'Exact kernel unverified';
  return (
    providers.map(observedProviderName).join(' + ') +
    ' · first denoiser forward' +
    (traced.length !== observations.length ? ' · partial coverage' : '')
  );
}

/** Compare submitted execution settings only. Never infer hardware/cache equivalence from elapsed time. */
function comparisonInputs(output: StudioOutput) {
  const graph = output.apiGraphSnapshot;
  if (
    !output.backendProvenance?.runtimeFingerprint ||
    !record(graph) ||
    !record(graph.nodes) ||
    !Array.isArray(graph.paths)
  )
    return null;
  const files = new Map<string, string>();
  for (const node of output.resolvedExecutionInputs?.nodes ?? []) {
    const evidence = node.mediaEvidence;
    if (!evidence || evidence.status !== 'complete') continue;
    for (const entries of Object.values(evidence.files)) {
      for (const entry of entries) {
        const name = Array.isArray(entry.sourceValue) ? entry.sourceValue[0] : entry.sourceValue;
        if (files.has(name) && files.get(name) !== entry.sha256) return null;
        files.set(name, entry.sha256);
      }
    }
  }
  const fingerprinted = (value: unknown): boolean => {
    if (Array.isArray(value)) return value.every(fingerprinted);
    if (record(value)) return Object.values(value).every(fingerprinted);
    if (typeof value !== 'string') return true;
    const fileLike =
      /^(?:@(?:data|cache|model|output|input)[/\\]|[a-z]:[/\\]|[/\\]|file:|https?:)|\.(?:png|jpe?g|webp|avif|bmp|tiff?|wav|mp3|ogg|m4a|flac|mp4|mov|mkv|webm)$/iu.test(
        value,
      );
    return !fileLike || files.has(value);
  };
  if (!fingerprinted(output.referenceImages) || !output.referenceImages.every((name) => files.has(name))) return null;
  const nodes: Record<string, unknown> = {};
  for (const [id, node] of Object.entries(graph.nodes)) {
    if (!record(node) || !record(node.params)) return null;
    if (!Object.values(node.params).every((param) => record(param) && fingerprinted(param.value))) return null;
    const attention = node.params.attention_backend;
    const known =
      (node.module === 'modules.DiffusersRuntime' && node.action === 'DiffusersExecutionRecipe') ||
      (node.module === 'modules.ModularDiffusers' && node.action === 'ModelsLoader');
    nodes[id] =
      known && record(attention) && typeof attention.value === 'string' && !attention.sourceId
        ? { ...node, params: { ...node.params, attention_backend: { ...attention, value: '<attention selection>' } } }
        : node;
  }
  const hints = record(graph.runtimeHints) ? graph.runtimeHints : {};
  return stableStringify({
    nodes,
    paths: graph.paths,
    loops: graph.loops,
    deterministicMode: graph.deterministicMode,
    repo: output.repo,
    seed: output.seed,
    references: output.referenceImages,
    files: Object.fromEntries(files),
    worker: output.backendProvenance.runtimeFingerprint,
    device: hints.device,
    dtype: hints.dtype,
    runtimeMode: hints.resourceMode,
    target: hints.nodeId,
    revision: hints.resolvedArtifact,
  });
}

export function previousAttentionRun(run: SessionRun, runs: SessionRun[], outputs: StudioOutput[]) {
  if (!run.workflow_tab_id || !run.attentionObservations?.some((row) => row.coverage === 'first_forward')) return;
  const output = outputs.find((item) => item.taskId === run.task_id && item.workflowTabId === run.workflow_tab_id);
  const reference = output && comparisonInputs(output);
  if (!reference) return;
  const completed = run.completedAtMs ?? run.createdAtMs;
  for (const other of runs) {
    if (
      other.id === run.id ||
      other.status !== 'completed' ||
      other.workflow_tab_id !== run.workflow_tab_id ||
      (other.completedAtMs ?? other.createdAtMs) >= completed ||
      !other.attentionObservations?.some((row) => row.coverage === 'first_forward')
    )
      continue;
    const prior = outputs.find(
      (item) =>
        item.taskId === other.task_id &&
        item.workflowTabId === other.workflow_tab_id &&
        item.fieldKey === output.fieldKey &&
        item.nodeId === output.nodeId &&
        comparisonInputs(item) === reference,
    );
    if (prior) return { priorRun: other, priorOutput: prior, currentOutput: output };
  }
}

export type AttentionProbe = {
  scope: 'device_probe';
  device: string;
  deviceName: string;
  dtype: string;
  cases: {
    requested: string;
    masked: boolean;
    status: 'passed' | 'unavailable' | 'failed';
    providers: string[];
    matchesMath: boolean | null;
    reason: string;
  }[];
};

export function readAttentionProbe(value: unknown): AttentionProbe {
  if (
    !record(value) ||
    value.scope !== 'device_probe' ||
    typeof value.device !== 'string' ||
    typeof value.deviceName !== 'string' ||
    typeof value.dtype !== 'string' ||
    !Array.isArray(value.cases) ||
    !value.cases.length ||
    value.cases.length > 32 ||
    !value.cases.every(
      (row: unknown) =>
        record(row) &&
        typeof row.requested === 'string' &&
        typeof row.masked === 'boolean' &&
        ['passed', 'unavailable', 'failed'].includes(String(row.status)) &&
        strings(row.providers) &&
        (row.matchesMath === null || typeof row.matchesMath === 'boolean') &&
        typeof row.reason === 'string',
    )
  )
    throw new Error('The worker returned an unreadable attention check.');
  return value as AttentionProbe;
}
