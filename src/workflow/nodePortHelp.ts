import type { NodeParams } from '../stores/useNodeStore';
import { connectionTypes } from '../theme/connectionTypeCompatibility';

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
  if (types.length !== 1) return;
  const payload = types[0]!;
  if (payload === 'int' || payload === 'float') {
    if (['width', 'width_out', 'height', 'height_out'].includes(key))
      return (output ? 'Reports the ' : 'Sets the ') + (key.startsWith('width') ? 'width' : 'height') + ' in pixels.';
    if (['frames', 'num_frames', 'frames_out', 'frame_count'].includes(key))
      return output ? 'Reports the number of frames.' : 'Sets how many frames to process.';
    if (['fps', 'frame_rate', 'fps_out', 'video_fps'].includes(key))
      return 'The number of video frames played per second.';
    if (['duration', 'duration_seconds', 'duration_out'].includes(key))
      return (output ? 'Reports the duration' : 'Sets the duration') + ' in seconds.';
    if (['sample_rate', 'sample_rate_out', 'target_sample_rate'].includes(key))
      return 'The number of audio samples per second, in hertz.';
  }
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
