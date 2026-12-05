import type { StudioMode, StudioModelType, StudioTemplate } from './types';

export type TemplateQualityKind =
  | 'image_generation'
  | 'image_edit'
  | 'image_inpaint'
  | 'image_outpaint'
  | 'image_control'
  | 'image_layers'
  | 'media_edit'
  | 'image_upscale'
  | 'depth_estimation'
  | 'text_generation'
  | 'speech_recognition'
  | 'video'
  | 'audio';

export type TemplateSemanticGroup =
  | 'focal_content'
  | 'spatial_design'
  | 'visual_treatment'
  | 'source_role'
  | 'transformation'
  | 'preservation'
  | 'integration'
  | 'mask_scope'
  | 'canvas_extension'
  | 'continuity'
  | 'control_structure'
  | 'control_adherence'
  | 'layer_structure'
  | 'layer_editability'
  | 'temporal_action'
  | 'camera_or_motion'
  | 'musical_identity'
  | 'arrangement_or_timbre'
  | 'dynamic_structure'
  | 'mix_or_finish'
  | 'text_request';

export type TemplateNegativeCategory = 'artifact' | 'structure' | 'task_fidelity' | 'aesthetic';

export type TemplateQualityIssueCode =
  | 'unresolved_backend_default'
  | 'invalid_layout_reference'
  | 'missing_semantic_group'
  | 'unsupported_prompt_input'
  | 'blank_negative_not_allowed'
  | 'too_few_negative_constraints'
  | 'generic_negative_constraints';

export type TemplateQualityIssue = {
  code: TemplateQualityIssueCode;
  message: string;
  semanticGroup?: TemplateSemanticGroup;
};

export type TemplateNegativePolicy = {
  requirement: 'required' | 'allowed_blank';
  declarationId?: string;
  reason: string;
};

export type TemplateNegativeAnalysis = {
  policy: TemplateNegativePolicy;
  constraints: string[];
  categories: TemplateNegativeCategory[];
  issues: TemplateQualityIssue[];
};

export type TemplateQualityAudit = {
  templateId: string;
  promptResolution: 'template' | 'backend_default' | 'unresolved_backend_default';
  kind: TemplateQualityKind;
  requiredSemanticGroups: TemplateSemanticGroup[];
  matchedSemanticGroups: TemplateSemanticGroup[];
  negative: TemplateNegativeAnalysis;
  issues: TemplateQualityIssue[];
  passed: boolean;
};

type SemanticGroupDefinition = {
  label: string;
  patterns: readonly RegExp[];
};

type BlankNegativeDeclaration = {
  id: string;
  modelTypes: readonly StudioModelType[];
  modes?: readonly StudioMode[];
  executionProfileId?: string;
  maxGuidanceScale?: number;
  reason: string;
};

const VIDEO_MODES = new Set<StudioMode>([
  'text_to_video',
  'image_to_video',
  'video_to_video',
  'video_inpaint',
  'video_outpaint',
  'reference_to_video',
  'control_to_video',
  'control_video_to_video',
  'video_color_edit',
]);

const AUDIO_MODES = new Set<StudioMode>(['text_to_audio', 'audio_variation', 'audio_continuation', 'audio_repaint']);
const SPEECH_RECOGNITION_MODES: readonly StudioMode[] = ['speech_to_text', 'speech_translation'];

