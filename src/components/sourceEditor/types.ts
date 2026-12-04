export type Kind = 'image' | 'video' | 'audio';
// These are authored pixel values encoded into the saved PNG, independent of the application theme.
import pixelColours from './pixel-colours.json';
export { pixelColours };
export type Point = [number, number];
export type Stroke = {
  tool: string;
  layer: string;
  points: Point[];
  width: number;
  color: string;
  opacity: number;
  tolerance: number;
  subtract: boolean;
};
export type Region = import('./ImportedMask').ImportedRegion & {
  objectBox?: [Point, Point];
  objectMarks?: { point: Point; role: 'include' | 'exclude' }[];
  id: string;
  name: string;
  role: 'edit' | 'protect';
  grow: number;
  feather: number;
  invert: boolean;
};
export type Recipe = {
  framing?: Partial<Record<'left' | 'right' | 'top' | 'bottom' | 'width' | 'height' | 'rotation', number>> & {
    fit?: 'contain' | 'cover';
  };
  stills?: { file: string; frames: number; name: string }[];
  fps?: number;
  expand?: Partial<Record<'left' | 'right' | 'top' | 'bottom', number>>;
  guideSource?: string;
  soundLayers?: import('./AudioLayers').SoundLayer[];
  videoRegions?: import('./VideoRegions').VideoRegion[];
  videoOutline?: boolean;
  anchors?: boolean;
  version: 1;
  kind: Kind;
  width: number;
  height: number;
  background: string;
  strokes: Stroke[];
  regions: Region[];
  guide: string;
  detail: number;
  smooth: number;
  invertGuide: boolean;
  invertImage: boolean;
  clearSelection: boolean;
  start: number;
  end?: number;
  operation: string;
  gain?: number;
  crossfadeMs?: number;
  ranges?: { name: string; start: number; end: number }[];
  linkedAudio: boolean;
  cues: { name: string; time: number }[];
};
export function newRecipe(kind: Kind): Recipe {
  return {
    version: 1,
    kind,
    width: 1024,
    height: 768,
    background: pixelColours.paper,
    strokes: [],
    regions: [],
    guide: 'none',
    detail: 24,
    smooth: 0,
    invertGuide: false,
    invertImage: false,
    clearSelection: false,
    start: 0,
    operation: 'trim',
    linkedAudio: true,
    cues: [],
  };
}
export type EditorProps = { source: string | null; recipe: Recipe; change: (recipe: Recipe) => void };
export type Revision = {
  motionReview?: { name: string; time: number; sourceTime: number; reason: string }[];
  outputs?: Record<string, string>;
  source: string | null;
  file: string;
  recipe: Recipe;
  levels?: { name: string; gain: number; truncated: boolean }[];
};
