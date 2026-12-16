import type { BlockInstanceV2 } from '../studio/blockSchemaV2';
import type { NodeData, NodeParams } from '../stores/useNodeStore';
import type { OperationContract } from './operationContracts';

type Presentation = { label: string; previous: string[]; imageGeneration?: true };

/** Presentation only. Never replace execution identities or infer an operation
 * from a substring in its class name. Unrecognized and user-defined titles stay intact. */
const PRESENTATIONS: Record<string, Presentation> = {
  'modules.Audio.Load': { label: 'Load Audio', previous: ['Load'] },
  'modules.Image.Load': { label: 'Load Image', previous: ['Load'] },
  'modules.Video.Load': { label: 'Load Video', previous: ['Load'] },
  'modules.ModularDiffusers.ModelsLoader': {
    label: 'Load Modular Components',
    previous: ['Load Models', 'Load model', 'Diffusers.LoadPipeline'],
  },
  'modules.ModularDiffusers.AutoModelLoader': { label: 'Load Model Component', previous: ['Load Model'] },
  'modules.ModularDiffusers.WorkflowJointAVReferenceAssembler': {
    label: 'Add Ordered Media Reference',
    previous: ['Add Ordered Video or Audio Reference'],
  },
  'modules.DiffusersImage.LoadPipeline': {
    label: 'Load Image Pipeline',
    previous: ['Load Diffusers Image Pipeline', 'Load pipeline', 'Load Models', 'Diffusers.LoadPipeline'],
  },
  'modules.DiffusersAudio.LoadPipeline': {
    label: 'Load Audio Pipeline',
    previous: ['Load Diffusers Audio Pipeline', 'Load pipeline', 'Load Models', 'Diffusers.LoadPipeline'],
  },
  'modules.DiffusersVideo.LoadPipeline': {
    label: 'Load Video Pipeline',
    previous: ['Load Diffusers Video Pipeline', 'Load pipeline', 'Load Models', 'Diffusers.LoadPipeline'],
  },
  'modules.DiffusersThreeD.LoadPipeline': {
    label: 'Load 3D Pipeline',
    previous: ['Load Diffusers 3D Pipeline', 'Load 3D pipeline', 'Diffusers.LoadPipeline'],
  },
  'modules.DiffusersVideo.WanVACELoadPipeline': {
    label: 'Load Wan VACE Pipeline',
    previous: ['Load Wan VACE', 'Load pipeline'],
  },
  'modules.DiffusersImage.Generate': {
    label: 'Generate Image',
    previous: ['Diffusers Image Generate', 'Generate image', 'Diffusers.Generate'],
  },
  'modules.DiffusersAudio.Generate': {
    label: 'Generate Audio',
    previous: ['Diffusers Audio Generate', 'Generate audio', 'Diffusers.GenerateAudio'],
  },
  'modules.DiffusersImage.LoadAdapter': {
    label: 'Load Image Adapter',
    previous: ['Load Diffusers Image Adapter', 'Load adapter'],
  },
  'modules.DiffusersAudio.LoadAdapter': {
    label: 'Load Audio LoRA',
    previous: ['Load Diffusers Audio LoRA'],
  },
  'modules.DiffusersThreeD.GenerateRenderedArtifact': {
    label: 'Render 3D Orbit',
    previous: ['Diffusers 3D Rendered Generate', 'Render 3D orbit', 'Diffusers.Generate3D'],
  },
  'modules.Video.LyricOverlay': {
    label: 'Add Timed Lyrics',
    previous: ['Timed Lyric Overlay', 'Add timed lyrics'],
  },
  'modules.DiffusersImage.UnconditionalGenerate': {
    label: 'Generate Unconditional Image',
    previous: ['Diffusers Unconditional Image Generate', 'Sample image'],
    imageGeneration: true,
  },
  'modules.DiffusersImage.ControlGenerate': {
    label: 'Generate Image with Control',
    previous: ['Diffusers Control Generate', 'Generate image', 'Diffusers.Control'],
    imageGeneration: true,
  },
  'modules.DiffusersImage.Edit': {
    label: 'Edit Image',
    previous: ['Diffusers Image Edit', 'Edit image', 'Diffusers.Edit'],
    imageGeneration: true,
  },
  'modules.DiffusersImage.ControlEdit': {
    label: 'Edit Image with Control',
    previous: ['Diffusers Control Edit', 'Edit image', 'Diffusers.ControlEdit'],
    imageGeneration: true,
  },
  'modules.DiffusersImage.Inpaint': {
    label: 'Inpaint Image',
    previous: ['Diffusers Image Inpaint', 'Inpaint', 'Diffusers.Inpaint'],
    imageGeneration: true,
  },
  'modules.DiffusersImage.ControlInpaint': {
    label: 'Inpaint Image with Control',
    previous: ['Diffusers Control Inpaint', 'Edit image', 'Diffusers.ControlInpaint'],
    imageGeneration: true,
  },
  'modules.DiffusersImage.LayerDecompose': {
    label: 'Decompose Image Layers',
    previous: ['Diffusers Layer Decompose'],
  },
  'modules.DiffusersImage.PredictMap': { label: 'Predict Image Map', previous: ['Diffusers Predict Map'] },
  'modules.DiffusersImage.OutpaintCanvas': {
    label: 'Prepare Outpaint Canvas',
    previous: ['Outpaint Canvas', 'Edit image'],
  },
  'modules.Audio.Preview': { label: 'Preview Audio', previous: ['Preview'] },
  'modules.Image.Preview': { label: 'Preview Image', previous: ['Preview'] },
  'modules.ModularDiffusers.LatentsPreview': {
    label: 'Preview 4-Channel Latent',
    previous: ['Latents Preview', 'Preview Latents', 'Preview'],
  },
  'modules.Audio.Export': { label: 'Export Audio', previous: ['Export'] },
  'modules.Image.Save': { label: 'Save Image', previous: ['Export'] },
  'modules.Primitive.ExportData': { label: 'Export Data', previous: ['Export'] },
  'modules.Video.Export': { label: 'Export Video', previous: ['Export'] },
  'modules.Video.ExportAsset': { label: 'Export Video Asset', previous: ['Export Retained Video Asset', 'Export'] },
  'modules.Spandrel.Upscaler': { label: 'Upscale Image or Video', previous: ['Upscale with model'] },
  'modules.DiffusersVideo.Generate': {
    label: 'Generate Video',
    previous: ['Diffusers Video Generate', 'Generate video', 'Diffusers.Generate'],
  },
  'modules.DiffusersVideo.GenerateShotJob': {
    label: 'Generate Video Shot',
    previous: ['Generate Video Shot Job', 'Generate video'],
  },
  'modules.DiffusersVideo.WanVACEGenerate': {
    label: 'Generate Video with Wan VACE',
    previous: ['Wan VACE Generate', 'Generate video'],
  },
  'modules.DiffusersVideo.GenerateSequence': {
    label: 'Generate Video Sequence',
    previous: ['Diffusers Video Generate Sequence', 'Generate video sequence'],
  },
  'modules.DiffusersVideo.GenerateVideoAudio': {
    label: 'Generate Video and Audio',
    previous: ['Diffusers Video + Audio Generate', 'Generate video + audio', 'Diffusers.Generate'],
  },
};

