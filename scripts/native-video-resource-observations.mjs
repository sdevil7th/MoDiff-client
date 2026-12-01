import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  canonicalGraphIdentity,
  modelSetIdentity,
  selectInstalledModelIdentity,
  sha256Value,
} from './live-proof-provenance.mjs';
import { readCanonicalEvidenceFile } from './release-contract-core.mjs';
import {
  assertRetainedOffloadSettings,
  assertRetainedResourceGraph,
  readResourceWorkloadBaseline,
} from './retained-resource-baseline.mjs';
import { checkedResourceInstall, sameRetainedInstalledSnapshot } from './retained-resource-snapshots.mjs';
import { decodedMediaHash, technicalResourceVideoErrors } from './template-gallery-harness.mjs';

// These loaders at 70365952 honor the explicit precision and either move the
// pipeline to the GPU or retain an already-complete GPU device map. LTX-2
// includes that placement in loading; the other adapters time it separately.
const videoLoaders = new Set([
  'Wan22Pipeline',
  'LTX2Pipeline',
  'LTX2ConditionPipeline',
  'SanaVideoPipeline',
  'MochiPipeline',
  'AllegroPipeline',
]);
const sourceFingerprint = 'sha256:backend-source-v1:74aa36a844b4bbf43b50abb3bc56b6aff566cf8478c0b39b05050b52f94729fe';