const SEMANTIC_GROUPS: Record<TemplateSemanticGroup, SemanticGroupDefinition> = {
  focal_content: {
    label: 'a concrete subject, scene, or designed artifact',
    patterns: [
      /\b(habitat|spacecraft|space station|planet|torus)\b/i,
      /\b(subject|scene|product|device|object|character|portrait|person|building|architecture|interior|exterior)\b/i,
      /\b(worker|keeper|operator|courier|engineer|mechanic|artisan|veterinarian|musician|driver|researcher|watchman)\b/i,
      /\b(bottle|can|radio|camera|poster|logo|packag\w*|lamp|helmet|chair|headphone|observatory|greenhouse)\b/i,
      /\b(train|harbor|gallery|briefcase|coast|orchid|book\w*|speaker|bowl|mascot|carton|mug|cup|teapot)\b/i,
      /\b(tiger|lion|leopard|elephant|fox|wolf|bear|deer|owl|eagle|wildlife)\b/i,
    ],
  },
  spatial_design: {
    label: 'composition, camera, or spatial layout',
    patterns: [
      /\b(composition|layout|frame|crop|camera|lens|eye[- ]level|angle|view|perspective|center\w*|foreground|background|focal)\b/i,
      /\b(negative space|grid|close[- ]?up|wide|full[- ]?body|three[- ]quarter|3\/4|front|profile|hero|tabletop|plinth)\b/i,
      /\b(above|below|beside|horizon|cliffside|entrance|interior|exterior|one subject|minimal props|silhouette)\b/i,
    ],
  },
  visual_treatment: {
    label: 'lighting, color, material, or finish direction',
    patterns: [
      /\b(light\w*|shadow\w*|reflection\w*|palette|color|contrast|glow|mist|exposure)\b/i,
      /\b(material\w*|texture\w*|finish|glass|metal|ceramic|paper|fabric|wood|stone)\b/i,
      /\b(cinematic|realistic|photoreal\w*|editorial|photograph\w*|depth of field|studio|style|graphic[- ]design|print[- ]ready)\b/i,
    ],
  },
  source_role: {
    label: 'the role of each source or reference',
    patterns: [/\b(source|reference|input|uploaded|original|contact sheet|dieline|unmasked|surrounding)\b/i],
  },
  transformation: {
    label: 'the requested transformation',
    patterns: [
      /\b(chang|transform|edit|replace|recreate|apply|insert|remove|fuse|relight|reinterpret|convert|decompose)\w*\b/i,
      /\b(create|render|generate|extend|fill)\w*\b/i,
      /\buse\b.{0,80}\b(reference|source)\b/i,
    ],
  },
  preservation: {
    label: 'what must remain invariant',
    patterns: [/\b(preserv|keep|unchanged|maintain|same|do not|without changing|must remain|retain|respect)\w*\b/i],
  },
  integration: {
    label: 'how the result integrates with its source',
    patterns: [
      /\b(perspective|contact shadow|reflection|occlusion|boundary|seam|blend|scale|geometry|light direction)\b/i,
      /\b(match\w*|coherent|consistent|surrounding|composition|material finish|depth of field|noise level)\b/i,
    ],
  },
  mask_scope: {
    label: 'the editable mask or selected-region scope',
    patterns: [/\b(mask|masked|unmasked|outside the mask|selected (source )?region)\w*\b/i],
  },
  canvas_extension: {
    label: 'the direction and extent of canvas expansion',
    patterns: [
      /\b(extend|outpaint|new canvas|expanded|wider|taller|aspect ratio)\w*\b/i,
      /\b(border|side border|new side|around it|outside the original)\w*\b/i,
    ],
  },
  continuity: {
    label: 'spatial or temporal continuity',
    patterns: [
      /\b(continuous|continuity|consistent|stable|unchanged|same session|match\w*|seam|blend)\b/i,
      /\b(across frames|frame to frame|first frame to last|full shot|temporally)\b/i,
      /\b(preserv|maintain|retain|keep)\w*\b/i,
    ],
  },
  control_structure: {
    label: 'the structural signal supplied by the control input',
    patterns: [/\b(control|dieline|canny|depth|pose|edge|structure|layout|panel|fold|silhouette|timing)\w*\b/i],
  },
  control_adherence: {
    label: 'an explicit instruction to follow the control signal',
    patterns: [
      /\b(preserv\w*|follow\w*|strict\w*|match\w*|align\w*|keep\w*|respect\w*|guided by|without drifting|stay\w*)\b/i,
      /\buse the control (image|input|structure)\b/i,
    ],
  },
  layer_structure: {
    label: 'the intended layer decomposition',
    patterns: [/\b(layer|decompose|separate|foreground|background|alpha)\w*\b/i],
  },
  layer_editability: {
    label: 'clean boundaries suitable for later editing',
    patterns: [/\b(editable|edit later|adjusted later|alpha|boundary|edge detail|hidden|occluded|halo|jagged)\w*\b/i],
  },
  temporal_action: {
    label: 'an action or change that unfolds over time',
    patterns: [
      /\b(video|clip|shot|animate|motion|moving|advance|travel|billow|glide|walk|orbit|track|dolly|push[- ]in|play|hurry|gather|fight|strike|step|rise|fall|sway|flow|across frames|frame to frame)\w*\b/i,
    ],
  },
  camera_or_motion: {
    label: 'camera behavior or subject motion',
    patterns: [
      /\b(camera|POV|travel|dolly|orbit|tracking|push[- ]in|motion|path|glide|walk|turntable|low street[- ]level)\w*\b/i,
    ],
  },
  musical_identity: {
    label: 'genre, melody, rhythm, harmony, key, or tempo',
    patterns: [/\b(music|metal|genre|melody|rhythm|harmony|harmonic|key|tempo|beat|riff|groove|chorus)\w*\b/i],
  },
  arrangement_or_timbre: {
    label: 'instrumentation, vocals, arrangement, or timbre',
    patterns: [
      /\b(instrument|guitar|bass|drum|vocal|voice|synth|piano|strings|percussion|timbre|orchestrat|arrange)\w*\b/i,
    ],
  },
  dynamic_structure: {
    label: 'musical sections, dynamics, or duration behavior',
    patterns: [
      /\b(intro|verse|chorus|bridge|outro|build|dynamic|ending|continue|continuation|selected source region|duration|hard[- ]stop|fade)\w*\b/i,
    ],
  },
  mix_or_finish: {
    label: 'mix, loudness, ambience, or production finish',
    patterns: [/\b(mix|loudness|ambience|production|reverb|stereo|master|clipping|noise|sibilance|fade)\w*\b/i],
  },
  text_request: {
    label: 'a question or instruction for the text model',
    patterns: [/\p{L}/u],
  },
};

