import assert from 'node:assert/strict';
import { integratedControlExecutionClass } from './saved-control-image-evidence.mjs';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import {
  readCanonicalEvidenceFile,
  readCanonicalWorkflowEvidence,
  withCanonicalWorkflowGraphExporter,
} from './release-contract-core.mjs';
import { readRetainedOutputAssociation } from './retained-resource-output-association.mjs';
import { assertRetainedVideoAdjustment } from './retained-gallery-release.mjs';
import { RETAINED_GALLERY_PROVENANCE_FORMAT } from './retained-gallery-provenance.mjs';
import { measuredFamilyObservation, verifyRetainedFamilyTask } from './retained-image-resource-coverage.mjs';
import {
  directAVPlacement,
  hasReviewedDirectAV,
  integratedMotionBase,
  integratedMotionRun,
  requiresColdPlacement,
} from './retained-av-placement-witness.mjs';

const LOADER_MODULES = [
  'modules.DiffusersImage',
  'modules.DiffusersVideo',
  'modules.DiffusersAudio',
  'modules.DiffusersThreeD',
];
const VARIANT_PROOFS = ['real_backend_prompt_bound_model_variant', 'real_backend_input_bound_model_variant'];
const MODES = ['none', 'model_cpu', 'sequential_cpu'];
// The application source captured in these runs has the reviewed DiffusersVideo,
// DiffusersAudio, DiffusersRuntime and diffusers_offload.py implementations from
// 71fbc04b. On this execution path, a missing explicit CPU offload hook raises
// before sampling. Native receipt replay verifies the process-start claim and
// recomputes both source inventory digests, including every module and helper.
const REVIEWED_AV_SOURCE = 'sha256:backend-source-v1:b29a5b0d317aaa781ae2a5205b46b518eea5a3d68a214eb0968dba4ac0660af7';

function matchingOwner(graph, records, id, module, action) {
  const node = graph.nodes[id];
  const matches = records.filter((item) => item.nodeId === id);
  if (node?.module !== module || node.action !== action || matches.length !== 1) return null;
  const record = matches[0];
  return record.module === module && record.action === action ? { node, record } : null;
}

function supplier(graph, records, owner, socket, action) {
  const wire = owner.node.params[socket];
  if (wire?.sourceKey !== socket || !wire.sourceId) return null;
  return matchingOwner(graph, records, wire.sourceId, 'modules.DiffusersRuntime', action);
}

function agrees(owner, name, expected, account = false) {
  const param = owner.node.params[name];
  if (!param || param.sourceId || !isDeepStrictEqual(param.value, expected)) return false;
  if (!account) {
    const field = owner.record.fields?.[name];
    return field?.source === 'literal' && isDeepStrictEqual(field.value, expected);
  }
  const field = owner.record.fieldAccounting?.fields?.[name];
  return (
    field?.disposition === 'consumed' &&
    field.source === 'literal' &&
    isDeepStrictEqual(field.inputValue, expected) &&
    isDeepStrictEqual(field.value, expected)
  );
}

function hasOptionalOverride(params, name, permittedValue) {
  const value = params[name];
  return value && (value.sourceId || (value.value != null && !isDeepStrictEqual(value.value, permittedValue)));
}

function superseded(loader, key, input, effective, reason) {
  const field = loader.record.fieldAccounting?.fields?.[key];
  const param = loader.node.params[key];
  return (
    param?.value === input &&
    !param.sourceId &&
    (!loader.record.fields?.[key] || agrees(loader, key, input)) &&
    field?.disposition === 'superseded' &&
    field.source === 'literal' &&
    field.inputValue === input &&
    field.value === effective &&
    field.reason === reason
  );
}

function placementWitness(loader, dtype, mode, task, receipt, trace) {
  const device = task.runtimeMeasurement.device;
  if (loader.node.module === 'modules.DiffusersImage') {
    const residentMap = mode === 'none' && superseded(loader, 'device_map', 'none', 'cuda', 'loader-normalization');
    return (
      agrees(loader, 'dtype', dtype, true) &&
      agrees(loader, 'quantization_mode', 'none', true) &&
      (agrees(loader, 'device_map', 'none', true) || residentMap) &&
      superseded(loader, 'device', device, device, 'connected-recipe') &&
      superseded(loader, 'offload_mode', loader.node.params.offload_mode.value, mode, 'connected-recipe') &&
      superseded(loader, 'auto_offload', loader.node.params.auto_offload.value, mode !== 'none', 'connected-recipe')
    );
  }
  // This source predates A/V loader field accounting. Accept only its successful
  // measured placement, with no contradictory modern accounting and a fresh loader.
  return (
    !loader.record.fieldAccounting &&
    task.phase_timings?.loading > 0 &&
    (task.phase_timings?.component_placement > 0 || requiresColdPlacement(receipt.modelType)) &&
    (hasReviewedDirectAV(receipt.modelType)
      ? mode === 'model_cpu' && directAVPlacement({ ...trace, task, receipt })
      : loader.node.module !== 'modules.DiffusersThreeD' &&
        receipt.backendSourceFingerprint === REVIEWED_AV_SOURCE &&
        task.runtimeFingerprint?.backendSource?.fingerprint === REVIEWED_AV_SOURCE)
  );
}