export function checkVideoResourceExecution(
  { graph, acknowledgment, task, output, events },
  baseline,
  modelType,
  inputs = [],
) {
  assert.ok(videoLoaders.has(modelType));
  const plan = { dtype: 'bfloat16', offloadMode: 'none', quantizationMode: 'none' };
  const canonical = canonicalGraphIdentity(graph).canonicalGraph;
  assertRetainedResourceGraph(baseline, canonical, inputs);
  assertRetainedOffloadSettings(canonical, plan);
  const completion = events.filter((e) => e.type === 'graph_completed');
  assert.equal(completion.length, 1);
  const [terminal] = completion;
  assert.equal(acknowledgment.error, false);
  assert.equal(acknowledgment.task_id, task.task_id);
  assert.equal(acknowledgment.sid, graph.sid);
  assert.deepEqual(task.workflow_snapshot, graph.runtimeHints.workflowSnapshot);
  assert.deepEqual(terminal.runtimeHints.workflowSnapshot, task.workflow_snapshot);
  assert.equal(task.status, 'completed');
  assert.equal(task.attempt_index, 0);
  assert.equal(task.resourceCandidateId, null);
  assert.equal(task.sid, graph.sid);
  assert.equal(task.client_run_id, graph.runtimeHints.clientRunId);
  assert.equal(task.workflow_tab_id, graph.runtimeHints.workflowTabId);
  assert.notEqual(task.task_id, baseline.sourceTaskId);
  assert.ok(events.every((e) => e.task_id === task.task_id));
  assert.deepEqual(terminal.resourceRetryHistory, []);
  assert.deepEqual(terminal.runtimeMeasurement, task.runtimeMeasurement);
  assert.deepEqual(terminal.runtimePreparation, task.runtimePreparation);
  assert.deepEqual(terminal.runtimeFingerprint, task.runtimeFingerprint);
  for (const key of ['sid', 'client_run_id', 'workflow_tab_id', 'run_input_hash'])
    assert.equal(terminal[key], task[key]);
  assert.equal(task.runtimePreparation.resourceMode, 'expert');
  assert.equal(task.runtimePreparation.residentRecipeReusable, false);
  assert.equal(task.runtimePreparation.incomingModelFamily, modelType);
  assert.equal(task.runtimeFingerprint.backendSource.fingerprint, sourceFingerprint);
  const measured = task.runtimeMeasurement;
  assert.equal(measured.peakMeasurementVersion, 2);
  assert.equal(measured.backend, 'rocm');
  assert.match(measured.device, /^cuda:\d+$/u);
  assert.ok(Number.isSafeInteger(measured.peakAllocatedBytes) && measured.peakAllocatedBytes > 0);
  assert.ok(Number.isFinite(measured.elapsedSeconds) && measured.elapsedSeconds > 0);
  assert.ok(task.phase_timings.loading > 0 && task.phase_timings.denoising > 0);
  if (!['LTX2Pipeline', 'LTX2ConditionPipeline'].includes(modelType))
    assert.ok(task.phase_timings.component_placement > 0);
  assert.equal(output.taskId, task.task_id);
  assert.equal(output.clientRunId, task.client_run_id);
  assert.equal(output.workflowTabId, task.workflow_tab_id);
  assert.equal(output.runInputHash, task.run_input_hash);
  assert.equal(output.sid, task.sid);
  assert.equal(output.attemptIndex, 0);
  assert.equal(output.nodeId, task.current_node);
  assert.equal(output.backendProvenance.backendExecutionId, task.task_id);
  assert.equal(output.modelType, modelType);
  assert.equal(output.displayType, 'video');
  assert.equal(output.mediaItems.length, 1);
  const observed = output.resolvedExecutionInputs;
  assert.equal(observed.taskId, task.task_id);
  assert.equal(observed.source, 'backend-execution');
  assert.equal(observed.nodeId, output.nodeId);
  assert.equal(observed.attemptIndex, 0);
  assert.equal(observed.truncated, false);
  assert.deepEqual(observed.uncapturedNodeIds, []);
  assert.deepEqual(observed.nodes.map((n) => n.nodeId).sort(), Object.keys(graph.nodes).sort());
  for (const owner of observed.nodes) {
    const node = graph.nodes[owner.nodeId];
    assert.equal(owner.action, node.action);
    assert.equal(owner.module, node.module);
    // Even a matching graph cannot establish that a cached pipe or output
    // was measured. Require the actual loader, generator and output owner.
    if (!['modules.DiffusersVideo', 'modules.Video', 'modules.Image'].includes(owner.module)) continue;
    const succeeded = events.filter((e) => e.type === 'executed' && e.node === owner.nodeId);
    assert.equal(succeeded.length, 1);
    assert.equal(succeeded[0].status, 'succeeded');
    assert.equal(succeeded[0].hasChanged, true);
    assert.ok(succeeded[0].executionTime.last > 0);
  }
  const single = (module, actions) => {
    const owners = observed.nodes.filter((n) => n.module === module && actions.includes(n.action));
    assert.equal(owners.length, 1);
    return owners[0];
  };
  const loader = single('modules.DiffusersVideo', ['LoadPipeline']);
  const sampler = single('modules.DiffusersVideo', ['Generate', 'GenerateVideoAudio']);
  const delivery = single('modules.Video', ['Export', 'ExportWithAudio']);
  assert.equal(delivery.nodeId, output.nodeId);
  if (inputs.length) {
    const image = single('modules.Image', ['Load']);
    const [input] = inputs;
    // Image.Load computes this value over the same bytes it decodes.
    assert.deepEqual(image.fields.source_hashes, {
      source: 'literal',
      value: [input.contentHash.slice('sha256:bytes:'.length)],
    });
    assert.equal(graph.nodes[sampler.nodeId].params.reference_images.sourceId, image.nodeId);
    assert.equal(graph.nodes[sampler.nodeId].params.reference_images.sourceKey, 'image');
  }
  const [model] = baseline.models.items;
  for (const [key, value] of Object.entries({
    model_id: model.repoId,
    revision: model.selectedRevision,
    pipeline_class: modelType,
    dtype: plan.dtype,
    device: measured.device,
    offload_mode: 'none',
    auto_offload: false,
  }))
    assert.deepEqual(loader.fields[key], { value, source: 'literal' });
  for (const key of ['seed', 'width', 'height', 'num_frames', 'num_inference_steps', 'guidance_scale', 'prompt']) {
    const input = graph.nodes[sampler.nodeId].params[key];
    assert.ok(input && input.sourceId === undefined);
    assert.deepEqual(sampler.fields[key], { value: input.value, source: 'literal' });
  }
  return plan;
}

// A remote worker provides process attestations in both health responses.
// Recompute the full source inventory once and match each independent
// attestation to it, including its timestamp and process-start claim.
export function checkVideoWorkerSource(inventory, task, before, after) {
  assert.equal(inventory.gitCommit, '70365952c721e75cc32be5864a66e052459092e3');
  assert.equal(inventory.files.length, 270);
  assert.equal(inventory.fingerprint, sourceFingerprint);
  assert.equal(
    sha256Value('backend-source-v1', { gitCommit: inventory.gitCommit, files: inventory.files }),
    sourceFingerprint,
  );
  const attestation = task.runtimeFingerprint.backendSource;
  assert.equal(attestation.schemaVersion, 1);
  assert.equal(attestation.claim, 'process_start_backend_source_identity');
  assert.equal(attestation.fileCount, inventory.files.length);
  assert.equal(attestation.gitCommit, inventory.gitCommit);
  assert.equal(attestation.fingerprint, sourceFingerprint);
  assert.ok(Number.isFinite(Date.parse(attestation.capturedAt)));
  for (const health of [before, after]) {
    assert.equal(health.ready, true);
    assert.deepEqual(health.backend_source, attestation);
  }
}