const REQUIRED_SEMANTIC_GROUPS: Record<TemplateQualityKind, readonly TemplateSemanticGroup[]> = {
  image_generation: ['focal_content', 'spatial_design', 'visual_treatment'],
  image_edit: ['source_role', 'transformation', 'preservation', 'integration'],
  image_inpaint: ['source_role', 'mask_scope', 'transformation', 'preservation', 'integration'],
  image_outpaint: ['source_role', 'canvas_extension', 'continuity', 'visual_treatment'],
  image_control: ['control_structure', 'control_adherence', 'transformation', 'visual_treatment'],
  image_layers: ['source_role', 'layer_structure', 'layer_editability', 'preservation'],
  media_edit: [],
  image_upscale: [],
  depth_estimation: [],
  text_generation: ['text_request'],
  speech_recognition: [],
  video: ['temporal_action', 'camera_or_motion', 'continuity', 'visual_treatment'],
  audio: ['musical_identity', 'arrangement_or_timbre', 'dynamic_structure', 'mix_or_finish'],
};

export const BLANK_NEGATIVE_DECLARATIONS: readonly BlankNegativeDeclaration[] = [
  {
    id: 'builtin-video-audio-mix',
    modelTypes: ['BuiltinVideoOperation'],
    modes: ['video_to_video_with_audio'],
    reason: 'Remuxing an existing video uses the picture and audio tracks directly.',
  },
  {
    id: 'spandrel-image-upscale-no-negative-input',
    modelTypes: ['SpandrelImageUpscale'],
    reason: 'Tiled image upscaling has no negative-prompt input.',
  },
  {
    id: 'depth-and-text-no-negative-input',
    modelTypes: ['MarigoldDepthPipeline', 'HuggingFaceTextGenerationModel'],
    reason: 'These depth and text generation contracts have no negative-prompt input.',
  },
  {
    id: 'speech-recognition-no-prompts',
    modelTypes: ['HuggingFaceSpeechRecognitionModel', 'HuggingFaceCTCSpeechRecognitionModel'],
    modes: SPEECH_RECOGNITION_MODES,
    reason: 'Speech recognition uses source audio and recognition controls without prompt fields.',
  },
  {
    id: 'lcm-edit-no-negative-input',
    modelTypes: ['LatentConsistencyModelPipeline'],
    modes: ['edit_image'],
    reason: 'LCM image editing uses a source image and a positive target caption.',
  },
  {
    id: 'sana-sprint-edit-no-negative-input',
    modelTypes: ['SanaSprintPipeline'],
    modes: ['edit_image'],
    reason: 'The reviewed Sana Sprint image edit uses a source image and a positive target caption.',
  },
  {
    id: 'minimax-h3-image-no-negative-input',
    modelTypes: ['MiniMaxH3ImageModularPipeline'],
    executionProfileId: 'minimax-h3-image:official-provider:v1',
    reason: 'The declared H3 Image contract has no negative-prompt input; exclusions stay in the positive brief.',
  },
  {
    id: 'flux3-distilled-no-negative-input',
    modelTypes: ['Flux3DistilledModularPipeline'],
    executionProfileId: 'flux3-klein:official-provider:v1',
    reason: 'The declared Distilled contract has no negative-prompt input; exclusions stay in the positive brief.',
  },
  {
    id: 'flux3-base-empty-negative-recipe',
    modelTypes: ['Flux3ModularPipeline'],
    executionProfileId: 'flux3-klein-base:official-provider:v1',
    maxGuidanceScale: 3.5,
    reason:
      'The reviewed Base recipes deliberately retain empty negative conditioning at CFG up to 3.5; the Base negative-prompt input remains supported.',
  },
  {
    id: 'z-image-turbo-no-negative-input',
    modelTypes: ['ZImageModularPipeline'],
    reason: 'Z-Image Turbo has no negative-prompt input; exclusions belong in the positive production brief.',
  },
  {
    id: 'flux-native-conditioning',
    modelTypes: [
      'FluxSchnellPipeline',
      'FluxDevPipeline',
      'FluxKreaPipeline',
      'FluxKontextPipeline',
      'FluxFillPipeline',
      'FluxDepthPipeline',
      'FluxCannyPipeline',
      'FluxReduxPipeline',
      'Flux2KleinPipeline',
      'Flux2ModularPipeline',
    ],
    reason: 'These FLUX recipes may intentionally use native or zeroed negative conditioning.',
  },
  {
    id: 'cosmos3-super-publisher-conditioning',
    modelTypes: ['Cosmos3OmniModularPipeline'],
    executionProfileId: 'cosmos3-super-text-to-image:official-modular-workflow',
    reason:
      'The original Cosmos 3 Super publisher image recipe uses an empty negative prompt; retain its conditioning unchanged.',
  },
  {
    id: 'explicit-cfg-one-image-recipe',
    modelTypes: [
      'QwenImageModularPipeline',
      'QwenImageEditModularPipeline',
      'QwenImageEditPlusModularPipeline',
      'QwenImageLayeredModularPipeline',
    ],
    maxGuidanceScale: 1,
    reason: 'The template explicitly locks CFG to 1, where negative conditioning is inactive for this recipe.',
  },
  {
    id: 'ace-no-negative-input',
    modelTypes: ['AceStepAudioPipeline'],
    reason:
      'The reviewed ACE-Step backend audio contract has no negative-prompt input for its Base or Turbo tasks; exclusions belong in the production brief.',
  },
  {
    id: 'minimax-music3-no-negative-input',
    modelTypes: ['MiniMaxMusic3ModularPipeline'],
    reason:
      'The reviewed MiniMax Music3 semantic-generation contract accepts prompt and lyrics, not a negative prompt; exclusions belong in the production brief.',
  },
  {
    id: 'ltx-distilled-no-cfg',
    modelTypes: ['LTXVideoPipeline'],
    maxGuidanceScale: 1,
    reason:
      'The qualified LTX 13B distilled artifact uses guidance 1 without CFG; exclusions remain explicit in the positive production brief.',
  },
];

