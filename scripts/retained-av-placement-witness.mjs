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
  dtype: 'float16',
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
  dtype: 'float16',
  media: 'video',
  repoId: 'zai-org/CogVideoX-2b',
  revision: '1137dacfc2c9c012bed6a0793f4ecf2ca8e7ba01',
};
// 71fbc04b requires both immutable pins, assembles the FP16 motion adapter and
// base pipeline, and rejects on-load quantization before installing offload.
// The AnimateLCM spatial LoRA is part of the same pinned MotionAdapter repo.
const animated = {
  ...video,
  repoId: 'stable-diffusion-v1-5/stable-diffusion-v1-5',
  revision: '451f4fe16113bff5a5d2269ed5ad43b0592e9a14',
  digest: '13677f965141fa6292cc642b2b5fc3ae63a4639581840f00989a212b426f7d5b',
  task: 'text_to_video',
  motion: { repoId: 'guoyww/animatediff-motion-adapter-v1-5-2', revision: '6167b88ffe39b4441fdf2113e77b99a6f56b7906' },
};
// These 71fbc04b loaders install offload synchronously as a mandatory
// prerequisite of returning a usable pipeline. They emitted a loading phase
// for the whole operation and did not emit a separate placement timer.
const coldVideo = {
  ...video,
  dtype: 'bfloat16',
  requireColdPlacement: true,
  paths: [...video.paths, 'modules/DiffusersVideo/stage_execution.py', 'modules/Image/main.py'].sort(),
  digest: '52dcd1436853d01c94df27b8c68abc805dd09ad959a4ace27df94f2a6b6fc617',
};
const ltx2 = {
  ...coldVideo,
  repoId: 'Lightricks/LTX-2',
  revision: '47da56e2ad66ce4125a9922b4a8826bf407f9d0a',
  task: 'text_to_video',
  generate: 'GenerateVideoAudio',
  export: 'ExportWithAudio',
};
// The archived Windows source inventories retain their original checkout
// line endings. Every file was matched to the corresponding Git blob,
// including the historical loader, recorder, media owners and offload hook.
const canny = { repoId: 'lllyasviel/control_v11p_sd15_canny', revision: '115a470d547982438f70198e353a921996e2e819' };
const profiles = new Map([
  // a582cb04, 6db3235c and f2659f44 respectively.
  [
    'AnimateDiffControlNetPipeline',
    {
      ...animated,
      control: canny,
      task: 'control_to_video',
      digest: '42ba1fc7429cc4917966f5e5f2fda6f8431266c3bbb5b79622ce0cc3062bd6c4',
    },
  ],
  [
    'AnimateDiffVideoToVideoControlNetPipeline',
    {
      ...animated,
      control: canny,
      task: 'control_video_to_video',
      digest: 'e589938f0ec12f46e30a30f24c11c6aad69399a426a935dadb1ff32cf2563499',
    },
  ],
  [
    'AnimateDiffVideoToVideoPipeline',
    { ...animated, task: 'video_to_video', digest: '627846a4d2e722b3f2ed2948e3577e46c711784c36eb9bbc849f346a9e0d5e24' },
  ],
  ['LTX2ConditionPipeline', ltx2],
  ['LTX2Pipeline', ltx2],
  [
    'LTXI2VLongMultiPromptPipeline',
    {
      ...coldVideo,
      repoId: 'Lightricks/LTX-Video-0.9.8-13B-distilled',
      revision: '7c64400e1861cc0d7b98d570a1926d5408ec60cd',
      task: 'image_to_video',
    },
  ],
  [
    'WanAnimatePipeline',
    {
      ...coldVideo,
      repoId: 'Wan-AI/Wan2.2-Animate-14B-Diffusers',
      revision: '6f4df10861c758af86ac3c979aacc1bf5c03eff0',
      task: 'character_animate',
    },
  ],
  ['AnimateDiffPipeline', animated],
  ['AnimateDiffPAGPipeline', animated],
  [
    'AnimateLCMPipeline',
    { ...animated, motion: { repoId: 'wangfuyun/AnimateLCM', revision: '3d4d00fc113225e1040f4d3bec504b6ec750c10c' } },
  ],
  // 66a189bd includes the Stable Audio terminal-sigma sampler correction.
  [
    'StableAudioPipeline',
    {
      ...audio,
      repoId: 'stabilityai/stable-audio-open-1.0',
      revision: 'f21265c1e2710b3bd2386596943f0007f55f802e',
      task: 'text_to_audio',
      dtype: 'bfloat16',
      digest: 'e36fed42955d977f9d86773b52abbe37f536ae208ee247b7d7920b576b735131',
    },
  ],
  // 71fbc04b explicitly loads the A14B VAE in FP32. BF16 describes the base.
  [
    'WanImageToVideoPipeline',
    {
      ...video,
      repoId: 'Wan-AI/Wan2.2-I2V-A14B-Diffusers',
      revision: '596658fd9ca6b7b71d5057529bbf319ecbc61d74',
      dtype: 'bfloat16',
      task: 'image_to_video',
      paths: [
        ...common,
        'modules/DiffusersVideo/main.py',
        'modules/DiffusersVideo/wan_vace.py',
        'modules/Video/main.py',
        'modules/Image/main.py',
      ].sort(),
      digest: '5f067ac37d7d2ea5e852b33067b79a262e7f8dfaa6e7676c56bb75ad45bf7eb9',
    },
  ],
  // 0c01d799 explicitly assembles safetensor prior, renderer and encoder.
  [
    'ShapEPipeline',
    {
      repoId: 'openai/shap-e',
      revision: '7bd337afdea1c17842e1c3cc45c4e268356dba40',
      module: 'modules.DiffusersThreeD',
      media: 'video',
      dtype: 'float16',
      task: 'text_to_3d',
      generate: 'GenerateRenderedArtifact',
      output: 'video',
      paths: [...common, 'modules/DiffusersThreeD/main.py', 'modules/Video/main.py'].sort(),
      digest: 'b2ea823fcfb9edd257c191b8bd1ca9c10bcf61d6daaab0c474b87bc46f0b216b',
    },
  ],
  ['AudioLDM2Pipeline', { ...audio, task: 'text_to_audio' }],
  ['CogVideoXPipeline', { ...video, task: 'text_to_video' }],
  ['CogVideoXVideoToVideoPipeline', { ...video, task: 'video_to_video' }],
]);
export const hasReviewedDirectAV = (modelType) => profiles.has(modelType);

