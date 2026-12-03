import { getFormDefaultsForMode } from './modelProfiles';
import { sourceVideoTimingMatches } from './sourceVideoTiming';
import { retainedVideoPreviewMatches } from './retainedVideoPreview';
import { coerceStudioTemplateId } from './outputContracts';
import templateGalleryContract from './templateGalleryContract.json';
import { resolveTemplateAssetUrl } from './templateAssets';
import { getPreset, HISTORICAL_SUBWAY_GENERATOR } from './templates';
import type {
  StudioFormState,
  StudioTemplate,
  StudioTemplateId,
  StudioTemplateLockedSettings,
  TemplateMediaType,
} from './types';
import { hashString, stableStringify } from './stableHash';
import { explicitStudioWeightFormat, persistedStudioWeightFormat } from './weightFormat';
import historicalSelections from './templateHistoricalSelections.json';

// The reviewed index can legitimately be empty after its recipes become
// current again. Retain the record contract instead of inferring never[].
const historicalSelectionRecords: readonly {
  templateId: string;
  currentTemplateLockHash: string;
  templateLockHash: string;
  executionSelection: unknown;
  inputBindings?: StudioTemplate['inputBindings'];
  workflowBlockSettings?: unknown;
}[] = historicalSelections.records;
export { hashString, stableStringify } from './stableHash';

export const TEMPLATE_GALLERY_MANIFEST_PATH = resolveTemplateAssetUrl('/template-gallery/manifest.json') as string;

// Revocation follows the rejected proof, not the template id. A regenerated
// proof with a different decoded hash can qualify through the normal exactness
// and media-quality gates without a code change.
const REVOKED_TEMPLATE_MEDIA_HASHES = new Set([
  'sha256:decoded-video-framemd5:f679ba3e4fb4bedf3b0d3868462c6f9965b41bef76059164139e2373be3b8c2a',
  'sha256:decoded-video-framemd5:346b9ca1410359054c090c54f7238914997222f3999d836553cd3921817a07cf',
  'sha256:decoded-video-framemd5:7a8dd1467c1329a2908651182638d2fc26346da92d06c19dbfd97c6e303cd739',
  'sha256:decoded-video-framemd5:e82217fee5a001f021e135d148177e30138b6bb0ba25b83c17fd6612ca0d62c5',
  'sha256:decoded-video-rgba:1ef12155f87252ecf03a4e345d59bbb8852b1992f80663e03e235a7abed8fa74',
  'sha256:decoded-video-rgba:0b8c2f66c70c2d96d972177ccdf86f72f824a2aa4fe641d718d90e2e934e5a1f',
]);
const REVOKED_TEMPLATE_AUDIOVISUAL_IDENTITIES = [
  {
    decodedMediaHash: 'sha256:decoded-video-framemd5:f46d1387bd5848c62fe9343a800d813a906ea33e0139f43f50926cc822bb1de7',
    decodedAudioHash:
      'sha256:decoded-audio-pcm-s16le-48000-stereo:811cfa5f48a6b84410a861f25488709641f03d208092f60c6dbe6040f2b089aa',
  },
  {
    decodedMediaHash: 'sha256:decoded-video-framemd5:ce8d9c7a4dfdca142c3acdddfc316cc6945b315f3bf3482f0a71885e2ad272b0',
    decodedAudioHash:
      'sha256:decoded-audio-pcm-s16le-48000-stereo:e7b220a396afb0fd2c41037d83378fa097936bbcc1bc1889c6c45f24861f2633',
  },
];

