import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { canonicalGraphIdentity } from './live-proof-provenance.mjs';
import { readCanonicalEvidenceFile } from './release-contract-core.mjs';
import { readLockedFamilyObservations, verifyRetainedFamilyTask } from './retained-image-resource-coverage.mjs';

// A byte-identical rerun can reuse the reviewed output's decoder checks. The
// resources still come from the new task's live module and allocator.
export function upscalerPlacementRecipe(observation, measurement, expectedBatches) {
  assert.equal(observation?.schemaVersion, 1);
  assert.equal(observation.source, 'upscaler-inference');
  assert.equal(observation.modelClass, 'RRDBNet');
  assert.ok(Number.isSafeInteger(observation.parameterCount) && observation.parameterCount > 0);
  assert.equal(observation.batches, expectedBatches);
  assert.ok(Number.isSafeInteger(expectedBatches) && expectedBatches > 0);
  assert.deepEqual(observation.floatingDtypes, ['float32']);
  assert.equal(observation.nonFloatingParameters, 0);
  assert.equal(observation.quantizedTensors, 0);
  assert.equal(observation.hookedModules, 0);
  assert.equal(observation.autocastEnabled, false);
  assert.equal(measurement.peakMeasurementVersion, 2);
  assert.ok(['cuda', 'rocm'].includes(measurement.backend));
  assert.match(measurement.device, /^cuda:\d+$/u);
  assert.deepEqual(observation.devices, [measurement.device]);
  assert.ok(Number.isSafeInteger(measurement.peakAllocatedBytes) && measurement.peakAllocatedBytes > 0);
  assert.ok(Number.isFinite(measurement.elapsedSeconds) && measurement.elapsedSeconds > 0);
  return { dtype: 'float32', offloadMode: 'none', quantizationMode: 'none' };
}

