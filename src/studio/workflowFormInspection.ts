import type { Edge } from '@xyflow/react';
import type { CustomNodeType } from '../stores/useFlowStore';
import { unpackVisualOperationGroups } from '../workflow/visualOperationGroupProjection';
import {
  DEFAULT_STUDIO_FORM,
  DDPM_CIFAR10_REVISION,
  CONSISTENCY_IMAGENET64_REVISION,
  JANUS_PRO_1B_REVISION,
  QWEN_OUTPAINT_CANVAS_NODE_KEY,
  STUDIO_MODEL_PROFILES,
  getDefaultModeForModel,
  getFormDefaultsForMode,
  isModelCompatibleWithMode,
  normalizeStudioOffloadMode,
} from './modelProfiles';
import { normalizeStudioResourceMode } from './resourcePlanner';
import type { StudioFormState, StudioMode, StudioModelType } from './types';

export type NodeLike = {
  id?: string;
  type?: string;
  data?: {
    type?: string;
    module?: string;
    action?: string;
    category?: string;
    studioRole?: string;
    studioOwned?: boolean;
    params?: Record<string, { value?: unknown; default?: unknown; isConnected?: boolean }>;
  };
};

const MODEL_TYPES = Object.keys(STUDIO_MODEL_PROFILES) as StudioModelType[];

export function isNodeLike(value: unknown): value is NodeLike {
  return Boolean(value && typeof value === 'object' && 'data' in value);
}

function isStudioModelType(value: unknown): value is StudioModelType {
  return typeof value === 'string' && MODEL_TYPES.includes(value as StudioModelType);
}

export function paramValue(node: NodeLike | undefined, candidates: string[]) {
  if (!node?.data?.params) return undefined;
  for (const key of candidates) {
    const param = node.data.params[key];
    if (!param) continue;
    return param.value ?? param.default;
  }
  return undefined;
}

export function stringValue(value: unknown) {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object' && 'value' in value) {
    return String((value as { value?: unknown }).value ?? '');
  }
  return '';
}

function numberValue(value: unknown, fallback: number) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function boolValue(value: unknown, fallback: boolean) {
  return typeof value === 'boolean' ? value : fallback;
}

function arrayStringValue(value: unknown) {
  if (Array.isArray(value)) return value.map(String).filter(Boolean);
  const text = stringValue(value);
  return text ? [text] : [];
}

export function nodeKey(node: NodeLike) {
  return `${node.data?.module ?? ''}.${node.data?.action ?? ''}`;
}

export function isModelLoader(node: NodeLike) {
  return (
    [
      'models',
      'wanPipeline',
      'qwenPipeline',
      'qwenInpaintPipeline',
      'diffusersImagePipeline',
      'audioPipeline',
      'speechModel',
    ].includes(String(node.data?.studioRole)) ||
    ['ModelsLoader', 'LoadPipeline', 'LoadInpaintPipeline', 'LoadSpeechRecognitionModel', 'LoadAnyToAnyModel'].includes(
      String(node.data?.action),
    )
  );
}

function declaredModelType(nodes: NodeLike[], fallback: StudioModelType) {
  const explicit = nodes.map((node) => paramValue(node, ['model_type'])).find(isStudioModelType);
  if (explicit) return explicit;
  const pipelineClass = nodes.map((node) => paramValue(node, ['pipeline_class'])).find(isStudioModelType);
  if (pipelineClass) return pipelineClass;
  const repos = nodes.map((node) => stringValue(paramValue(node, ['repo_id', 'model_id', 'repo'])));
  // Several execution profiles may share weights. Retain matching authored
  // context rather than selecting a different profile from catalog order.
  if (repos.includes(STUDIO_MODEL_PROFILES[fallback].defaultRepo)) return fallback;
  return Object.values(STUDIO_MODEL_PROFILES).find((profile) => repos.includes(profile.defaultRepo))?.modelType;
}