export type TemplateGalleryManifestEntry = {
  templateId: StudioTemplateId;
  promptSettingsHash: string;
  templateLockHash: string;
  modelRevision: string;
  runtimeFingerprint: string;
  graphHash: string;
  proofLockHash: string;
  backendSourceFingerprint: string;
  backendContractFingerprint: string;
  modelCommit: string;
  modelSetHash?: string;
  inputArtifactsHash?: string;
  templateInputContractHash?: string;
  templateRevisionHash: string;
  provenancePath: string;
  provenanceHash: string;
  outputPath: string;
  thumbnailPath: string;
  cardPreviewPath?: string;
  cardPreviewSha256?: string;
  beforePath?: string;
  /** Byte hash of the public browser derivative at beforePath. */
  beforeMediaHash?: string;
  /** Byte hash of the provenance-bound source used to create a video beforePath derivative. */
  beforeSourceMediaHash?: string;
  afterPath?: string;
  posterPath?: string;
  mediaHash: string;
  decodedAudioHash?: string;
  audiovisualMediaHash?: string;
  mediaType: TemplateMediaType;
  verificationTimestamp: string;
  qualityReviewPath: string;
  qualityReviewHash: string;
  verificationStatus?: 'reviewed' | 'exact';
  qualityReviewStatus: 'approved_reviewed' | 'approved_exact';
  reviewer: string;
  reviewedAt: string;
  width?: number;
  height?: number;
  frames?: number;
  durationSeconds?: number;
};

export type TemplateGalleryManifest = {
  schemaVersion: 2;
  generatedAt: string;
  runtimeFingerprint: string;
  examples: TemplateGalleryManifestEntry[];
};

type GalleryRecord = Record<string, unknown>;

function galleryRecord(value: unknown): GalleryRecord | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as GalleryRecord) : null;
}

function validGalleryText(record: GalleryRecord, key: string, optional = false) {
  const value = record[key];
  if (optional && value === undefined) return;
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`The template gallery manifest has an invalid ${key}.`);
  }
}

function validGalleryPath(record: GalleryRecord, key: string, optional = false) {
  validGalleryText(record, key, optional);
  const value = record[key];
  if (value === undefined) return;
  const path = value as string;
  if (
    !path.startsWith('/template-gallery/') ||
    path.includes('\\') ||
    path.includes('//') ||
    path.split('/').some((segment) => segment === '.' || segment === '..')
  ) {
    throw new Error(`The template gallery manifest has an unsafe ${key}.`);
  }
}

export function parseTemplateGalleryManifest(value: unknown): TemplateGalleryManifest {
  const manifest = galleryRecord(value);
  if (!manifest || manifest.schemaVersion !== 2 || !Array.isArray(manifest.examples)) {
    throw new Error('The template gallery manifest is invalid.');
  }
  ['generatedAt', 'runtimeFingerprint'].forEach((key) => validGalleryText(manifest, key));
  if (!Number.isFinite(Date.parse(manifest.generatedAt as string))) throw new Error('Invalid gallery timestamp.');

  const seen = new Set<StudioTemplateId>();
  const requiredText = [
    'promptSettingsHash',
    'templateLockHash',
    'modelRevision',
    'runtimeFingerprint',
    'graphHash',
    'proofLockHash',
    'backendSourceFingerprint',
    'backendContractFingerprint',
    'modelCommit',
    'templateRevisionHash',
    'provenanceHash',
    'mediaHash',
    'verificationTimestamp',
    'qualityReviewHash',
    'qualityReviewStatus',
    'reviewer',
    'reviewedAt',
  ];
  const optionalText = [
    'modelSetHash',
    'inputArtifactsHash',
    'templateInputContractHash',
    'cardPreviewSha256',
    'beforeMediaHash',
    'beforeSourceMediaHash',
    'decodedAudioHash',
    'audiovisualMediaHash',
    'verificationStatus',
  ];
  const examples = manifest.examples.map((raw, index) => {
    const entry = galleryRecord(raw);
    if (!entry) throw new Error(`The template gallery manifest example ${index + 1} is invalid.`);
    validGalleryText(entry, 'templateId');
    validGalleryText(entry, 'mediaType');
    requiredText.forEach((key) => validGalleryText(entry, key));
    optionalText.forEach((key) => validGalleryText(entry, key, true));
    ['provenancePath', 'outputPath', 'thumbnailPath', 'qualityReviewPath'].forEach((key) =>
      validGalleryPath(entry, key),
    );
    ['cardPreviewPath', 'beforePath', 'afterPath', 'posterPath'].forEach((key) => validGalleryPath(entry, key, true));

    const templateId = coerceStudioTemplateId(entry.templateId);
    if (!templateId || templateId !== entry.templateId || seen.has(templateId)) {
      throw new Error(`The template gallery manifest has an invalid or duplicate templateId: ${entry.templateId}.`);
    }
    seen.add(templateId);
    if (!['image', 'video', 'audio', 'json'].includes(entry.mediaType as string)) throw new Error('Invalid mediaType.');
    if (entry.verificationStatus !== undefined && !['reviewed', 'exact'].includes(entry.verificationStatus as string)) {
      throw new Error('Invalid verificationStatus.');
    }
    if (!['approved_reviewed', 'approved_exact'].includes(entry.qualityReviewStatus as string)) {
      throw new Error('Invalid qualityReviewStatus.');
    }
    if (![entry.verificationTimestamp, entry.reviewedAt].every((item) => Number.isFinite(Date.parse(item as string)))) {
      throw new Error('Invalid review timestamp.');
    }
    ['width', 'height', 'frames', 'durationSeconds'].forEach((key) => {
      const metric = entry[key];
      if (metric !== undefined && (typeof metric !== 'number' || !Number.isFinite(metric) || metric < 0)) {
        throw new Error(`The template gallery manifest has an invalid ${key}.`);
      }
      if (metric !== undefined && key !== 'durationSeconds' && !Number.isInteger(metric)) {
        throw new Error(`The template gallery manifest has an invalid ${key}.`);
      }
    });
    return { ...entry, templateId } as TemplateGalleryManifestEntry;
  });
  return {
    schemaVersion: 2,
    generatedAt: manifest.generatedAt as string,
    runtimeFingerprint: manifest.runtimeFingerprint as string,
    examples,
  };
}

