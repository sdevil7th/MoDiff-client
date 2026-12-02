import { hashString, stableStringify } from './stableHash';
import { savedAttentionDefaultUpdate } from './savedStudioSpecCompatibility';
import type {
  StudioExecutionProfile,
  StudioExecutionSpec,
  StudioFormState,
  StudioGraphRole,
  StudioGraphBinding,
  StudioModelProfile,
  StudioMode,
  StudioModelType,
} from './types';
import type { StudioExpertQuantizationPolicy } from './optionalRuntimes';

const SPEC_ID = /^[a-z\d][a-z\d._:-]{0,127}$/;
const FIELD_ID = /^[A-Za-z_][A-Za-z\d_]{0,63}$/;
const NODE_KEY = /^modules\.[A-Za-z\d_]+\.[A-Za-z\d_]+$/;
const PIPELINE_CLASS = /^[A-Za-z_][A-Za-z\d_.]{0,255}$/;
export const REPO_ID = /^[A-Za-z\d_.-]+\/[A-Za-z\d_.-]+$/;
export const BUILTIN_ARTIFACT_ID = /^builtin:\/\/[a-z\d][a-z\d._-]*(?:\/[a-z\d][a-z\d._-]*)+$/;
export function isStudioArtifactId(value: string) {
  return REPO_ID.test(value) || BUILTIN_ARTIFACT_ID.test(value);
}
const SPEC_KEYS =
  'actions,autoFields,auxiliaryTerminalRoles,bindings,canonicalizationVersion,contentHash,defaultRepo,edges,executionPath,executionProfileId,id,loaderAction,loaderModule,mode,modelType,pipelineClass,roles,schemaVersion';
// `auxiliaryTerminalRoles` is a hash-covered schema-v1 extension. Specs that
// predate it remain valid and retain the exact original meaning: no auxiliary
// execution sinks were declared.
const LEGACY_SPEC_KEYS =
  'actions,autoFields,bindings,canonicalizationVersion,contentHash,defaultRepo,edges,executionPath,executionProfileId,id,loaderAction,loaderModule,mode,modelType,pipelineClass,roles,schemaVersion';