// The generic loader can serve distinct workflow inputs. Use the authored
// role when present; its generic catalog entry carries no workflow role.
const MEDIA_ROLE_CAPTIONS: Record<string, Record<string, string>> = {
  'modules.Image.Load': {
    loadImage: 'Source Image',
    loadMask: 'Mask',
    loadControlImage: 'Control Image',
    loadIPAdapterImage: 'Reference Image',
    loadLastImage: 'Last Frame',
  },
  'modules.Audio.Load': { loadAudio: 'Source Audio', loadReferenceAudio: 'Reference Audio' },
  'modules.Video.Load': {
    loadVideo: 'Source Video',
    loadReferenceVideo: 'Reference Video',
    loadControlVideo: 'Control Video',
    loadMaskVideo: 'Mask Video',
    loadPoseVideo: 'Pose Video',
    loadFaceVideo: 'Face Video',
    loadBackgroundVideo: 'Background Video',
  },
};

export function mediaRoleCaption(identity: string, role: unknown) {
  const caption = typeof role === 'string' ? MEDIA_ROLE_CAPTIONS[identity]?.[role] : undefined;
  return typeof caption === 'string' ? caption : undefined;
}

const MEDIA_DIMENSION_LABELS = { width: ['width', 'Width'], height: ['height', 'Height'] } as const;
const MODEL_LOADER_LABELS = {
  model_id: ['Model', 'Model checkpoint'],
  model: ['Model', 'Loaded model'],
  pipeline: ['Model', 'Loaded model'],
} as const;
const FILE_EXPORT_LABELS = { filename: ['File', 'Output filename'], file: ['File', 'Saved file'] } as const;

