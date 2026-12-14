export type Kind = 'image' | 'video' | 'audio';
// These are authored pixel values encoded into the saved PNG, independent of the application theme.
import pixelColours from './pixel-colours.json';
export { pixelColours };
export type Point = [number, number];
export type Stroke = Partial<import('./magicSelection').SelectionSettings> & {
  tool: string;
  file?: string;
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
  prompt?: string;
  negativePrompt?: string;
  strength?: number;
  id: string;
  name: string;
  role: 'edit' | 'protect';
  grow: number;
  feather: number;
  invert: boolean;
};
export function newEditRegion(count: number): Region {
  return { id: crypto.randomUUID(), name: 'Region ' + (count + 1), role: 'edit', grow: 0, feather: 0, invert: false };
}
export type RequestedOutput = 'mask' | 'guide' | 'first' | 'last';
export type Recipe = {
  editorTool?: string;
  regionLayout?: boolean;
  protectSelection?: boolean;
  depth?: { file: string; low: number; high: number; invert: boolean };
  poseSource?: string;
  pose?: {
    schema: 'coco18';
    joints: [number, number, boolean][];
    leftHand?: [number, number, boolean][];
    rightHand?: [number, number, boolean][];
    face?: [number, number, boolean][];
  };
  references?: { file: string; name: string }[];
  controlStack?: {
    file: string;
    use?: 'guide' | 'depth' | 'pose';
    name: string;
    enabled: boolean;
    strength: number;
    start: number;
    end: number;
  }[];
  framing?: Partial<Record<'left' | 'right' | 'top' | 'bottom' | 'width' | 'height' | 'rotation', number>> & {
    fit?: 'contain' | 'cover';
  };
  stills?: { file: string; frames: number; name: string }[];
  fps?: number;
  expand?: Partial<Record<'left' | 'right' | 'top' | 'bottom', number>>;
  guideSource?: string;
  soundLayers?: import('./AudioLayers').SoundLayer[];
  audioGuidance?: import('./audioGuidanceTypes').AudioGuidanceRecipe;
  videoRegions?: import('./VideoRegions').VideoRegion[];
  videoOutline?: boolean;
  videoReferenceTimes?: number[];
  cameraKeys?: import('./VideoShotPlan').PlanPoint[];
  subjectPath?: import('./VideoShotPlan').PlanPoint[];
  subjectName?: string;
  speechGuide?: import('./VideoShotPlan').DrivingSpeech;
  performanceClips?: Partial<Record<'pose' | 'face', string>>;
  performerKeys?: import('./VideoPerformer').PerformerKey[];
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
/** Prepare a draft for the receiving socket. Only Apply changes the source. */
export function prepareRequestedOutput(recipe: Recipe, output?: RequestedOutput): Recipe {
  if (recipe.kind === 'image') {
    if (output === 'mask' && !recipe.regions.some((region) => region.role === 'edit'))
      return { ...recipe, regions: [...recipe.regions, newEditRegion(recipe.regions.length)] };
    if (output === 'guide' && recipe.guide === 'none') return { ...recipe, guide: 'outline' };
  }
  if (recipe.kind === 'video') {
    if (output === 'mask' && !recipe.videoRegions?.some((region) => region.role === 'edit')) {
      const regions = recipe.videoRegions ?? [];
      return {
        ...recipe,
        videoRegions: [
          ...regions,
          {
            id: crypto.randomUUID(),
            name: 'Object ' + (regions.length + 1),
            role: 'edit',
            keys: [],
            interpolate: true,
          },
        ],
      };
    }
    if (output === 'guide') return { ...recipe, videoOutline: true };
    if (output === 'first' || output === 'last') return { ...recipe, anchors: true };
  }
  return recipe;
}
export type EditorProps = { source: string | null; recipe: Recipe; change: (recipe: Recipe, gesture?: symbol) => void };
export type Revision = {
  renderedSha256?: string;
  referenceSamples?: { requested: number; time: number; sourceTime: number }[];
  motionReview?: { name: string; time: number; sourceTime: number; reason: string }[];
  outputs?: Record<string, string>;
  source: string | null;
  file: string;
  recipe: Recipe;
  levels?: { name: string; gain: number; truncated: boolean }[];
};