// These exact DiffusersImage loaders construct the pinned conditioning component with
// the requested torch_dtype, insert it into the base constructor, and apply placement
// to the resulting pipeline before reporting consumed fields. Revisions in order:
// 260fd035 (SDXL), 96eb1f25 (Hunyuan), f79aa405 (Qwen).
const controlLoaderSources = new Map([
  ['StableDiffusionXLAdapterPipeline', 'cbcf5188fa18bb3e6173b7c8b9ae0a440bdaad45ef5148191fc3a28f5a7168b1'],
  ['StableDiffusionXLControlNetPipeline', 'cbcf5188fa18bb3e6173b7c8b9ae0a440bdaad45ef5148191fc3a28f5a7168b1'],
  ['HunyuanDiTControlNetPipeline', '5755e548546b64f102ac05bc98cb46b01bee3079359fef4b11126cc04e1120d5'],
  ['QwenImageControlNetPipeline', '35bfb90797451f94bd02b510ca10626a6cb5d3b927fba278b83564196f048de4'],
]);
function integratedControlRun(receipt) {
  return (
    receipt.task === 'control_image' &&
    receipt.workflowId === receipt.modelType + ':control_image' &&
    controlLoaderSources.has(receipt.modelType) &&
    receipt.modelSet?.length === 2
  );
}
function multiModelRun(receipt) {
  return integratedControlRun(receipt) || integratedMotionRun(receipt);
}
function integratedControlBase(graph, loader, output, sources, task, receipt) {
  const source = controlLoaderSources.get(receipt.modelType);
  const fingerprints = {
    'modules/DiffusersImage/main.py': source,
    'modiff/diffusers_offload.py': '3e6dbd6eaa00077ec12402167098a26abe78ff1518f0b1dd978c82c10c9b4ef4',
  };
  if (
    !sources ||
    sources.length !== 2 ||
    !receipt.backendSourceFingerprint ||
    task.runtimeFingerprint?.backendSource?.fingerprint !== receipt.backendSourceFingerprint ||
    task.runtimeFingerprint.packages?.diffusers !== '0.43.0' ||
    !sources.every(
      (s) =>
        s?.fingerprint === receipt.backendSourceFingerprint &&
        Object.entries(fingerprints).every(([path, digest]) =>
          isDeepStrictEqual(
            s.files?.filter((f) => f.path === path),
            [{ path, sha256: digest }],
          ),
        ),
    )
  )
    return null;
  const { params } = loader.node;
  const primary = receipt.modelSet.filter((x) => x.repoId === params.model_id?.value?.value);
  const auxiliary = receipt.modelSet.filter((x) => x.repoId === params.conditioning_model_id?.value?.value);
  if (
    primary.length !== 1 ||
    auxiliary.length !== 1 ||
    primary[0].repoId === auxiliary[0].repoId ||
    params.conditioning_model_id.sourceId ||
    params.conditioning_model_id.value.source !== 'hub' ||
    !/^[0-9a-f]{40}$/u.test(auxiliary[0].revision) ||
    hasOptionalOverride(params, 'control_components', null) ||
    hasOptionalOverride(params, 'image_prompt_adapter', null)
  )
    return null;
  const auxIdentity = loader.record.fieldAccounting?.fields?.conditioning_model_id;
  const kind = receipt.modelType === 'StableDiffusionXLAdapterPipeline' ? 't2i_adapter' : 'controlnet';
  if (
    !agrees(loader, 'conditioning_kind', kind, true) ||
    !agrees(loader, 'conditioning_revision', auxiliary[0].revision, true) ||
    !isDeepStrictEqual(auxIdentity, {
      disposition: 'consumed',
      inputValue: auxiliary[0].repoId,
      value: auxiliary[0].repoId,
      source: 'literal',
    })
  )
    return null;
  const preview = graph.nodes[output.nodeId];
  const supplier = preview?.params?.image;
  const generator = graph.nodes[supplier?.sourceId];
  const pipe = generator?.params?.pipeline;
  if (
    preview?.module !== 'modules.Image' ||
    preview.action !== 'Preview' ||
    supplier?.sourceKey !== 'images' ||
    generator?.module !== 'modules.DiffusersImage' ||
    generator.action !== 'ControlGenerate' ||
    pipe?.sourceKey !== 'pipeline' ||
    graph.nodes[pipe.sourceId] !== loader.node ||
    !generator.params.control_image?.sourceId ||
    !(task.phase_timings?.component_placement > 0) ||
    !(task.phase_timings?.denoising > 0)
  )
    return null;
  return primary[0];
}