const FIELD_PRESENTATIONS: Record<string, Record<string, readonly [string, string]>> = {
  'modules.Audio.Export': FILE_EXPORT_LABELS,
  'modules.Primitive.ExportData': FILE_EXPORT_LABELS,
  'modules.HuggingFaceSpeech.LoadSpeechRecognitionModel': MODEL_LOADER_LABELS,
  'modules.HuggingFaceSpeech.LoadCTCSpeechRecognitionModel': MODEL_LOADER_LABELS,
  'modules.HuggingFaceTransformers.LoadTextGenerationModel': MODEL_LOADER_LABELS,
  'modules.HuggingFaceTransformers.LoadImageTextToTextModel': MODEL_LOADER_LABELS,
  'modules.HuggingFaceTransformers.LoadAnyToAnyModel': MODEL_LOADER_LABELS,
  'modules.HuggingFaceTransformers.LoadDepthEstimationModel': MODEL_LOADER_LABELS,
  'modules.ImageOperations.ImageChannels': { output: ['Selected Channel', 'Channel image'] },
  'modules.Image.ImageGrid': { column_count: ['Columns', 'Actual columns'] },
  'modules.WorkflowControl.FanOut': { count: ['Branches', 'Branch count'] },
  'modules.Audio.TrimPad': { duration: ['Duration', 'Actual duration (s)'] },
  'modules.Image.Load': MEDIA_DIMENSION_LABELS,
  'modules.Video.Load': { ...MEDIA_DIMENSION_LABELS, frames: ['frames', 'Frames'] },
  'modules.Image.Merge': {
    image_from: ['Image From', 'Overlay image'],
    image_to: ['Image To', 'Base image'],
    output: ['Output', 'Composite image'],
  },
  'modules.Image.ApplyMask': { output: ['Output', 'Masked image'] },
  'modules.Image.Compare': {
    image_1: ['Image From', 'Before image'],
    image_2: ['Image To', 'After image'],
  },
  'modules.Image.Preview': {
    preview: ['Preview', 'Image preview'],
    export: ['Export', 'Image indices'],
    device: ['Device', 'Decode device'],
    image: ['Image', 'Image or latents'],
    filtered: ['Selected image', 'Selected images'],
  },
  'modules.Video.FrameExtract': { fps: ['FPS', 'Frame-list FPS'] },
  'modules.VideoConditioning.FirstLastFrames': {
    video: ['Video', 'Source video'],
    first: ['First', 'First frame'],
    last: ['Last', 'Last frame'],
    references: ['References', 'Frame pair'],
  },
  'modules.VideoConditioning.Normalize': {
    video: ['Video', 'Source frames'],
    num_frames: ['Frames', 'Target frames'],
    output: ['Video', 'Normalized video'],
    frames_out: ['Frames', 'Actual frame count'],
  },
  'modules.ModularDiffusers.Scheduler': {
    scheduler_in: ['Scheduler', 'Base scheduler'],
    scheduler: ['Scheduler', 'Scheduler type'],
    scheduler_out: ['Scheduler', 'Configured scheduler'],
  },
  'modules.ModularDiffusers.Guider': {
    guider: ['Guider', 'Guidance type'],
    guider_out: ['Guider', 'Configured guider'],
  },
  'modules.ModularDiffusers.ModelsLoader': {
    lora_list: ['Lora', 'LoRA adapters'],
    quant_config: ['Quant Config', 'Quantization'],
    unet: ['Denoise Model', 'Denoiser override'],
    vae: ['VAE', 'VAE override'],
    unet_out: ['Denoise Model', 'Loaded denoiser'],
    vae_out: ['VAE', 'Loaded VAE'],
  },
  'modules.DiffusersRuntime.ApplyPipelineRuntimeConfig': {
    configured_pipeline: ['Pipeline', 'Configured pipeline'],
  },
  'modules.DiffusersImage.LoadAdapter': { output: ['Pipeline', 'Adapted pipeline'] },
  'modules.Video.MuxAudioAsset': {
    fit: ['Duration', 'Audio fit'],
    duration_seconds: ['Duration', 'Measured duration (s)'],
  },
  'modules.DiffusersAudio.Generate': {
    stable_audio_steps: ['Stable Audio Steps', 'Steps'],
    stable_audio_guidance: ['Stable Audio Guidance', 'Guidance'],
    sample_rate: ['Sample Rate', 'Requested sample rate'],
    sample_rate_out: ['Sample Rate', 'Actual sample rate'],
    duration_seconds: ['Duration', 'Actual duration (s)'],
  },
  'modules.Audio.FitDuration': {
    target_sample_rate: ['Target SR', 'Target sample rate'],
  },
  'modules.Audio.ProcessAudio': { max_adjustment_db: ['Maximum Loudness Adjustment', 'Max gain change (dB)'] },
};

