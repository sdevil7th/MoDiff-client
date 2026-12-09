import type { Kind } from './types';

export const sourceTools = {
  image: {
    Prepare: { paint: 'Draw or paint', outline: 'Create an outline', mask: 'Select a region' },
    Direct: { depth: 'Depth map', pose: 'Pose joints', 'regional-prompt': 'Region prompts' },
    Combine: { reference: 'References', stack: 'Combine guides' },
  },
  video: {
    Edit: { stills: 'Sequence stills', keyframes: 'Reference frames', track: 'Track a region' },
    Direct: { camera: 'Camera movement', objectpath: 'Subject path' },
    Performance: { performance: 'Pose and face', performanceaudio: 'Driving speech' },
  },
  audio: {
    Mix: { 'audio-layers': 'Layer sounds', 'audio-stems': 'Isolate a sound', 'audio-foley': 'Sound to picture' },
    'Guide music': { 'audio-melody': 'Melody', 'audio-beats': 'Beats and cues', 'audio-cover': 'Music reference' },
    Repair: { 'audio-repaint': 'Repaint a passage', 'audio-speech': 'Repair speech' },
  },
} as const satisfies Record<Kind, Record<string, Record<string, string>>>;
