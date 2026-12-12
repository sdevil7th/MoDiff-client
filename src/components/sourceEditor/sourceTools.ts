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

export const toolResults: Record<string, string> = {
  camera: 'Shot plan only · Saves a camera path. It does not move the camera in the clip.',
  objectpath: 'Shot plan only · Saves a subject path for later use.',
  performanceaudio: 'Audition only · Plays speech against the picture without animating the face.',
  performance: 'Import pose and face guides for a compatible character model.',
  pose: 'Position joints to draw a pose guide.',
  'audio-layers': 'Blend a second sound with the main track.',
  'audio-stems': 'Use an existing stem or isolate channels. This does not run a separation model.',
  'audio-melody': 'Use the selected passage as a melody guide.',
  'audio-cover': 'Choose how a music model should use this reference recording.',
  'audio-repaint': 'Mark a passage for a compatible repaint model.',
  reference: 'Add reference images in order, then connect Ordered references.',
  stills: 'Import or draw frames to build a clip.',
};