export const requiresColdPlacement = (modelType) => profiles.get(modelType)?.requireColdPlacement === true;

// In 71fbc04b, a family change with any cached node/model/component always
// clears all caches. Accept either an empty cache or its successful release.
// A missing first-family value cannot establish the same fact.
function coldFamilyChange(prep, receipt) {
  if (
    !prep.previousModelFamily ||
    prep.previousModelFamily === prep.incomingModelFamily ||
    prep.resourceRecipeChanged !== true ||
    prep.residentRecipeReusable !== false ||
    prep.incomingModelFamily !== receipt.modelType
  )
    return false;
  if (!prep.performed) return prep.performed === false && prep.reasons?.length === 0 && prep.cleanup === null;
  const cleanup = prep.cleanup;
  return (
    prep.performed === true &&
    prep.reasons?.includes(
      'model family changed from ' + prep.previousModelFamily + ' to ' + prep.incomingModelFamily,
    ) &&
    cleanup?.errors?.length === 0 &&
    cleanup.released?.nodes > 0 &&
    cleanup.released.models > 0
  );
}

export function integratedMotionRun(receipt) {
  const profile = profiles.get(receipt.modelType);
  return (
    !!profile?.motion &&
    receipt.task === profile.task &&
    receipt.workflowId === receipt.modelType + ':' + profile.task &&
    receipt.modelSet?.length === (profile.control ? 3 : 2)
  );
}

