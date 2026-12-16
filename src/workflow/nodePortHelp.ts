import type { NodeParams } from '../stores/useNodeStore';
import { connectionTypes } from '../theme/connectionTypeCompatibility';

// These are the wire payloads, not the individual model or pipeline classes.
const typedPurposes = new Map([
  ['diffusers_execution_recipe', 'Carries loading and memory settings for a compatible pipeline.'],
  [
    'diffusers_auto_model',
    'A loaded component for the corresponding model slot. Match its role to the receiving socket.',
  ],
  ['diffusers_control_components', 'Groups control models so that each can guide the same generation.'],
  ['diffusers_image_prompt_adapter', 'Configures how image references influence generation.'],
  ['custom_controlnet', 'Guides the model using a control image and its conditioning settings.'],
  ['custom_guider', 'Controls how predictions are combined at each sampling step.'],
  ['custom_lora', 'Adapter weights and settings to apply to a compatible base model.'],
  [
    'layers_config',
    'Selects the model blocks affected by guidance. Connect this to a compatible guider to list blocks.',
  ],
  ['generator', 'Seeds the random numbers used during generation. Reuse the seed to compare settings.'],
  ['prediction_map', 'The predicted values for each pixel. Use these for processing before display normalization.'],
  ['video_collection', 'A sequence of clips in the order supplied to the next stage.'],
]);
const resultDetails = new Map([
  ['channels', 'The number of audio channels in the result.'],
  ['clip_count', 'The number of clips in this sequence.'],
  ['column_count', 'The number of columns in the resulting grid.'],
  ['rows', 'The number of rows in the resulting grid.'],
  ['count', 'The number of items in this result.'],
  ['item_count', 'The number of items in the collection.'],
  ['job_count', 'The number of jobs in this plan.'],
  ['largest_shard_bytes', 'The size of the largest weights file in bytes.'],
  ['latent_tensor_bytes', 'The estimated minimum memory for the latent tensor in bytes.'],
  ['resident_weight_proxy_bytes', 'An estimate of the memory occupied by loaded weights in bytes.'],
  ['source_bytes', 'The size of the source files in bytes.'],
  ['weight_bytes', 'The size of the model weights in bytes.'],
  ['weight_floor_bytes', 'The estimated minimum memory for weights in bytes.'],
  ['parameter_count', 'The number of parameters in the model.'],
  ['rank', 'The highest adapter rank detected in the weights.'],
  ['removed_count', 'The number of assets removed by cleanup.'],
  ['overlap_frames', 'The number of frames shared by adjacent segments.'],
  ['seed', 'The starting seed used to reproduce this set of jobs.'],
  ['selected_index', 'The position of the chosen item, counting from zero.'],
  ['steps_out', 'The number of sampling steps for this shot.'],
  ['adjustment_db', 'The change in gain applied to the audio, in decibels.'],
  ['input_lufs', 'Integrated loudness before adjustment, in LUFS.'],
  ['output_lufs', 'Integrated loudness after adjustment, in LUFS.'],
  ['reference_lufs', 'The loudness of the reference audio used as the target, in LUFS.'],
  ['tempo_ratio', 'The playback speed multiplier used to match the requested duration.'],
  ['true_peak_dbfs', 'The estimated audio peak in decibels relative to full scale.'],
  ['guidance', 'How strongly generation follows the prompt for this shot.'],
  ['secondary_guidance', 'Guidance for the low-noise part of generation.'],
  ['condition_strength', 'How strongly the conditioning input influences this shot.'],
  ['active_mix', 'The selected adapters and their current blending weights.'],
  ['artifact_path', 'The local path to the generated weights or adapter.'],
  ['backend', 'The implementation selected to run this operation.'],
  ['compatibility', 'Reports whether the selected weights and base model can be used together.'],
  ['config_info', 'Describes the selected quantization settings.'],
  ['device', 'The hardware selected for this operation.'],
  ['estimate', 'The estimated resources needed for these settings. Actual use can vary.'],
  ['manifest', 'A record of the files or settings produced by this stage.'],
  ['negative', 'The prompt describing what to avoid in this shot.'],
  ['prompt', 'The prompt to use when generating this shot.'],
  ['title', 'The name of the selected shot.'],
  ['quantization', 'Reports the precision and compression of the model weights.'],
  ['recommendations', 'Suggested settings based on the inspected model and hardware.'],
  ['report', 'Details of the checks or changes made by this operation.'],
  ['resolved_artifact', 'Identifies the exact model artifact selected by the loader.'],
  ['selected_profile', 'The configuration chosen for the available hardware.'],
  ['shot_list_json', 'The shot descriptions as JSON, ready to save or pass to a planning stage.'],
  ['stretch_engine', 'The method used to change the audio duration.'],
  ['summary', 'A readable record of the effective settings for this operation.'],
  ['text', 'The generated text, ready to display or reuse as a prompt.'],
  ['audio_variations', 'Alternative audio results in generation order.'],
  ['branches', 'The values available to the separate branches of this workflow.'],
  ['confidence', 'A confidence score for each frame, in frame order.'],
  ['jobs', 'The ordered tasks and settings prepared for each run.'],
  ['layout', 'The position and size of each image tile.'],
  ['segments', 'The ordered segments produced by this operation.'],
  ['selected_indices', 'The original positions of the selected frames.'],
  ['timestamps', 'The time positions of the selected items.'],
  ['receipt', 'Identifies the loaded model and the settings used to load it.'],
  ['options', 'Attention settings to pass to a compatible sampling stage.'],
  ['result', 'The structured model result and its accompanying details.'],
  ['found', 'Whether the requested field exists in the input record.'],
  ['native_depth', 'The raw depth estimates before resizing or color mapping.'],
  ['batches', 'Groups of items in the order they appear in the input collection.'],
  ['combinations', 'One set of parameter values for each planned variation.'],
  ['component', 'The loaded model component for a compatible pipeline.'],
  ['configured_pipeline', 'The pipeline with the requested runtime settings applied.'],
  ['flattened', 'The nested items combined into a single ordered collection.'],
  ['item', 'The selected item, retaining its original data type.'],
  ['preset', 'The named settings to reuse in another operation.'],
  ['seeds', 'The ordered random seeds for the planned variations.'],
  ['transcript', 'The recognized speech and any timing information returned by the model.'],
  ['averaged_tensor', 'The element-by-element mean of the input tensors.'],
  ['merged_tensor', 'The values after blending the two input tensors.'],
  ['noisy_tensor', 'The tensor after adding the requested noise.'],
]);

