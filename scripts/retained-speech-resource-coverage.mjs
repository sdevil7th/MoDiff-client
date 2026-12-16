import assert from 'node:assert/strict';
import { canonicalJsonHash } from './canonical-json.mjs';
import { speechRoute } from './private-speech-evidence.mjs';
import { readCanonicalEvidenceFile } from './release-contract-core.mjs';
import {
  measuredFamilyObservation,
  readLockedFamilyObservations,
  verifyRetainedFamilyTask,
} from './retained-image-resource-coverage.mjs';

const speechRuntimes = new Map([
  [
    'HuggingFaceSpeechRecognitionModel:speech_to_text',
    { transformers: '5.23.0', torch: '2.9.1+rocm7.2.0.git7e1940d4', backend: 'rocm' },
  ],
  [
    'HuggingFaceCTCSpeechRecognitionModel:speech_to_text',
    { transformers: '5.18.0', torch: '2.11.0+cu128', backend: 'cuda' },
  ],
]);

// These archived loader implementations pass the resolved dtype directly to
// the pinned ordinary ASR model, then move the whole model to the same device
// as the recognizer. Neither path selects layer offload or a quantizer.
const reviewedSources = {
  'modules/HuggingFaceSpeech/main.py': '9f8adda57d405b29c0340f492950fbc57b1bbdbd7979c3cb116ad110ff5c6345',
  'utils/torch_utils.py': '7732c626f38cf6ddb6bf1ceecf71eba2df5b33f7e2eb6c8f248a49d2153501be',
};

export function fixedSpeechResourcePlan({ receipt, identity, run }) {
  const reviewed = speechRuntimes.get(receipt.workflowId);
  assert.ok(reviewed, 'No reviewed resident speech loader for this workflow.');
  const route = speechRoute(receipt.workflowId);
  const { task } = run;
  assert.equal(task.status, 'completed');
  assert.equal(task.task_id, receipt.taskId);
  assert.equal(task.runtimeFingerprint.backendSource.fingerprint, identity.fingerprint);
  assert.equal(receipt.backendSourceFingerprint, identity.fingerprint);
  for (const [path, sha256] of Object.entries(reviewedSources))
    assert.deepEqual(
      identity.files.filter((f) => f.path === path),
      [{ path, sha256 }],
      'Speech loader source differs.',
    );
  for (const key of ['transformers', 'torch'])
    assert.equal(task.runtimeFingerprint.packages[key], reviewed[key], 'Speech runtime differs.');
  assert.equal(task.runtimeMeasurement.backend, reviewed.backend);
  assert.equal(task.resourceCandidateId, null);
  assert.equal(receipt.resourceCandidateId, null);
  assert.deepEqual(receipt.modelSet, [{ repoId: route.repo, revision: route.revision }]);
  assert.equal(run.outputs.length, 1);
  const loaded = run.outputs[0].resolvedExecutionInputs;
  const owners = loaded.nodes.filter(
    (node) => node.module === 'modules.HuggingFaceSpeech' && node.action === route.loader,
  );
  assert.equal(owners.length, 1);
  const { device, dtype } = owners[0].fields;
  assert.deepEqual(device, { value: 'cuda:0', source: 'literal' });
  assert.deepEqual(dtype, { value: 'float32', source: 'literal' });
  assert.equal(task.runtimeMeasurement.device, device.value);
  assert.deepEqual(loaded.summary, {
    dtype: dtype.value,
    device: device.value,
    repo: route.repo,
    modelType: route.pipeline,
    revision: route.revision,
  });
  return { dtype: dtype.value, device: device.value, offloadMode: 'none', quantizationMode: 'none' };
}

function retainedSpeechFamilyEvidence(job) {
  const { template, lock, native } = job;
  const { receipt, provenance, evidenceRoot } = native;
  const read = (ref, maximum) => JSON.parse(readCanonicalEvidenceFile(evidenceRoot, ref, maximum).bytes);
  const route = speechRoute(receipt.workflowId);
  verifyRetainedFamilyTask(job, route.repo + '@' + route.revision);
  assert.equal(receipt.proofKind, 'real_backend_input_bound_model_variant');
  assert.equal(provenance.format, 'modiff.input-bound-model-variant-proof.v1');
  assert.equal(receipt.inputBinding.sha256, lock.inputSha256);
  const files = provenance.evidenceFiles;
  const capture = read(files.capture, 65536);
  const run = read(capture.runDetail);
  const source = read(capture.backendSourceBefore);
  // The canonical speech validator has already checked input PCM, actual
  // transcript, model observation and before/after process-source identities.
  const plan = fixedSpeechResourcePlan({ receipt, identity: source.identity, run });
  assert.equal(receipt.outputHash, 'sha256:bytes:' + files.output.sha256);
  const text = read(files.output, 1024 * 1024);
  assert.ok(Array.isArray(text) && text.length === 1 && typeof text[0] === 'string');
  const outputHash = 'sha256:canonical-json:' + canonicalJsonHash(JSON.parse(text[0]));
  assert.equal(template.lastSuccessfulRealRun.mediaHash, outputHash);
  return measuredFamilyObservation(job, plan, run.task.runtimeMeasurement, 'retained_source_bound_speech', null);
}

export function readRetainedSpeechFamilyEvidence(context) {
  return readLockedFamilyObservations(
    context,
    'retained-gallery-legacy-recipe-locks.v1.json',
    (id) => speechRuntimes.has(id),
    retainedSpeechFamilyEvidence,
  );
}
