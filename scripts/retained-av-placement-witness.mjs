import { createHash } from 'node:crypto';

// SHA-256 of sorted "path sha256\n" entries from the named MoDiff Git revision.
// Includes the recorder, executor, placement helpers, model adapter and actual
// sampler, plus the owners of the connected media input and export.
const common = [
  'modiff/NodeBase.py',
  'modiff/config.py',
  'modiff/diffusers_offload.py',
  'modiff/execution_input_provenance.py',
  'modiff/model_artifact_catalog.py',
  'modiff/runtime_telemetry.py',
  'modiff/server.py',
  'modules/DiffusersRuntime/main.py',
  'utils/huggingface.py',
  'utils/torch_utils.py',
];

const audio = {
  // 71fbc04b42d89b0cd0ed2d3fecbf453538c193b8
  paths: [...common, 'modules/Audio/main.py', 'modules/DiffusersAudio/main.py'].sort(),
  digest: '8d1662620af3c05ce4d5d27238f7b86a23ef6b74b2a6d38bd16204001aaa1d44',
  module: 'modules.DiffusersAudio',
  media: 'audio',
  repoId: 'cvssp/audioldm2',
  revision: 'c8e7e189d324425c05c4c2f81214041ef4107983',
};
const video = {
  // a6f97e53e361ee682e8b3b6b0913aecb8b84e8a5
  paths: [
    ...common,
    'modules/DiffusersVideo/main.py',
    'modules/DiffusersVideo/wan_vace.py',
    'modules/Video/main.py',
    'modules/VideoConditioning/main.py',
  ].sort(),
  digest: 'b69af2c57576faff069d163a9d215999b5baaac86a9bc15f9ab5d36ab89634b5',
  module: 'modules.DiffusersVideo',
  media: 'video',
  repoId: 'zai-org/CogVideoX-2b',
  revision: '1137dacfc2c9c012bed6a0793f4ecf2ca8e7ba01',
};
const profiles = new Map([
  ['AudioLDM2Pipeline', { ...audio, task: 'text_to_audio' }],
  ['CogVideoXPipeline', { ...video, task: 'text_to_video' }],
  ['CogVideoXVideoToVideoPipeline', { ...video, task: 'video_to_video' }],
]);
export const hasReviewedDirectAV = (modelType) => profiles.has(modelType);

export function matchesReviewedMembers(files, paths, digest) {
  if (!Array.isArray(files) || !files.every((member) => member && typeof member.path === 'string')) return false;
  const index = new Map(files.map((member) => [member.path, member.sha256]));
  if (index.size !== files.length) return false;
  const proof = createHash('sha256');
  for (const path of paths) {
    const sha = index.get(path);
    if (!/^[a-f0-9]{64}$/u.test(sha ?? '')) return false;
    proof.update(path + ' ' + sha + '\n');
  }
  return proof.digest('hex') === digest;
}

function connected(target, socket, sourceId, sourceKey) {
  const wire = target?.params?.[socket];
  return !!sourceId && wire?.sourceId === sourceId && wire.sourceKey === sourceKey;
}

// Observe the measured Generate call and its path to the exact decoded output.
// The original native validator separately checks the immutable model, canonical
// graph, file input bytes and decoded output bytes, and authenticates both full
// source inventories against the process that executed the graph.
export function directAVPlacement({ graph, recording, output, task, receipt, sources, loaderId }) {
  const profile = profiles.get(receipt.modelType);
  if (
    !profile ||
    sources?.length !== 2 ||
    !receipt.backendSourceFingerprint ||
    task.runtimeFingerprint?.backendSource?.fingerprint !== receipt.backendSourceFingerprint ||
    !sources.every(
      (s) =>
        s?.fingerprint === receipt.backendSourceFingerprint &&
        matchesReviewedMembers(s.files, profile.paths, profile.digest),
    )
  )
    return false;
  const [model] = receipt.modelSet;
  if (
    model.repoId !== profile.repoId ||
    model.revision !== profile.revision ||
    receipt.task !== profile.task ||
    receipt.workflowId !== receipt.modelType + ':' + profile.task ||
    output.mode !== profile.task ||
    output.modelType !== receipt.modelType ||
    output.displayType !== profile.media ||
    output.fieldKey !== 'preview' ||
    receipt.decodedOutput?.kind !== profile.media ||
    task.runtimeFingerprint.packages?.diffusers !== '0.43.0' ||
    !(task.phase_timings?.denoising > 0)
  )
    return false;
  const graphNodes = Object.entries(graph.nodes);
  const expectedCount = profile.task === 'video_to_video' ? 7 : 5;
  if (
    graphNodes.length !== expectedCount ||
    recording.nodes.length !== expectedCount ||
    graph.paths?.length !== 1 ||
    graph.paths[0].length !== expectedCount ||
    new Set(graph.paths[0]).size !== expectedCount ||
    !graphNodes.every(([id]) => graph.paths[0].includes(id))
  )
    return false;
  const owner = (module, action) => {
    const found = graphNodes.filter(([, node]) => node.module === module && node.action === action);
    if (found.length !== 1) return null;
    const [id, node] = found[0];
    const hits = recording.nodes.filter((item) => item.nodeId === id);
    return hits.length === 1 && hits[0].module === module && hits[0].action === action
      ? { id, node, fields: hits[0].fields }
      : null;
  };
  const loader = owner(profile.module, 'LoadPipeline');
  const generate = owner(profile.module, 'Generate');
  const terminal = owner(profile.media === 'audio' ? 'modules.Audio' : 'modules.Video', 'Export');
  const steps = generate?.node.params[profile.media === 'audio' ? 'stable_audio_steps' : 'num_inference_steps'];
  const observedSteps = generate?.fields?.num_inference_steps;
  const precedes = (from, to) => graph.paths[0].indexOf(from) < graph.paths[0].indexOf(to);
  if (
    !loader ||
    !generate ||
    !terminal ||
    loader.id !== loaderId ||
    output.nodeId !== terminal.id ||
    !precedes(loader.id, generate.id) ||
    !precedes(generate.id, terminal.id) ||
    !connected(generate.node, 'pipeline', loader.id, 'pipeline') ||
    !connected(terminal.node, profile.media, generate.id, profile.media === 'audio' ? 'audio' : 'video_out') ||
    !Number.isSafeInteger(steps?.value) ||
    steps.value < 1 ||
    steps.sourceId ||
    observedSteps?.source !== 'literal' ||
    observedSteps.value !== steps.value ||
    output.steps !== steps.value
  )
    return false;
  if (profile.media === 'audio')
    return loader.node.params.mode?.value === profile.task && !loader.node.params.mode.sourceId;
  if (
    generate.node.params.mode?.value !== profile.task ||
    generate.node.params.mode.sourceId ||
    generate.fields.executed_task?.source !== 'literal' ||
    generate.fields.executed_task.value !== profile.task
  )
    return false;
  if (profile.task === 'text_to_video')
    return !generate.node.params.video?.sourceId && !generate.node.params.video?.value;
  const videoInput = owner('modules.Video', 'Load');
  const normalize = owner('modules.VideoConditioning', 'Normalize');
  return (
    !!videoInput &&
    !!normalize &&
    precedes(videoInput.id, normalize.id) &&
    precedes(normalize.id, generate.id) &&
    connected(normalize.node, 'video', videoInput.id, 'video') &&
    connected(generate.node, 'video', normalize.id, 'output')
  );
}
