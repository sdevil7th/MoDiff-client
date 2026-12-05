import assert from 'node:assert/strict';
import { matchesReviewedMembers } from './retained-av-placement-witness.mjs';
import { canonicalJsonHash } from './canonical-json.mjs';
import { backendContractIdentity, canonicalGraphIdentity } from './live-proof-provenance.mjs';
import { readRetainedOutputAssociation } from './retained-resource-output-association.mjs';
import { readCanonicalEvidenceFile } from './release-contract-core.mjs';
import {
  measuredFamilyObservation,
  readLockedFamilyObservations,
  verifyRetainedFamilyTask,
} from './retained-image-resource-coverage.mjs';
import { readRetainedLoaderObservation } from './retained-loader-resource-coverage.mjs';

const wanRoute = 'WanImage2VideoModularPipeline:image_to_video';
const layerRoute = 'QwenImageLayeredPipeline:layer_decomposition';
const textRoute = 'HuggingFaceTextGenerationModel:text_generation';
const depthRoute = 'MarigoldDepthPipeline:depth_estimation';

// The replayed text model receipt seals the loader's resolved dtype and
// quantizer. At this source revision the ordinary causal-LM path passes that
// dtype to from_pretrained and successfully moves the whole model with .to()
// before issuing the receipt. Newer loaders can stream weights from disk.
const textSource = 'sha256:backend-source-v1:8dd9a4d61d2c9c484e4167e38e7360d6b64a37d278e49771630e428189f5448b';

const multimodalProfiles = new Map([
  // Both workers used the Transformers loader from 31f2cf68. Its multimodal
  // paths load the selected dtype, then move the whole model to the GPU.
  [
    'HuggingFaceImageTextToTextModel:image_to_text',
    {
      format: 'modiff.private.smolvlm-caption-variant.v1',
      source: 'sha256:backend-source-v1:12feeb1b7586129e38f183c3c391555c88004534d762ea8676efe9dc334540d9',
      proof: 'real_backend_input_bound_model_variant',
      loader: 'AutoModelForImageTextToText',
      model: 'Idefics3ForConditionalGeneration',
      dtype: 'float32',
    },
  ],
  [
    'HuggingFaceAnyToAnyModel:text_generation',
    {
      format: 'modiff.private.janus-text-prompt-variant.v1',
      source: 'sha256:backend-source-v1:b82eb33180a6e16431bc47381c6012c002e18b3a41b45635bef663c50f735ec3',
      proof: 'real_backend_prompt_bound_model_variant',
      loader: 'AutoModelForMultimodalLM',
      model: 'JanusForConditionalGeneration',
      dtype: 'bfloat16',
    },
  ],
]);
const causalProfile = {
  format: 'modiff.private.smollm2-prompt-variant.v1',
  source: textSource,
  proof: 'real_backend_prompt_bound_model_variant',
  loader: 'AutoModelForCausalLM',
  model: 'LlamaForCausalLM',
  dtype: 'float32',
};