export type TemplateExampleUiState = {
  status: 'reviewed' | 'exact' | 'historical' | 'modified' | 'blocked' | 'unverified' | 'non_exact';
  label: string;
  tone: 'success' | 'warning' | 'error' | 'neutral';
  modifiedFields: Array<keyof StudioTemplateLockedSettings>;
  manifestEntry?: TemplateGalleryManifestEntry;
};

const LOCKED_FIELDS = [
  'mode',
  'modelType',
  'prompt',
  'negativePrompt',
  'width',
  'height',
  'seed',
  'randomSeed',
  'steps',
  'guidanceScale',
  'resourceMode',
  'dtype',
  'weightFormat',
  'quantizationMode',
  'autoOffload',
  'offloadMode',
  'strength',
  'layers',
  'outpaintLeft',
  'outpaintRight',
  'outpaintTop',
  'outpaintBottom',
  'outpaintOverlap',
  'outpaintFeather',
  'outpaintFillColor',
  'sourceVideo',
  'maskVideo',
  'controlVideo',
  'sourceAudio',
  'referenceAudio',
  'lyrics',
  'audioDuration',
  'extensionDuration',
  'vocalLanguage',
  'repaintingStart',
  'repaintingEnd',
  'audioCoverStrength',
  'shift',
  'bpm',
  'keyscale',
  'timesignature',
  'numFrames',
  'fps',
  'conditioningScale',
  'guidanceScale2',
  'outputType',
  'maxSequenceLength',
  'attentionKwargsJson',
] satisfies Array<keyof StudioTemplateLockedSettings>;

export function getTemplateInputContractHash(template: StudioTemplate) {
  const defaults = (template.inputBindings ?? [])
    .filter((binding) => binding.origin === 'template')
    .map((binding) => ({
      id: binding.id,
      field: binding.field,
      mediaType: binding.mediaType,
      assets: binding.defaultAssets.map((asset) => ({
        id: asset.id,
        mediaType: asset.mediaType,
        runtimeSha256: asset.runtimeSha256,
      })),
    }));
  if (defaults.length === 0) return undefined;
  return `tic_${hashString(stableStringify(defaults))}`;
}