const MEASURED_DIMENSION_ACTIONS = new Set([
  'modules.DiffusersImage.Generate',
  'modules.DiffusersImage.Edit',
  'modules.DiffusersImage.Inpaint',
  'modules.DiffusersImage.ControlGenerate',
  'modules.DiffusersImage.ControlEdit',
  'modules.DiffusersImage.ControlInpaint',
  'modules.DiffusersImage.LayerDecompose',
  'modules.DiffusersImage.Denoise',
  'modules.DiffusersImage.DecodeLatents',
  'modules.DiffusersVideo.Generate',
  'modules.DiffusersVideo.GenerateVideoAudio',
  'modules.DiffusersVideo.GenerateSequence',
  'modules.DiffusersVideo.Denoise',
]);

/** A projected stage keeps the original control/socket identity even when its author changes the caption. */
export function boundStageField(field: NodeParams, instance: BlockInstanceV2 | undefined) {
  const binding = field.fieldOptions?.blockBindingV2 as { nodeId?: unknown; fieldOrPortId?: unknown } | undefined;
  if (!instance || !binding || typeof binding.fieldOrPortId !== 'string') return;
  const source = instance.effectiveGraph.nodes.find((item) => item.nodeId === binding.nodeId);
  if (source)
    return { identity: String(source.data.module) + '.' + String(source.data.action), key: binding.fieldOrPortId };
}

export function visualStageModeCaption(mode: string, title: string, params: Record<string, NodeParams>) {
  if (
    mode !== title &&
    !Object.values(params).some(
      (field) => field.display === 'ui_label' && !field.hidden && (field.value ?? field.default) === mode,
    )
  )
    return mode;
}

// Saved, admitted Block hashes include the original Python schema. New wording
// belongs to the display layer and never enters those contracts.
const imagePreviewHelp = new Map<string | null, string>([
  [null, 'Preview images and pass the full batch or selected images to the next node.'],
  ['vae', 'Connect the model’s VAE to turn latent input into images.'],
  ['device', 'Device that runs the VAE when decoding latents.'],
  ['image', 'Connect one image, a batch of images, or latents from a generation stage.'],
  ['preview', 'Displays every image in the batch.'],
  ['output', 'Sends every previewed image to the next node in its original order.'],
  [
    'export',
    'Choose which images appear at Selected images. Use 0 for the first image, separate positions with commas, or leave blank for all images.',
  ],
  ['filtered', 'Sends the images chosen by Image indices in the order you entered.'],
]);