export function observedTextResourcePlan(receipt, task, completed, model) {
  const profile = receipt.workflowId === textRoute ? causalProfile : multimodalProfiles.get(receipt.workflowId);
  assert.ok(profile, 'Unreviewed text-producing workflow.');
  assert.equal(receipt.proofKind, profile.proof);
  assert.equal(receipt.backendSourceFingerprint, profile.source);
  assert.equal(task.runtimeFingerprint.backendSource.fingerprint, profile.source);
  assert.equal(task.runtimeFingerprint.packages.torch, '2.11.0+cu128');
  assert.equal(task.runtimeFingerprint.packages.transformers, '5.18.0');
  assert.equal(task.task_id, receipt.taskId);
  assert.equal(task.status, 'completed');
  assert.equal(completed.task_id, task.task_id);
  assert.equal(completed.type, 'graph_completed');
  assert.deepEqual(completed.resourceRetryHistory, []);
  assert.ok(task.phase_timings.loading > 0 && task.phase_timings.denoising > 0);
  assert.equal(model.receiptDigest, receipt.decodedOutput.modelReceiptDigest);
  const { receiptDigest, ...sealed } = model;
  assert.equal(receiptDigest, 'sha256:' + canonicalJsonHash(sealed));
  assert.deepEqual(receipt.modelSet, [{ repoId: model.source.repository, revision: model.source.revision }]);
  assert.equal(model.loader.modelAutoClass, profile.loader);
  assert.equal(model.runtime.modelClass, profile.model);
  assert.equal(model.runtime.transformersVersion, task.runtimeFingerprint.packages.transformers);
  if (profile.model === 'JanusForConditionalGeneration') {
    // The archived Janus adapter has no quantizer path. Its pinned Hub config
    // (SHA-256 931a5d566cbaed44fe0114412755c7b1efe76bf8e30c7d04ee3e337b121805aa)
    // contains no embedded quantizer either. Do not infer this for another revision.
    assert.equal(model.source.repository, 'deepseek-community/Janus-Pro-1B');
    assert.equal(model.source.revision, '1655280bb75959cc1cb85529a2a8b26e7016072e');
    assert.equal(model.runtime.pipelineClass, 'AnyToAnyPipeline');
    assert.equal(model.runtime.quantization, undefined);
  } else assert.deepEqual(model.runtime.quantization, { mode: 'none' });
  assert.equal(model.runtime.dtype, profile.dtype);
  assert.deepEqual(task.runtimeMeasurement, completed.runtimeMeasurement);
  assert.equal(task.runtimeMeasurement.peakMeasurementVersion, 2);
  assert.equal(task.runtimeMeasurement.backend, 'cuda');
  assert.equal(task.runtimeMeasurement.device, 'cuda:0');
  assert.equal(model.runtime.device, task.runtimeMeasurement.device);
  return { dtype: model.runtime.dtype, offloadMode: 'none', quantizationMode: 'none', device: model.runtime.device };
}

function verifyLayerReview(job, context) {
  const {
    template,
    lock,
    native: { receipt },
  } = job;
  const association = readRetainedOutputAssociation({ template, lock, receipt }, context);
  const layers = association.output.orderedLayerItems;
  assert.deepEqual(receipt.decodedOutput, { kind: 'image_collection', items: layers });
  assert.ok(layers.length > 0);
  layers.forEach((layer, index) =>
    assert.equal(association.approvedFiles['approvedLayer' + (index + 1) + 'Path']?.sha256, layer.encodedSha256),
  );
}