const NEGATIVE_CATEGORY_PATTERNS: Record<TemplateNegativeCategory, readonly RegExp[]> = {
  artifact: [
    /\b(blur|blurry|noise|noisy|artifact|compression|flicker|jitter|tearing|watermark|halo|banding)\w*\b/i,
    /\b(clipping|muddy|soft focus|pixelat|phasey|sibilance|silence|low quality|low detail)\w*\b/i,
    /(模糊|低质量|最差质量|JPEG压缩|静止不动)/i,
  ],
  structure: [
    /\b(warp|deform|extra|duplicate|anatom|geometry|perspective|proportion|shape|limb|hand|face|eye)\w*\b/i,
    /\b(stretch|broken|melt|floating|wrong scale|fold|hinge|silhouette|window count)\w*\b/i,
    /(多余的手指|手指融合|画得不好的手部|画得不好的脸部|畸形|毁容|肢体|三条腿)/i,
  ],
  task_fidelity: [
    /\b(text|letter|word|title|label|logo|mark|identity|source|control|mask|unmasked|boundary|seam|panel|layout)\w*\b/i,
    /\b(composition|style drift|material|reflection|lighting|shadow|camera|motion|frame|tempo|key|splice|fade|vocal|mix)\w*\b/i,
    /\b(background|subject|product|wardrobe|crop|grid|border|layer|alpha|hair|object|original|central)\w*\b/i,
    /(字幕|静态|画作|画面|背景|倒着走)/i,
  ],
  aesthetic: [
    /\b(clutter|contrast|oversaturat|glare|plastic|overprocess|harsh|flat lighting|busy|messy|ugly)\w*\b/i,
    /(色调艳丽|过曝|整体发灰|丑陋|杂乱)/i,
  ],
};