// These reviewed checkpoints choose the image shape inside the sampler. A
// preferred size on a size-configurable pipeline is never a fixed shape.
const fixedSamplerRevisions = new Map<string, string>([
  ['DDPMPipeline', DDPM_CIFAR10_REVISION],
  ['DDIMPipeline', DDPM_CIFAR10_REVISION],
  ['ConsistencyModelPipeline', CONSISTENCY_IMAGENET64_REVISION],
  ['JanusForConditionalGeneration', JANUS_PRO_1B_REVISION],
]);

export function fixedImageWorkflowForm(
  nodes: CustomNodeType[],
  edges: Edge[],
  form: StudioFormState,
): StudioFormState | undefined {
  const isSampler = (node: NodeLike) =>
    ['modules.DiffusersImage.UnconditionalGenerate', 'modules.HuggingFaceTransformers.GenerateAnyToAny'].includes(
      nodeKey(node),
    );
  if (
    !nodes.some(
      (n) =>
        isSampler(n) ||
        n.data.blockInstanceV2?.effectiveGraph?.nodes?.some?.((child) => isNodeLike(child) && isSampler(child)),
    )
  )
    return;
  let graph;
  try {
    graph = unpackVisualOperationGroups({ nodes, edges }).graph;
  } catch {
    return;
  }
  const loaders = graph.nodes.filter(isModelLoader);
  const generators = graph.nodes.filter(isGenerationStage);
  if (loaders.length !== 1 || generators.length !== 1 || graph.nodes.some((n) => n.data.blockInstanceV2)) return;
  const loader = loaders[0]!;
  const sampler = generators[0]!;
  if (!isSampler(sampler)) return;
  const janus = nodeKey(sampler) === 'modules.HuggingFaceTransformers.GenerateAnyToAny';
  const port = janus ? 'model' : 'pipeline';
  const incoming = graph.edges.filter((e) => e.target === sampler.id && e.targetHandle === port);
  if (incoming.length !== 1 || incoming[0]?.source !== loader.id || incoming[0].sourceHandle !== port) return;
  const pipeline = stringValue(paramValue(loader, ['pipeline_class']));
  const revision = fixedSamplerRevisions.get(pipeline);
  const modelType = janus ? 'HuggingFaceAnyToAnyModel' : pipeline;
  if (!revision || !isStudioModelType(modelType) || paramValue(loader, ['revision']) !== revision) return;
  const mode = janus ? 'text_to_image' : 'unconditional_image';
  const selection = paramValue(loader, ['model_id']);
  const profile = STUDIO_MODEL_PROFILES[modelType];
  if (
    typeof selection !== 'object' ||
    !selection ||
    !('source' in selection) ||
    selection.source !== 'hub' ||
    stringValue(selection) !== profile.defaultRepo ||
    graph.edges.some(
      (e) =>
        (e.target === loader.id && ['model_id', 'revision', 'pipeline_class', 'mode'].includes(e.targetHandle ?? '')) ||
        (e.target === sampler.id && e.targetHandle === 'generation_mode'),
    )
  )
    return;
  if (
    janus
      ? nodeKey(loader) !== 'modules.HuggingFaceTransformers.LoadAnyToAnyModel' ||
        pipeline !== 'JanusForConditionalGeneration' ||
        paramValue(sampler, ['generation_mode']) !== 'image'
      : nodeKey(loader) !== 'modules.DiffusersImage.LoadPipeline' || paramValue(loader, ['mode']) !== mode
  )
    return;
  const inferred = inferStudioFormFromWorkflow([loader, sampler], form, graph.edges);
  const seed = paramValue(sampler, ['seed']);
  const serializedSeed = seed && typeof seed === 'object' && 'value' in seed ? seed.value : seed;
  return {
    ...form,
    modelType,
    mode,
    modelRepo: profile.defaultRepo,
    ...profile.defaultSize,
    dtype: inferred.dtype,
    device: inferred.device,
    autoOffload: inferred.autoOffload,
    offloadMode: inferred.offloadMode,
    steps: inferred.steps,
    seed:
      typeof serializedSeed === 'string' && /^\d+$/.test(serializedSeed) && Number.isSafeInteger(Number(serializedSeed))
        ? Number(serializedSeed)
        : inferred.seed,
    randomSeed: inferred.randomSeed,
  };
}

