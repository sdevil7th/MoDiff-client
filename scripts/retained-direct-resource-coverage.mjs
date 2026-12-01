import assert from 'node:assert/strict';
import { canonicalJsonHash } from './canonical-json.mjs';
import { backendContractIdentity, canonicalGraphIdentity } from './live-proof-provenance.mjs';
import { readCanonicalEvidenceFile } from './release-contract-core.mjs';
import {
  measuredFamilyObservation,
  readLockedFamilyObservations,
  verifyRetainedFamilyTask,
} from './retained-image-resource-coverage.mjs';
import { readRetainedLoaderObservation } from './retained-loader-resource-coverage.mjs';

const textRoute = 'HuggingFaceTextGenerationModel:text_generation';
const depthRoute = 'MarigoldDepthPipeline:depth_estimation';

// The replayed text model receipt seals the loader's resolved dtype and
// quantizer. At this source revision the ordinary causal-LM path passes that
// dtype to from_pretrained and successfully moves the whole model with .to()
// before issuing the receipt. Newer loaders can stream weights from disk.
const textSource = 'sha256:backend-source-v1:8dd9a4d61d2c9c484e4167e38e7360d6b64a37d278e49771630e428189f5448b';

export function observedTextResourcePlan(receipt, task, completed, model) {
  assert.equal(receipt.workflowId, textRoute);
  assert.equal(receipt.proofKind, 'real_backend_prompt_bound_model_variant');
  assert.equal(receipt.backendSourceFingerprint, textSource);
  assert.equal(task.runtimeFingerprint.backendSource.fingerprint, textSource);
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
  assert.equal(model.loader.modelAutoClass, 'AutoModelForCausalLM');
  assert.equal(model.runtime.modelClass, 'LlamaForCausalLM');
  assert.equal(model.runtime.transformersVersion, task.runtimeFingerprint.packages.transformers);
  assert.deepEqual(model.runtime.quantization, { mode: 'none' });
  assert.equal(model.runtime.dtype, 'float32');
  assert.deepEqual(task.runtimeMeasurement, completed.runtimeMeasurement);
  assert.equal(task.runtimeMeasurement.peakMeasurementVersion, 2);
  assert.equal(task.runtimeMeasurement.backend, 'cuda');
  assert.equal(task.runtimeMeasurement.device, 'cuda:0');
  assert.equal(model.runtime.device, task.runtimeMeasurement.device);
  return { dtype: model.runtime.dtype, offloadMode: 'none', quantizationMode: 'none', device: model.runtime.device };
}

function retainedDirectFamilyEvidence(job) {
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
  if (receipt.workflowId === depthRoute) {
    assert.equal(evidence.format, 'modiff.private.input-bound-model-smoke.v1');
    assert.equal(receipt.proofKind, 'real_backend_input_bound_model_variant');
    assert.equal(receipt.inputBinding.sha256, lock.inputSha256);
    assert.equal(baseline.mediaHash, receipt.decodedOutput.hash);
    const observed = readRetainedLoaderObservation({ graph, task, completed, output: outputs[0], receipt });
    assert.ok(observed, 'No measured depth pipeline placement in the original loader.');
    plan = { ...observed.recipe, device: observed.measurement.device };
  } else {
    // Canonical replay verifies the native prompt, generated tokens, structured
    // result digest, process source and exact registered transport bytes first.
    assert.equal(evidence.format, 'modiff.private.smollm2-prompt-variant.v1');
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

export function readRetainedDirectResourceCoverage(context) {
  return readLockedFamilyObservations(
    context,
    'retained-gallery-legacy-recipe-locks.v1.json',
    (id) => id === textRoute || id === depthRoute,
    retainedDirectFamilyEvidence,
  );
}