// Recipe precision describes the base loader. Components may use mixed precision.
export function readRetainedLoaderObservation({ graph, task, completed, output, receipt, sources }) {
  if (
    (receipt.modelSet?.length !== 1 && !multiModelRun(receipt)) ||
    receipt.observationLimits?.retainedLoaderOffloadFallback
  )
    return null;
  const recording = output?.resolvedExecutionInputs;
  if (
    task?.status !== 'completed' ||
    completed?.type !== 'graph_completed' ||
    recording?.source !== 'backend-execution' ||
    recording.truncated ||
    recording.fieldAccountingStatus?.truncated ||
    !Array.isArray(recording.nodes)
  )
    return null;
  if (
    task.task_id !== receipt.taskId ||
    output.taskId !== task.task_id ||
    recording.taskId !== task.task_id ||
    completed.task_id !== task.task_id ||
    !task.client_run_id ||
    output.clientRunId !== task.client_run_id ||
    completed.client_run_id !== task.client_run_id ||
    !task.run_input_hash ||
    output.runInputHash !== task.run_input_hash ||
    completed.run_input_hash !== task.run_input_hash ||
    !Number.isInteger(task.attempt_index) ||
    output.attemptIndex !== task.attempt_index ||
    recording.attemptIndex !== task.attempt_index ||
    output.mediaHash !== receipt.outputHash ||
    (receipt.outputId && receipt.outputId !== output.id)
  )
    return null;
  const executionClass = integratedControlExecutionClass(receipt, output) ?? receipt.modelType;
  const prep = task.runtimePreparation;
  if (
    prep?.resourceMode !== 'expert' ||
    prep.incomingModelFamily !== executionClass ||
    prep.residentRecipeReusable !== false ||
    !isDeepStrictEqual(prep, completed.runtimePreparation) ||
    !isDeepStrictEqual(completed.resourceRetryHistory, [])
  )
    return null;
  const measurement = task.runtimeMeasurement;
  if (
    !measurement ||
    !isDeepStrictEqual(measurement, completed.runtimeMeasurement) ||
    measurement.peakMeasurementVersion !== 2 ||
    !['rocm', 'cuda'].includes(measurement.backend) ||
    !/^cuda:\d+$/u.test(measurement.device) ||
    !Number.isSafeInteger(measurement.peakAllocatedBytes) ||
    measurement.peakAllocatedBytes <= 0 ||
    measurement.peakAllocatedBytes !== receipt.peakMemoryBytes ||
    !Number.isFinite(measurement.elapsedSeconds) ||
    measurement.elapsedSeconds <= 0 ||
    measurement.elapsedSeconds !== receipt.executionDurationSeconds
  )
    return null;
  const candidates = Object.entries(graph.nodes).filter(([, node]) => node.action === 'LoadPipeline');
  if (candidates.length !== 1) return null;
  const [loaderId, node] = candidates[0];
  const loader = matchingOwner(graph, recording.nodes, loaderId, node.module, 'LoadPipeline');
  if (!loader || !LOADER_MODULES.includes(node.module)) return null;
  const resource = supplier(graph, recording.nodes, loader, 'execution_recipe', 'DiffusersExecutionRecipe');
  const quant =
    resource && supplier(graph, recording.nodes, resource, 'quantization_config', 'PipelineQuantizationConfigV2');
  if (!quant) return null;
  const params = node.params;
  const fallbackMode = params.offload_mode?.value;
  // The image loader records both its own fallback and the connected recipe's
  // effective setting. The native field accounting below must confirm both.
  const mode = node.module === 'modules.DiffusersImage' ? resource.node.params.offload_mode?.value : fallbackMode;
  const dtype = params.dtype?.value;
  let model = receipt.modelSet[0];
  if (integratedControlRun(receipt)) model = integratedControlBase(graph, loader, output, sources, task, receipt);
  if (integratedMotionRun(receipt)) model = integratedMotionBase(receipt, params);
  if (!model) return null;
  const { repoId, revision } = model;
  const selection = params.model_id;
  if (
    selection?.value?.source !== 'hub' ||
    selection.value.value !== repoId ||
    selection.sourceId ||
    loader.record.fields.model_id?.source !== 'literal' ||
    loader.record.fields.model_id.value !== repoId ||
    !/^[0-9a-f]{40,64}$/u.test(revision) ||
    !agrees(loader, 'revision', revision) ||
    !agrees(loader, 'pipeline_class', executionClass) ||
    !['float32', 'bfloat16', 'float16'].includes(dtype) ||
    !agrees(loader, 'dtype', dtype) ||
    !MODES.includes(mode) ||
    !MODES.includes(fallbackMode) ||
    !agrees(loader, 'offload_mode', fallbackMode) ||
    !agrees(loader, 'auto_offload', fallbackMode !== 'none') ||
    !agrees(loader, 'device', measurement.device)
  )
    return null;
  if (
    !agrees(resource, 'offload_mode', mode, true) ||
    !agrees(resource, 'device', measurement.device, true) ||
    !agrees(resource, 'device_map', 'none', true) ||
    !agrees(resource, 'layerwise_casting', false, true) ||
    !agrees(quant, 'backend', 'none', true) ||
    !agrees(quant, 'component_overrides', '{}', true) ||
    !placementWitness(loader, dtype, mode, task, receipt, { graph, loaderId, recording, output, sources }) ||
    hasOptionalOverride(params, 'quantization_mode', 'none') ||
    hasOptionalOverride(params, 'quantized_components', []) ||
    hasOptionalOverride(params, 'device_map', 'none') ||
    hasOptionalOverride(params, 'prequantized_transformer', null) ||
    hasOptionalOverride(params, 'quantization_config', null) ||
    hasOptionalOverride(params, 'quant_config', null)
  )
    return null;
  return {
    recipe: { modelType: receipt.modelType, dtype, offloadMode: mode, quantizationMode: 'none' },
    measurement,
    ...(multiModelRun(receipt) ? { baseModelRevision: repoId + '@' + revision } : {}),
  };
}