export function classifyTemplateQualityKind(template: Pick<StudioTemplate, 'mode' | 'modelType'>): TemplateQualityKind {
  if (template.modelType === 'BuiltinVideoOperation' && template.mode === 'video_to_video_with_audio')
    return 'media_edit';
  if (template.mode === 'depth_estimation') return 'depth_estimation';
  if (template.mode === 'image_upscale') return 'image_upscale';
  if (template.mode === 'text_generation') return 'text_generation';
  if (SPEECH_RECOGNITION_MODES.includes(template.mode)) return 'speech_recognition';
  if (AUDIO_MODES.has(template.mode) || template.modelType === 'AceStepAudioPipeline') return 'audio';
  if (VIDEO_MODES.has(template.mode) || template.modelType === 'WanVACEPipeline') return 'video';
  if (template.mode === 'inpaint') return 'image_inpaint';
  if (template.mode === 'outpaint') return 'image_outpaint';
  if (template.mode === 'control_image') return 'image_control';
  if (template.mode === 'layer_decomposition') return 'image_layers';
  if (template.mode === 'edit_image' || template.mode === 'multi_image_reference_edit') return 'image_edit';
  return 'image_generation';
}

export function getRequiredTemplateSemanticGroups(
  template: Pick<StudioTemplate, 'mode' | 'modelType'>,
): TemplateSemanticGroup[] {
  if (template.modelType === 'SanaSprintPipeline' && template.mode === 'edit_image') {
    return ['source_role', ...REQUIRED_SEMANTIC_GROUPS.image_generation];
  }
  return [...REQUIRED_SEMANTIC_GROUPS[classifyTemplateQualityKind(template)]];
}

export function templatePromptMatchesSemanticGroup(prompt: string, group: TemplateSemanticGroup): boolean {
  return SEMANTIC_GROUPS[group].patterns.some((pattern) => pattern.test(prompt));
}

/** Audit literal prompt text only. This never seeds a layout widget or executes JSON. */
function rawLayoutSemanticGroups(prompt: string): TemplateSemanticGroup[] | null {
  if (prompt.length > 16_384) return null;
  const lines = prompt.split('\n');
  const [caption, encoded] = lines;
  if (lines.length !== 2 || typeof caption !== 'string' || typeof encoded !== 'string') return null;
  if (!caption.trim() || caption.length > 512) return null;
  let items: unknown;
  try {
    items = JSON.parse(encoded);
  } catch {
    return null;
  }
  if (!Array.isArray(items) || items.length < 1 || items.length > 32) return null;
  const names = new Set<string>();
  const descriptions: string[] = [];
  for (const item of items) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
    if (Object.keys(item).sort().join(',') !== 'bbox,desc,id') return null;
    const { id, bbox, desc } = item as Record<string, unknown>;
    if (typeof id !== 'string' || !/^[A-Za-z][A-Za-z0-9_]{0,63}$/u.test(id) || names.has(id)) return null;
    if (
      !Array.isArray(bbox) ||
      bbox.length !== 4 ||
      !bbox.every((value) => Number.isSafeInteger(value) && value >= 0 && value <= 1000) ||
      bbox[0] >= bbox[2] ||
      bbox[1] >= bbox[3]
    )
      return null;
    if (typeof desc !== 'string' || desc !== desc.trim() || desc.length < 12 || desc.length > 512) return null;
    names.add(id);
    descriptions.push(desc);
  }
  const placeholders = [...caption.matchAll(/<([A-Za-z][A-Za-z0-9_]{0,63})>/gu)].map((match) => match[1] ?? '');
  if (
    placeholders.length !== names.size ||
    new Set(placeholders).size !== names.size ||
    placeholders.some((id) => !names.has(id)) ||
    /[<>]/u.test(caption.replace(/<[A-Za-z][A-Za-z0-9_]{0,63}>/gu, ''))
  )
    return null;
  const groups: TemplateSemanticGroup[] = ['focal_content', 'spatial_design'];
  const color = /\b(red|orange|yellow|green|blue|purple|pink|brown|black|white|gr[ae]y|gold|silver|cobalt|amber)\b/iu;
  if (descriptions.every((desc) => color.test(desc) || templatePromptMatchesSemanticGroup(desc, 'visual_treatment')))
    groups.push('visual_treatment');
  return groups;
}