export function getTemplateLockedSettings(
  template: StudioTemplate,
): StudioTemplateLockedSettings & Partial<Pick<StudioFormState, 'device' | 'speechLanguage'>> {
  const defaults = getFormDefaultsForMode(template.mode, template.modelType);
  const presetValues = getPreset(template.presetId)?.values ?? {};
  const lockedSettings = template.example?.lockedSettings ?? {};
  const merged: StudioFormState = {
    ...defaults,
    ...presetValues,
    ...lockedSettings,
    mode: template.mode,
    modelType: template.modelType,
    prompt: template.prompt,
    negativePrompt: template.negativePrompt ?? '',
    seed: template.example?.lockedSeed ?? lockedSettings.seed ?? defaults.seed,
    randomSeed: false,
  };

  return LOCKED_FIELDS.reduce(
    (settings, field) =>
      field === 'weightFormat'
        ? {
            ...settings,
            ...(explicitStudioWeightFormat(merged) !== undefined
              ? { weightFormat: explicitStudioWeightFormat(merged) }
              : {}),
          }
        : { ...settings, [field]: merged[field] },
    {
      ...(lockedSettings.device !== undefined && { device: lockedSettings.device }),
      ...(lockedSettings.speechLanguage !== undefined && { speechLanguage: lockedSettings.speechLanguage }),
    } as StudioTemplateLockedSettings & Partial<Pick<StudioFormState, 'device' | 'speechLanguage'>>,
  );
}

export function getTemplateLockHash(
  template: StudioTemplate,
  modelRevision = template.example?.modelRevision ?? 'unlocked',
) {
  const workflowLock =
    template.workflowBlocks?.length ||
    template.workflowBlockSettings?.retainedSoundMix ||
    template.workflowBlockSettings?.encodingInputs ||
    template.workflowBlockSettings?.videoPromptWindows
      ? {
          blocks: template.workflowBlocks ?? [],
          settings: template.workflowBlockSettings ?? {},
        }
      : undefined;
  return `tpl_${hashString(
    stableStringify({
      templateId: template.id,
      lockedSettings: getTemplateLockedSettings(template),
      modelRevision,
      mediaType: template.example?.mediaType ?? 'image',
      ...(template.executionSelection ? { executionSelection: template.executionSelection } : {}),
      ...(workflowLock ? { workflow: workflowLock } : {}),
    }),
  )}`;
}

export function getPromptSettingsHash(settings: StudioTemplateLockedSettings | StudioFormState) {
  const promptSettings = LOCKED_FIELDS.reduce(
    (locked, field) =>
      field === 'weightFormat'
        ? {
            ...locked,
            ...(explicitStudioWeightFormat(settings) !== undefined
              ? { weightFormat: explicitStudioWeightFormat(settings) }
              : {}),
          }
        : { ...locked, [field]: settings[field] },
    {} as StudioTemplateLockedSettings,
  );

  return `ps_${hashString(stableStringify(promptSettings))}`;
}

export function getTemplateModifiedFields(template: StudioTemplate, form: StudioFormState) {
  const locked = getTemplateLockedSettings(template);
  return LOCKED_FIELDS.filter((field) => {
    const lockedValue = field === 'weightFormat' ? persistedStudioWeightFormat(locked[field]) : locked[field];
    const formValue = field === 'weightFormat' ? persistedStudioWeightFormat(form[field]) : form[field];
    if (field === 'weightFormat' && (lockedValue === null || formValue === null)) return true;
    return String(lockedValue) !== String(formValue);
  });
}

export function isTemplateExactEligible(template: StudioTemplate, form: StudioFormState) {
  return getTemplateModifiedFields(template, form).length === 0;
}

export function isRetainedVideoPreview(template: StudioTemplate, entry: TemplateGalleryManifestEntry | undefined) {
  return (
    entry?.mediaType === 'video' &&
    entry.verificationStatus === 'reviewed' &&
    entry.qualityReviewStatus === 'approved_reviewed' &&
    /^sha256:retained-template-association-v1:[a-f0-9]{64}$/u.test(entry.proofLockHash) &&
    entry.outputPath.endsWith('.mp4') &&
    Boolean(entry.decodedAudioHash) === Boolean(entry.audiovisualMediaHash) &&
    retainedVideoPreviewMatches(template.example?.retainedVideoPreview, entry, template.mode === 'text_to_3d')
  );
}

