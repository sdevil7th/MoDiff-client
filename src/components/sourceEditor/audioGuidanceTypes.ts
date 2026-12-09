export type AudioPassage = {
  file?: string;
  name?: string;
  start?: number;
  end?: number;
  gainDb?: number;
};
export type AudioNote = { start: number; end: number; pitch: number };
export type RepaintPassage = { name: string; start: number; end: number; instruction: string };
export type SpeechRepair = {
  name: string;
  start: number;
  end: number;
  mode: 'silence' | 'room' | 'take';
  file?: string;
  fadeMs?: number;
};
export type AudioGuidanceRecipe = {
  part?: AudioPassage & { isolate?: 'recording' | 'center' | 'sides' };
  melody?: AudioPassage & { mode?: 'notes' | 'audio' | 'detect'; notes?: AudioNote[] };
  reference?: AudioPassage & { role: 'cover' | 'timbre' | 'continuation' };
  repaint?: RepaintPassage[];
  speech?: SpeechRepair[];
  foley?: AudioPassage & { picture?: string };
};
