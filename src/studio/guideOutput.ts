import type { StudioMode, StudioTemplateId } from './types';
import type { GuideLanguage, GuideTopic } from './userGuide';

export type GuideOutputSpec = Record<GuideLanguage, string> & {
  template: StudioTemplateId;
  task: StudioMode;
  stage: string;
  action: string;
  lessons?: string[];
  kind: 'image' | 'video' | 'audio';
  compare?: boolean;
};

// Link a specific public recipe to the action it teaches. An example for
// generation would be misleading on another action such as latent decoding.
const examples: GuideOutputSpec[] = [
  {
    template: 'lumina2_larch_on_glacial_pond',
    task: 'text_to_image',
    stage: 'stage-generate-image',
    action: 'Text to image',
    lessons: ['images'],
    kind: 'image',
    en: 'The prompt places a single larch on an island. Notice how its reflection anchors the foreground.',
    es: 'El texto sitúa un solo alerce en una isla. Fíjate en cómo su reflejo destaca en primer plano.',
  },
  {
    template: 'flux_control_canny',
    task: 'control_image',
    stage: 'stage-generate-image',
    action: 'Generate with a control guide',
    lessons: ['source-guides', 'references'],
    kind: 'image',
    compare: true,
    en: 'Compare the roofline and stairs with the edges in the guide. The model adds materials and lighting.',
    es: 'Compara el tejado y los escalones con los bordes de la guía. El modelo añade materiales e iluminación.',
  },
  {
    template: 'qwen_inpaint_mask_draft',
    task: 'inpaint',
    stage: 'stage-inpaint-image',
    action: 'Edit masked area',
    lessons: ['mask'],
    kind: 'image',
    compare: true,
    en: 'The mug turns burgundy. Check the rim too. It changed colour even though the prompt asked to keep it green.',
    es: 'La taza pasa a ser de color granate. Revisa el borde. Cambió de color aunque el texto pedía conservarlo verde.',
  },
  {
    template: 'sdxl_control_inpaint_warm_plaster',
    task: 'control_inpaint',
    stage: 'stage-inpaint-image',
    action: 'Inpaint with a control guide',
    kind: 'image',
    compare: true,
    en: 'Look behind the cube. The scratch is gone, though a faint patch remains on the wall.',
    es: 'Mira detrás del cubo. El arañazo ha desaparecido, aunque queda una pequeña marca en la pared.',
  },
  {
    template: 'qwen_bookshop_gouache',
    task: 'edit_image',
    stage: 'stage-edit-image',
    action: 'Edit source image',
    kind: 'image',
    compare: true,
    en: 'The edit changes the scene to gouache. Compare the bicycle size and the lettering on the shop window.',
    es: 'La edición transforma la escena en una pintura al gouache. Compara el tamaño de la bicicleta y las letras del escaparate.',
  },
  {
    template: 'flux_canny_black_ink_cube',
    task: 'control_edit_image',
    stage: 'stage-edit-image',
    action: 'Edit with a control guide',
    kind: 'image',
    compare: true,
    en: 'The guide keeps the cube’s edges in place as the edit replaces the photograph’s textures with ink strokes.',
    es: 'La guía mantiene los bordes del cubo mientras la edición sustituye las texturas de la foto por trazos de tinta.',
  },
  {
    template: 'wan_a14b_cloudbreak_over_the_ridges',
    task: 'text_to_video',
    stage: 'stage-generate-video',
    action: 'Generate video frames',
    lessons: ['video'],
    kind: 'video',
    en: 'Watch the camera glide forward as fog moves between the ridges. This short clip is silent.',
    es: 'Observa el avance de la cámara mientras se mueve la niebla entre las montañas. El clip no tiene sonido.',
  },
  {
    template: 'audioldm2_wind_through_high_pines',
    task: 'text_to_audio',
    stage: 'stage-generate-audio',
    action: 'Generate a soundtrack',
    lessons: ['audio'],
    kind: 'audio',
    en: 'Listen for the wind growing stronger near the end of this ten-second mono recording.',
    es: 'Escucha cómo se intensifica el viento al final de este audio mono de diez segundos.',
  },
];

export function guideOutputFor({ id, matchedAction }: Pick<GuideTopic, 'id' | 'matchedAction'>) {
  return examples.find((item) =>
    matchedAction ? item.stage === id && item.action === matchedAction : item.lessons?.includes(id),
  );
}

/** Read the public manifest only on request. Historical, private and
 * unverified examples have no fallback to a file on the user's machine. */
export async function loadGuideOutput(example: GuideOutputSpec, signal: AbortSignal) {
  signal.throwIfAborted();
  const [gallery, { STUDIO_TEMPLATES }, { templateDisplayName }, { requestJson }] = await Promise.all([
    import('./templateExactness'),
    import('./templates'),
    import('./templateBrowser'),
    import('../utils/requestJson'),
  ]);
  signal.throwIfAborted();
  const template = STUDIO_TEMPLATES.find((t) => t.id === example.template && t.mode === example.task);
  if (!template) return;
  const manifest = await requestJson(gallery.TEMPLATE_GALLERY_MANIFEST_PATH, {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    parse: gallery.parseTemplateGalleryManifest,
    signal,
  });
  const entry = gallery.findManifestEntry(template, manifest);
  if (entry?.mediaType !== example.kind) return;
  const src = gallery.templateManifestPath(entry.outputPath);
  const before = example.compare && entry.beforeMediaHash ? gallery.templateManifestPath(entry.beforePath) : undefined;
  if (!src || (example.compare && !before)) return;
  return { src, before, title: templateDisplayName(template) };
}