function matchesTemplateMediaContract(template: StudioTemplate, entry: TemplateGalleryManifestEntry) {
  if (entry.mediaType !== 'video') return true;

  const contract = templateGalleryContract.video;
  const expected = {
    ...(template.example?.expectedOutput ?? {}),
    ...(template.example?.galleryExpectedOutput ?? {}),
  };
  const width = Number(entry.width ?? 0);
  const height = Number(entry.height ?? 0);
  const frames = Number(entry.frames ?? 0);
  const durationSeconds = Number(entry.durationSeconds ?? 0);
  const shortEdge = Math.min(width, height);
  const longEdge = Math.max(width, height);
  const sourceTimingPreserved =
    template.mode === 'video_to_video' &&
    sourceVideoTimingMatches(expected.sourceTiming, { frames, durationSeconds }) &&
    (entry.beforeSourceMediaHash ?? entry.beforeMediaHash) === expected.sourceTiming?.sourceMediaHash;
  const retainedPreview = isRetainedVideoPreview(template, entry);
  if (
    (!sourceTimingPreserved && !retainedPreview && durationSeconds < contract.minimumDurationSeconds) ||
    (!sourceTimingPreserved && !retainedPreview && frames < contract.minimumFrames) ||
    (!retainedPreview && (shortEdge < contract.minimumShortEdge || longEdge < contract.minimumLongEdge))
  ) {
    return false;
  }
  if (expected.requiresAudio === true && (!entry.decodedAudioHash || !entry.audiovisualMediaHash)) {
    return false;
  }

  if (expected?.width !== undefined && width !== Number(expected.width)) return false;
  if (expected?.height !== undefined && height !== Number(expected.height)) return false;
  if (expected?.frames !== undefined && frames !== Number(expected.frames)) return false;
  if (
    expected?.durationSeconds !== undefined &&
    Math.abs(durationSeconds - Number(expected.durationSeconds)) > contract.durationToleranceSeconds
  ) {
    return false;
  }
  return true;
}

function isRevokedTemplateMedia(entry: TemplateGalleryManifestEntry) {
  if (REVOKED_TEMPLATE_MEDIA_HASHES.has(entry.mediaHash)) return true;
  return REVOKED_TEMPLATE_AUDIOVISUAL_IDENTITIES.some(
    (identity) => identity.decodedMediaHash === entry.mediaHash && identity.decodedAudioHash === entry.decodedAudioHash,
  );
}

export function findManifestEntry(
  template: StudioTemplate,
  manifest: TemplateGalleryManifest | null | undefined,
  options: { requireCardPreview?: boolean } = {},
) {
  if (!manifest || manifest.schemaVersion !== 2) return undefined;
  const requireCardPreview = options.requireCardPreview ?? true;
  const promptSettingsHash = getPromptSettingsHash(getTemplateLockedSettings(template));
  const templateInputContractHash = getTemplateInputContractHash(template);
  return manifest.examples.find(
    (entry) =>
      coerceStudioTemplateId(entry.templateId) === template.id &&
      entry.templateLockHash === getTemplateLockHash(template, entry.modelRevision) &&
      entry.promptSettingsHash === promptSettingsHash &&
      entry.templateInputContractHash === templateInputContractHash &&
      ['approved_reviewed', 'approved_exact'].includes(entry.qualityReviewStatus) &&
      Boolean(entry.qualityReviewHash) &&
      Boolean(entry.provenanceHash) &&
      Boolean(entry.graphHash) &&
      Boolean(entry.mediaHash) &&
      !isRevokedTemplateMedia(entry) &&
      matchesTemplateMediaContract(template, entry) &&
      (entry.mediaType !== 'video' ||
        !requireCardPreview ||
        isRetainedVideoPreview(template, entry) ||
        (Boolean(entry.cardPreviewPath) && Boolean(entry.cardPreviewSha256))),
  );
}