// An optional sealed-provider dependency is hash-covered. Neither extension
// changes the accepted key set or hash of specifications that predate it.
const SPEC_KEY_SETS = new Set([
  SPEC_KEYS,
  LEGACY_SPEC_KEYS,
  ...[SPEC_KEYS, LEGACY_SPEC_KEYS].map((keys) => [...keys.split(','), 'requiredDiffusersProvider'].sort().join()),
]);
const RUNTIME_PROVIDER_ID = /^[a-z\d][a-z\d._-]{0,127}$/;
function listed<T extends string>(value: string) {
  return new Set(value.split('|') as T[]);
}
const SPEC_ROLES = listed<StudioGraphRole>(
  'models|prompt|promptEnhance|beforeEncode|textEncode|duration|conditionEncode|referenceEncode|imageEmbeddings|imageEncode|videoEncode|loadLastImage|controlnetModel|controlnet|loadIPAdapterImage|guider|ipAdapter|denoise|decode|afterDecode|diffusersQuantization|diffusersRecipe|diffusersImagePipeline|diffusersImageGenerate|diffusersUnconditionalGenerate|diffusersPredictMap|diffusersThreeDPipeline|diffusersThreeDGenerate|loadImage|loadControlImage|controlPreprocessor|loadMask|qwenOutpaintCanvas|outpaintCanvas|diffusersImageControl|diffusersImageControlEdit|diffusersImageControlInpaint|diffusersImageLayerDecompose|diffusersImageEdit|diffusersImageInpaint|preview|wanPipeline|wanGenerate|videoExport|loadVideo|loadReferenceVideo|loadControlVideo|loadMaskVideo|loadPoseVideo|loadFaceVideo|loadBackgroundVideo|normalizeVideo|normalizeReferenceVideo|normalizeControlVideo|referencePreprocessor|alignMaskVideo|audioPipeline|audioGenerate|audioExport|loadAudio|loadReferenceAudio|audioLoudnessMatch|audioJoin|audioOperation|dataOperation|dataPreview|dataExport|speechModel|transcribeAudio|transcriptPreview|transformersTextModel|transformersTextGenerate|transformersImageTextModel|transformersImageTextGenerate|transformersAnyToAnyModel|transformersAnyToAnyGenerate|transformersTextPreview|imageOperation|imageUpscaler|videoOperation|videoUpscaler',
);
const BINDING_SOURCES = listed(
  'quantizationMode|quantizedComponents|dualQuantizedComponents|pipelineQuantizedComponents|dtype|deviceMapNone|offloadMode|device|attentionBackend|nativeFlashAttention|nativeMath|empty|emptyList|true|false|ordinary|fp16|transformer|dualTransformer|videoVaeTiling|regionalCompile|denoiserCache|layerwiseCasting|channelsLast|artifact|defaultRevision|modelVariant|pipelineClass|executionProfileId|defaultWorkflow|workflowId|semanticGeneratorBlock|workflowPromptEnhancerBlock|workflowBeforeEncodeBlock|workflowTextEncoderBlock|workflowImageEncoderBlock|workflowVaeEncoderBlock|workflowImageEmbeddingsBlock|workflowDenoiseBlock|workflowDecodeBlock|workflowAfterDecodeBlock|kind|repo|revision|adapterWeightName|controlnetKind|controlnetRepo|controlnetRevision|controlnetOffloadMode|controlnetWeightVariant|controlnetRouteVariant|controlnetLoadClass|ipAdapterRepo|ipAdapterRevision|ipAdapterWeightName|classifierFreeGuidance|motionAdapterRepo|motionAdapterRevision|wanVaceRevision|mode|autoOffload|prompt|negativePrompt|promptRef|width|height|optionalWidth|optionalHeight|seed|steps|distilledSteps4|guidanceScale|distilledGuidance1|pagScale|pagAdaptiveScale|processingResolution|matchInputResolution|depth|batchSize|eta|classLabel|strength|layers|resolution|cfgNormalize|useEnglishPrompt|outputType|maxSequenceLength|controlImage|controlMode|ipAdapterImage|ipAdapterScale|references|referenceImages|conditionImages|lastImage|maskImage|paddingMaskCrop|outpaintLeft|outpaintRight|outpaintTop|outpaintBottom|outpaintOverlap|outpaintFeather|outpaintFillColor|sourceVideo|referenceVideos|controlVideo|maskVideo|poseVideo|faceVideo|backgroundVideo|maskThreshold127|inpaintMaskGrow96|outpaintMaskGrow0|conditioningScale|controlGuidanceStart|controlGuidanceEnd|cannyLowThreshold|cannyHighThreshold|videoCannyLowThreshold100|videoCannyHighThreshold200|alphaMode|addAlpha|removeAlpha|oneFrame|numFrames|requiredNumFrames|shift|fps|guidanceScale2|useGuidanceScale2|attentionKwargsJson|oneVideo|segmentFrameLength|previousConditioningFrames|segmentFrameLength77|previousConditioningFrames1|motionEncodeBatchSize1|temporalTileSize80|temporalOverlap24|temporalOverlapConditionStrength05|adainFactor025|framepackSampling|latentWindowSize9|trueCfgScale1|text2music|text2audio|cover|continuation|repaint|transcribe|translate|anyToAnyText|anyToAnyImage|sourceAudio|referenceAudio|speechLanguage|speechTimestamps|speechChunkSeconds|speechStrideSeconds|maxNewTokens|minNewTokens|doSample|temperature|topP|topK|numBeams|repetitionPenalty|useChatTemplate|lyrics|audioDuration|extensionDuration|vocalLanguage|bpmNormalized|keyscale|timesignature|repaintingStart|repaintingEnd|audioCoverStrength|sampleRate16000|sampleRate24000|sampleRate44100|sampleRate48000|numWaveforms1|numWaveforms3|referenceWindow15|targetPeakMinus1|maxAdjustment12|boundaryFade001',
);
BINDING_SOURCES.add('weightFormat');
// Reuse the closed Studio vocabulary for data-only fresh authoring recipes.
export function isStudioGraphRole(value: unknown): value is StudioGraphRole {
  return typeof value === 'string' && SPEC_ROLES.has(value as StudioGraphRole);
}
export function isStudioExecutionBindingSource(value: unknown): value is string {
  return typeof value === 'string' && BINDING_SOURCES.has(value);
}
const AUTO_FIELDS = listed(
  'resolvedArtifact|artifact|installTarget.repo|modelRepo|pipelineClass|dtype|offloadMode|quantizedComponents|attentionBackend|regionalCompile|denoiserCache|layerwiseCasting|channelsLast',
);
const MEDIA_OUTPUT_NODE_KEYS = listed(
  'modules.Image.Preview|modules.Video.Export|modules.Video.ExportWithAudio|modules.Audio.Export',
);
function invalid(): never {
  throw new Error('Invalid Studio execution specification.');
}