export function integratedMotionBase(receipt, params) {
  if (!integratedMotionRun(receipt)) return null;
  const { repoId, revision, motion, control } = profiles.get(receipt.modelType);
  const primary = receipt.modelSet.find((m) => m.repoId === repoId && m.revision === revision);
  const auxiliary = receipt.modelSet.find((m) => m.repoId === motion.repoId && m.revision === motion.revision);
  const selection = params.motion_adapter_id;
  const pin = params.motion_adapter_revision;
  if (control && !receipt.modelSet.some((m) => m.repoId === control.repoId && m.revision === control.revision))
    return null;
  if (
    !primary ||
    !auxiliary ||
    selection?.value?.source !== 'hub' ||
    selection.value.value !== motion.repoId ||
    selection.sourceId ||
    pin?.value !== motion.revision ||
    pin.sourceId
  )
    return null;
  return primary;
}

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
  const model = profile.motion
    ? integratedMotionBase(receipt, graph.nodes[loaderId]?.params ?? {})
    : receipt.modelSet[0];
  if (
    model?.repoId !== profile.repoId ||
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
  if (
    profile.requireColdPlacement &&
    (receipt.backendSourceFingerprint !==
      'sha256:backend-source-v1:b29a5b0d317aaa781ae2a5205b46b518eea5a3d68a214eb0968dba4ac0660af7' ||
      !coldFamilyChange(task.runtimePreparation, receipt))
  )
    return false;
  const graphNodes = Object.entries(graph.nodes);
  const expectedCount =
    { video_to_video: 7, image_to_video: 6, character_animate: 8, control_to_video: 8, control_video_to_video: 10 }[
      profile.task
    ] ?? 5;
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
  const generate = owner(profile.module, profile.generate ?? 'Generate');
  const terminal = owner(profile.media === 'audio' ? 'modules.Audio' : 'modules.Video', profile.export ?? 'Export');
  const steps = generate?.node.params[profile.media === 'audio' ? 'stable_audio_steps' : 'num_inference_steps'];
  const observedSteps = generate?.fields?.num_inference_steps;
  const precedes = (from, to) => graph.paths[0].indexOf(from) < graph.paths[0].indexOf(to);
  if (
    !loader ||
    !generate ||
    !terminal ||
    loader.id !== loaderId ||
    output.nodeId !== terminal.id ||
    loader.node.params.dtype?.value !== profile.dtype ||
    !precedes(loader.id, generate.id) ||
    !precedes(generate.id, terminal.id) ||
    !connected(generate.node, 'pipeline', loader.id, 'pipeline') ||
    !connected(
      terminal.node,
      profile.media,
      generate.id,
      profile.output ?? (profile.media === 'audio' ? 'audio' : 'video_out'),
    ) ||
    !Number.isSafeInteger(steps?.value) ||
    steps.value < 1 ||
    steps.sourceId ||
    observedSteps?.source !== 'literal' ||
    observedSteps.value !== steps.value ||
    output.steps !== steps.value
  )
    return false;
  if (
    profile.export === 'ExportWithAudio' &&
    (!connected(terminal.node, 'audio', generate.id, 'audio') || !receipt.decodedOutput.audio?.hash)
  )
    return false;
  if (profile.task === 'text_to_3d')
    return (
      task.phase_timings.generating > 0 &&
      loader.node.params.mode?.value === profile.task &&
      !loader.node.params.mode.sourceId
    );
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
  if (profile.task === 'character_animate') {
    const image = owner('modules.Image', 'Load');
    const bindings = receipt.videoConditionBindings;
    if (
      !image ||
      image.id !== receipt.inputBinding?.nodeId ||
      !connected(generate.node, 'reference_images', image.id, 'image') ||
      !Array.isArray(bindings) ||
      bindings.length !== 2
    )
      return false;
    return ['face_video', 'pose_video'].every((port) => {
      const binding = bindings.find((b) => b.consumerPort === port);
      const input = graph.nodes[binding?.nodeId];
      return (
        input?.module === 'modules.Video' &&
        input.action === 'Load' &&
        precedes(binding.nodeId, generate.id) &&
        connected(generate.node, port, binding.nodeId, 'video')
      );
    });
  }
  if (profile.task === 'image_to_video') {
    const image = owner('modules.Image', 'Load');
    return (
      !!image &&
      image.id === receipt.inputBinding?.nodeId &&
      precedes(image.id, generate.id) &&
      connected(generate.node, 'reference_images', image.id, 'image')
    );
  }
  if (profile.control) {
    const edge = owner('modules.VideoConditioning', 'EdgePreprocessor');
    if (!edge || !connected(generate.node, 'control_video', edge.id, 'output')) return false;
    const normalizedInput = (target, port, binding) => {
      const normalizerId = target.params?.[port]?.sourceId;
      const normalized = graph.nodes[normalizerId];
      const source = graph.nodes[binding?.nodeId];
      return (
        normalized?.module === 'modules.VideoConditioning' &&
        normalized.action === 'Normalize' &&
        source?.module === 'modules.Video' &&
        source.action === 'Load' &&
        connected(target, port, normalizerId, 'output') &&
        connected(normalized, 'video', binding.nodeId, 'video') &&
        precedes(binding.nodeId, normalizerId) &&
        precedes(normalizerId, generate.id)
      );
    };
    if (!normalizedInput(edge.node, 'video', receipt.guideBinding)) return false;
    return profile.task === 'control_to_video'
      ? receipt.inputBinding?.nodeId === receipt.guideBinding.nodeId
      : receipt.inputBinding?.nodeId !== receipt.guideBinding.nodeId &&
          normalizedInput(generate.node, 'video', receipt.inputBinding);
  }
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