function historicalWorkflowSettings(value: unknown, recordedModels: readonly string[]): unknown {
  if (Array.isArray(value)) return value.map((item) => historicalWorkflowSettings(item, recordedModels));
  if (!value || typeof value !== 'object') return value;
  const artifact = value as Record<string, unknown>;
  // Some old creator locks predate an explicit authoring revision even though
  // the actual published run already records that exact immutable artifact.
  // Keep all other artifact metadata in the lock, including its weight hash.
  const recordedRevision =
    artifact.source === 'hub' &&
    typeof artifact.value === 'string' &&
    !artifact.value.split('/').some((part) => !part || part === '.' || part === '..') &&
    typeof artifact.revision === 'string' &&
    /^[a-f0-9]{40}$/u.test(artifact.revision) &&
    recordedModels.some((identity) => {
      const [repository, revision] = identity.split('@');
      return (
        typeof repository === 'string' &&
        revision === artifact.revision &&
        /^[^/@]+\/[^/@]+$/u.test(repository) &&
        (artifact.value === repository || (artifact.value as string).startsWith(`${repository}/`))
      );
    });
  return Object.fromEntries(
    Object.entries(artifact).flatMap(([key, item]) =>
      key === 'revision' && recordedRevision ? [] : [[key, historicalWorkflowSettings(item, recordedModels)]],
    ),
  );
}

/** Approved media from an earlier creator lock. It is display provenance,
 * never proof of the current graph or execution selection. */
export function findHistoricalTemplateRecipe(
  template: StudioTemplate,
  manifest: TemplateGalleryManifest | null | undefined,
  options: { requireCardPreview?: boolean } = {},
) {
  if (template.workflowBlockSettings?.retainedSoundMix && template.id === HISTORICAL_SUBWAY_GENERATOR.id)
    template = HISTORICAL_SUBWAY_GENERATOR;
  if (!template.executionSelection || !manifest || manifest.schemaVersion !== 2) return undefined;
  for (const record of historicalSelectionRecords) {
    if (record.templateId !== template.id) continue;
    const entry = manifest.examples.find((candidate) => candidate.templateId === template.id);
    if (
      !entry ||
      entry.modelCommit !== entry.modelRevision ||
      record.currentTemplateLockHash !== getTemplateLockHash(template, entry.modelRevision) ||
      record.templateLockHash !== entry.templateLockHash
    )
      continue;
    const candidate: StudioTemplate = {
      ...template,
      executionSelection: (record.executionSelection ?? undefined) as StudioTemplate['executionSelection'],
      ...(record.inputBindings !== undefined && { inputBindings: record.inputBindings }),
      ...(record.workflowBlockSettings !== undefined && {
        workflowBlockSettings: record.workflowBlockSettings as StudioTemplate['workflowBlockSettings'],
      }),
    };
    if (findManifestEntry(candidate, { ...manifest, examples: [entry] }, options)) {
      return { template: candidate, entry };
    }
  }
  const previous = { ...template, executionSelection: undefined };
  const historical = findManifestEntry(previous, manifest, options);
  if (historical) return { template: previous, entry: historical };
  if (!template.workflowBlockSettings) return undefined;
  for (const entry of manifest.examples) {
    if (
      coerceStudioTemplateId(entry.templateId) !== template.id ||
      typeof entry.modelCommit !== 'string' ||
      entry.modelRevision !== entry.modelCommit
    )
      continue;
    const candidate = {
      ...previous,
      workflowBlockSettings: historicalWorkflowSettings(
        template.workflowBlockSettings,
        entry.modelCommit.split(' | '),
      ) as StudioTemplate['workflowBlockSettings'],
    };
    if (findManifestEntry(candidate, { ...manifest, examples: [entry] }, options)) {
      return { template: candidate, entry };
    }
  }
  return undefined;
}

export function findHistoricalTemplateManifestEntry(
  template: StudioTemplate,
  manifest: TemplateGalleryManifest | null | undefined,
  options: { requireCardPreview?: boolean } = {},
) {
  return findHistoricalTemplateRecipe(template, manifest, options)?.entry;
}