function record(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function unique<T>(items: T[]) {
  return new Set(items).size === items.length;
}

export function exactStudioExecutionSpecForForm(
  capabilities: readonly StudioModelProfile[],
  invalid: boolean,
  form: Pick<StudioFormState, 'modelType' | 'mode'>,
): StudioExecutionSpec | null | undefined {
  if (invalid) return null;
  const capability = capabilities.find((item) => item.modelType === form.modelType);
  if (capability?.studioExecutionSpecSchemaVersion !== 1) return undefined;
  if (!capability.studioExecutionSpecModes?.includes(form.mode)) return undefined;
  const matches = capability.studioExecutionSpecs?.filter((item) => item.mode === form.mode) ?? [];
  return matches.length === 1 ? matches[0] : null;
}

export function exactStudioExecutionProfileForForm(
  capabilities: readonly StudioModelProfile[],
  invalid: boolean,
  form: Pick<StudioFormState, 'modelType' | 'mode'>,
): StudioExecutionProfile | null | undefined {
  const spec = exactStudioExecutionSpecForForm(capabilities, invalid, form);
  if (!spec) return spec;
  const matches =
    capabilities
      .find((item) => item.modelType === form.modelType)
      ?.executionProfiles?.filter(
        (profile) => profile.id === spec.executionProfileId && profile.modes.includes(form.mode),
      ) ?? [];
  return matches.length === 1 ? matches[0] : null;
}

export function selectedModularQuantizationPolicy(
  form: Pick<StudioFormState, 'resourceMode' | 'quantizationMode'>,
  profile: StudioExecutionProfile | null | undefined,
) {
  const policy = profile?.expert_quantization_policy;
  return form.resourceMode === 'expert' &&
    profile?.execution_path === 'modular-diffusers' &&
    policy?.quantization_mode === form.quantizationMode
    ? policy
    : undefined;
}

export function modularQuantizationControls(policy: StudioExpertQuantizationPolicy) {
  const fields = {
    subfolder: policy.subfolder,
    component: policy.component,
    quant_type: policy.quantization_mode,
  };
  if (policy.quantization_mode !== 'bnb_4bit') return fields;
  return {
    ...fields,
    bnb_4bit_quant_type: policy.four_bit_quant_type,
    bnb_4bit_compute_dtype: policy.compute_dtype,
    bnb_4bit_use_double_quant: policy.double_quant,
    ...(policy.preserve_modules && { skip_module_names: policy.preserve_modules.join(',') }),
  };
}

export function parseStudioExecutionSpecs(
  value: unknown,
  modelType: StudioModelType,
  modes: readonly StudioMode[],
  profiles: readonly StudioExecutionProfile[] | undefined,
): StudioExecutionSpec[] {
  if (!Array.isArray(value) || value.length > 32) invalid();
  const specs = value.map((raw) => {
    if (!record(raw)) invalid();
    const keys = Object.keys(raw).sort().join();
    if (!SPEC_KEY_SETS.has(keys)) invalid();
    const profile = profiles?.find((item) => item.id === raw.executionProfileId);
    const hasProvider = Object.prototype.hasOwnProperty.call(raw, 'requiredDiffusersProvider');
    if (
      raw.schemaVersion !== 1 ||
      raw.canonicalizationVersion !== 1 ||
      typeof raw.id !== 'string' ||
      !SPEC_ID.test(raw.id) ||
      raw.modelType !== modelType ||
      !modes.includes(raw.mode as StudioMode) ||
      !profile ||
      hasProvider !== (profile.required_diffusers_provider !== undefined) ||
      (hasProvider &&
        (typeof raw.requiredDiffusersProvider !== 'string' ||
          !RUNTIME_PROVIDER_ID.test(raw.requiredDiffusersProvider) ||
          raw.requiredDiffusersProvider !== profile.required_diffusers_provider ||
          profile.optional_runtime_delivery !== 'optional_overlay' ||
          !profile.optional_runtime_profiles?.includes(raw.requiredDiffusersProvider))) ||
      !profile.modes.includes(raw.mode as StudioMode) ||
      raw.loaderModule !== profile.loader_module ||
      raw.loaderAction !== profile.loader_action ||
      raw.executionPath !== profile.execution_path ||
      raw.pipelineClass !== profile.pipeline_class ||
      raw.defaultRepo !== profile.default_repo ||
      typeof raw.executionPath !== 'string' ||
      !SPEC_ID.test(raw.executionPath) ||
      typeof raw.pipelineClass !== 'string' ||
      !PIPELINE_CLASS.test(raw.pipelineClass) ||
      typeof raw.defaultRepo !== 'string' ||
      raw.defaultRepo.length > 512 ||
      !isStudioArtifactId(raw.defaultRepo)
    )
      invalid();

    const roles = raw.roles;
    if (
      !Array.isArray(roles) ||
      roles.length < 2 ||
      roles.length > 32 ||
      roles.some(
        (item) =>
          !Array.isArray(item) ||
          item.length !== 4 ||
          !SPEC_ROLES.has(item[0] as StudioGraphRole) ||
          typeof item[1] !== 'string' ||
          !NODE_KEY.test(item[1]) ||
          !Number.isSafeInteger(item[2]) ||
          !Number.isSafeInteger(item[3]) ||
          Math.abs(item[2]) > 10_000 ||
          Math.abs(item[3]) > 10_000,
      )
    )
      invalid();
    const typedRoles = roles as StudioExecutionSpec['roles'];
    const roleIds = typedRoles.map(([role]) => role);
    if (!unique(roleIds) || !typedRoles.some((item) => item[1] === `${raw.loaderModule}.${raw.loaderAction}`))
      invalid();
    const roleSet = new Set(roleIds);

    const edgeList = raw.edges;
    if (
      !Array.isArray(edgeList) ||
      edgeList.length < 1 ||
      edgeList.length > 64 ||
      edgeList.some(
        (item) =>
          !Array.isArray(item) ||
          item.length !== 4 ||
          !roleSet.has(item[0] as StudioGraphRole) ||
          typeof item[1] !== 'string' ||
          !FIELD_ID.test(item[1]) ||
          !roleSet.has(item[2] as StudioGraphRole) ||
          typeof item[3] !== 'string' ||
          !FIELD_ID.test(item[3]),
      )
    )
      invalid();
    const edges = edgeList as StudioExecutionSpec['edges'];
    if (!unique(edges.map((item) => item.join('\0')))) invalid();
    const connected = new Set<StudioGraphRole>();
    const pending = [roleIds[0]];
    while (pending.length) {
      const role = pending.pop()!;
      if (connected.has(role)) continue;
      connected.add(role);
      for (const [sourceRole, , targetRole] of edges) {
        if (sourceRole === role && !connected.has(targetRole)) pending.push(targetRole);
        if (targetRole === role && !connected.has(sourceRole)) pending.push(sourceRole);
      }
    }
    if (connected.size !== roleSet.size) invalid();

    const auxiliaryTerminalRoles = raw.auxiliaryTerminalRoles;
    if (auxiliaryTerminalRoles !== undefined) {
      const outgoingRoles = new Set(edges.map(([sourceRole]) => sourceRole));
      const roleNodeKeys = new Map(typedRoles.map(([role, nodeKey]) => [role, nodeKey]));
      if (
        !Array.isArray(auxiliaryTerminalRoles) ||
        auxiliaryTerminalRoles.length > 16 ||
        auxiliaryTerminalRoles.some(
          (role) =>
            typeof role !== 'string' ||
            !SPEC_ROLES.has(role as StudioGraphRole) ||
            !roleSet.has(role as StudioGraphRole) ||
            outgoingRoles.has(role as StudioGraphRole) ||
            MEDIA_OUTPUT_NODE_KEYS.has(roleNodeKeys.get(role as StudioGraphRole) ?? ''),
        ) ||
        !unique(auxiliaryTerminalRoles)
      )
        invalid();
    }

    const bindingList = raw.bindings;
    if (
      !Array.isArray(bindingList) ||
      bindingList.length < 1 ||
      bindingList.length > 128 ||
      bindingList.some(
        (item) =>
          !Array.isArray(item) ||
          item.length !== 3 ||
          !roleSet.has(item[0] as StudioGraphRole) ||
          typeof item[1] !== 'string' ||
          !FIELD_ID.test(item[1]) ||
          !BINDING_SOURCES.has(item[2] as string),
      )
    )
      invalid();
    const bindings = bindingList as StudioExecutionSpec['bindings'];
    if (!unique(bindings.map(([role, param]) => `${role}\0${param}`))) invalid();
    const autoFields = raw.autoFields;
    if (
      !Array.isArray(autoFields) ||
      autoFields.length > 32 ||
      !autoFields.every((item) => AUTO_FIELDS.has(item)) ||
      !unique(autoFields) ||
      !Array.isArray(raw.actions) ||
      raw.actions.length !== 0
    )
      invalid();
    const { contentHash, ...semantic } = raw;
    if (contentHash !== `studio-spec-v1-${hashString(stableStringify(semantic))}`) {
      invalid();
    }
    return raw as unknown as StudioExecutionSpec;
  });
  if (!unique(specs.map(({ id }) => id)) || !unique(specs.map(({ mode }) => mode))) invalid();
  return specs;
}

export function studioExecutionSpecRuntimeReceipt(
  binding: StudioGraphBinding | null,
  capabilities: readonly StudioModelProfile[],
  executableNodes?: Readonly<Record<string, unknown>>,
) {
  if (!binding?.executionSpec) return undefined;
  const receipt = binding.executionSpec;
  const exact = capabilities
    .find((item) => item.modelType === binding.modelType)
    ?.studioExecutionSpecs?.find((item) => item.id === receipt.id && item.contentHash === receipt.contentHash);
  const spec = exact ?? exactStudioExecutionSpecForBinding(capabilities, false, binding);
  if (!spec || spec.mode !== binding.mode) throw new Error('The Studio execution specification receipt is stale.');
  const nodes = Object.fromEntries(
    spec.roles.map(([role]) => {
      const nodeId = binding.nodes[role];
      if (!nodeId) throw new Error('The Studio execution specification node receipt is incomplete.');
      return [role, nodeId];
    }),
  );
  // These reviewed authoring transformations replace disabled base nodes.
  // Their ordinary graph must not claim the obsolete single-shot runtime spec.
  // Additive routes retain the receipt, and Auto contracts still require it at
  // the backend whenever their selected plan declares that base specification.
  const replacesBaseNodes = binding.controlled?.contractIds.some((id) =>
    ['video-sequence.v1', 'quality-video.t2v.v1', 'quality-video.i2v.v1', 'lyric-video.v1'].includes(id),
  );
  if (
    replacesBaseNodes &&
    executableNodes &&
    Object.values(nodes).some((id) => !Object.prototype.hasOwnProperty.call(executableNodes, id))
  ) {
    return undefined;
  }
  return {
    schemaVersion: binding.executionSpec.schemaVersion,
    id: binding.executionSpec.id,
    contentHash: binding.executionSpec.contentHash,
    nodes,
  };
}

export function exactStudioExecutionSpecForBinding(
  capabilities: readonly StudioModelProfile[],
  invalid: boolean,
  binding: StudioGraphBinding,
): StudioExecutionSpec | null | undefined {
  const current = exactStudioExecutionSpecForForm(capabilities, invalid, binding);
  if (!current) return current;
  const saved = binding.executionSpec;
  if (saved?.schemaVersion !== 1 || saved.id !== current.id || saved.executionProfileId !== current.executionProfileId)
    return null;
  const update = savedAttentionDefaultUpdate(binding);
  return saved.contentHash === current.contentHash || update?.currentHash === current.contentHash ? current : null;
}