export function nodeHelpDescription(identity: string, key: string | null, saved?: string, current?: string) {
  if (identity === 'modules.ModularDiffusers.DynamicBlockNode' && !saved && !current) {
    if (key === null)
      return 'Inspect the inputs and outputs of a reviewed Modular Diffusers block. Choose its repository and exact commit, then select Preview Custom Block Contract to load the interface. Run executes the configured graph.';
    if (key === 'doc') return 'Documentation supplied by the configured pipeline block.';
  }
  if (identity !== 'modules.Image.Preview') return saved || current;
  const old =
    key === null
      ? 'Preview an image'
      : key === 'export'
        ? 'Export the image at the given index. Leave empty to export all images.'
        : undefined;
  return [saved, current].find((text) => text && text !== old) || imagePreviewHelp.get(key);
}

/** Improve built-in captions at render time while keeping authored aliases and field IDs. */
export function nodeFieldDisplayLabel(identity: string, field: string, label: string): string {
  if (identity === 'modules.ModularDiffusers.ModelsLoader' && field === 'reviewed_variant' && label === 'Model')
    return 'Checkpoint variant';
  if (
    (identity === 'modules.Video.Compose' || identity === 'modules.Video.ExportWithAudio') &&
    field === 'duration_seconds' &&
    (label === field || label === 'Duration_seconds')
  )
    return 'Duration (seconds)';
  const presentation = FIELD_PRESENTATIONS[identity]?.[field];
  if (presentation && (presentation[0] === label || (identity === 'modules.Image.Preview' && label === field)))
    return presentation[1];
  if (MEASURED_DIMENSION_ACTIONS.has(identity)) {
    if (field === 'width_out' && label === 'Width') return 'Actual width';
    if (field === 'height_out' && label === 'Height') return 'Actual height';
    if (field === 'frames_out' && label === 'Frames') return 'Actual frame count';
  }
  return label;
}

/** Built-in composite metadata carries an exact runtime key, not a user title. */
export function builtinNodeDisplayLabel(identity: string, fallback: string) {
  return PRESENTATIONS[identity]?.label ?? fallback;
}

/** Give distinct built-in image tasks their own caption when the backend
 * binds them to the shared generation operation. */
export function imageActionCaption(operation: Pick<OperationContract, 'nodeKey' | 'operationId' | 'task'>) {
  if (operation.operationId !== 'diffusion.generate_image') return undefined;
  const presentation = PRESENTATIONS[operation.nodeKey];
  if (!presentation?.imageGeneration) return undefined;
  if (operation.nodeKey === 'modules.DiffusersImage.Inpaint' && operation.task === 'outpaint') return 'Outpaint Image';
  return presentation.label;
}

export function nodeDisplayLabel(
  node: Pick<NodeData, 'module' | 'action' | 'label' | 'operationAuthoring' | 'studioRole'>,
): string {
  const identity = `${node.module}.${node.action}`;
  const presentation = PRESENTATIONS[identity];
  const roleLabel = mediaRoleCaption(identity, node.studioRole);
  if (
    presentation &&
    typeof roleLabel === 'string' &&
    (!node.label ||
      node.label === identity ||
      node.label === presentation.label ||
      presentation.previous.includes(node.label))
  ) {
    return roleLabel;
  }
  const operation = node.operationAuthoring?.operation;
  if (node.operationAuthoring && node.label) {
    // The starter derives this default from the shared operation ID. Refine
    // that caption without rewriting it or overriding a distinct saved title.
    if (node.label === 'Generate Image' && operation?.nodeKey === identity)
      return imageActionCaption(operation) ?? node.label;
    return node.label;
  }
  if (presentation && (!node.label || node.label === identity || presentation.previous.includes(node.label)))
    return presentation.label;
  return node.label || `${node.module}.${node.action}`;
}

export function nodeSearchAliases(node: Pick<NodeData, 'module' | 'action'>): string[] {
  return PRESENTATIONS[`${node.module}.${node.action}`]?.previous ?? [];
}