export function getTemplateExampleUiState(
  template: StudioTemplate,
  form: StudioFormState,
  activeTemplateId: StudioTemplateId | null,
  manifest: TemplateGalleryManifest | null | undefined,
): TemplateExampleUiState {
  const modifiedFields = activeTemplateId === template.id ? getTemplateModifiedFields(template, form) : [];
  if (modifiedFields.length > 0) {
    return { status: 'modified', label: 'Modified', tone: 'warning', modifiedFields };
  }

  const manifestEntry = findManifestEntry(template, manifest);
  if (manifestEntry) {
    const verificationStatus =
      manifestEntry.verificationStatus ??
      (manifestEntry.qualityReviewStatus === 'approved_exact' ? 'exact' : 'reviewed');
    return {
      status: verificationStatus,
      label: verificationStatus === 'exact' ? 'Exact' : 'Reviewed',
      tone: 'success',
      modifiedFields,
      manifestEntry,
    };
  }
  const historical = findHistoricalTemplateManifestEntry(template, manifest);
  if (historical)
    return {
      status: 'historical',
      label: 'Previous recipe example',
      tone: 'neutral',
      modifiedFields,
      manifestEntry: historical,
    };

  if (template.example?.status === 'blocked') {
    return { status: 'blocked', label: 'Blocked', tone: 'error', modifiedFields };
  }

  if (template.example?.status === 'non_exact') {
    return { status: 'non_exact', label: 'Non-exact', tone: 'neutral', modifiedFields };
  }

  return { status: 'unverified', label: 'Unverified', tone: 'neutral', modifiedFields };
}

export function templateManifestPath(path: string | undefined) {
  return resolveTemplateAssetUrl(path);
}

export type TemplateCardMedia = {
  beforePath?: string;
  mediaPath?: string;
  thumbnailPath?: string;
};

/**
 * Resolves card media through the same exactness gate used to qualify a
 * published example. The browser selects display-only showcases separately.
 * Card browsing is independent from the active form: a
 * user editing an instantiated workflow must not invalidate the immutable
 * base-template preview. Conversely, a stale, revoked, or mismatched manifest
 * entry must not contribute any generated card media.
 *
 * The browser sets currentRecipeOnly so historical and editorial artwork cannot
 * appear as current recipe output. Metadata consumers can still request the legacy fallback.
 */
export function getTemplateCardMedia(
  template: StudioTemplate,
  manifest: TemplateGalleryManifest | null | undefined,
  options: { currentRecipeOnly?: boolean } = {},
): TemplateCardMedia {
  const manifestEntry =
    findManifestEntry(template, manifest) ??
    (!options.currentRecipeOnly ? findHistoricalTemplateManifestEntry(template, manifest) : undefined);
  if (!manifestEntry && options.currentRecipeOnly) return {};
  const retainedPreview = isRetainedVideoPreview(template, manifestEntry);
  const bundledSourcePreview =
    template.outputKinds?.[0] === 'audio'
      ? template.inputBindings
          ?.filter((binding) => binding.origin === 'template')
          .flatMap((binding) => binding.defaultAssets)
          .find((asset) => asset.previewPath)?.previewPath
      : undefined;
  const manifestPoster = retainedPreview
    ? manifestEntry?.posterPath
    : (manifestEntry?.thumbnailPath ?? manifestEntry?.posterPath);
  const thumbnailPath =
    templateManifestPath(manifestPoster) ??
    (!options.currentRecipeOnly
      ? templateManifestPath(template.example?.thumbnailPath ?? template.example?.outputPath)
      : undefined);
  const selectedAudioExample =
    !options.currentRecipeOnly && template.outputKinds?.[0] === 'audio'
      ? templateManifestPath(template.example?.outputPath)
      : undefined;
  const generatedOutputPath =
    templateManifestPath(manifestEntry?.afterPath ?? manifestEntry?.outputPath) ?? selectedAudioExample;
  const isVideo = template.outputKinds?.[0] === 'video' || manifestEntry?.mediaType === 'video';

  return {
    beforePath: templateManifestPath(manifestEntry?.beforePath ?? bundledSourcePreview),
    mediaPath: isVideo
      ? templateManifestPath(
          manifestEntry?.cardPreviewPath ?? (retainedPreview ? manifestEntry?.outputPath : undefined),
        )
      : generatedOutputPath,
    thumbnailPath,
  };
}