// These are independently captured Expert benchmark repetitions. The original
// recipe and review stay attached to the earlier asset. Each new task retains
// its own encoded video, hardware readings and original submit/response pair.
export async function readNativeVideoResourceObservations(context) {
  const release = join(context.backendRoot, 'data', 'qualification', 'release');
  const indexPath = join(release, 'native-video-resource-observations.v1.json');
  if (!existsSync(indexPath)) return [];
  const index = JSON.parse(readFileSync(indexPath));
  assert.equal(index.schemaVersion, 1);
  const used = new Set();
  const results = [];
  for (const ref of index.observations) {
    const descriptorFile = readCanonicalEvidenceFile(release, ref, 16384);
    const descriptor = JSON.parse(descriptorFile.bytes);
    assert.equal(descriptor.format, 'modiff.native-video-resource-observation.v1');
    assert.equal(descriptor.schemaVersion, 1);
    assert.ok(!used.has(descriptor.templateId));
    used.add(descriptor.templateId);
    const template = context.templates.find((t) => t.id === descriptor.templateId);
    assert.ok(template, 'Missing reviewed video template.');
    const baseline = await readResourceWorkloadBaseline({ ...context, template });
    const original = context.registry.receipts.filter(
      (r) => r.taskId === baseline.sourceTaskId && r.workflowId === template.canonicalWorkflowId,
    );
    assert.equal(original.length, 1);
    const dir = dirname(descriptorFile.file);
    const member = (key) => readCanonicalEvidenceFile(dir, descriptor[key]);
    const read = (key) => JSON.parse(member(key).bytes);
    const { task, outputs } = read('run');
    assert.equal(outputs.length, 1);
    const [output] = outputs;
    const inputs = [];
    if (baseline.inputs.count) {
      assert.equal(baseline.inputs.count, 1);
      const actual = member('image'),
        upload = read('upload');
      assert.equal(upload.error, false);
      assert.equal(upload.media.sha256, descriptor.image.sha256);
      assert.equal(upload.media.sizeBytes, actual.bytes.length);
      assert.equal(upload.media.kind, 'image');
      inputs.push({
        role: 'reference_image_1',
        path: upload.path,
        byteSize: actual.bytes.length,
        contentHash: 'sha256:bytes:' + descriptor.image.sha256,
      });
    }
    const plan = checkVideoResourceExecution(
      { graph: read('request'), acknowledgment: read('ack'), task, output, events: read('events') },
      baseline,
      template.modelType,
      inputs,
    );
    checkVideoWorkerSource(read('source'), task, read('before'), read('after'));
    const [model] = baseline.models.items;
    const raw = read('install');
    const current = modelSetIdentity([selectInstalledModelIdentity(raw, model.repoId)]);
    assert.ok(
      sameRetainedInstalledSnapshot(baseline, {
        models: current,
        resourceInstall: checkedResourceInstall(raw, model.repoId),
        resourceSnapshotInventory: read('inventory'),
      }),
      'Current installed files do not match the pinned original model.',
    );
    const media = member('video');
    assert.equal(output.mediaHash, 'sha256:bytes:' + descriptor.video.sha256);
    assert.equal(output.mediaItems[0].mediaHash, output.mediaHash);
    assert.equal(output.mediaItems[0].byteSize, media.bytes.length);
    const decoded = await decodedMediaHash(media.file, 'video');
    assert.ok(member('video').bytes.equals(media.bytes), 'The video changed while it was being decoded.');
    assert.deepEqual(
      technicalResourceVideoErrors(decoded, baseline.template.expectedOutput, original[0].decodedOutput),
      [],
    );
    const measured = task.runtimeMeasurement;
    assert.ok(
      template.resourceRecipes.declaredRecipes.some((r) => Object.keys(plan).every((key) => r[key] === plan[key])),
    );
    results.push({
      recipe: { modelType: template.modelType, ...plan },
      evidence: {
        source: 'native_video_resource_workload',
        candidateId: null,
        artifact: model.repoId,
        artifactRevision: model.modelRevision,
        hardwareFingerprint: task.runtimeFingerprint.fingerprint,
        capturedAt: new Date(task.completed_at * 1000).toISOString(),
        executionDurationSeconds: measured.elapsedSeconds,
        peakMemoryBytes: measured.peakAllocatedBytes,
        peakReservedBytes: measured.peakReservedBytes,
        processRssBytes: measured.processRssBytes,
        backend: measured.backend,
        device: measured.device,
        taskId: task.task_id,
        templateId: template.id,
        proofPath: 'data/qualification/release/' + ref.path,
        proofSha256: 'sha256:' + ref.sha256,
        bindingStatus: 'legacy_unbound',
        routeBindingHash: null,
        modelSetHash: current.hash,
      },
    });
  }
  return results;
}
