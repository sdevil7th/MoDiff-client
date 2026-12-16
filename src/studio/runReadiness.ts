import { hasAncillaryExecutionClaim, type PreparedExecutionScope } from '../workflow/prepareExecutionScope';
import { orderedRunIssues } from './runIssuePresentation';
import { inspectRequiredGraphInputs } from './requiredGraphInputs';
import {
  selectedNodeWeightFormatArtifact,
  studioWeightFormatProfile,
  hasNonNativeStudioWeightFormat,
} from './weightFormat';
import {
  useFlowStore,
  withoutBlockCompilationTransientsV2,
  resolveFlowExecutionTargetNodeIds,
} from '../stores/useFlowStore';
import { buildApiGraphExport, executableFlowNodes } from '../stores/flowGraphExport';
import { useNodesStore } from '../stores/useNodeStore';
import { runtimeFailureTargetsActiveWorkflow, useRunIssueStore } from '../stores/useRunIssueStore';
import {
  advanceWorkflowOperationContext,
  assertWorkflowOperationContext,
  currentAutoResourcePlanTarget,
  useStudioStore,
  type WorkflowOperationContext,
} from '../stores/useStudioStore';
import { useTaskStore, type Task } from '../stores/useTaskStore';
import { getStudioModelCacheStatus } from './modelCache';
import {
  getGraphWorkflowArtifactRequirements,
  getStudioWorkflowArtifactRequirements,
  type WorkflowGraphArtifactReference,
} from './artifactRequirements';
import {
  DEFAULT_STUDIO_FORM,
  getProfileForForm,
  getStudioModelDisplayName,
  normalizeStudioOffloadMode,
  offloadModeIsSupported,
  STUDIO_MODE_LABELS,
  STUDIO_OFFLOAD_LABELS,
} from './modelProfiles';
import { resolveStudioResourceForm } from './resourcePlanner';
import {
  autoProofIsReady,
  autoPlanHasRuntimeIssue,
  autoPlanIsReady,
  autoResourceCompatibility,
  autoResourceInstallTarget,
  controlledArtifactProofNotice,
  selectedHubRepo,
  selectedAutoCandidate,
} from './autoResource';
import { studioOffloadPlanConflict } from './deviceOffload';
import type {
  GraphInspectionSummary,
  RunReadinessDecision,
  RunReadinessIssue,
  StudioFormState,
  StudioModelProfile,
} from './types';
import { exactStudioCapabilitySupport, exactStudioCapabilityUnsupportedMessage } from './modelCapabilities';
import { runtimeOptionValues } from './runtimeOptions';
import type { RuntimeCudaDevice, RuntimeMpsDevice, RuntimeStatus, RuntimeXpuDevice } from '../stores/useNodeStore';
import type { RuntimeResourceSnapshot } from './runtimeResources';
import { getStudioGraphRunBlockingMessage } from './graphBridge';
import { optionalRuntimeBlockState } from './optionalRuntimes';
import {
  exactStudioExecutionProfileForForm,
  exactStudioExecutionSpecForForm,
  modularQuantizationControls,
  REPO_ID,
} from './executionSpecs';
import { getStudioTemplateLoraBaseModel } from './templates';
import { useHuggingFaceClusterRuntimeStore } from '../stores/useHuggingFaceClusterRuntimeStore';
import { useUserBlockStore } from '../stores/useUserBlockStore';
import { expandUserBlockGraph, inspectUserBlockCompositions, runtimeProgressTarget } from './userBlocks';
import { modularRuntimeFailureIssue } from './modularRuntimeFailureIssue';
import { captureRunRecoveryOrigin } from './runRecovery';
import { expandHuggingFaceClusterBoundaryEdges } from './huggingFaceClusterGraph';
import { blockProjectionNodeIdV2, expandBlockGraphV2ForExecution } from './blockRuntimeV2';
import { registeredBlockAutoAuthorityIssuesV2 } from './blockExecutionAuthorityV2';
import { inspectRegisteredBlockAutoEligibilityV2 } from './blockAutoEligibilityV2';
import { useHuggingFaceNodeLibraryStore } from '../stores/useHuggingFaceNodeLibraryStore';
import { inspectBlockSeedBindingsV2 } from './blockSeedRepairV2';
import { inspectReviewedStateV2 } from './reviewedStateDiagnosticsV2';
import { inspectReviewedLoopV2 } from './reviewedLoopDiagnosticsV2';
import { inspectReviewedComponentRequirementsV2 } from './reviewedBlockContextV2';
import { useHuggingFaceModularConditionalStore } from '../stores/useHuggingFaceModularConditionalStore';
import { inspectBlockDerivedControlsV2 } from './blockDerivedControlRepairV2';
import { inspectBlockMediaInputsV2 } from './blockMediaReadinessV2';
import { operationAuthoring } from '../workflow/operationAuthoringHint';
import { operationOwnsModel } from '../workflow/operationContracts';
import type { WorkflowModelDescriptor } from '../workflow/workflowChoices';

const GIB = 1024 ** 3;
type InspectableFlowGraph = Pick<ReturnType<typeof useFlowStore.getState>, 'nodes' | 'edges'>;

// Queue pressure reads ownership, lifecycle and the displayed run label, not
// progress/heartbeat timestamps. Revalidating every Block on each progress tick
// starves layout and navigation while another workflow is generating.
export function runReadinessTaskFingerprint(task: Task | undefined) {
  return task
    ? JSON.stringify([task.task_id, task.status ?? 'running', task.workflow_tab_id, task.workflow_title, task.name])
    : 'idle';
}

const MODEL_PARAM_HINTS = [
  'repo',
  'repository',
  'model',
  'checkpoint',
  'ckpt',
  'safetensors',
  'weights',
  'lora',
  'vae',
  'controlnet',
  'adapter',
];
const MODEL_FILE_PATTERN = /\.(safetensors|ckpt|pt|pth|bin|onnx|gguf)$/i;
const LOCAL_PATH_PREFIX_PATTERN = /^(?:\.{1,2}\/|\/|[a-z]:|models\/|checkpoints\/|loras\/|vae\/|controlnet\/)/i;

function issue(values: Omit<RunReadinessIssue, 'id'> & { id?: string }): RunReadinessIssue {
  const stableId = [
    values.code ?? '',
    values.category,
    values.nodeId ?? '',
    values.repoId ?? '',
    values.modelPath ?? '',
    values.action ?? '',
    values.message,
  ]
    .join(':')
    .toLowerCase()
    .replace(/[^a-z0-9:_./-]+/g, '-');
  return {
    id: values.id ?? stableId,
    ...values,
  };
}

export function buildRunReadinessDecision(
  issues: RunReadinessIssue[],
  options: { preparing?: boolean } = {},
): RunReadinessDecision {
  const blockingIssues = issues.filter((item) => item.blocking);
  const warningIssues = issues.filter((item) => !item.blocking && item.severity === 'warning');
  const infoIssues = issues.filter((item) => !item.blocking && item.severity === 'info');
  const primaryIssue = blockingIssues[0] ?? warningIssues[0] ?? infoIssues[0] ?? issues[0] ?? null;
  const state = options.preparing
    ? 'preparing'
    : blockingIssues.length > 0
      ? 'blocked'
      : warningIssues.length > 0
        ? 'ready_with_warnings'
        : 'ready';

  return {
    state,
    issues,
    blockingIssues,
    warningIssues,
    primaryIssue,
    canRun: state === 'ready' || state === 'ready_with_warnings',
    title:
      state === 'preparing'
        ? 'Preparing graph'
        : state === 'blocked'
          ? 'Run blocked'
          : state === 'ready_with_warnings'
            ? 'Ready with warnings'
            : infoIssues.some((item) => item.code === 'workflow_auto_check_at_run')
              ? 'Graph ready · Auto check at Run'
              : 'Ready',
    message: primaryIssue?.message ?? (state === 'preparing' ? 'Preparing graph' : 'Ready'),
  };
}

function repoValueFromParam(value: unknown) {
  if (!value) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && 'value' in value) {
    return String((value as { value?: unknown }).value ?? '');
  }
  return String(value);
}