/** Package and local-storage snapshots can predate the current document schema. */
export function fixedImageSnapshotForm(snapshot: unknown, form: StudioFormState) {
  if (
    !snapshot ||
    typeof snapshot !== 'object' ||
    !('nodes' in snapshot) ||
    !('edges' in snapshot) ||
    !Array.isArray(snapshot.nodes) ||
    !Array.isArray(snapshot.edges) ||
    !snapshot.nodes.every((n) => isNodeLike(n) && typeof n.id === 'string' && n.data?.params) ||
    !snapshot.edges.every((e) => e && typeof e.source === 'string' && typeof e.target === 'string')
  )
    return;
  return fixedImageWorkflowForm(snapshot.nodes as CustomNodeType[], snapshot.edges, form);
}

// Preserve the published default and precedence when several processors occur in one graph.
const VIDEO_PROCESSOR = ['BuiltinVideoOperation', 'videoOperation', 'modules.Video.ProcessVideo'] as const;
const VIDEO_UPSCALER = ['SpandrelVideoUpscale', 'videoUpscaler', 'modules.Video.UpscaleVideo'] as const;
const PROCESSORS = [
  ['BuiltinDataOperation', 'dataOperation', 'modules.Text.ProcessText'],
  ['BuiltinAudioOperation', 'audioOperation', 'modules.Audio.ProcessAudio'],
  ['BuiltinImageOperation', 'imageOperation', 'modules.ImageOperations.ProcessImage'],
  VIDEO_PROCESSOR,
  VIDEO_UPSCALER,
  ['SpandrelImageUpscale', 'imageUpscaler', 'modules.Spandrel.Upscaler'],
] as const;

function findProcessor(nodes: NodeLike[], [, role, key]: (typeof PROCESSORS)[number]) {
  return nodes.find((node) => node.data?.studioRole === role || nodeKey(node) === key);
}

function inferModelType(nodes: NodeLike[], fallback: StudioFormState): StudioModelType {
  // A processing stage is not the generation model. Prefer the existing
  // loader declarations before the standalone-operation fallbacks, independent
  // of canvas order. This summary never changes the executable graph.
  const loadedModel = declaredModelType(nodes.filter(isModelLoader), fallback.modelType);
  if (loadedModel) return loadedModel;
  for (const processor of PROCESSORS) {
    if (findProcessor(nodes, processor)) return processor[0];
  }
  return declaredModelType(nodes, fallback.modelType) ?? fallback.modelType;
}