// Stock schemas sometimes omit prose for common media and measurements. Exact
// field ids and payloads keep these explanations from overriding a custom role.
export function builtinPortPurpose(
  identity: string,
  key: string,
  type: NodeParams['type'],
  direction: 'input' | 'output',
) {
  if (!identity.startsWith('modules.')) return;
  const types = connectionTypes(type);
  const output = direction === 'output';
  const isMedia = (medium: string) => types.includes(medium) && types.every((t) => t === medium || t === 'string');
  if (output) {
    if (identity === 'modules.Image.Load' && key === 'source_hash' && types.includes('string'))
      return 'The SHA-256 fingerprint of each source file. Use it to check whether the file contents have changed.';
    if (key === 'file') {
      if (identity === 'modules.Audio.Export' && isMedia('audio'))
        return 'The path to the exported WAV file. Connect it to a stage that reads audio files.';
      if (identity === 'modules.Audio.Preview' && isMedia('audio'))
        return 'The path to the audio file used for playback.';
      if (identity.startsWith('modules.Video.') && isMedia('video'))
        return identity === 'modules.Video.Export'
          ? 'The path to the encoded video file, or a list of paths for a batch of clips.'
          : 'The path to the encoded video file for playback or reuse.';
      if (identity === 'modules.Primitive.ExportData') return 'The path to the saved JSON or text file.';
    }
    if (key === 'output' && identity === 'modules.Image.Save')
      return 'The path to the saved image, or a list of saved image files in batch order.';
    if (key === 'filename' && (identity === 'modules.Audio.Load' || identity === 'modules.Video.Load'))
      return 'The path to the media file read by this loader.';
    if (key === 'path' && identity === 'modules.MediaSource.LocalMedia')
      return 'The validated local media path for a downstream file input.';
    if (key === 'path' && ['modules.MediaSource.WebMedia', 'modules.MediaSource.YouTubeMedia'].includes(identity))
      return 'The local path to the downloaded media file for a downstream file input.';
    if (key === 'asset' && types.includes('video_asset'))
      return 'The video asset and its metadata for subsequent file-based editing or export.';
  }
  if (isMedia('image')) {
    if (['mask', 'mask_image', 'source_mask', 'alpha_mask'].includes(key))
      return 'Identifies the image regions selected for processing.';
    if (['control_image', 'conditioning_image', 'guide_image'].includes(key))
      return 'Provides the spatial guide that steers generation.';
    if (['reference', 'reference_image', 'reference_images', 'image_reference', 'ip_adapter_image'].includes(key))
      return 'Supplies visual features for the model to follow.';
    if (['first_image', 'first_frame'].includes(key)) return 'Sets the appearance of the opening frame.';
    if (['last_image', 'last_frame'].includes(key)) return 'Sets the appearance of the closing frame.';
    return output ? 'Image pixels available to preview, edit or save.' : 'Provides image pixels for this operation.';
  }
  if (isMedia('video')) {
    if (['mask', 'mask_video'].includes(key)) return 'Selects the regions to change in each video frame.';
    if (['control', 'control_video', 'conditioning_video', 'pose_video'].includes(key))
      return 'Provides the frame-by-frame structure or motion to follow.';
    return output
      ? 'Passes the video to another processing or export stage.'
      : 'Supplies the sequence of frames to process.';
  }
  if (isMedia('audio'))
    return output
      ? 'Passes audio samples to playback, processing or export.'
      : 'Supplies audio samples to this operation.';
  if (key === 'pipeline' || types.some((t) => t.endsWith('_diffusion_pipeline')))
    return output
      ? 'Pass the loaded model and its settings to a compatible generation or processing stage.'
      : 'Connect the loaded model to use for this operation.';
  if (key === 'source' && identity === 'modules.Primitive.ConnectedMedia')
    return 'Connect media or data to pass its value and type to the next stage.';
  if (types.includes('video') && types.includes('image')) {
    if (key === 'mask') return 'Select the regions to change with one mask image or a sequence of masks.';
    return output ? 'The upscaled image or sequence of frames.' : 'Supply a single image or a sequence of frames.';
  }
  if (
    !output &&
    types.some((t) => ['video_asset', 'video', 'video_collection', 'video_asset_collection'].includes(t))
  ) {
    if (key === 'videos' || key === 'clips') return 'Supply the clips in the order you want them assembled.';
    if (key === 'first') return 'The first clip, before the join.';
    if (key === 'second') return 'The second clip, after the join.';
    if (/^clip_\d+$/.test(key)) return 'The clip for position ' + key.slice(5) + ' in this sequence.';
    return 'Supply the source footage to process, either directly or from a compatible video stage.';
  }
  if (types.includes('custom_lora') && key === 'adapters') return 'One adapter or a collection of adapters to combine.';
  if (types.length !== 1) return;
  const payload = types[0]!;
  if (typedPurposes.has(payload)) return typedPurposes.get(payload);
  if (['image_conditioning', 'video_conditioning'].includes(payload))
    return 'The encoded prompt and media inputs that guide generation. Use the same model for encoding and sampling.';
  if (['image_latent_binding', 'video_latent_binding'].includes(payload))
    return 'Carries the information needed to decode the sampled latents with the matching model.';
  if (['quant_config', 'quantization_config'].includes(payload))
    return 'Specifies which weights to compress and the precision to use when loading them.';
  if (payload === 'speech_recognition_model' || payload.startsWith('transformers_'))
    return output
      ? 'The loaded model, ready to connect to its matching task.'
      : 'Connect the model loaded for this task.';
  if (key === 'storyboard') return 'The ordered shot plan used to generate this sequence.';
  if (key === 'shots') return 'The ordered shot descriptions and settings for planning video segments.';
  if (key === 'inventory') return 'Lists the available model components and weights for planning.';
  if (key === 'capabilities') return 'Reports the available hardware and runtime features used for planning.';
  if (key === 'quantization_summary') return 'The weight compression settings to include in the execution plan.';
  if (payload === 'any') {
    if (key === 'collection') return 'The ordered items to select, group or flatten.';
    if (key === 'default_value') return 'The value to return if the requested field is missing.';
    if (key === 'job') return 'The settings and inputs for one planned shot.';
    if (key === 'record') return 'The record containing the field to look up.';
    if (key === 'tensors') return 'A collection of compatible tensors to average.';
    if (key === 'tensor' || key === 'tensor_1' || key === 'tensor_2')
      return 'The numeric tensor to transform or combine.';
    if (key === 'value')
      return output ? 'The selected field value or its configured fallback.' : 'The connected data to process.';
  }
  if (key === 'output' && identity === 'modules.Primitive.DataViewer')
    return 'Passes the inspected value through unchanged.';
  if (identity === 'modules.Primitive.ToList') {
    if (key === 'item') return 'Connect an item here. Each connection adds a new input for the next item.';
    if (key === 'list') return 'The connected items in input order.';
  }
  if (key === 'output' && identity === 'modules.Primitive.ExportData')
    return 'The JSON or text written to the file, available to reuse in another stage.';
  if (key === 'output' && identity === 'modules.Text.TextToList')
    return 'The pieces of text in their original order after splitting at the selected separator.';
  if (key === 'output' && identity.startsWith('modules.DiffusersAdapters.') && payload === 'any')
    return 'The pipeline with the selected adapter changes applied. Connect it to a compatible generation stage.';
  if (key === 'output' && identity === 'modules.Tensor.MultiplyTensor') return 'The tensor after scaling each element.';
  if (key === 'output' && identity === 'modules.Text.ProcessText')
    return 'The result of the selected text or data operation.';
  if (key === 'output' && identity === 'modules.Primitive.TextValue')
    return 'The text to reuse as a prompt or data input.';
  if (payload === 'int' || payload === 'float') {
    if (key === 'index') return 'The position to select, counting from zero.';
    if (['width', 'width_out', 'height', 'height_out', 'output_width', 'output_height'].includes(key))
      return (output ? 'Reports the ' : 'Sets the ') + (key.includes('width') ? 'width' : 'height') + ' in pixels.';
    if (['frames', 'num_frames', 'frames_out', 'frame_count', 'planned_frames', 'total_frames'].includes(key))
      return output ? 'Reports the number of frames.' : 'Sets how many frames to process.';
    if (['fps', 'frame_rate', 'fps_out', 'video_fps'].includes(key))
      return 'The number of video frames played per second.';
    if (
      [
        'duration',
        'duration_seconds',
        'duration_out',
        'duration_seconds_output',
        'planned_duration_seconds',
        'planned_seconds',
        'total_duration_seconds',
      ].includes(key)
    )
      return (output ? 'Reports the duration' : 'Sets the duration') + ' in seconds.';
    if (['sample_rate', 'sample_rate_out', 'target_sample_rate'].includes(key))
      return 'The number of audio samples per second, in hertz.';
  }
  if (output && resultDetails.has(key)) return resultDetails.get(key);
  if (payload === 'modular_workflow_state')
    return output
      ? 'Carries the intermediate values produced by this stage into the next operation.'
      : 'Supplies the intermediate values prepared by the previous operation.';
  if (['tensor', 'latent', 'latents', 'embeddings'].includes(payload)) {
    if (
      ['latents', 'latents_out', 'image_latents', 'video_latents', 'audio_latents', 'image_latents_out'].includes(key)
    )
      return 'The encoded data used during sampling or decoding.';
    if (['negative_prompt_embeds', 'negative_pooled_prompt_embeds'].includes(key))
      return 'Encoded prompt features used for negative conditioning.';
    if (['prompt_embeds', 'pooled_prompt_embeds', 'text_embeddings', 'prompt_embeddings'].includes(key))
      return 'Encoded text features that guide the model.';
  }
}