function matchesGalleryMedia(template, lock, receipt, context) {
  const baseline = template.lastSuccessfulRealRun;
  if (!receipt.decodedOutput?.hash || baseline.outputHash !== baseline.mediaHash) return false;
  if (baseline.mediaHash === receipt.decodedOutput.hash) return true;
  if (!integratedMotionRun(receipt)) return false;
  const { output } = readRetainedOutputAssociation({ template, lock, receipt }, context);
  if (output.videoAdjustment?.kind !== 'exposure_deflicker') return false;
  assertRetainedVideoAdjustment(receipt, output, 'Adjusted Gallery video differs from the original render.');
  return true;
}
function locked(template, lock, receipt, context) {
  const baseline = template.lastSuccessfulRealRun;
  return (
    baseline?.proofFormat === RETAINED_GALLERY_PROVENANCE_FORMAT &&
    baseline.verificationStatus === 'reviewed' &&
    /^tpl_[a-f0-9]{8}$/u.test(baseline.catalogTemplateLockHash ?? '') &&
    /^ps_[a-f0-9]{8}$/u.test(baseline.promptSettingsHash ?? '') &&
    baseline.evidenceMatch === 'current_reviewed_retained_recipe' &&
    baseline.templateId === template.id &&
    template.canonicalWorkflowId === receipt.workflowId &&
    lock.workflowId === receipt.workflowId &&
    lock.originalReceiptSha256 === receipt.evidenceSha256 &&
    lock.sourceTaskTemplateId === receipt.sourceTemplateId &&
    lock.retainedGraphHash === receipt.graphHash &&
    lock.reviewedCatalogLock?.templateLockHash === baseline.catalogTemplateLockHash &&
    lock.reviewedCatalogLock?.promptSettingsHash === baseline.promptSettingsHash &&
    template.graphHash === receipt.canonicalWorkflowHash &&
    template.modelType === receipt.modelType &&
    template.exactModelRevision === baseline.modelRevision &&
    receipt.modelSet.some((m) => baseline.modelRevision === m.repoId + '@' + m.revision) &&
    [
      'canonicalWorkflowHash',
      'graphHash',
      'capturedAt',
      'runtimeFingerprint',
      'backendSourceFingerprint',
      'backendContractFingerprint',
      'executionDurationSeconds',
      'peakMemoryBytes',
    ].every((key) => baseline[key] !== undefined && baseline[key] === receipt[key]) &&
    matchesGalleryMedia(template, lock, receipt, context)
  );
}