function inferMode(
  nodes: NodeLike[],
  modelType: StudioModelType,
  fallback: StudioFormState,
  speech: NodeLike | undefined,
): StudioMode {
  const roles = new Set(nodes.map((node) => String(node.data?.studioRole ?? '')));
  const keys = new Set(nodes.map(nodeKey));
  const hasRoleOrAction = (role: string, action: string) => roles.has(role) || keys.has(action);
  const processor = PROCESSORS.find(([type]) => type === modelType);
  if (processor) {
    const mode = stringValue(paramValue(findProcessor(nodes, processor), ['operation'])) as StudioMode;
    const modes = STUDIO_MODEL_PROFILES[processor[0]].modes;
    return modes.includes(mode) ? mode : modes[0]!;
  }
  if (
    modelType === 'ShapEPipeline' ||
    hasRoleOrAction('diffusersThreeDGenerate', 'modules.DiffusersThreeD.GenerateRenderedArtifact')
  ) {
    return 'text_to_3d';
  }
  const hasWan = keys.has('modules.DiffusersVideo.LoadPipeline') || keys.has('modules.DiffusersVideo.Generate');
  if (hasWan || modelType === 'WanVACEPipeline') {
    const authoredMode = nodes
      .filter((node) => node.data?.module === 'modules.DiffusersVideo')
      .map((node) => paramValue(node, ['mode']))
      .find(
        (value): value is StudioMode =>
          typeof value === 'string' && isModelCompatibleWithMode(modelType, value as StudioMode),
      );
    if (authoredMode) return authoredMode;
    if (roles.has('loadMaskVideo') || roles.has('alignMaskVideo')) return 'video_inpaint';
    if (roles.has('loadVideo') && roles.has('loadControlVideo')) return 'control_video_to_video';
    if (roles.has('loadControlVideo')) return 'control_to_video';
    if (roles.has('loadVideo')) return 'video_to_video';
    if (roles.has('loadImage')) return 'image_to_video';
    return 'text_to_video';
  }

  if (keys.has('modules.HuggingFaceTransformers.GenerateAnyToAny')) {
    const generateNode = nodes.find((node) => nodeKey(node) === 'modules.HuggingFaceTransformers.GenerateAnyToAny');
    if (stringValue(paramValue(generateNode, ['generation_mode'])) === 'image') return 'text_to_image';
    return keys.has('modules.Image.Load') ? 'image_to_text' : 'text_generation';
  }

  if (
    modelType === 'HuggingFaceImageTextToTextModel' ||
    hasRoleOrAction('transformersImageTextGenerate', 'modules.HuggingFaceTransformers.GenerateImageVideoText')
  ) {
    return 'image_to_text';
  }

  if (
    modelType === 'HuggingFaceTextGenerationModel' ||
    hasRoleOrAction('transformersTextGenerate', 'modules.HuggingFaceTransformers.GenerateText')
  ) {
    return 'text_generation';
  }

  if (
    modelType === 'HuggingFaceSpeechRecognitionModel' ||
    modelType === 'HuggingFaceCTCSpeechRecognitionModel' ||
    speech
  ) {
    if (modelType === 'HuggingFaceCTCSpeechRecognitionModel') return 'speech_to_text';
    return stringValue(paramValue(speech, ['task'])) === 'translate' ? 'speech_translation' : 'speech_to_text';
  }

  if (
    modelType === 'AceStepAudioPipeline' ||
    modelType === 'StableAudioPipeline' ||
    hasRoleOrAction('audioGenerate', 'modules.DiffusersAudio.Generate')
  ) {
    if (roles.has('loadAudio')) {
      const generateNode = nodes.find(
        (node) => node.data?.studioRole === 'audioGenerate' || nodeKey(node) === 'modules.DiffusersAudio.Generate',
      );
      const taskType = stringValue(paramValue(generateNode, ['task_type']));
      if (taskType === 'continuation') return 'audio_continuation';
      if (taskType === 'repaint') return 'audio_repaint';
      return 'audio_variation';
    }
    return 'text_to_audio';
  }

  if (modelType.startsWith('Flux') || keys.has('modules.DiffusersImage.LoadPipeline')) {
    if (hasRoleOrAction('diffusersUnconditionalGenerate', 'modules.DiffusersImage.UnconditionalGenerate'))
      return 'unconditional_image';
    if (hasRoleOrAction('diffusersPredictMap', 'modules.DiffusersImage.PredictMap')) return 'depth_estimation';
    if (hasRoleOrAction('diffusersImageLayerDecompose', 'modules.DiffusersImage.LayerDecompose'))
      return 'layer_decomposition';
    if (hasRoleOrAction('diffusersImageControlInpaint', 'modules.DiffusersImage.ControlInpaint'))
      return 'control_inpaint';
    if (hasRoleOrAction('diffusersImageControlEdit', 'modules.DiffusersImage.ControlEdit')) return 'control_edit_image';
    if (hasRoleOrAction('diffusersImageControl', 'modules.DiffusersImage.ControlGenerate')) return 'control_image';
    if (roles.has('outpaintCanvas') || hasRoleOrAction('qwenOutpaintCanvas', QWEN_OUTPAINT_CANVAS_NODE_KEY))
      return 'outpaint';
    if (hasRoleOrAction('diffusersImageInpaint', 'modules.DiffusersImage.Inpaint')) return 'inpaint';
    if (hasRoleOrAction('diffusersImageEdit', 'modules.DiffusersImage.Edit')) return 'edit_image';
    return 'text_to_image';
  }

  if (hasRoleOrAction('controlnet', 'modules.ModularDiffusers.Controlnet')) return 'control_image';
  if (hasRoleOrAction('qwenOutpaintCanvas', QWEN_OUTPAINT_CANVAS_NODE_KEY)) return 'outpaint';
  if (hasRoleOrAction('qwenInpaint', 'modules.DiffusersImage.Inpaint')) return 'inpaint';
  if (roles.has('applyMask') || hasRoleOrAction('loadMask', 'modules.Image.ApplyMask')) return 'inpaint';
  if (modelType === 'QwenImageLayeredModularPipeline') return 'layer_decomposition';
  if (modelType === 'QwenImageEditPlusModularPipeline') return 'multi_image_reference_edit';
  if (modelType === 'QwenImageEditModularPipeline') return 'edit_image';
  if (isModelCompatibleWithMode(modelType, fallback.mode)) return fallback.mode;
  return getDefaultModeForModel(modelType);
}