// On 67299144, ModelsLoader configures the ComponentsManager before loading
// the shards. Its CPU-offload branch either establishes/retains the requested
// accelerator policy or raises. The canonical Wan validator separately
// authenticates both input frames, every stage, the model and the delivery.
export function observedWanModularPlan({ graph, task, completed, output, receipt, sources }) {
  const fingerprint = 'sha256:backend-source-v1:b29a5b0d317aaa781ae2a5205b46b518eea5a3d68a214eb0968dba4ac0660af7';
  assert.equal(receipt.workflowId, wanRoute);
  assert.deepEqual(receipt.modelSet, [
    {
      repoId: 'Wan-AI/Wan2.1-FLF2V-14B-720P-diffusers',
      revision: '17c30769b1e0b5dcaa1799b117bf20a9c31f59d7',
    },
  ]);
  assert.equal(receipt.backendSourceFingerprint, fingerprint);
  assert.equal(task.runtimeFingerprint.backendSource.fingerprint, fingerprint);
  assert.equal(task.runtimeFingerprint.packages.diffusers, '0.43.0');
  assert.equal(sources.length, 2);
  const sharedSources = new Set([
    'modiff/NodeBase.py',
    'modiff/diffusers_offload.py',
    'modiff/server.py',
    'modiff/execution_input_provenance.py',
    'modiff/modular_weight_formats.py',
    'modules/Image/main.py',
    'modules/Video/main.py',
  ]);
  for (const source of sources) {
    assert.equal(source.fingerprint, fingerprint);
    const paths = source.files
      .map((f) => f.path)
      .filter((p) => p.startsWith('modules/ModularDiffusers/') || sharedSources.has(p))
      .sort();
    assert.equal(paths.length, 37);
    assert.ok(
      matchesReviewedMembers(source.files, paths, 'ec24591c9c3b23860982f17c2cfd22aa99c022e71fabc8b26be3002c35d6ccb7'),
    );
  }
  assert.equal(task.status, 'completed');
  assert.equal(task.task_id, receipt.taskId);
  assert.equal(completed.task_id, receipt.taskId);
  assert.equal(completed.type, 'graph_completed');
  assert.deepEqual(completed.resourceRetryHistory, []);
  assert.deepEqual(completed.runtimeMeasurement, task.runtimeMeasurement);
  assert.deepEqual(completed.runtimePreparation, task.runtimePreparation);
  assert.equal(task.runtimePreparation.resourceMode, 'expert');
  assert.equal(task.runtimePreparation.residentRecipeReusable, false);
  assert.equal(task.runtimePreparation.incomingModelFamily, receipt.modelType);
  assert.equal(task.runtimeMeasurement.peakMeasurementVersion, 2);
  assert.match(task.runtimeMeasurement.device, /^cuda:\d+$/u);
  assert.ok(task.runtimeMeasurement.peakAllocatedBytes > 0 && task.runtimeMeasurement.elapsedSeconds > 0);
  for (const phase of ['component_loading', 'shard_loading', 'encoding', 'denoising', 'decoding', 'export'])
    assert.ok(task.phase_timings[phase] > 0);
  const recording = output.resolvedExecutionInputs;
  assert.equal(recording.taskId, receipt.taskId);
  assert.equal(recording.source, 'backend-execution');
  assert.equal(recording.truncated, false);
  assert.equal(output.id, receipt.outputId);
  const owners = recording.nodes.filter((n) => n.action === 'ModelsLoader' && n.module === 'modules.ModularDiffusers');
  assert.equal(owners.length, 1);
  const [owner] = owners;
  const params = graph.nodes[owner.nodeId].params;
  assert.equal(params.repo_id.sourceId, undefined);
  assert.deepEqual(params.repo_id.value, { source: 'hub', value: receipt.modelSet[0].repoId });
  assert.deepEqual(owner.appliedAdapters.adapters, []);
  assert.equal(owner.appliedAdapters.status, 'complete');
  assert.equal(owner.appliedAdapters.observation, 'activated');
  for (const field of ['unet', 'vae', 'lora_list', 'quant_config']) {
    assert.equal(params[field]?.sourceId, undefined);
    assert.ok(params[field]?.value == null);
  }
  const expected = {
    model_type: receipt.modelType,
    revision: receipt.modelSet[0].revision,
    device: task.runtimeMeasurement.device,
    dtype: 'bfloat16',
    auto_offload: true,
    offload_mode: 'model_cpu',
  };
  for (const [key, value] of Object.entries(expected)) {
    assert.equal(params[key].value, value);
    assert.equal(params[key].sourceId, undefined);
    assert.deepEqual(owner.fields[key], { value, source: 'literal' });
  }
  assert.deepEqual(owner.fields.quant_config, { value: null, source: 'literal' });
  assert.deepEqual(owner.fields.repo_id, { value: receipt.modelSet[0].repoId, source: 'literal' });
  return {
    dtype: expected.dtype,
    offloadMode: expected.offload_mode,
    quantizationMode: 'none',
    device: expected.device,
  };
}
function retainedDirectFamilyEvidence(job, context) {
  const { template, lock, native } = job;
  const { receipt, evidence, evidenceRoot } = native;
  assert.equal(receipt.modelSet.length, 1);
  const [{ repoId, revision }] = receipt.modelSet;
  verifyRetainedFamilyTask(job, repoId + '@' + revision);
  assert.equal(lock.sourceTaskTemplateId, receipt.sourceTemplateId);
  const baseline = template.lastSuccessfulRealRun;
  assert.equal(baseline.verificationStatus, 'reviewed');
  assert.equal(template.modelType, receipt.modelType);
  assert.equal(baseline.mediaHash, baseline.outputHash);
  const json = (ref, limit) => JSON.parse(readCanonicalEvidenceFile(evidenceRoot, ref, limit).bytes);
  const graph = json(evidence.creatorPackage).apiGraph;
  const identity = canonicalGraphIdentity(graph);
  assert.equal(identity.hash, receipt.graphHash);
  assert.equal(
    backendContractIdentity(json(evidence.nodes), identity.canonicalGraph).fingerprint,
    baseline.backendContractFingerprint,
  );
  const { task, outputs } = json(evidence.runDetail);
  const completed = json(evidence.graphCompleted);
  assert.equal(outputs.length, 1);
  assert.equal(outputs[0].taskId, receipt.taskId);
  assert.equal(outputs[0].mediaHash, receipt.outputHash);
  let plan;
  if (receipt.workflowId === wanRoute) {
    assert.equal(evidence.format, 'modiff.private.wan-first-last-frame-variant.v1');
    assert.equal(baseline.mediaHash, receipt.decodedOutput.hash);
    const sources = [evidence.backendSourceBefore, evidence.backendSourceAfter].map((ref) => json(ref).identity);
    plan = observedWanModularPlan({ graph, task, completed, output: outputs[0], receipt, sources });
  } else if (receipt.workflowId === depthRoute || receipt.workflowId === layerRoute) {
    const layered = receipt.workflowId === layerRoute;
    assert.equal(
      evidence.format,
      layered ? 'modiff.private.native-layer-decomposition.v1' : 'modiff.private.input-bound-model-smoke.v1',
    );
    assert.equal(receipt.proofKind, 'real_backend_input_bound_model_variant');
    assert.equal(receipt.inputBinding.sha256, lock.inputSha256);
    if (layered) {
      assert.equal(receipt.promptBinding.sha256, lock.promptSha256);
      verifyLayerReview(job, context);
    } else assert.equal(baseline.mediaHash, receipt.decodedOutput.hash);
    const observed = readRetainedLoaderObservation({ graph, task, completed, output: outputs[0], receipt });
    assert.ok(observed, 'No measured placement in the original image loader.');
    plan = { ...observed.recipe, device: observed.measurement.device };
  } else {
    // Canonical replay verifies the native prompt, generated tokens, structured
    // result digest, process source and exact registered transport bytes first.
    assert.equal(evidence.format, (multimodalProfiles.get(receipt.workflowId) ?? causalProfile).format);
    assert.equal(receipt.inputBinding?.sha256, lock.inputSha256);
    assert.equal(receipt.promptBinding.sha256, lock.promptSha256);
    assert.equal(receipt.backendContractFingerprint, baseline.backendContractFingerprint);
    assert.equal(evidence.outputs.length, 1);
    assert.equal(receipt.outputHash, 'sha256:bytes:' + evidence.outputs[0].file.sha256);
    const transport = json(evidence.outputs[0].file, 2 * 1024 * 1024);
    assert.equal(transport.length, 1);
    const result = JSON.parse(transport[0]);
    assert.equal(baseline.mediaHash, 'sha256:canonical-json:' + canonicalJsonHash(result));
    plan = observedTextResourcePlan(receipt, task, completed, result.modelReceipt);
  }
  return measuredFamilyObservation(job, plan, task.runtimeMeasurement, 'retained_direct_workload', null);
}

export async function readRetainedDirectResourceCoverage(context) {
  const legacy = await readLockedFamilyObservations(
    context,
    'retained-gallery-legacy-recipe-locks.v1.json',
    (id) => id === textRoute || id === depthRoute,
    retainedDirectFamilyEvidence,
  );
  const batch = await readLockedFamilyObservations(
    context,
    'retained-gallery-batch-recipe-locks.v1.json',
    (id) => id === layerRoute || id === wanRoute || multimodalProfiles.has(id),
    (job) => retainedDirectFamilyEvidence(job, context),
  );
  return [...legacy, ...batch];
}