function recordValue(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function dynamicModularComponentReferences(
  node: ReturnType<typeof useFlowStore.getState>['nodes'][number],
): Array<{ kind: 'repo'; value: string; paramKey: string; revision: string }> | null {
  if (node.data.module !== 'modules.ModularDiffusers' || node.data.action !== 'DynamicBlockNode') return null;
  const identity = recordValue(node.data.params?.modiff_pipeline_identity?.value);
  const revisions = recordValue(identity?.component_revisions);
  if (identity?.schema !== 'modiff.custom-pipeline-identity.v3' || !revisions) return null;
  const references = Object.entries(revisions)
    .filter(
      (entry): entry is [string, string] =>
        isHfRepoId(entry[0]) && typeof entry[1] === 'string' && /^[a-f0-9]{40}$/u.test(entry[1]),
    )
    .map(([repo, revision]) => ({
      kind: 'repo' as const,
      value: repo,
      paramKey: `modiff_pipeline_identity.component_revisions.${repo}`,
      revision,
    }));
  return references.length > 0 ? references : null;
}

function compactModelString(value: string) {
  return value.trim().replace(/^['"]|['"]$/g, '');
}

function paramLooksModelRelated(
  paramKey: string,
  param: { label?: string; description?: string; type?: string | string[] },
) {
  const text =
    `${paramKey} ${param.label ?? ''} ${param.description ?? ''} ${Array.isArray(param.type) ? param.type.join(' ') : (param.type ?? '')}`.toLowerCase();
  return MODEL_PARAM_HINTS.some((hint) => text.includes(hint));
}

function isHfRepoId(value: string) {
  if (
    !value ||
    value.includes('://') ||
    value.includes('\\') ||
    value.includes(' ') ||
    MODEL_FILE_PATTERN.test(value) ||
    LOCAL_PATH_PREFIX_PATTERN.test(value)
  )
    return false;
  return REPO_ID.test(value);
}

function isModelFilePath(value: string) {
  if (!value || value.startsWith('data:') || value.includes('\n')) return false;
  return MODEL_FILE_PATTERN.test(value) || /[\\/](models|checkpoints|loras|vae|controlnet)[\\/]/i.test(value);
}

export function collectNodeModelReferences(node: ReturnType<typeof useFlowStore.getState>['nodes'][number]) {
  const references: Array<{ kind: 'repo' | 'path'; value: string; paramKey: string; revision?: string }> = [];
  const params = node.data.params || {};
  const registeredParams = useNodesStore.getState().nodesRegistry[`${node.data.module}.${node.data.action}`]?.params;
  const selectedReviewedVariant = compactModelString(
    repoValueFromParam(params.reviewed_variant?.value ?? params.reviewed_variant?.default),
  );
  const dynamicComponentReferences = dynamicModularComponentReferences(node);
  const hasPairedModelArtifact = ['model', 'adapter_model', 'adapter_path', 'model_id', 'repo_id'].some((key) => {
    const param = params[key];
    const value = param ? compactModelString(repoValueFromParam(param.value ?? param.default)) : '';
    return Boolean(value && value !== 'undefined' && value !== 'null');
  });

  Object.entries(params).forEach(([paramKey, param]) => {
    // Some loaders retain an auxiliary choice while their selected adapter
    // makes that field inactive. Only the current registry may declare this
    // policy; hidden primary models and imported opt-out hints still count.
    if (param.hidden === true && registeredParams?.[paramKey]?.fieldOptions?.modelReferenceInactiveWhenHidden === true)
      return;
    // The sealed repository is the registered definition's baseline. Once an
    // admitted same-family variant is selected, only that effective artifact
    // should participate in install/readiness checks.
    if (paramKey === 'repo_id' && selectedReviewedVariant) return;
    if (dynamicComponentReferences && (paramKey === 'repo_id' || paramKey === 'model_id')) return;
    const rawValue = param.value ?? param.default;
    const value = compactModelString(repoValueFromParam(rawValue));
    if (!value || value === 'undefined' || value === 'null') return;
    const modelRelated = paramLooksModelRelated(paramKey, param);
    const source =
      rawValue && typeof rawValue === 'object' && 'source' in rawValue
        ? String((rawValue as { source?: unknown }).source ?? '')
        : '';
    const hubFileRepo =
      source === 'hub' && MODEL_FILE_PATTERN.test(value) && value.split('/').length >= 3
        ? value.split('/').slice(0, 2).join('/')
        : '';
    if ((paramKey === 'weight_name' || paramKey.endsWith('_weight_name')) && hasPairedModelArtifact) {
      // Diffusers uses weight_name as a member filename inside the adapter
      // repository/path supplied by the same node. It is not a second local
      // artifact and must not be resolved against MoDiff's model-file index.
      return;
    }
    if (hubFileRepo && modelRelated) {
      // A modelselect Hub value may pin a single file as
      // owner/repo/path/to/model.pth. Its readiness is governed by the
      // app-managed repository snapshot, not by the legacy local-model index.
      references.push({ kind: 'repo', value: hubFileRepo, paramKey });
    } else if (isHfRepoId(value) && (modelRelated || paramKey === 'repo_id' || paramKey === 'model_id')) {
      references.push({ kind: 'repo', value, paramKey });
    } else if (modelRelated && isModelFilePath(value)) {
      references.push({ kind: 'path', value, paramKey });
    }
  });

  if (dynamicComponentReferences) references.push(...dynamicComponentReferences);

  const unique = new Map<string, { kind: 'repo' | 'path'; value: string; paramKey: string; revision?: string }>();
  references.forEach((reference) => {
    unique.set(`${reference.kind}:${reference.value}:${reference.revision ?? ''}`, reference);
  });
  return Array.from(unique.values());
}

export function formatVram(bytes?: number | null) {
  if (!bytes || bytes <= 0) return 'unknown VRAM';
  const gib = bytes / GIB;
  return `${gib.toFixed(gib >= 10 ? 0 : 1)} GB`;
}

export function isCudaDevice(device: string) {
  return /^cuda(?::\d+)?$/i.test(device.trim());
}

export function isMpsDevice(device: string) {
  return /^mps(?::\d+)?$/i.test(device.trim());
}

export function isXpuDevice(device: string) {
  return /^xpu(?::\d+)?$/i.test(device.trim());
}

function indexFromDevice(device: string, prefix: 'cuda' | 'mps' | 'xpu') {
  const match = device.trim().match(new RegExp(`^${prefix}(?::(\\d+))?$`, 'i'));
  if (!match) return null;
  return match[1] ? Number(match[1]) : 0;
}

function cudaIndexFromDevice(device: string) {
  const match = device.match(/^cuda(?::(\d+))?$/i);
  if (!match) return null;
  return match[1] ? Number(match[1]) : 0;
}

export function getRuntimeCudaDevice(status: RuntimeStatus | null, device: string): RuntimeCudaDevice | null {
  const index = cudaIndexFromDevice(device);
  const torchStatus = status?.packages?.torch;
  if (index === null || !torchStatus?.cuda_available) return null;

  const listedDevice = torchStatus.cuda_devices?.find((item) => item.index === index);
  if (listedDevice) return listedDevice;
  if (index !== 0) return null;

  return {
    index: 0,
    name: torchStatus.cuda_device_name,
    total_memory: torchStatus.cuda_device_total_memory,
    memory_free_bytes: torchStatus.cuda_memory_free_bytes,
    memory_total_bytes: torchStatus.cuda_memory_total_bytes,
  };
}

export function getRuntimeMpsDevice(status: RuntimeStatus | null, device: string): RuntimeMpsDevice | null {
  const index = indexFromDevice(device, 'mps');
  const torchStatus = status?.packages?.torch;
  if (index === null || !torchStatus?.mps_available) return null;

  const listedDevice = torchStatus.mps_devices?.find((item) => item.index === index);
  if (listedDevice) return listedDevice;
  if (index !== 0) return null;

  return {
    index: 0,
    name: 'Apple Metal Performance Shaders',
    total_memory: 0,
  };
}

export function getRuntimeXpuDevice(status: RuntimeStatus | null, device: string): RuntimeXpuDevice | null {
  const index = indexFromDevice(device, 'xpu');
  const torchStatus = status?.packages?.torch;
  if (index === null || !torchStatus?.xpu_available) return null;

  const listedDevice = torchStatus.xpu_devices?.find((item) => item.index === index);
  if (listedDevice) return listedDevice;
  if (index !== 0) return null;

  return {
    index: 0,
    name: 'Intel XPU',
  };
}

export function getPreferredRuntimeDevice(status: RuntimeStatus | null) {
  const torchStatus = status?.packages?.torch;
  if (torchStatus?.cuda_available) return 'cuda:0';
  if (torchStatus?.xpu_available) return 'xpu:0';
  if (torchStatus?.mps_available) return 'mps:0';
  return 'cpu:0';
}

export function runtimeDeviceIsAvailable(status: RuntimeStatus | null, device: string) {
  if (!status) return true;
  const normalized = device.trim().toLowerCase();
  if (normalized.startsWith('cuda')) return Boolean(getRuntimeCudaDevice(status, device));
  if (normalized.startsWith('xpu')) return Boolean(getRuntimeXpuDevice(status, device));
  if (normalized.startsWith('mps')) return Boolean(getRuntimeMpsDevice(status, device));
  if (normalized.startsWith('cpu')) return true;
  return false;
}

/** Commit the existing runtime fallback before an owned graph build awaits metadata. */
export function normalizeStudioRuntimeDevice(context: WorkflowOperationContext) {
  assertWorkflowOperationContext(context);
  const runtime = useNodesStore.getState().runtimeStatus;
  if (!runtime) return;
  const form = useStudioStore.getState().form;
  const device = getPreferredRuntimeDevice(runtime);
  if (device === form.device || runtimeDeviceIsAvailable(runtime, form.device)) return;
  if (form.device !== DEFAULT_STUDIO_FORM.device && !form.device.toLowerCase().startsWith('cuda')) return;
  useStudioStore.getState().updateForm({ device });
  advanceWorkflowOperationContext(context);
}

function cudaTotalBytes(status: RuntimeStatus | null, device: string) {
  const cudaDevice = getRuntimeCudaDevice(status, device);
  return cudaDevice?.memory_total_bytes ?? cudaDevice?.total_memory ?? null;
}

function cudaAvailableBytes(status: RuntimeStatus | null, device: string) {
  const cudaDevice = getRuntimeCudaDevice(status, device);
  return cudaDevice?.memory_free_bytes ?? cudaDevice?.memory_total_bytes ?? cudaDevice?.total_memory ?? null;
}

function positiveByteRequirement(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

export function getStudioCudaRecipePressureIssue(
  form: StudioFormState,
  autoCandidate: ReturnType<typeof selectedAutoCandidate>,
  status: RuntimeStatus | null = useNodesStore.getState().runtimeStatus,
  resources: RuntimeResourceSnapshot | null = useNodesStore.getState().runtimeResources,
  queueContext: {
    activeWorkflowTabId?: string | null;
    currentTask?: Task;
  } = {
    activeWorkflowTabId: useStudioStore.getState().activeWorkflowTabId,
    currentTask: useTaskStore.getState().currentTask,
  },
) {
  if (!isCudaDevice(form.device)) return null;

  const profile = getProfileForForm(form);
  const currentTask = queueContext.currentTask;
  const currentTaskIsActive = Boolean(
    currentTask && !['completed', 'failed', 'cancelled'].includes(currentTask.status ?? 'running'),
  );
  const currentTaskBelongsToThisWorkflow = Boolean(
    currentTask?.workflow_tab_id && currentTask.workflow_tab_id === queueContext.activeWorkflowTabId,
  );
  if (currentTaskIsActive && !currentTaskBelongsToThisWorkflow) {
    const currentRunLabel = currentTask?.workflow_title || currentTask?.name || 'the current run';
    return {
      category: 'hardware_fit',
      severity: 'info',
      blocking: false,
      message: `${getStudioModelDisplayName(profile)} will run after ${currentRunLabel}.`,
      details:
        'Accelerator memory used by the active MoDiff run is temporary. Auto evaluates projected memory after that run and performs eligible cache cleanup before this queued run starts.',
    } satisfies Omit<RunReadinessIssue, 'id'>;
  }
  // The active graph already owns this allocation. Its execution state is
  // rendered on the nodes and in Session activity; it is not pre-run pressure
  // for a second admission decision.
  if (currentTaskIsActive) return null;
  // Auto compatibility is owned by the backend planner. Queue ordering above
  // is UI state, but local memory thresholds below are Expert-only estimates.
  if (form.resourceMode === 'auto') return null;
  const liveAccelerator =
    resources?.accelerators.find((item) => item.device.toLowerCase() === form.device.toLowerCase()) ??
    resources?.accelerators.find((item) => item.active);
  const rawAvailableBytes = liveAccelerator?.memoryFreeBytes ?? cudaAvailableBytes(status, form.device);
  const reclaimableBytes = currentTaskIsActive ? 0 : (liveAccelerator?.reservedBytes ?? 0);
  const totalBytes = liveAccelerator?.memoryTotalBytes ?? cudaTotalBytes(status, form.device);
  const availableBytes = rawAvailableBytes
    ? Math.min(totalBytes ?? Number.POSITIVE_INFINITY, rawAvailableBytes + reclaimableBytes)
    : null;
  const candidateBytes = positiveByteRequirement(autoCandidate?.requirements?.vramBytes);
  const policy = expertCudaPolicyForForm(form);
  const quantizedResidentBytes = policy?.quantized_resident_vram_bytes.find(
    ([mode]) => mode === form.quantizationMode,
  )?.[1];
  const expertBytes = policy
    ? form.autoOffload
      ? policy.offloaded_vram_bytes
      : (quantizedResidentBytes ?? policy.resident_vram_bytes)
    : null;
  const requiredBytes = candidateBytes ?? expertBytes;
  if (!availableBytes || !requiredBytes || requiredBytes < availableBytes) return null;

  const planLabel = form.autoOffload ? 'current offload recipe' : 'current resident recipe';
  return {
    category: 'hardware_fit',
    severity: 'warning',
    blocking: false,
    action: 'apply_low_vram_preset',
    message: `${getStudioModelDisplayName(profile)} may exceed currently available accelerator memory.`,
    details: `${planLabel} requires about ${formatVram(requiredBytes)}; ${formatVram(availableBytes)} is projected to be available before the run${reclaimableBytes > 0 ? ` after reclaiming ${formatVram(reclaimableBytes)} of MoDiff cache` : ''}. Use Auto, release accelerator cache, or choose a lower-memory recipe if pressure persists.`,
  } satisfies Omit<RunReadinessIssue, 'id'>;
}

function readinessExecutionSpec(form: Pick<StudioFormState, 'modelType' | 'mode'>) {
  const nodeStore = useNodesStore.getState();
  return exactStudioExecutionSpecForForm(nodeStore.studioModelCapabilities, nodeStore.studioExecutionSpecInvalid, form);
}

function readinessExecutionProfile(form: Pick<StudioFormState, 'modelType' | 'mode'>) {
  const nodeStore = useNodesStore.getState();
  return exactStudioExecutionProfileForForm(
    nodeStore.studioModelCapabilities,
    nodeStore.studioExecutionSpecInvalid,
    form,
  );
}

function expertCudaPolicyForForm(form: Pick<StudioFormState, 'modelType' | 'mode'>) {
  return readinessExecutionProfile(form)?.expert_cuda_policy ?? null;
}

function expectedLoaderNodeKey(form: StudioFormState) {
  const binding = useStudioStore.getState().graphBinding;
  if (binding?.modelType === form.modelType && binding.mode === form.mode) {
    const loaderId =
      binding.nodes.models ??
      binding.nodes.diffusersImagePipeline ??
      binding.nodes.wanPipeline ??
      binding.nodes.audioPipeline;
    const node = useFlowStore.getState().nodes.find((item) => item.id === loaderId);
    if (node) return `${node.data.module}.${node.data.action}`;
  }
  const spec = readinessExecutionSpec(form);
  return spec ? `${spec.loaderModule}.${spec.loaderAction}` : null;
}

function registryParam(
  registry: Record<string, { params?: Record<string, unknown> }>,
  nodeKey: string,
  paramKey: string,
) {
  return registry[nodeKey]?.params?.[paramKey];
}

function registryParamOptions(
  registry: Record<string, { params?: Record<string, unknown> }>,
  nodeKey: string,
  paramKey: string,
) {
  const param = registryParam(registry, nodeKey, paramKey);
  if (!param || typeof param !== 'object' || !('options' in param)) return [];
  const options = (param as { options?: unknown }).options;
  return runtimeOptionValues(options);
}

export function getStudioCudaCapacityIssue(
  form: StudioFormState,
  status: RuntimeStatus | null = useNodesStore.getState().runtimeStatus,
) {
  const resolvedForm = resolveStudioResourceForm(form);
  if (resolvedForm.resourceMode !== 'expert') return null;
  const profile = getProfileForForm(resolvedForm);
  const policy = expertCudaPolicyForForm(resolvedForm);
  if (!policy || cudaIndexFromDevice(resolvedForm.device) === null) return null;

  const modelName = getStudioModelDisplayName(profile);
  const totalBytes = cudaTotalBytes(status, resolvedForm.device);
  if (policy.blocked_dtypes.includes(resolvedForm.dtype)) {
    return {
      category: 'hardware_fit',
      severity: 'error',
      blocking: true,
      action: 'apply_low_vram_preset',
      message: `${modelName} needs ${policy.recommended_dtype} before running on CUDA.`,
      details: `${modelName} is memory-heavy in Diffusers. Use Auto for a hardware-aware recipe, or keep Expert on ${policy.recommended_dtype} with offload enabled.`,
    } satisfies Omit<RunReadinessIssue, 'id'>;
  }

  const residentBytes =
    policy.quantized_resident_vram_bytes.find(([mode]) => mode === resolvedForm.quantizationMode)?.[1] ??
    policy.resident_vram_bytes;
  const hasSafeResidentBudget = Boolean(totalBytes) && totalBytes! >= residentBytes;
  if (!resolvedForm.autoOffload && !hasSafeResidentBudget) {
    return {
      category: 'hardware_fit',
      severity: 'error',
      blocking: true,
      action: 'apply_low_vram_preset',
      message: `${modelName} needs auto-offload before running on CUDA.`,
      details: `${modelName} should use Auto or Expert offload on local GPUs so Diffusers does not move every component onto CUDA at once.`,
    } satisfies Omit<RunReadinessIssue, 'id'>;
  }

  return null;
}

export function getStudioQuantizationCapabilityIssue(
  form: StudioFormState,
  registry = useNodesStore.getState().nodesRegistry,
) {
  const resolvedForm = resolveStudioResourceForm(form);
  const profile = getProfileForForm(resolvedForm);
  const executionProfile = readinessExecutionProfile(resolvedForm);
  const availableQuantizationModes =
    executionProfile?.available_expert_quantization_modes ?? executionProfile?.expert_quantization_modes;
  if (
    resolvedForm.resourceMode === 'expert' &&
    resolvedForm.quantizationMode !== 'none' &&
    !executionProfile?.expert_quantization_modes?.includes(resolvedForm.quantizationMode)
  ) {
    return {
      category: 'package',
      severity: 'error',
      blocking: true,
      action: 'apply_low_vram_preset',
      message: `${getStudioModelDisplayName(profile)} does not declare ${resolvedForm.quantizationMode} for this task.`,
      details: 'Choose a quantization mode published by the exact backend execution profile.',
    } satisfies Omit<RunReadinessIssue, 'id'>;
  }
  if (
    resolvedForm.resourceMode === 'expert' &&
    resolvedForm.quantizationMode !== 'none' &&
    executionProfile?.expert_quantization_modes?.includes(resolvedForm.quantizationMode) &&
    !availableQuantizationModes?.includes(resolvedForm.quantizationMode)
  ) {
    return {
      category: 'package',
      severity: 'error',
      blocking: true,
      action: 'open_setup',
      message: `${resolvedForm.quantizationMode} is not available in the active app-managed runtime.`,
      details:
        'Open Setup to review the required quantization package. Run remains blocked until the backend reports an app-qualified active dependency.',
    } satisfies Omit<RunReadinessIssue, 'id'>;
  }
  const policy = executionProfile?.expert_quantization_policy;
  if (resolvedForm.resourceMode !== 'expert' || !policy || resolvedForm.quantizationMode !== policy.quantization_mode)
    return null;
  if (Object.keys(registry).length === 0) return null;

  const spec = readinessExecutionSpec(resolvedForm);
  if (!spec) return null;
  const missing: string[] = [];
  for (const [role, param, source] of spec.bindings) {
    if (!['quantizationMode', 'pipelineQuantizedComponents', 'offloadMode'].includes(source)) continue;
    const nodeKey = spec.roles.find(([candidate]) => candidate === role)?.[1];
    if (nodeKey && !registryParam(registry, nodeKey, param)) missing.push(`${nodeKey}.${param}`);
  }
  if (executionProfile.execution_path === 'modular-diffusers') {
    const nodeKey = policy.modular_node;
    const controls = modularQuantizationControls(policy);
    const fields = ['model_id', ...Object.keys(controls), 'quantization_config'];
    if (!registry[nodeKey]) missing.push(nodeKey);
    else {
      fields.forEach((field) => {
        if (!registryParam(registry, nodeKey, field)) missing.push(`${nodeKey}.${field}`);
      });
      for (const [field, value] of Object.entries(controls)) {
        if (typeof value !== 'string' || field === 'subfolder' || field === 'skip_module_names') continue;
        if (!registryParamOptions(registry, nodeKey, field).includes(value)) {
          missing.push(`${nodeKey}.${field}=${value}`);
        }
      }
    }
  }
  if (missing.length === 0) return null;

  return {
    category: 'package',
    severity: 'error',
    blocking: true,
    action: 'open_setup',
    message: `${getStudioModelDisplayName(profile)} Expert ${policy.quantization_mode} needs updated Diffusers backend support.`,
    details: `This backend did not expose ${missing.join(', ')}. Restart or update MoDiff so this reviewed recipe can use Diffusers quantization and ${policy.offload_mode} offload.`,
  } satisfies Omit<RunReadinessIssue, 'id'>;
}

export function getStudioOffloadCapabilityIssue(
  form: StudioFormState,
  registry = useNodesStore.getState().nodesRegistry,
) {
  const resolvedForm = resolveStudioResourceForm(form);
  const profile = getProfileForForm(resolvedForm);
  const offloadMode = normalizeStudioOffloadMode(resolvedForm.offloadMode);
  if (!offloadModeIsSupported(profile, offloadMode)) {
    return {
      code: 'offload_mode_unsupported',
      category: 'hardware_fit',
      severity: 'error',
      blocking: true,
      action: 'edit_studio_field',
      fieldId: 'offloadMode',
      message: `${getStudioModelDisplayName(profile)} does not support ${STUDIO_OFFLOAD_LABELS[offloadMode]}.`,
      details: `Supported modes for this Studio profile: ${profile.offloadSupport.modes.map((mode) => STUDIO_OFFLOAD_LABELS[mode]).join(', ')}.`,
    } satisfies Omit<RunReadinessIssue, 'id'>;
  }

  if (Object.keys(registry).length === 0) return null;

  const loaderNodeKey = expectedLoaderNodeKey(resolvedForm);
  if (!loaderNodeKey) return null;
  const loader = registry[loaderNodeKey];
  if (!loader) return null;

  const offloadParam = registryParam(registry, loaderNodeKey, 'offload_mode');
  if (!offloadParam) {
    const spec = readinessExecutionSpec(resolvedForm);
    const bindsOffloadMode = spec?.bindings?.some(([, , source]) => source === 'offloadMode') ?? false;
    // A none-only execution profile has nothing to configure when its exact
    // graph contract does not bind an offload field. Requiring a synthetic
    // loader parameter here blocks legitimate built-in and non-Diffusers
    // actions such as image operations and frame-streaming upscalers.
    if (offloadMode === 'none' && !bindsOffloadMode) return null;
    return {
      category: 'package',
      severity: 'error',
      blocking: true,
      action: 'open_setup',
      message: `${getStudioModelDisplayName(profile)} needs backend offload mode support.`,
      details: `${loaderNodeKey} did not expose offload_mode. Restart or update MoDiff before using ${STUDIO_OFFLOAD_LABELS[offloadMode]} in Studio.`,
    } satisfies Omit<RunReadinessIssue, 'id'>;
  }

  const options = registryParamOptions(registry, loaderNodeKey, 'offload_mode');
  const legacyModelCpuOk = offloadMode === 'model_cpu' && options.includes('auto_cpu');
  if (options.length > 0 && !options.includes(offloadMode) && !legacyModelCpuOk) {
    return {
      category: 'package',
      severity: 'error',
      blocking: true,
      action: 'open_setup',
      message: `${STUDIO_OFFLOAD_LABELS[offloadMode]} is not available in this backend loader.`,
      details: `${loaderNodeKey}.offload_mode supports ${options.join(', ') || 'no advertised options'}. Restart or update MoDiff for repo-wide Diffusers offload support.`,
    } satisfies Omit<RunReadinessIssue, 'id'>;
  }

  return null;
}

export function getStudioDeviceOffloadIssue(form: StudioFormState) {
  const details = studioOffloadPlanConflict({
    device: form.device,
    autoOffload: form.autoOffload,
    offloadMode: form.offloadMode,
  });
  if (!details) return null;
  return {
    code: 'device_offload_conflict',
    category: 'hardware_fit',
    severity: 'error',
    blocking: true,
    action: 'edit_studio_field',
    fieldId: 'offloadMode',
    message: `${form.device} cannot run with ${STUDIO_OFFLOAD_LABELS[form.offloadMode]}.`,
    details,
  } satisfies Omit<RunReadinessIssue, 'id'>;
}

export function getStudioExecutionSpecCapabilityIssue(
  form: StudioFormState,
  registry = useNodesStore.getState().nodesRegistry,
) {
  if (Object.keys(registry).length === 0) return null;
  const spec = readinessExecutionSpec(form);
  if (!spec) return null;
  const requiredNodes = [...new Set(spec.roles.map(([, nodeKey]) => nodeKey))];
  const missing = requiredNodes.filter((nodeKey) => !registry[nodeKey]);
  if (missing.length === 0) return null;

  return {
    category: 'package',
    severity: 'error',
    blocking: true,
    action: 'open_setup',
    message: 'This managed workflow needs its exact backend node contract.',
    details: `This backend did not expose ${missing.join(', ')}. Restart or update MoDiff before rebuilding this managed workflow.`,
  } satisfies Omit<RunReadinessIssue, 'id'>;
}

export function getStudioMpsCompatibilityIssue(form: StudioFormState) {
  if (!isMpsDevice(form.device)) return null;

  const profile = getProfileForForm(form);
  const policy = readinessExecutionProfile(form)?.expert_mps_policy;
  if (!policy) return null;
  const experimental = policy.qualification === 'experimental';
  return {
    category: 'hardware_fit',
    severity: 'warning',
    blocking: false,
    action: policy.fallback_action,
    message: experimental
      ? `${profile.label} on Apple MPS is experimental.`
      : `${profile.label} is not certified on Apple MPS.`,
    details: experimental
      ? 'This exact recipe has limited Apple Silicon qualification. The run is allowed, but output quality, memory behavior, and performance still need live proof before this is treated as production-ready.'
      : 'This exact recipe has not been qualified on Apple Silicon. The run is allowed; use the offered fallback or another device if MPS reports an unsupported operation or memory failure.',
  } satisfies Omit<RunReadinessIssue, 'id'>;
}

function getModelRepoFromNode(node: ReturnType<typeof useFlowStore.getState>['nodes'][number]) {
  const params = node.data.params || {};
  const variant = repoValueFromParam(params.reviewed_variant?.value ?? params.reviewed_variant?.default);
  if (variant.trim()) return variant;
  const repoParam = params.repo_id ?? params.model_id;
  const value = repoParam?.value ?? repoParam?.default;
  return repoValueFromParam(value);
}

/** The normal lowered graph can identify a single model without granting legacy Studio authority. */
function declaredGraphModel(
  { nodes, edges }: InspectableFlowGraph,
  references: GraphInspectionSummary['modelRefs'],
): GraphInspectionSummary['declaredModel'] {
  const nodeId = references[0]?.nodeId;
  if (!nodeId || references.some((reference) => reference.nodeId !== nodeId)) return undefined;
  const owner = nodes.find((node) => node.id === nodeId);
  if (!owner) return undefined;

  const operation = operationAuthoring(owner)?.operation;
  const params = owner.data.params;
  const pipelineKey = params.pipeline_class ? 'pipeline_class' : 'model_type';
  const pipeline = params[pipelineKey]?.value ?? params[pipelineKey]?.default;
  const profileId = params.execution_profile_id?.value ?? params.execution_profile_id?.default;
  const repo = getModelRepoFromNode(owner);
  if (
    !operationOwnsModel(operation) ||
    pipeline !== operation.pipelineClass ||
    !isHfRepoId(repo) ||
    !references.some((reference) => reference.kind === 'repo' && reference.value === repo) ||
    edges.some(
      (edge) =>
        edge.target === nodeId &&
        [pipelineKey, 'execution_profile_id', 'reviewed_variant', 'repo_id', 'model_id'].includes(
          edge.targetHandle ?? '',
        ),
    )
  )
    return undefined;

  return { pipeline: operation.pipelineClass, repo, profileId: typeof profileId === 'string' ? profileId : '' };
}

/** Read the exact captured workflow without using an imported form or API payload as its identity. */
export function inspectWorkflowModel(graph: InspectableFlowGraph): GraphInspectionSummary['declaredModel'] {
  try {
    const { nodes, edges } = lowerFlowGraph(graph);
    const executable = executableFlowNodes(nodes);
    return declaredGraphModel({ nodes: executable, edges }, inspectedModelReferences(executable));
  } catch {
    // This optional label must not interfere with saving an unfinished graph.
    return undefined;
  }
}

export function declaredGraphModelLabel(
  model: GraphInspectionSummary['declaredModel'],
  descriptors: readonly WorkflowModelDescriptor[],
): string | undefined {
  if (!model) return undefined;
  const labels = new Set(
    descriptors
      .filter(
        (descriptor) =>
          descriptor.pipeline === model.pipeline &&
          descriptor.profileId === model.profileId &&
          descriptor.repo === model.repo,
      )
      .map((descriptor) => descriptor.label),
  );
  return labels.size === 1 ? labels.values().next().value : model.pipeline;
}

function collectGraphModelIssues(graph = executableFlowGraph()): RunReadinessIssue[] {
  const { nodes } = graph;
  const { hfCache, localModels, modelCacheDiagnostics, discoveryRequests, workflowModelDescriptors } =
    useNodesStore.getState();
  const modelDiscoveryStarted =
    discoveryRequests.hfCache.status !== 'idle' || discoveryRequests.localModels.status !== 'idle';
  const modelIndexesReady =
    discoveryRequests.hfCache.status === 'success' && discoveryRequests.localModels.status === 'success';
  // Empty or stale indexes while startup discovery is running are not proof
  // that an installed graph model is missing.
  if (modelDiscoveryStarted && !modelIndexesReady) return [];
  const graphReferences: WorkflowGraphArtifactReference[] = [];
  const formatIssues: RunReadinessIssue[] = [];

  nodes.forEach((node) => {
    if (node.data.uiState?.disabled) return;

    const isModelLoader =
      node.data.module === 'modules.ModularDiffusers' && ['ModelsLoader', 'AutoModelLoader'].includes(node.data.action);
    let selectedFormat: ReturnType<typeof selectedNodeWeightFormatArtifact> = null;
    try {
      if (node.data.module === 'modules.ModularDiffusers' && node.data.action === 'ModelsLoader')
        selectedFormat = selectedNodeWeightFormatArtifact(node, workflowModelDescriptors);
    } catch (error) {
      formatIssues.push(
        issue({
          category: 'model',
          severity: 'error',
          blocking: true,
          action: 'inspect_node',
          nodeId: node.id,
          message: 'The selected weight-format artifact is not declared for this loader.',
          details: error instanceof Error ? error.message : String(error),
        }),
      );
      return;
    }
    const nodeReferences = collectNodeModelReferences(node);
    const loaderRepo = isModelLoader ? getModelRepoFromNode(node) : '';
    if (
      loaderRepo &&
      loaderRepo !== 'undefined' &&
      !nodeReferences.some((item) => item.kind === 'repo' && item.value === loaderRepo)
    ) {
      graphReferences.push({
        kind: 'repo',
        nodeId: node.id,
        nodeLabel: node.data.label || node.data.action,
        value: loaderRepo,
        paramKey: repoValueFromParam(node.data.params?.reviewed_variant?.value) ? 'reviewed_variant' : 'repo_id',
        ...(selectedFormat
          ? { revision: selectedFormat.selection.revision, downloadFiles: [...selectedFormat.selection.downloadFiles] }
          : {}),
      });
    }

    nodeReferences.forEach((reference) => {
      graphReferences.push({
        ...reference,
        nodeId: node.id,
        nodeLabel: node.data.label || node.data.action,
        ...(selectedFormat && reference.kind === 'repo' && reference.value === selectedFormat.selection.repo
          ? { revision: selectedFormat.selection.revision, downloadFiles: [...selectedFormat.selection.downloadFiles] }
          : {}),
      });
    });
  });

  return [
    ...formatIssues,
    ...getGraphWorkflowArtifactRequirements({
      references: graphReferences,
      hfCache,
      localModels,
      modelCacheDiagnostics,
    })
      .filter((requirement) => !requirement.status.runnable)
      .map((requirement) =>
        issue({
          category: requirement.primaryAction === 'Repair' ? 'model_integrity' : 'model',
          severity: 'error',
          nodeId: requirement.nodeId,
          repoId: requirement.modelPath ? undefined : requirement.repo,
          installOptions: requirement.installTarget
            ? {
                ...(requirement.installTarget.revision ? { revision: requirement.installTarget.revision } : {}),
                ...(requirement.installTarget.files?.length ? { files: [...requirement.installTarget.files] } : {}),
                ...(requirement.installTarget.repair ? { repair: true } : {}),
              }
            : undefined,
          modelPath: requirement.modelPath,
          blocking: true,
          action:
            requirement.primaryAction === 'Install' || requirement.primaryAction === 'Repair'
              ? 'install_model'
              : 'open_model_manager',
          message: requirement.modelPath
            ? `Model file is missing for imported workflow node ${requirement.nodeLabel || requirement.nodeId || 'unknown'}.`
            : `${requirement.repo} is required by imported workflow node ${requirement.nodeLabel || requirement.nodeId || 'unknown'}.`,
          details: requirement.details,
        }),
      ),
  ];
}

function nodeParamValue(node: ReturnType<typeof enabledExecutableNodes>[number], key: string) {
  const param = node.data.params?.[key];
  return param?.value ?? param?.default;
}

export function collectGraphDeviceOffloadIssues(graph = executableFlowGraph()): RunReadinessIssue[] {
  return enabledExecutableNodes(graph).flatMap((node) => {
    const device = nodeParamValue(node, 'device');
    if (typeof device !== 'string' || !device.trim()) return [];
    const autoOffload = nodeParamValue(node, 'auto_offload');
    const offloadMode = nodeParamValue(node, 'offload_mode');
    const details = studioOffloadPlanConflict({
      device,
      autoOffload: typeof autoOffload === 'boolean' ? autoOffload : undefined,
      offloadMode:
        offloadMode === 'model_cpu' ||
        offloadMode === 'sequential_cpu' ||
        offloadMode === 'group_cpu' ||
        offloadMode === 'group_disk'
          ? offloadMode
          : 'none',
    });
    if (!details) return [];
    return [
      issue({
        category: 'hardware_fit',
        severity: 'error',
        blocking: true,
        action: 'inspect_node',
        nodeId: node.id,
        fieldId: 'offload_mode',
        message: `${node.data.label || node.data.action} has an invalid device/offload plan.`,
        details,
      }),
    ];
  });
}

function lowerFlowGraph({ nodes, edges }: InspectableFlowGraph, targetNodeId?: string) {
  const durable = withoutBlockCompilationTransientsV2(nodes, edges);
  const userBlocks = expandUserBlockGraph(durable.nodes, durable.edges, useUserBlockStore.getState().blocks);
  const legacyClusters = expandHuggingFaceClusterBoundaryEdges(userBlocks);
  return expandBlockGraphV2ForExecution(legacyClusters.nodes, legacyClusters.edges, targetNodeId);
}

function executableFlowGraph(targetNodeId?: string, executionScope?: PreparedExecutionScope) {
  const { nodes, edges } = useFlowStore.getState();
  const execution = lowerFlowGraph({ nodes, edges }, targetNodeId);
  if (hasAncillaryExecutionClaim(nodes)) {
    const graph = useFlowStore
      .getState()
      .exportGraph('readiness', targetNodeId, { randomizeSeeds: false, executionScope });
    const ids = new Set(Object.keys(graph.nodes));
    return {
      nodes: execution.nodes.filter((node) => ids.has(node.id)),
      edges: execution.edges.filter((edge) => ids.has(edge.source) && ids.has(edge.target)),
      ...(graph.runtimeHints?.executionPurpose?.kind === 'explicit_preview'
        ? { previewOutputNodeId: graph.runtimeHints.executionPurpose.target.nodeId }
        : {}),
    };
  }
  if (!targetNodeId) return execution;
  // Use the same target/dependency closure as selected Run. This is inspection:
  // randomized fields must not write back into the user's saved instance.
  const selected = buildApiGraphExport({
    ...execution,
    sid: 'readiness',
    targetNodeIds: resolveFlowExecutionTargetNodeIds(nodes, targetNodeId, edges),
    setParam: () => {},
  });
  const included = new Set(Object.keys(selected.nodes));
  return {
    nodes: execution.nodes.filter((node) => included.has(node.id)),
    edges: execution.edges.filter((edge) => included.has(edge.source) && included.has(edge.target)),
  };
}

function invalidCompositeExecutionGraphIssue(error: unknown) {
  const flow = useFlowStore.getState();
  const details = error instanceof Error ? error.message : 'Rebuild or repair the Block Node before running.';
  const referencedProjection = flow.nodes.find((node) => {
    const semanticNodeId = node.data.blockProjectionNodeId;
    if (typeof semanticNodeId !== 'string' || !semanticNodeId) return false;
    return (
      details.includes(node.id) ||
      details.includes(`"${semanticNodeId}"`) ||
      details.includes(`'${semanticNodeId}'`) ||
      details.includes(` ${semanticNodeId}:`) ||
      details.includes(` ${semanticNodeId}.`) ||
      details.endsWith(` ${semanticNodeId}`)
    );
  });
  const referencedSemanticNode = flow.nodes.flatMap((node) => {
    const instance = node.data.blockInstanceV2;
    if (!instance) return [];
    const semantic = [...instance.effectiveGraph.nodes]
      .sort((left, right) => right.nodeId.length - left.nodeId.length)
      .find(({ nodeId }) => details.includes(nodeId));
    return semantic ? [blockProjectionNodeIdV2(instance.instanceId, semantic.nodeId)] : [];
  })[0];
  const candidate = flow.nodes.find(
    (node) =>
      node.data.blockInstanceV2 !== undefined ||
      node.data.blockProjectionOwnerId !== undefined ||
      node.data.blockProjectionNodeId !== undefined ||
      node.data.blockProjectionKind !== undefined,
  );
  return issue({
    code: 'composite_execution_graph_invalid',
    category: 'graph',
    severity: 'error',
    blocking: true,
    action: 'inspect_node',
    nodeId:
      referencedProjection?.id ??
      referencedSemanticNode ??
      (candidate?.data.blockProjectionOwnerId && typeof candidate.data.blockProjectionOwnerId === 'string'
        ? candidate.data.blockProjectionOwnerId
        : candidate?.id),
    message: 'This Block Node cannot run because its execution graph is invalid.',
    details,
  });
}

function enabledExecutableNodes(graph = executableFlowGraph()) {
  return executableFlowNodes(graph.nodes);
}

function isOutputLikeNode(node: ReturnType<typeof enabledExecutableNodes>[number]) {
  // Labels are editable, and compound actions need not contain a word boundary
  // after "Export". The declared preview must read an actual output port;
  // an input player or a label widget alone does not establish an output.
  const params = node.data.params;
  const hasDeclaredPreview = Object.values(params).some(
    (param) =>
      ['ui_image', 'ui_video', 'ui_audio', 'ui_text', 'ui_imagecompare'].includes(param.display ?? '') &&
      typeof param.dataSource === 'string' &&
      Object.prototype.hasOwnProperty.call(params, param.dataSource) &&
      params[param.dataSource]?.display === 'output',
  );
  const text = `${node.data.module} ${node.data.action} ${node.data.label} ${node.data.category}`.toLowerCase();
  return (
    hasDeclaredPreview ||
    /\b(preview|export|save|display|output|gallery)\b|viewer\b/.test(text) ||
    /\.preview\b/i.test(`${node.data.module}.${node.data.action}`) ||
    /\.export\b/i.test(`${node.data.module}.${node.data.action}`)
  );
}

function preparableHuggingFaceClusterRoots() {
  return useFlowStore
    .getState()
    .nodes.filter(
      (node) =>
        node.data.huggingFaceClusterRole === 'root' &&
        !node.data.blockCompilationTransientV2 &&
        !node.data.uiState?.disabled &&
        Boolean(node.data.huggingFaceClusterInstance?.execution),
    );
}

import { sourceIssue } from './customReadiness';
function collectGraphStructureIssues(graph = executableFlowGraph()): RunReadinessIssue[] {
  const { edges } = graph;
  const executableNodes = enabledExecutableNodes(graph);
  const unavailable = executableNodes.flatMap(({ id, data }) => {
    if (!data.module?.startsWith('custom.')) return [];
    const problem = sourceIssue(data.module, data.action, useNodesStore.getState());
    return problem
      ? [
          issue({
            code: 'custom_source_unavailable',
            nodeId: id,
            category: 'graph',
            severity: 'error',
            blocking: true,
            action: 'inspect_node',
            message: (data.label || data.action) + ' · ' + problem,
            details: 'Review the source on this card. Saved values and connections are preserved.',
          }),
        ]
      : [];
  });
  if (unavailable.length) return unavailable;
  const executableNodeIds = new Set(executableNodes.map((node) => node.id));
  // A collapsed reviewed Cluster is represented by its reusable root card and
  // a disabled derived graph. The Run action prepares and enables that exact
  // graph. Treat the selected immutable admission as a pending output path so
  // the toolbar does not disable Run before its preparation hook can execute.
  const preparableClusters = preparableHuggingFaceClusterRoots();

  if (executableNodes.length === 0) {
    if (preparableClusters.length > 0) return [];
    return [
      issue({
        code: 'graph_empty',
        category: 'graph',
        severity: 'error',
        blocking: true,
        action: 'inspect_node',
        message: 'Add nodes before running.',
        details: 'The graph has no enabled executable nodes.',
      }),
    ];
  }

  const outputNodes = executableNodes.filter(
    (node) => isOutputLikeNode(node) || ('previewOutputNodeId' in graph && node.id === graph.previewOutputNodeId),
  );
  if (outputNodes.length === 0) {
    if (preparableClusters.length > 0) return [];
    return [
      issue({
        code: 'graph_output_missing',
        category: 'graph',
        severity: 'error',
        blocking: true,
        action: 'inspect_node',
        message: 'Add a connected output node before running.',
        details: 'Use a Preview, Export, Save, Display, or output node so the graph can produce a visible result.',
      }),
    ];
  }

  const connectedOutput = outputNodes.find((node) =>
    edges.some((edge) => edge.target === node.id && executableNodeIds.has(edge.source)),
  );
  if (!connectedOutput) {
    if (preparableClusters.length > 0) return [];
    return [
      issue({
        code: 'graph_output_disconnected',
        category: 'graph',
        severity: 'error',
        blocking: true,
        action: 'inspect_node',
        nodeId: outputNodes[0]?.id,
        message: 'Connect the graph to an output before running.',
        details: 'The graph has an output-like node, but no enabled node is connected into it.',
      }),
    ];
  }

  const registry = useNodesStore.getState();
  return inspectRequiredGraphInputs(
    useFlowStore.getState().nodes,
    graph,
    registry.nodesRegistry,
    registry.operationContracts,
  );
}

function collectUserBlockCompositionIssues(): RunReadinessIssue[] {
  const flow = useFlowStore.getState();
  const durable = withoutBlockCompilationTransientsV2(flow.nodes, flow.edges);
  return inspectUserBlockCompositions(
    {
      // BlockInstanceV2 embeds and validates its own definition snapshot. A
      // V2 root is still rendered as type "block", but it is not a V1 User
      // Node registry reference.
      nodes: durable.nodes.filter((node) => node.data.blockInstanceV2 === undefined),
      edges: durable.edges,
    },
    useUserBlockStore.getState().blocks,
  ).flatMap(({ instanceId, label, report }) =>
    report.issues.map((compositionIssue) =>
      issue({
        code: `user_block_${compositionIssue.kind}`,
        category: 'graph',
        severity: 'error',
        blocking: true,
        action: 'inspect_node',
        nodeId: instanceId,
        message: compositionIssue.message,
        details: `Repair the internal composition of User Node "${label}" before running.`,
      }),
    ),
  );
}

function collectHuggingFaceClusterAuthorityIssues(): RunReadinessIssue[] {
  const nodes = useFlowStore.getState().nodes;
  const runtimeFingerprint = useNodesStore.getState().runtimeStatus?.runtime_fingerprint;
  const authorities = useHuggingFaceClusterRuntimeStore.getState().authorities;
  const enabledByInstance = new Map<string, string[]>();
  nodes.forEach((node) => {
    const instanceId = node.data.huggingFaceClusterInstanceId;
    if (node.data.huggingFaceClusterRole !== 'execution' || node.data.uiState?.disabled || !instanceId) return;
    enabledByInstance.set(instanceId, [...(enabledByInstance.get(instanceId) ?? []), node.id]);
  });
  return [...enabledByInstance].flatMap(([instanceId, nodeIds]) => {
    const authority = authorities[instanceId];
    const exactNodes =
      authority && JSON.stringify([...authority.nodeIds].sort()) === JSON.stringify([...nodeIds].sort());
    if (authority && exactNodes && authority.runtimeFingerprint === runtimeFingerprint) return [];
    return [
      issue({
        code: 'cluster_runtime_authority_stale',
        category: 'environment',
        severity: 'error',
        blocking: true,
        nodeId: instanceId,
        action: 'inspect_node',
        message: 'This Diffusers Cluster Node must be prepared again.',
        details: 'Its volatile runtime, installed-model, optional-runtime, or resource authority is missing or stale.',
      }),
    ];
  });
}

function collectRegisteredBlockV2AuthorityIssues(): RunReadinessIssue[] {
  if (useStudioStore.getState().form.resourceMode !== 'auto') return [];
  const flow = useFlowStore.getState();
  const authorities = registeredBlockAutoAuthorityIssuesV2(flow.nodes);
  if (!authorities.length) return [];
  const eligibility = inspectRegisteredBlockAutoEligibilityV2(flow.nodes, flow.edges);
  if (!eligibility.eligible && eligibility.code !== 'malformed_graph')
    return [
      issue({
        code: 'workflow_auto_plan_pending',
        category: 'environment',
        severity: 'info',
        blocking: false,
        message: 'Auto will plan this workflow when the run starts.',
        action: 'inspect_node',
        details:
          'The backend checks the actual loaders, connected resource controls and combined retained-model memory before dispatch. An unsupported recipe reports its exact node without changing the graph.',
      }),
    ];
  return authorities.map((authority) => {
    if (eligibility.eligible && eligibility.rootId === authority.instanceId) {
      return issue({
        code: 'block_v2_auto_authority_pending',
        category: 'environment',
        severity: 'info',
        blocking: false,
        nodeId: authority.instanceId,
        action: 'inspect_node',
        message: 'Auto will prepare this registered Block when the run starts.',
        details:
          'Run asks the backend planner for one short-lived receipt bound to this exact definition, graph, interface, parameters, and immutable artifact before submitting the concrete graph.',
      });
    }
    return issue({
      code: authority.code === 'missing' ? 'block_v2_auto_authority_missing' : 'block_v2_auto_authority_stale',
      category: 'environment',
      severity: 'error',
      blocking: true,
      nodeId: authority.instanceId,
      action: 'inspect_node',
      message: 'This registered Block cannot be prepared by Auto.',
      details:
        `${eligibility.reason} ${authority.reason ?? 'Its exact planner authority is unavailable.'} ` +
        'Switch to Expert to submit the concrete graph manually, or restore the exact registered Block contract.',
    });
  });
}

function inspectedModelReferences(nodes: InspectableFlowGraph['nodes']): GraphInspectionSummary['modelRefs'] {
  return nodes.flatMap((node) => {
    const references = collectNodeModelReferences(node);
    const isModelLoader =
      node.data.module === 'modules.ModularDiffusers' && ['ModelsLoader', 'AutoModelLoader'].includes(node.data.action);
    const loaderRepo = isModelLoader ? getModelRepoFromNode(node) : '';
    if (
      loaderRepo &&
      loaderRepo !== 'undefined' &&
      !references.some((item) => item.kind === 'repo' && item.value === loaderRepo)
    ) {
      references.push({ kind: 'repo', value: loaderRepo, paramKey: 'repo_id' });
    }
    return references.map((reference) => ({
      nodeId: node.id,
      nodeLabel: node.data.label || node.data.action,
      ...reference,
    }));
  });
}

export function inspectCurrentGraph(): GraphInspectionSummary {
  const flow = useFlowStore.getState();
  const visibleGraph = withoutBlockCompilationTransientsV2(flow.nodes, flow.edges);
  let executionGraph: ReturnType<typeof executableFlowGraph>;
  try {
    executionGraph = executableFlowGraph();
  } catch (error) {
    return {
      nodeCount: visibleGraph.nodes.length,
      enabledExecutableCount: 0,
      outputNodeIds: [],
      connectedOutputNodeIds: [],
      outputPathCount: 0,
      outputRefs: [],
      modelRefs: [],
      blockingIssues: [invalidCompositeExecutionGraphIssue(error)],
    };
  }
  const { nodes, edges } = executionGraph;
  const executableNodes = enabledExecutableNodes({ nodes, edges });
  const executableNodeIds = new Set(executableNodes.map((node) => node.id));
  const outputNodes = executableNodes.filter(isOutputLikeNode);
  const connectedOutputNodes = outputNodes.filter((node) =>
    edges.some((edge) => edge.target === node.id && executableNodeIds.has(edge.source)),
  );
  const connectedOutputNodeIds = new Set(connectedOutputNodes.map((node) => node.id));
  const modelRefs = inspectedModelReferences(executableNodes);
  const tasks = new Set(
    executableNodes.flatMap((node) => {
      const operation = operationAuthoring(node)?.operation;
      return operationOwnsModel(operation) && operation.task ? [operation.task] : [];
    }),
  );
  const issues = [
    ...collectUserBlockCompositionIssues(),
    ...orderedRunIssues([
      ...collectGraphStructureIssues(executionGraph),
      ...inspectBlockMediaInputsV2(
        visibleGraph.nodes,
        executionGraph,
        useNodesStore.getState().operationContracts,
        useNodesStore.getState().nodesRegistry,
      ),
    ]),
    ...collectGraphModelIssues(executionGraph),
    ...collectGraphDeviceOffloadIssues(executionGraph),
  ];

  return {
    nodeCount: visibleGraph.nodes.length,
    enabledExecutableCount: executableNodes.length,
    outputNodeIds: outputNodes.map((node) => node.id),
    connectedOutputNodeIds: Array.from(connectedOutputNodeIds),
    outputPathCount: connectedOutputNodes.length,
    outputRefs: outputNodes.map((node) => ({
      nodeId: node.id,
      nodeLabel: node.data.label || node.data.action,
      connected: connectedOutputNodeIds.has(node.id),
    })),
    modelRefs,
    declaredTask: tasks.size === 1 ? tasks.values().next().value : undefined,
    declaredModel: declaredGraphModel({ nodes: executableNodes, edges }, modelRefs),
    blockingIssues: issues.filter((item) => item.blocking),
  };
}

function describeInpaintContract(profile: StudioModelProfile) {
  const contract = profile.inpaintContract;
  if (!contract) return profile.modeRequirements?.inpaint?.note;
  const missingInputs = contract.missingInputs?.length ? ` Missing inputs: ${contract.missingInputs.join(', ')}.` : '';
  return `${contract.reason}${missingInputs} Source: ${contract.source}.`;
}

function blockingOptionalRuntimeState(
  profile: StudioModelProfile | null,
  mode: StudioFormState['mode'],
  catalog: ReturnType<typeof useNodesStore.getState>['optionalRuntimeCatalog'],
  stale: boolean,
): { state: string; profileIds: string[] } | null {
  if (!profile) return null;
  let matching = profile.executionProfiles?.find((item) => item.modes.includes(mode));
  if (profile.executionProfiles && !matching) {
    return profile.optionalRuntimeRequirement?.requiredNow
      ? { state: 'unavailable', profileIds: [...profile.optionalRuntimeRequirement.profileIds] }
      : null;
  }
  let requirement =
    matching?.optionalRuntimeRequirement ??
    (profile.executionProfiles ? undefined : profile.optionalRuntimeRequirement);
  const binding = useStudioStore.getState().graphBinding;
  if (matching && binding) {
    const initial = matching;
    const loader = useFlowStore
      .getState()
      .nodes.find(
        (node) =>
          binding.managedNodeIds.includes(node.id) &&
          node.data.module === initial.loader_module &&
          node.data.action === initial.loader_action,
      );
    if (loader) {
      const profiles = useNodesStore
        .getState()
        .studioModelCapabilities.flatMap((item) => item.executionProfiles ?? [])
        .filter((item) => item.backend_path === initial.backend_path);
      const identityKey = (['pipeline_class', 'model_type'] as const).find(
        (key) => loader.data.params[key]?.value !== undefined,
      );
      const sameIdentity = identityKey
        ? profiles.filter((item) => item[identityKey] === loader.data.params[identityKey]?.value)
        : profiles.length === 1
          ? profiles
          : [];
      const repo = selectedHubRepo(loader);
      const resolved =
        sameIdentity.length === 1
          ? sameIdentity
          : sameIdentity.filter(
              (item) =>
                repo && [item.default_repo, item.fallback_repo, ...(item.compatible_repos ?? [])].includes(repo),
            );
      matching = resolved.length === 1 ? resolved[0] : undefined;
      if (!matching) {
        const requirements = (sameIdentity.length ? sameIdentity : profiles)
          .flatMap((item) => (item.optionalRuntimeRequirement ? [item.optionalRuntimeRequirement] : []))
          .filter((item) => item.requiredNow);
        return requirements.length
          ? { state: 'unavailable', profileIds: [...new Set(requirements.flatMap((item) => item.profileIds))] }
          : null;
      }
      requirement = matching?.optionalRuntimeRequirement;
    }
  }
  const state = requirement?.requiredNow && stale ? 'unavailable' : optionalRuntimeBlockState(requirement, catalog);
  return state ? { state, profileIds: [...(requirement?.profileIds ?? [])] } : null;
}

function runtimeRecoveryDetails(state: string) {
  const descriptions: Record<string, string> = {
    missing: 'An additional runtime is missing. Open its Setup entry to review platform support and installation.',
    present_unqualified:
      'The packages are present, but this runtime has not passed compatibility verification. Review its Setup status before running.',
    wrong_version:
      'The installed package version does not match the reviewed runtime. Open its Setup entry for the supported repair.',
    repair_required:
      'The runtime needs repair. Open its Setup entry to inspect the failure and available repair action.',
    staged: 'The runtime is staged but not active. Open its Setup entry to review activation and restart progress.',
    restart_required:
      'The worker must restart before this runtime is ready. Open Setup to review the existing operation.',
    busy_recovery_only:
      'Runtime recovery is still in progress. Open Setup to follow the existing operation; do not start another installation.',
    unavailable:
      'The runtime is unavailable or its compatibility information is not current. Review Setup; installing arbitrary packages does not establish platform support.',
  };
  return descriptions[state] ?? 'Open the required runtime in Setup to review its compatibility and readiness.';
}

function collectStudioIssues(form: StudioFormState): RunReadinessIssue[] {
  const issues: RunReadinessIssue[] = [];
  const {
    hfCache,
    localModels,
    modelCacheDiagnostics,
    optionalRuntimeCatalog,
    discoveryRequests,
    studioModelCapabilities,
    studioModelCapabilitiesAuthoritative,
    workflowModelDescriptors,
    studioExecutionSpecInvalid,
  } = useNodesStore.getState();
  const { graphBinding, autoResourcePlan, autoResourceCheck } = useStudioStore.getState();
  const templateBaseModel = getStudioTemplateLoraBaseModel(useStudioStore.getState().activeTemplateId);
  const expectedAutoRepo = templateBaseModel?.source === 'hub' ? templateBaseModel.value : true;
  const auto = form.resourceMode === 'auto';
  const profile = getProfileForForm(form);
  const selectedProfile = studioWeightFormatProfile(
    form,
    profile,
    studioModelCapabilities,
    workflowModelDescriptors,
    studioExecutionSpecInvalid || !studioModelCapabilitiesAuthoritative,
  );
  const modelStatus = getStudioModelCacheStatus(selectedProfile, hfCache, localModels, modelCacheDiagnostics);
  const autoCandidate = auto ? selectedAutoCandidate(autoResourcePlan, form) : null;
  const autoInstallTarget = auto ? autoResourceInstallTarget(autoResourcePlan, form) : null;
  const autoCompatibility = autoResourceCompatibility(autoResourcePlan, form);
  const autoTarget =
    auto && graphBinding ? currentAutoResourcePlanTarget(autoResourcePlan, form, graphBinding, expectedAutoRepo) : null;
  const exactCapability = exactStudioCapabilitySupport(
    studioModelCapabilities,
    studioModelCapabilitiesAuthoritative,
    form.modelType,
    form.mode,
  );

  if (exactCapability.status === 'unsupported') {
    issues.push(
      issue({
        code: 'backend_mode_unsupported',
        category: 'backend',
        severity: 'error',
        blocking: true,
        action: 'edit_studio_field',
        fieldId: exactCapability.capability ? 'mode' : 'modelType',
        message: exactStudioCapabilityUnsupportedMessage(form.modelType, form.mode, exactCapability),
        details:
          'Choose a task or model supported by the connected backend. Expert does not add unsupported model capabilities.',
      }),
    );
  }

  const optionalRuntimeBlock =
    exactCapability.status === 'supported'
      ? blockingOptionalRuntimeState(
          exactCapability.capability,
          form.mode,
          optionalRuntimeCatalog,
          discoveryRequests.capabilities.status !== 'success' ||
            discoveryRequests.optionalRuntimes.status !== 'success',
        )
      : null;
  if (optionalRuntimeBlock) {
    issues.push(
      issue({
        code: 'optional_runtime_required',
        category: 'environment',
        severity: 'error',
        blocking: true,
        action: 'open_setup',
        runtimeProfileIds: optionalRuntimeBlock.profileIds,
        message: 'Reviewed optional runtime required.',
        details: runtimeRecoveryDetails(optionalRuntimeBlock.state),
      }),
    );
  }

  if (autoTarget) {
    issues.push(
      issue({
        code: 'auto_plan_stale',
        category: 'backend',
        severity: 'error',
        blocking: true,
        action: 'open_resources',
        message: autoTarget,
        details:
          'Review the current workflow resource options and check its Auto execution plan. Inspection does not change settings or start a run.',
      }),
    );
  } else if (auto && (!autoResourcePlan || !autoPlanIsReady(autoResourcePlan, form))) {
    const transientPlannerFailure = autoResourcePlan?.error === true;
    const runtimeIssue = autoPlanHasRuntimeIssue(autoResourcePlan);
    const autoIssueCategory = transientPlannerFailure
      ? 'backend'
      : runtimeIssue
        ? 'environment'
        : autoInstallTarget?.repair || autoResourcePlan?.repairRequired
          ? 'model_integrity'
          : autoResourcePlan?.issue?.category === 'package'
            ? 'package'
            : autoResourcePlan?.issue?.category === 'device'
              ? 'hardware_fit'
              : 'model';
    issues.push(
      issue({
        code: 'auto_plan_not_ready',
        category: autoIssueCategory,
        severity: autoCompatibility.severity,
        nodeId: runtimeIssue
          ? undefined
          : (graphBinding?.nodes.models ??
            graphBinding?.nodes.diffusersImagePipeline ??
            graphBinding?.nodes.audioPipeline ??
            graphBinding?.nodes.wanPipeline),
        repoId: runtimeIssue
          ? undefined
          : (autoCompatibility.action?.repo ?? autoInstallTarget?.repo ?? profile.defaultRepo),
        blocking: true,
        action: transientPlannerFailure
          ? 'open_resources'
          : autoInstallTarget
            ? 'install_model'
            : autoResourcePlan
              ? runtimeIssue
                ? 'open_setup'
                : 'open_resources'
              : 'open_resources',
        message: autoCompatibility.summary,
        details:
          autoInstallTarget?.reason ??
          autoResourcePlan?.repairAction?.command ??
          autoCompatibility.detail ??
          (autoResourceCheck.status === 'checking'
            ? autoResourceCheck.message
            : 'Wait for hardware and installed-model discovery before running this graph.') ??
          'Wait for Auto planning to finish.',
      }),
    );
  } else if (!auto && !modelStatus.runnable) {
    issues.push(
      issue({
        category: 'model',
        severity: 'error',
        nodeId: graphBinding?.nodes.models,
        repoId: profile.defaultRepo,
        blocking: true,
        action: selectedProfile ? 'install_model' : 'open_setup',
        ...(selectedProfile && hasNonNativeStudioWeightFormat(form)
          ? {
              installOptions: {
                revision: selectedProfile.revisionCandidates![0],
                files: [...selectedProfile.downloadFiles!],
                repair: modelStatus.repairRequired,
              },
            }
          : {}),
        message: `${selectedProfile?.label ?? profile.label} is missing, so ${STUDIO_MODE_LABELS[form.mode]} cannot run.`,
        details: modelStatus.reason,
      }),
    );
  } else if (auto && autoCandidate?.proof?.status) {
    const repo =
      autoCandidate.resolvedArtifact ??
      autoCandidate.artifact ??
      autoCandidate.installTarget?.repo ??
      autoCandidate.modelRepo;
    const controlledProofNotice = controlledArtifactProofNotice(autoCandidate, graphBinding?.controlled?.contractIds);
    if (repo && autoCandidate.installed === false) {
      issues.push(
        issue({
          category: autoCandidate.repairRequired ? 'model_integrity' : 'model',
          severity: 'error',
          nodeId:
            graphBinding?.nodes.models ??
            graphBinding?.nodes.diffusersImagePipeline ??
            graphBinding?.nodes.audioPipeline ??
            graphBinding?.nodes.wanPipeline,
          repoId: repo,
          blocking: true,
          action: 'install_model',
          message: `${repo} is the selected Auto artifact and is not installed.`,
          details: autoCandidate.proof?.message ?? 'Install the Auto-selected artifact, then refresh model status.',
        }),
      );
    } else if (controlledProofNotice) {
      issues.push(
        issue({
          code: 'auto_controlled_artifact_pending_verification',
          category: 'model',
          severity: 'warning',
          nodeId: graphBinding?.nodes.models,
          repoId: repo || undefined,
          blocking: false,
          message: controlledProofNotice.label,
          details: controlledProofNotice.message,
        }),
      );
    } else if (!autoProofIsReady(autoCandidate.proof)) {
      issues.push(
        issue({
          code: 'auto_plan_unqualified',
          category: 'hardware_fit',
          severity: 'warning',
          nodeId:
            graphBinding?.nodes.models ??
            graphBinding?.nodes.diffusersImagePipeline ??
            graphBinding?.nodes.audioPipeline ??
            graphBinding?.nodes.wanPipeline,
          repoId: repo || undefined,
          blocking: false,
          action: 'open_setup',
          message: `${profile.label} is runnable, but this exact Auto configuration is not qualified on the current runtime.`,
          details:
            autoCandidate.proof?.message ??
            'You can run it now. If it fails, MoDiff will identify the responsible node and suggest a compatible device, offload, quantization, or model change.',
        }),
      );
    }
  }

  getStudioWorkflowArtifactRequirements({
    form,
    autoResourcePlan,
    hfCache,
    localModels,
    modelCacheDiagnostics,
    includePipeline: false,
    backendCapabilities: studioModelCapabilities,
    workflowModelDescriptors,
    studioExecutionSpecInvalid: studioExecutionSpecInvalid || !studioModelCapabilitiesAuthoritative,
  }).forEach((requirement) => {
    const status = requirement.status;
    if (status.runnable) return;
    issues.push(
      issue({
        category: requirement.primaryAction === 'Repair' ? 'model_integrity' : 'model',
        severity: 'error',
        nodeId: graphBinding?.nodes.controlnetModel,
        repoId: requirement.repo,
        installOptions: requirement.installTarget
          ? {
              ...(requirement.installTarget.revision ? { revision: requirement.installTarget.revision } : {}),
              ...(requirement.installTarget.files?.length ? { files: [...requirement.installTarget.files] } : {}),
              ...(requirement.installTarget.repair ? { repair: true } : {}),
            }
          : undefined,
        blocking: true,
        action: 'install_model',
        message: `${requirement.label} is required for ${STUDIO_MODE_LABELS[form.mode]} and is missing.`,
        details: status.reason,
      }),
    );
  });

  const requirements = profile.modeRequirements?.[form.mode]?.requiredImages ?? [];
  const declaredMinimumReferenceImages = profile.modeRequirements?.[form.mode]?.minimumCounts?.referenceImages ?? 1;
  const minimumReferenceImages = requirements.includes('lastImage')
    ? Math.max(2, declaredMinimumReferenceImages)
    : declaredMinimumReferenceImages;
  const selectedReferenceImages = form.referenceImages.filter((image) => image.trim()).length;
  if (
    (requirements.includes('referenceImages') || requirements.includes('lastImage')) &&
    selectedReferenceImages < minimumReferenceImages
  ) {
    issues.push(
      issue({
        category: 'asset',
        severity: 'error',
        blocking: true,
        action: 'select_image',
        message:
          minimumReferenceImages === 1
            ? 'A source image is required before this workflow can run.'
            : requirements.includes('lastImage')
              ? 'Select both a first-frame image and a last-frame image before this workflow can run.'
              : `${minimumReferenceImages} source images are required before this workflow can run.`,
      }),
    );
  }
  if (requirements.includes('maskImage') && !form.maskImage.trim()) {
    issues.push(
      issue({
        category: 'asset',
        severity: 'error',
        blocking: true,
        action: 'select_image',
        message: 'A mask image is required before this workflow can run.',
      }),
    );
  }
  if (requirements.includes('controlImage') && !form.controlImage.trim()) {
    issues.push(
      issue({
        category: 'asset',
        severity: 'error',
        blocking: true,
        action: 'select_image',
        message: 'A control image is required before this workflow can run.',
      }),
    );
  }
  if (requirements.includes('ipAdapterImage') && !form.ipAdapterImage.trim()) {
    issues.push(
      issue({
        category: 'asset',
        severity: 'error',
        blocking: true,
        action: 'select_image',
        message: 'An IP-Adapter reference image is required before this workflow can run.',
      }),
    );
  }
  if (
    form.mode.includes('control_union') &&
    (!Number.isInteger(form.controlMode) || form.controlMode < 0 || form.controlMode > 5)
  ) {
    issues.push(
      issue({
        code: 'control_mode_invalid',
        category: 'user_input',
        severity: 'error',
        blocking: true,
        action: 'edit_studio_field',
        fieldId: 'controlMode',
        message: 'ControlNet Union mode must be an integer from 0 through 5 for the reviewed basic SDXL artifact.',
      }),
    );
  }
  if (profile.layerResolutions && (form.width !== form.height || !profile.layerResolutions.includes(form.width))) {
    issues.push(
      issue({
        code: 'layer_resolution_invalid',
        category: 'user_input',
        severity: 'error',
        blocking: true,
        action: 'edit_studio_field',
        fieldId: 'width',
        message: `Layer resolution must be one of ${profile.layerResolutions.join(', ')} pixels square.`,
      }),
    );
  }
  if (profile.layerCount && (form.layers < profile.layerCount.min || form.layers > profile.layerCount.max)) {
    issues.push(
      issue({
        code: 'layer_count_invalid',
        category: 'user_input',
        severity: 'error',
        blocking: true,
        action: 'edit_studio_field',
        fieldId: 'layers',
        message: `Layer count must be between ${profile.layerCount.min} and ${profile.layerCount.max}.`,
      }),
    );
  }

  const videoRequirements = profile.modeRequirements?.[form.mode]?.requiredVideos ?? [];
  if (videoRequirements.includes('sourceVideo') && !form.sourceVideo.trim()) {
    issues.push(
      issue({
        category: 'asset',
        severity: 'error',
        blocking: true,
        action: 'select_image',
        message: 'A source video is required before this workflow can run.',
      }),
    );
  }
  const minimumReferenceVideos = profile.modeRequirements?.[form.mode]?.minimumCounts?.referenceVideos ?? 1;
  const selectedReferenceVideos = form.referenceVideos.filter((video) => video.trim()).length;
  if (videoRequirements.includes('referenceVideos') && selectedReferenceVideos < minimumReferenceVideos) {
    issues.push(
      issue({
        category: 'asset',
        severity: 'error',
        blocking: true,
        action: 'select_image',
        message: `${minimumReferenceVideos} source videos are required before this workflow can run.`,
      }),
    );
  }
  if (videoRequirements.includes('maskVideo') && !form.maskVideo.trim()) {
    issues.push(
      issue({
        category: 'asset',
        severity: 'error',
        blocking: true,
        action: 'select_image',
        message: 'A mask video is required before this workflow can run.',
      }),
    );
  }
  if (videoRequirements.includes('controlVideo') && !form.controlVideo.trim()) {
    issues.push(
      issue({
        category: 'asset',
        severity: 'error',
        blocking: true,
        action: 'select_image',
        message: 'A control video is required before this workflow can run.',
      }),
    );
  }

  const audioRequirements = profile.modeRequirements?.[form.mode]?.requiredAudio ?? [];
  if (audioRequirements.includes('sourceAudio') && !form.sourceAudio.trim()) {
    issues.push(
      issue({
        category: 'asset',
        severity: 'error',
        blocking: true,
        action: 'select_image',
        message: 'A source audio file is required before this workflow can run.',
      }),
    );
  }
  if (audioRequirements.includes('referenceAudio') && !form.referenceAudio.trim()) {
    issues.push(
      issue({
        category: 'asset',
        severity: 'error',
        blocking: true,
        action: 'select_image',
        message: 'A reference audio file is required before this workflow can run.',
      }),
    );
  }

  const modeNote = profile.modeRequirements?.[form.mode]?.note;
  if (requirements.includes('maskImage') && !profile.supportsMask) {
    const contractDetails = describeInpaintContract(profile);
    issues.push(
      issue({
        category: 'package',
        severity: 'error',
        blocking: true,
        action: 'open_setup',
        message: 'This task is blocked because the backend has no native mask execution contract.',
        details: contractDetails ?? modeNote,
      }),
    );
  }

  const cudaCapacityIssue = form.resourceMode === 'expert' ? getStudioCudaCapacityIssue(form) : null;
  if (cudaCapacityIssue) {
    issues.push(issue(cudaCapacityIssue));
  } else {
    const cudaRecipePressureIssue = getStudioCudaRecipePressureIssue(form, autoCandidate);
    if (cudaRecipePressureIssue) issues.push(issue(cudaRecipePressureIssue));
  }

  const quantizationCapabilityIssue = getStudioQuantizationCapabilityIssue(form);
  if (quantizationCapabilityIssue) {
    issues.push(issue(quantizationCapabilityIssue));
  }

  const offloadCapabilityIssue = getStudioOffloadCapabilityIssue(form);
  if (offloadCapabilityIssue) {
    issues.push(issue(offloadCapabilityIssue));
  }
  const deviceOffloadIssue = getStudioDeviceOffloadIssue(form);
  if (deviceOffloadIssue) {
    issues.push(issue(deviceOffloadIssue));
  }

  const executionSpecCapabilityIssue = getStudioExecutionSpecCapabilityIssue(form);
  if (executionSpecCapabilityIssue) {
    issues.push(issue(executionSpecCapabilityIssue));
  }

  if (profile.outputKind === 'video' && form.device.startsWith('cuda') && !auto && form.dtype === 'float32') {
    issues.push(
      issue({
        category: 'hardware_fit',
        severity: 'warning',
        blocking: false,
        action: 'apply_low_vram_preset',
        message: `${profile.label} float32 video generation is memory-heavy.`,
        details:
          'Use Auto or a supported lower-precision dtype with offload if the projected memory check reports pressure.',
      }),
    );
  }

  const mpsCompatibilityIssue = form.resourceMode === 'expert' ? getStudioMpsCompatibilityIssue(form) : null;
  if (mpsCompatibilityIssue) {
    issues.push(issue(mpsCompatibilityIssue));
  }
  return issues;
}

export function collectRunReadinessIssues(options: {
  sid?: string | null;
  isConnected: boolean;
  includeStudio?: boolean;
  targetNodeId?: string;
  executionScope?: PreparedExecutionScope;
}) {
  const issues: RunReadinessIssue[] = [];
  const studioState = useStudioStore.getState();
  if (studioState.canvasTransition && studioState.canvasTransition.workflowTabId === studioState.activeWorkflowTabId) {
    return [
      issue({
        id: 'template-graph-preparing',
        code: 'template_graph_preparing',
        category: 'graph',
        severity: 'info',
        blocking: true,
        action: 'inspect_node',
        message: 'Preparing graph',
        details: 'Run becomes available after the graph is finalized and arranged.',
      }),
    ];
  }
  const flow = useFlowStore.getState();
  const customGraphContext =
    !studioState.graphBinding && withoutBlockCompilationTransientsV2(flow.nodes, flow.edges).nodes.length > 0;
  if (!options.sid || !options.isConnected) {
    issues.push(
      issue({
        code: 'backend_disconnected',
        category: 'backend',
        severity: 'error',
        blocking: true,
        action: 'open_setup',
        message: 'MoDiff backend is not connected.',
        details: 'Start or reconnect the backend before running this graph.',
      }),
    );
  }

  if (customGraphContext && studioState.form.resourceMode === 'auto') {
    issues.push(
      issue({
        code: 'workflow_auto_check_at_run',
        category: 'hardware_fit',
        severity: 'info',
        blocking: false,
        message: 'Auto checks memory before running.',
        details: 'For an estimate now, open Resources → Check Auto execution plan.',
      }),
    );
  }
  if (options.includeStudio !== false && !customGraphContext) {
    issues.push(...collectStudioIssues(studioState.form));
    const finalization = studioState.graphFinalization;
    if (finalization && finalization.status !== 'idle' && finalization.status !== 'complete') {
      issues.push(
        issue({
          category: 'graph',
          severity: finalization.status === 'error' ? 'error' : 'warning',
          blocking: true,
          action: 'inspect_node',
          message: finalization.message || 'Graph fields are still finalizing.',
          details: 'Run becomes available after the managed graph finishes wiring all required fields.',
        }),
      );
    }
    const managedGraphIssue = getStudioGraphRunBlockingMessage(studioState.form);
    if (managedGraphIssue) {
      const invalidProof = studioState.graphBinding?.finalizationProofInvalid === true;
      issues.push(
        issue({
          category: 'graph',
          severity: 'warning',
          blocking: true,
          action: invalidProof ? 'detach_graph' : 'inspect_node',
          message: managedGraphIssue,
          details: invalidProof
            ? 'Discard the invalid managed receipt explicitly, then rebuild or review the graph as a custom workflow.'
            : 'Run becomes available after the managed graph exposes and connects its required fields.',
        }),
      );
    }
  }

  let executionGraph: ReturnType<typeof executableFlowGraph> | null = null;
  try {
    executionGraph = executableFlowGraph(options.targetNodeId, options.executionScope);
  } catch (error) {
    issues.push(invalidCompositeExecutionGraphIssue(error));
  }
  if (executionGraph) {
    issues.push(...collectGraphStructureIssues(executionGraph));
    issues.push(
      ...inspectBlockMediaInputsV2(
        useFlowStore.getState().nodes,
        executionGraph,
        useNodesStore.getState().operationContracts,
        useNodesStore.getState().nodesRegistry,
      ),
    );
    issues.push(...collectGraphModelIssues(executionGraph));
    issues.push(...collectGraphDeviceOffloadIssues(executionGraph));
  }
  issues.push(...collectUserBlockCompositionIssues());
  issues.push(...collectHuggingFaceClusterAuthorityIssues());
  issues.push(...collectRegisteredBlockV2AuthorityIssues());
  const visibleNodes = useFlowStore.getState().nodes;
  const conditionalSnapshot = useHuggingFaceModularConditionalStore.getState().snapshot;
  const modularDefinitions = [
    ...(useHuggingFaceNodeLibraryStore.getState().library?.blockDefinitions ?? []),
    ...(conditionalSnapshot?.blockDefinitions ?? []),
  ];
  for (const root of visibleNodes) {
    if (!root.data.blockInstanceV2 || root.data.blockProjectionOwnerId) continue;
    for (const requirement of inspectReviewedComponentRequirementsV2(root.data.blockInstanceV2, conditionalSnapshot)) {
      const projected = visibleNodes.find(
        ({ data, hidden }) =>
          !hidden && data.blockProjectionOwnerId === root.id && data.blockProjectionNodeId === requirement.nodeId,
      );
      issues.push(
        issue({
          category: 'graph',
          severity: 'warning',
          blocking: false,
          action: 'inspect_node',
          code: 'modular_component_requirement',
          nodeId: projected?.id ?? root.id,
          message: requirement.message,
          details:
            'This is a declaration warning, not a verdict on your replacement components. Connect compatible components through the loader. Run checks the actual types; Fix will not guess a replacement model.',
        }),
      );
    }
    for (const loopIssue of inspectReviewedLoopV2(root.data.blockInstanceV2, modularDefinitions)) {
      const projected = visibleNodes.find(
        ({ data, hidden }) =>
          !hidden && data.blockProjectionOwnerId === root.id && data.blockProjectionNodeId === loopIssue.nodeId,
      );
      issues.push(
        issue({
          category: 'graph',
          severity: 'error',
          blocking: true,
          action: 'inspect_node',
          code: loopIssue.code,
          nodeId: projected?.id ?? root.id,
          message: loopIssue.message,
          details: `Affected socket: ${loopIssue.fieldId}. Open Fix for the explanation; the saved draft is retained.`,
        }),
      );
    }
    for (const stateIssue of inspectReviewedStateV2(root.data.blockInstanceV2, modularDefinitions)) {
      const projected = visibleNodes.find(
        ({ data, hidden }) =>
          !hidden && data.blockProjectionOwnerId === root.id && data.blockProjectionNodeId === stateIssue.nodeId,
      );
      issues.push(
        issue({
          category: 'graph',
          severity: 'error',
          blocking: true,
          action: 'inspect_node',
          code: 'modular_state_input_missing',
          nodeId: projected?.id ?? root.id,
          message: stateIssue.message,
          details: 'Connect the missing inputs; check Fix for repair options.',
        }),
      );
    }
    for (const derivedIssue of inspectBlockDerivedControlsV2(root.data.blockInstanceV2, modularDefinitions)) {
      const projected = visibleNodes.find(
        ({ data, hidden }) =>
          !hidden && data.blockProjectionOwnerId === root.id && data.blockProjectionNodeId === derivedIssue.nodeId,
      );
      issues.push(
        issue({
          category: 'graph',
          severity: 'warning',
          blocking: false,
          action: 'inspect_node',
          code: 'modular_derived_control_overridden',
          nodeId: projected?.id ?? root.id,
          message: `A mirrored ${derivedIssue.fieldId} overwrites upstream-derived state.`,
          details: `${derivedIssue.canRepair ? 'Use Fix to repair this binding. ' : ''}${derivedIssue.reason}`,
        }),
      );
    }
    for (const seedIssue of inspectBlockSeedBindingsV2(root.data.blockInstanceV2, modularDefinitions)) {
      const projected = visibleNodes.find(
        ({ data, hidden }) =>
          !hidden && data.blockProjectionOwnerId === root.id && data.blockProjectionNodeId === seedIssue.nodeId,
      );
      issues.push(
        issue({
          category: 'graph',
          severity: 'warning',
          blocking: false,
          action: 'inspect_node',
          code: 'modular_seed_not_consumed',
          nodeId: projected?.id ?? root.id,
          message: 'This saved seed is not consumed by its Modular Diffusers step.',
          details: `${seedIssue.canRepair ? 'Use Fix to explicitly repair the seed binding. ' : ''}${seedIssue.reason}`,
        }),
      );
    }
  }
  const failure = useRunIssueStore.getState().failure;
  const failureContext = failure?.taskId
    ? (studioState.runContextsByTaskId[failure.taskId] ?? null)
    : failure?.clientRunId
      ? (studioState.runContextsByClientRunId[failure.clientRunId] ?? null)
      : null;
  const runtimeIssue = modularRuntimeFailureIssue(
    failure,
    runtimeFailureTargetsActiveWorkflow(failure, failureContext, studioState),
    failure?.nodeId ? runtimeProgressTarget(flow.nodes, failure.nodeId, failure.nodeName) : null,
  );
  if (runtimeIssue) issues.push(runtimeIssue);
  const collected = orderedRunIssues(issues);
  if (studioState.form.resourceMode !== 'expert') return collected;

  // Expert/manual mode is intentionally diagnostic: policy, artifact,
  // capacity, and managed-receipt findings remain visible, but the backend is
  // allowed to evaluate the actual graph. Only conditions that make a graph
  // submission mechanically impossible remain client-side blockers.
  const hardSubmissionBlocks = new Set([
    'backend_disconnected',
    'template_graph_preparing',
    'graph_empty',
    'graph_output_missing',
    'graph_output_disconnected',
    'composite_execution_graph_invalid',
    'block_media_input_missing',
    'operation_media_input_missing',
    'required_graph_input_missing',
    'required_model_missing',
    'media_file_input_missing',
  ]);
  return orderedRunIssues(
    collected.map((item) => {
      if (!item.blocking || hardSubmissionBlocks.has(item.code ?? '') || item.code?.startsWith('user_block_')) {
        return item;
      }
      const manualModeDetails =
        'Manual mode will submit this graph without managed Auto authority and report the backend/runtime result.';
      return {
        ...item,
        severity: 'warning' as const,
        blocking: false,
        details: item.details ? `${item.details} ${manualModeDetails}` : manualModeDetails,
      };
    }),
  );
}

export function applyRunReadinessToGraph(issues: RunReadinessIssue[]) {
  const flow = useFlowStore.getState();
  flow.clearNodeUiStates();
  issues.forEach((item) => {
    if (!item.nodeId) return;
    flow.setNodeUiState(item.nodeId, {
      validationSeverity: item.severity,
      validationMessage: item.details ? `${item.message} ${item.details}` : item.message,
    });
  });
}

export function validateCurrentRun(options: {
  sid?: string | null;
  isConnected: boolean;
  includeStudio?: boolean;
  showDialog?: boolean;
  targetNodeId?: string;
  executionScope?: PreparedExecutionScope;
}) {
  const issues = collectRunReadinessIssues(options);
  applyRunReadinessToGraph(issues);
  const decision = buildRunReadinessDecision(issues);
  if (decision.blockingIssues.length > 0 && options.showDialog !== false) {
    useRunIssueStore.getState().showIssues(issues, captureRunRecoveryOrigin());
  }
  return {
    ...decision,
    blocking: decision.blockingIssues,
  };
}