function isGenerationStage(node: NodeLike) {
  return (
    [
      'wanGenerate',
      'qwenGenerate',
      'qwenInpaint',
      'diffusersImageGenerate',
      'diffusersUnconditionalGenerate',
      'diffusersPredictMap',
      'diffusersImageEdit',
      'diffusersImageInpaint',
      'diffusersImageControl',
      'diffusersImageControlEdit',
      'diffusersImageControlInpaint',
      'diffusersImageLayerDecompose',
      'audioGenerate',
      'transcribeAudio',
    ].includes(String(node.data?.studioRole)) ||
    [
      'Generate',
      'UnconditionalGenerate',
      'PredictMap',
      'Inpaint',
      'Edit',
      'ControlGenerate',
      'ControlEdit',
      'ControlInpaint',
      'LayerDecompose',
      'TranscribeAudio',
      'TranscribeCTCAudio',
      'GenerateAnyToAny',
    ].includes(String(node.data?.action))
  );
}

export function inferStudioFormFromWorkflow(
  nodesInput: unknown[],
  fallback: StudioFormState = DEFAULT_STUDIO_FORM,
  edges: Edge[] = [],
): StudioFormState {
  const nodes = nodesInput.filter(isNodeLike);
  const transcribers = nodes.filter(
    (n) =>
      n.data?.studioRole === 'transcribeAudio' ||
      (n.data?.module === 'modules.HuggingFaceSpeech' &&
        ['TranscribeAudio', 'TranscribeCTCAudio'].includes(String(n.data.action))),
  );
  const modelWire =
    transcribers.length === 1 &&
    edges.find((e) => e.target === transcribers[0]?.id && e.targetHandle === 'model' && e.sourceHandle === 'model');
  const speechLoader =
    modelWire && nodes.find((n) => n.id === modelWire.source && n.data?.module === 'modules.HuggingFaceSpeech');
  const modelType =
    (speechLoader && declaredModelType([speechLoader], fallback.modelType)) || inferModelType(nodes, fallback);
  const mode = inferMode(nodes, modelType, fallback, transcribers[0]);
  const defaults = getFormDefaultsForMode(mode, modelType);
  const promptNode = nodes.find(
    (node) =>
      isGenerationStage(node) ||
      ['prompt', 'dataOperation'].includes(String(node.data?.studioRole)) ||
      ['EncodePrompt', 'EncodeInputs', 'ProcessText'].includes(String(node.data?.action)),
  );
  const denoiseNode = nodes.find((node) => node.data?.studioRole === 'denoise' || node.data?.action === 'Denoise');
  const modelNode =
    speechLoader ||
    nodes.find(isModelLoader) ||
    nodes.find(
      (node) =>
        ['imageUpscaler', 'videoUpscaler'].includes(String(node.data?.studioRole)) ||
        ['Upscaler', 'UpscaleVideo'].includes(String(node.data?.action)),
    );
  const quantizationNode = nodes.find(
    (node) => node.data?.studioRole === 'qwenQuantization' || node.data?.action === 'QuantizationConfigNode',
  );
  const generateNode = nodes.find((node) => isGenerationStage(node) || node.data?.action === 'Denoise');
  const outpaintNode = nodes.find(
    (node) =>
      node.data?.studioRole === 'outpaintCanvas' ||
      node.data?.studioRole === 'qwenOutpaintCanvas' ||
      nodeKey(node) === QWEN_OUTPAINT_CANVAS_NODE_KEY,
  );
  const loadImages = nodes.filter((node) => node.data?.action === 'Load' && nodeKey(node).startsWith('modules.Image.'));
  const loadVideos = nodes.filter((node) => node.data?.action === 'Load' && nodeKey(node).startsWith('modules.Video.'));
  const loadAudios = nodes.filter((node) => node.data?.action === 'Load' && nodeKey(node).startsWith('modules.Audio.'));
  const sourceVideoNode =
    loadVideos.find((node) => node.data?.studioRole === 'loadVideo') ??
    loadVideos.find(
      (node) =>
        !['loadControlVideo', 'loadMaskVideo', 'loadPoseVideo', 'loadFaceVideo', 'loadBackgroundVideo'].includes(
          String(node.data?.studioRole),
        ),
    );
  const maskVideoNode = loadVideos.find((node) => node.data?.studioRole === 'loadMaskVideo');
  const controlVideoNode = loadVideos.find((node) => node.data?.studioRole === 'loadControlVideo');
  const poseVideoNode = loadVideos.find((node) => node.data?.studioRole === 'loadPoseVideo');
  const faceVideoNode = loadVideos.find((node) => node.data?.studioRole === 'loadFaceVideo');
  const backgroundVideoNode = loadVideos.find((node) => node.data?.studioRole === 'loadBackgroundVideo');
  const videoOperationNode = findProcessor(nodes, VIDEO_PROCESSOR);
  const videoUpscaleNode = findProcessor(nodes, VIDEO_UPSCALER);
  const operationVideos =
    videoOperationNode &&
    (videoOperationNode.data?.params?.source?.isConnected ||
      edges.some((edge) => edge.target === videoOperationNode.id && edge.targetHandle === 'source'))
      ? []
      : arrayStringValue(paramValue(videoOperationNode, ['videos']));
  const loadImageNode = loadImages.find((node) => node.data?.studioRole === 'loadImage') ?? loadImages[0];
  const loadControlImageNode = loadImages.find((node) => node.data?.studioRole === 'loadControlImage');
  const loadMaskNode = loadImages.find((node) => node.data?.studioRole === 'loadMask');
  const loadAudioNode = loadAudios.find((node) => node.data?.studioRole === 'loadAudio') ?? loadAudios[0];
  const loadReferenceAudioNode = loadAudios.find((node) => node.data?.studioRole === 'loadReferenceAudio');
  const sizeNode = generateNode ?? denoiseNode;
  const squareResolution = numberValue(paramValue(sizeNode, ['resolution']), defaults.width);
  const seed = paramValue(sizeNode, ['seed']);
  const seedObject = seed && typeof seed === 'object' ? (seed as { value?: unknown; isRandom?: unknown }) : null;
  const modelQuantizationMode = stringValue(paramValue(modelNode, ['quantization_mode']));
  const quantizationMode =
    modelQuantizationMode === 'bnb_4bit' ||
    modelQuantizationMode === 'bnb_8bit' ||
    modelQuantizationMode === 'quanto_float8' ||
    modelQuantizationMode === 'torchao_float8'
      ? modelQuantizationMode
      : stringValue(paramValue(quantizationNode, ['quant_type'])) === 'bnb_4bit'
        ? 'bnb_4bit'
        : defaults.quantizationMode;
  const autoOffload = boolValue(paramValue(modelNode, ['auto_offload']), defaults.autoOffload);
  const offloadMode = normalizeStudioOffloadMode(
    stringValue(paramValue(modelNode, ['offload_mode'])) || defaults.offloadMode,
  );

  return {
    ...fallback,
    ...defaults,
    mode,
    modelType,
    prompt: stringValue(paramValue(promptNode, ['prompt', 'source'])) || fallback.prompt,
    negativePrompt: stringValue(paramValue(promptNode, ['negative_prompt'])) || fallback.negativePrompt,
    width: numberValue(paramValue(sizeNode, ['width']), squareResolution),
    height: numberValue(paramValue(sizeNode, ['height']), squareResolution),
    seed: numberValue(seedObject?.value ?? seed, fallback.seed),
    randomSeed: boolValue(seedObject?.isRandom, fallback.randomSeed),
    steps: numberValue(paramValue(sizeNode, ['num_inference_steps', 'steps']), defaults.steps),
    guidanceScale: numberValue(
      paramValue(sizeNode, ['true_cfg_scale', 'guidance_scale', 'guidance']),
      defaults.guidanceScale,
    ),
    pagScale: numberValue(paramValue(sizeNode, ['pag_scale']), defaults.pagScale),
    pagAdaptiveScale: numberValue(paramValue(sizeNode, ['pag_adaptive_scale']), defaults.pagAdaptiveScale),
    processingResolution: numberValue(paramValue(sizeNode, ['processing_resolution']), defaults.processingResolution),
    matchInputResolution: boolValue(paramValue(sizeNode, ['match_input_resolution']), defaults.matchInputResolution),
    batchSize: numberValue(paramValue(sizeNode, ['batch_size']), defaults.batchSize),
    eta: numberValue(paramValue(sizeNode, ['eta']), defaults.eta),
    classLabel: numberValue(paramValue(sizeNode, ['class_label']), defaults.classLabel),
    resourceMode: normalizeStudioResourceMode(undefined),
    dtype: (stringValue(paramValue(modelNode, ['dtype'])) as StudioFormState['dtype']) || defaults.dtype,
    quantizationMode,
    device: stringValue(paramValue(modelNode, ['device'])) || defaults.device,
    autoOffload,
    offloadMode,
    strength: numberValue(paramValue(sizeNode, ['strength']), defaults.strength),
    layers: numberValue(paramValue(sizeNode, ['layers']), defaults.layers),
    outpaintLeft: numberValue(paramValue(outpaintNode, ['left']), defaults.outpaintLeft),
    outpaintRight: numberValue(paramValue(outpaintNode, ['right']), defaults.outpaintRight),
    outpaintTop: numberValue(paramValue(outpaintNode, ['top']), defaults.outpaintTop),
    outpaintBottom: numberValue(paramValue(outpaintNode, ['bottom']), defaults.outpaintBottom),
    outpaintOverlap: numberValue(paramValue(outpaintNode, ['overlap']), defaults.outpaintOverlap),
    outpaintFeather: numberValue(paramValue(outpaintNode, ['feather']), defaults.outpaintFeather),
    outpaintFillColor: stringValue(paramValue(outpaintNode, ['fill_color'])) || defaults.outpaintFillColor,
    referenceImages: arrayStringValue(paramValue(loadImageNode, ['file'])),
    referenceVideos: mode === 'video_stitch' || mode === 'video_tile' ? operationVideos : defaults.referenceVideos,
    maskImage: stringValue(paramValue(loadMaskNode, ['file'])),
    controlImage:
      stringValue(paramValue(loadControlImageNode, ['file'])) ||
      (mode === 'control_image' ? stringValue(paramValue(loadImageNode, ['file'])) : ''),
    sourceVideo:
      (['video_frame_extract', 'frame_interpolation', 'video_trim', 'video_reverse'].includes(mode)
        ? operationVideos[0]
        : '') ||
      (mode === 'video_upscale' ? stringValue(paramValue(videoUpscaleNode, ['video'])) : '') ||
      stringValue(paramValue(sourceVideoNode, ['file'])),
    maskVideo: stringValue(paramValue(maskVideoNode, ['file'])),
    controlVideo: stringValue(paramValue(controlVideoNode, ['file'])),
    ...(poseVideoNode && { poseVideo: stringValue(paramValue(poseVideoNode, ['file'])) }),
    ...(faceVideoNode && { faceVideo: stringValue(paramValue(faceVideoNode, ['file'])) }),
    ...(backgroundVideoNode && { backgroundVideo: stringValue(paramValue(backgroundVideoNode, ['file'])) }),
    sourceAudio: stringValue(paramValue(loadAudioNode, ['file'])),
    referenceAudio: stringValue(paramValue(loadReferenceAudioNode, ['file'])),
    speechLanguage:
      modelType === 'HuggingFaceCTCSpeechRecognitionModel'
        ? defaults.speechLanguage
        : stringValue(paramValue(generateNode, ['language'])) || defaults.speechLanguage,
    speechTimestamps:
      (stringValue(
        paramValue(generateNode, [
          modelType === 'HuggingFaceCTCSpeechRecognitionModel' && generateNode?.data?.action === 'TranscribeAudio'
            ? 'ctc_timestamps'
            : 'timestamps',
        ]),
      ) as StudioFormState['speechTimestamps']) || defaults.speechTimestamps,
    speechChunkSeconds: numberValue(paramValue(generateNode, ['chunk_length_seconds']), defaults.speechChunkSeconds),
    speechStrideSeconds: numberValue(paramValue(generateNode, ['stride_length_seconds']), defaults.speechStrideSeconds),
    lyrics: stringValue(paramValue(generateNode, ['lyrics'])) || defaults.lyrics,
    audioDuration: numberValue(paramValue(generateNode, ['audio_duration']), defaults.audioDuration),
    extensionDuration: numberValue(paramValue(generateNode, ['extension_duration']), defaults.extensionDuration),
    vocalLanguage: stringValue(paramValue(generateNode, ['vocal_language'])) || defaults.vocalLanguage,
    repaintingStart: numberValue(paramValue(generateNode, ['repainting_start']), defaults.repaintingStart),
    repaintingEnd: numberValue(paramValue(generateNode, ['repainting_end']), defaults.repaintingEnd),
    audioCoverStrength: numberValue(paramValue(generateNode, ['audio_cover_strength']), defaults.audioCoverStrength),
    shift: numberValue(paramValue(generateNode, ['shift']), defaults.shift),
    bpm: numberValue(paramValue(generateNode, ['bpm']), defaults.bpm),
    keyscale: stringValue(paramValue(generateNode, ['keyscale'])) || defaults.keyscale,
    timesignature: stringValue(paramValue(generateNode, ['timesignature'])) || defaults.timesignature,
    numFrames: numberValue(paramValue(generateNode, ['num_frames']), defaults.numFrames),
    fps: numberValue(
      paramValue(
        nodes.find((node) => node.data?.studioRole === 'videoExport' || nodeKey(node) === 'modules.Video.Export'),
        ['fps'],
      ) ?? paramValue(videoUpscaleNode, ['fps']),
      defaults.fps,
    ),
    conditioningScale: numberValue(paramValue(generateNode, ['conditioning_scale']), defaults.conditioningScale),
    guidanceScale2: numberValue(paramValue(generateNode, ['guidance_scale_2']), defaults.guidanceScale2),
    outputType:
      (stringValue(paramValue(generateNode, ['output_type'])) as StudioFormState['outputType']) || defaults.outputType,
    maxSequenceLength: numberValue(paramValue(generateNode, ['max_sequence_length']), defaults.maxSequenceLength),
    attentionKwargsJson:
      stringValue(paramValue(generateNode, ['attention_kwargs_json'])) || defaults.attentionKwargsJson,
  };
}