export function getTemplateNegativePolicy(
  template: Pick<StudioTemplate, 'mode' | 'modelType' | 'example' | 'executionSelection'>,
): TemplateNegativePolicy {
  const guidanceScale = template.example?.lockedSettings?.guidanceScale;
  const declaration = BLANK_NEGATIVE_DECLARATIONS.find((candidate) => {
    if (!candidate.modelTypes.includes(template.modelType)) return false;
    if (candidate.modes && !candidate.modes.includes(template.mode)) return false;
    if (
      candidate.executionProfileId !== undefined &&
      template.executionSelection?.executionProfileId !== candidate.executionProfileId
    )
      return false;
    if (candidate.maxGuidanceScale === undefined) return true;
    return guidanceScale !== undefined && guidanceScale <= candidate.maxGuidanceScale;
  });

  if (declaration) {
    return {
      requirement: 'allowed_blank',
      declarationId: declaration.id,
      reason: declaration.reason,
    };
  }

  return {
    requirement: 'required',
    reason: 'This model recipe has no declared reason to omit negative constraints.',
  };
}

export function analyzeTemplateNegativePrompt(
  template: Pick<StudioTemplate, 'mode' | 'modelType' | 'example' | 'negativePrompt' | 'executionSelection'>,
): TemplateNegativeAnalysis {
  const policy = getTemplateNegativePolicy(template);
  const negativePrompt = template.negativePrompt?.trim() ?? '';
  if (!negativePrompt) {
    const issues: TemplateQualityIssue[] =
      policy.requirement === 'required'
        ? [
            {
              code: 'blank_negative_not_allowed',
              message: policy.reason,
            },
          ]
        : [];
    return { policy, constraints: [], categories: [], issues };
  }

  const constraints = Array.from(
    new Set(
      negativePrompt
        .split(/[,;\n.，；。]+/)
        .map((constraint) => constraint.trim().toLowerCase())
        .filter(Boolean),
    ),
  );
  const categories = (Object.keys(NEGATIVE_CATEGORY_PATTERNS) as TemplateNegativeCategory[]).filter((category) =>
    NEGATIVE_CATEGORY_PATTERNS[category].some((pattern) => pattern.test(negativePrompt)),
  );
  const issues: TemplateQualityIssue[] = [];

  if (constraints.length < 4) {
    issues.push({
      code: 'too_few_negative_constraints',
      message: `Negative prompt has ${constraints.length} distinct constraints; expected at least 4.`,
    });
  }

  const hasTaskSpecificCategory = categories.includes('structure') || categories.includes('task_fidelity');
  if (categories.length < 2 || !hasTaskSpecificCategory) {
    issues.push({
      code: 'generic_negative_constraints',
      message: 'Negative constraints must cover at least two failure categories, including structure or task fidelity.',
    });
  }

  return { policy, constraints, categories, issues };
}

function imageTargetCaptionGroups(template: StudioTemplate, prompt: string): TemplateSemanticGroup[] {
  if (template.mode !== 'edit_image') return [];
  const reference = template.inputBindings?.find(
    (binding) => binding.origin === 'user' && binding.field === 'referenceImages' && binding.count === 1,
  );
  if (!reference) return [];
  // Sana Sprint takes a positive description of the finished image. The
  // source's role is established by its explicit required image binding.
  if (template.modelType === 'SanaSprintPipeline') {
    return reference.requiredAt === 'workflow_start' ? ['source_role'] : [];
  }
  if (template.modelType !== 'LatentConsistencyModelPipeline') return [];
  // This img2img route describes the desired image. A caption can refer to the
  // bound source and specify its new look without an instruction verb.
  const target =
    /^(?:an? )?(?:photo(?:graph)?|image|portrait|illustration|rendering) of (?:this|the same) ([^.!?]+)/iu.exec(
      prompt.trim(),
    )?.[1];
  if (!target) return [];
  return templatePromptMatchesSemanticGroup(target, 'visual_treatment')
    ? ['source_role', 'transformation']
    : ['source_role'];
}