function validateRepetition(job, captured) {
  const { template, native } = job;
  const { receipt, evidence } = native;
  const { descriptor, ref, root } = captured;
  const parse = (name) => JSON.parse(readCanonicalEvidenceFile(root, descriptor[name]).bytes);
  const request = parse('request');
  const acknowledgment = parse('ack');
  const completed = parse('completion');
  const { task, outputs, workflow_snapshot: snapshot } = parse('run');
  const [{ repoId, revision }] = receipt.modelSet;
  verifyRetainedFamilyTask(job, repoId + '@' + revision);
  assert.equal(descriptor.originalReceiptSha256, job.lock.originalReceiptSha256);
  assert.equal(template.lastSuccessfulRealRun.mediaHash, receipt.decodedOutput.hash);
  assert.equal(canonicalGraphIdentity(request).hash, receipt.graphHash);
  assert.deepEqual(snapshot, request.runtimeHints.workflowSnapshot);
  assert.deepEqual(task.workflow_snapshot, snapshot);
  assert.deepEqual(completed.runtimeHints.workflowSnapshot, snapshot);
  assert.equal(acknowledgment.error, false);
  assert.equal(task.status, 'completed');
  assert.equal(task.attempt_index, 0);
  assert.equal(completed.type, 'graph_completed');
  assert.deepEqual(completed.resourceRetryHistory, []);
  assert.equal(completed.task_id, acknowledgment.task_id);
  assert.equal(completed.task_id, task.task_id);
  assert.notEqual(task.task_id, receipt.taskId);
  assert.equal(task.sid, request.sid);
  assert.equal(task.client_run_id, request.runtimeHints.clientRunId);
  assert.equal(task.workflow_tab_id, request.runtimeHints.workflowTabId);
  assert.equal(task.run_input_hash, request.runtimeHints.runInputHash);
  for (const key of ['sid', 'client_run_id', 'workflow_tab_id', 'run_input_hash'])
    assert.equal(completed[key], task[key]);
  const { byteSize, ...controlled } = receipt.modelArtifact;
  assert.ok(byteSize > 0);
  assert.deepEqual(completed.runtimeHints.controlledArtifacts, [controlled]);
  assert.deepEqual(task.runtimeFingerprint, completed.runtimeFingerprint);
  assert.deepEqual(task.runtimeMeasurement, completed.runtimeMeasurement);
  for (const when of ['before', 'after']) {
    const health = parse(when);
    assert.equal(health.ready, true);
    assert.equal(health.backend_source.fingerprint, task.runtimeFingerprint.backendSource.fingerprint);
  }
  const data = readCanonicalEvidenceFile(root, descriptor.output);
  const original = evidence.output ?? evidence.outputs[0].file;
  assert.ok(
    readCanonicalEvidenceFile(native.evidenceRoot, original).bytes.equals(data.bytes),
    'Reviewed output bytes differ.',
  );
  const matching = outputs.filter((o) => o.mediaHash === 'sha256:bytes:' + original.sha256);
  assert.equal(matching.length, 1);
  const [output] = matching;
  assert.equal(output.taskId, task.task_id);
  assert.equal(output.clientRunId, task.client_run_id);
  assert.equal(output.attemptIndex, 0);
  assert.equal(output.runInputHash, task.run_input_hash);
  assert.equal(output.mediaItems.length, 1);
  assert.equal(output.mediaItems[0].byteSize, data.bytes.length);
  const ancestry = output.resolvedExecutionInputs;
  assert.equal(ancestry.source, 'backend-execution');
  assert.equal(ancestry.taskId, task.task_id);
  assert.equal(ancestry.nodeId, output.nodeId);
  assert.equal(ancestry.attemptIndex, 0);
  assert.equal(ancestry.truncated, false);
  assert.deepEqual(ancestry.uncapturedNodeIds, []);
  const binding = receipt.inputBinding;
  const producer = ancestry.nodes.find((node) => node.nodeId === binding.nodeId);
  const source = producer.mediaEvidence.files[binding.field];
  assert.equal(producer.mediaEvidence.status, 'complete');
  assert.equal(source.length, 1);
  assert.equal(source[0].sha256, binding.sha256);
  const owners = ancestry.nodes.filter(
    (node) => node.module === controlled.module && node.action === controlled.action,
  );
  assert.equal(owners.length, 1);
  const measurement = task.runtimeMeasurement;
  const plan = upscalerPlacementRecipe(
    owners[0].inferencePlacement,
    measurement,
    receipt.decodedOutput.frameCount ?? 1,
  );
  assert.ok(
    template.resourceRecipes.declaredRecipes.some((recipe) =>
      Object.keys(plan).every((key) => recipe[key] === plan[key]),
    ),
  );
  return {
    recipe: { modelType: template.modelType, ...plan },
    evidence: {
      source: 'observed_upscaler_workload',
      candidateId: 'observed-upscaler:' + task.task_id,
      artifact: repoId,
      artifactRevision: template.exactModelRevision,
      capturedAt: new Date(task.completed_at * 1000).toISOString(),
      hardwareFingerprint: task.runtimeFingerprint.fingerprint,
      executionDurationSeconds: measurement.elapsedSeconds,
      peakMemoryBytes: measurement.peakAllocatedBytes,
      peakReservedBytes: measurement.peakReservedBytes,
      processRssBytes: measurement.processRssBytes,
      backend: measurement.backend,
      device: measurement.device,
      taskId: task.task_id,
      templateId: template.id,
      proofPath: 'data/qualification/release/' + ref.path,
      proofSha256: 'sha256:' + ref.sha256,
      bindingStatus: 'legacy_unbound',
      routeBindingHash: null,
      modelSetHash: null,
    },
  };
}

export async function readUpscalerResourceObservations(context) {
  const release = join(context.backendRoot, 'data', 'qualification', 'release');
  const index = join(release, 'upscaler-resource-observations.v1.json');
  if (!existsSync(index)) return [];
  const registry = JSON.parse(readFileSync(index, 'utf8'));
  assert.equal(registry.schemaVersion, 1);
  const captures = new Map();
  for (const ref of registry.observations) {
    const file = readCanonicalEvidenceFile(release, ref, 16384);
    const descriptor = JSON.parse(file.bytes);
    assert.equal(descriptor.schemaVersion, 1);
    assert.equal(descriptor.format, 'modiff.upscaler-resource-observation.v1');
    assert.ok(!captures.has(descriptor.templateId), 'Duplicate resource observation.');
    captures.set(descriptor.templateId, { descriptor, ref, root: dirname(file.file) });
  }
  const results = [];
  for (const [locks, workflow] of [
    ['retained-gallery-legacy-recipe-locks.v1.json', 'SpandrelImageUpscale:image_upscale'],
    ['retained-gallery-batch-recipe-locks.v1.json', 'SpandrelVideoUpscale:video_upscale'],
  ]) {
    const selected = { ...context, templates: context.templates.filter((t) => captures.has(t.id)) };
    results.push(
      ...(await readLockedFamilyObservations(
        selected,
        locks,
        (id) => id === workflow,
        (job) => validateRepetition(job, captures.get(job.template.id)),
      )),
    );
  }
  assert.equal(results.length, captures.size, 'Missing reviewed original for an upscaler repetition.');
  return results;
}