function candidateFiles(backendRoot, registered) {
  const { evidencePath: path, evidenceSha256: sha256, evidenceBytes: bytes } = registered;
  assert.equal(dirname(path).replaceAll('\\', '/'), 'data/qualification/release/canonical-workflow-evidence/' + sha256);
  const descriptor = readCanonicalEvidenceFile(backendRoot, { path, sha256, bytes }, 65536);
  const original = JSON.parse(descriptor.bytes);
  const directory = dirname(descriptor.file);
  const json = (ref, limit) => JSON.parse(readCanonicalEvidenceFile(directory, ref, limit).bytes);
  const capture = original.capture ? json(original.capture, 65536) : original;
  // Early Shap-E jobs kept the submitted API graph inside their creator package.
  const creatorGraph = registered.modelType === 'ShapEPipeline' && original.creatorPackage;
  if ((!original.graphRequest && !creatorGraph) || !capture.runDetail || !capture.graphCompleted) return null;
  const detail = json(capture.runDetail);
  const outputs = detail.outputs.filter((o) => o.taskId === registered.taskId && o.mediaHash === registered.outputHash);
  if (outputs.length !== 1) return null;
  const sources =
    (hasReviewedDirectAV(registered.modelType) || integratedControlRun(registered)) &&
    capture.backendSourceBefore &&
    capture.backendSourceAfter
      ? [capture.backendSourceBefore, capture.backendSourceAfter].map((ref) => json(ref, 1024 * 1024).identity)
      : null;
  return {
    descriptor,
    observation: readRetainedLoaderObservation({
      graph: original.graphRequest ? json(original.graphRequest) : json(creatorGraph).apiGraph,
      task: detail.task,
      completed: json(capture.graphCompleted),
      output: outputs[0],
      receipt: registered,
      sources,
    }),
  };
}

export async function readRetainedLoaderResourceCoverage({ templates, registry, backendRoot, clientRoot }) {
  assert.equal(registry.schemaVersion, 1);
  assert.equal(registry.format, 'modiff.canonical-workflow-run-receipt-registry.v1');
  const locks = JSON.parse(
    readFileSync(join(clientRoot, 'config/retained-gallery-batch-recipe-locks.v1.json'), 'utf8'),
  );
  const jobs = [];
  for (const template of templates) {
    const lock = locks[template.id];
    if (!lock) continue;
    const matches = registry.receipts.filter(
      (r) => lock.originalReceiptSha256 === r.evidenceSha256 && r.workflowId === lock.workflowId,
    );
    assert.ok(matches.length <= 1, 'Ambiguous original resource observation.');
    const [registered] = matches;
    if (
      !registered ||
      !VARIANT_PROOFS.includes(registered.proofKind) ||
      (registered.modelSet?.length !== 1 && !multiModelRun(registered)) ||
      !locked(template, lock, registered, { clientRoot, backendRoot })
    )
      continue;
    const files = candidateFiles(backendRoot, registered);
    if (!files?.observation) continue;
    if (multiModelRun(registered) && files.observation.baseModelRevision !== template.exactModelRevision) continue;
    const { recipe } = files.observation;
    if (
      !template.resourceRecipes?.declaredRecipes?.some(
        (r) =>
          r.dtype === recipe.dtype &&
          r.offloadMode === recipe.offloadMode &&
          r.quantizationMode === recipe.quantizationMode,
      )
    )
      continue;
    jobs.push({ template, lock, registered, ...files });
  }
  if (!jobs.length) return [];
  return withCanonicalWorkflowGraphExporter(clientRoot, async () => {
    const results = [];
    for (const { template, lock, registered, descriptor, observation } of jobs) {
      const native = await readCanonicalWorkflowEvidence({
        clientRoot,
        backendRoot,
        workflowId: registered.workflowId,
        evidencePath: descriptor.file,
      });
      assert.ok(
        descriptor.bytes.equals(native.descriptorBytes),
        'Canonical evidence descriptor changed during replay.',
      );
      const job = { template, lock, registered, native };
      verifyRetainedFamilyTask(job, template.exactModelRevision);
      const { measurement, recipe } = observation;
      results.push(
        measuredFamilyObservation(
          job,
          { ...recipe, device: measurement.device },
          measurement,
          requiresColdPlacement(recipe.modelType)
            ? 'retained_source_bound_loader_workload'
            : 'retained_loader_workload',
          native.receipt.resourceCandidateId ?? null,
        ),
      );
    }
    return results;
  });
}