export function auditTemplateQuality(
  template: StudioTemplate,
  resolvedBackendDefaults?: Pick<StudioTemplate, 'prompt'>,
): TemplateQualityAudit {
  const kind = classifyTemplateQualityKind(template);
  const requiredSemanticGroups = getRequiredTemplateSemanticGroups(template);
  const needsBackendPrompt =
    !template.prompt.trim() && template.executionSelection?.backendDefaultInputs?.includes('prompt');
  const resolvedPrompt = needsBackendPrompt ? resolvedBackendDefaults?.prompt : template.prompt;
  const promptResolution = needsBackendPrompt
    ? resolvedPrompt?.trim()
      ? 'backend_default'
      : 'unresolved_backend_default'
    : 'template';
  const rawLayout = template.promptQualityPolicy === 'raw_layout_reference';
  const layoutGroups = rawLayout ? rawLayoutSemanticGroups(resolvedPrompt ?? '') : null;
  const captionGroups = imageTargetCaptionGroups(template, resolvedPrompt ?? '');
  const matchedSemanticGroups = requiredSemanticGroups.filter((group) =>
    rawLayout
      ? layoutGroups?.includes(group)
      : captionGroups.includes(group) || templatePromptMatchesSemanticGroup(resolvedPrompt ?? '', group),
  );
  const semanticIssues: TemplateQualityIssue[] =
    promptResolution === 'unresolved_backend_default'
      ? [
          {
            code: 'unresolved_backend_default',
            message: 'Audit the resolved backend starter prompt before claiming semantic coverage.',
          },
        ]
      : template.promptQualityPolicy === 'adapter_reference'
        ? []
        : requiredSemanticGroups
            .filter((group) => !matchedSemanticGroups.includes(group))
            .map((group) => ({
              code: 'missing_semantic_group',
              semanticGroup: group,
              message: `Prompt is missing ${SEMANTIC_GROUPS[group].label}.`,
            }));
  const negative = analyzeTemplateNegativePrompt(template);
  const layoutIssues: TemplateQualityIssue[] =
    rawLayout && !layoutGroups
      ? [
          {
            code: 'invalid_layout_reference',
            message: 'Literal layout prompts require one caption and a bounded, matching id/bbox/desc JSON array.',
          },
        ]
      : [];
  const issues = [...layoutIssues, ...semanticIssues, ...negative.issues];
  if (kind === 'media_edit' && (resolvedPrompt?.trim() || template.negativePrompt?.trim())) {
    issues.push({
      code: 'unsupported_prompt_input',
      message: 'Editing the sound mix uses media inputs without prompts.',
    });
  }
  if (kind === 'depth_estimation' && (resolvedPrompt?.trim() || template.negativePrompt?.trim())) {
    issues.push({ code: 'unsupported_prompt_input', message: 'Depth estimation uses a source image without prompts.' });
  }
  if (kind === 'image_upscale' && (resolvedPrompt?.trim() || template.negativePrompt?.trim())) {
    issues.push({ code: 'unsupported_prompt_input', message: 'Image upscaling uses a source image without prompts.' });
  }
  if (kind === 'text_generation' && template.negativePrompt?.trim()) {
    issues.push({ code: 'unsupported_prompt_input', message: 'Text generation does not accept a negative prompt.' });
  }
  if (kind === 'speech_recognition' && (resolvedPrompt?.trim() || template.negativePrompt?.trim())) {
    issues.push({ code: 'unsupported_prompt_input', message: 'Speech recognition uses source audio without prompts.' });
  }

  return {
    templateId: template.id,
    promptResolution,
    kind,
    requiredSemanticGroups,
    matchedSemanticGroups,
    negative,
    issues,
    passed: issues.length === 0,
  };
}

export function auditTemplateCatalog(templates: readonly StudioTemplate[]): TemplateQualityAudit[] {
  return templates.map((template) => auditTemplateQuality(template));
}
