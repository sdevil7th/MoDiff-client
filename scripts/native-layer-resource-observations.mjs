import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { canonicalGraphIdentity, modelSetIdentity, selectInstalledModelIdentity } from './live-proof-provenance.mjs';
import { verifyLayerCollection, verifyLayerInputs } from './layer-decomposition-evidence.mjs';
import { checkNativeResourceSession } from './native-resource-session.mjs';
import { checkNativeWorkerSource } from './native-video-resource-observations.mjs';
import { readCanonicalEvidenceFile } from './release-contract-core.mjs';
import { readLockedFamilyObservations, verifyRetainedFamilyTask } from './retained-image-resource-coverage.mjs';
import { readRetainedLoaderObservation } from './retained-loader-resource-coverage.mjs';

const type = 'QwenImageLayeredPipeline';
const worker = {
  commit: '70365952c721e75cc32be5864a66e052459092e3',
  fingerprint: 'sha256:backend-source-v1:74aa36a844b4bbf43b50abb3bc56b6aff566cf8478c0b39b05050b52f94729fe',
};

export function layerComparisonMode(request, original) {
  const restored = structuredClone(request);
  const owner = (graph, action) => {
    const matches = Object.values(graph.nodes).filter((n) => n.action === action);
    assert.equal(matches.length, 1);
    return matches[0].params;
  };
  const loader = owner(restored, 'LoadPipeline');
  const recipe = owner(restored, 'DiffusersExecutionRecipe');
  const mode = loader.offload_mode.value;
  assert.ok(['none', 'sequential_cpu'].includes(mode));
  assert.deepEqual(recipe.offload_mode, { value: mode });
  assert.deepEqual(loader.auto_offload, { value: mode !== 'none' });
  const originalLoader = owner(original, 'LoadPipeline');
  loader.offload_mode = originalLoader.offload_mode;
  loader.auto_offload = originalLoader.auto_offload;
  recipe.offload_mode = owner(original, 'DiffusersExecutionRecipe').offload_mode;
  assert.equal(canonicalGraphIdentity(restored).hash, canonicalGraphIdentity(original).hash);
  return mode;
}

export async function readLayerResourceComparisons(context) {
  const dir = join(context.backendRoot, 'data/qualification/release');
  const indexPath = join(dir, 'native-layer-resource-comparisons.v1.json');
  if (!existsSync(indexPath)) return [];
  const [job, ...others] = await readLockedFamilyObservations(
    context,
    'retained-gallery-batch-recipe-locks.v1.json',
    (w) => w === type + ':layer_decomposition',
    (x) => x,
  );
  assert.ok(job && !others.length);
  const { receipt, evidence, evidenceRoot } = job.native;
  const [{ repoId, revision }] = receipt.modelSet;
  verifyRetainedFamilyTask(job, repoId + '@' + revision);
  const originalJson = (ref) => JSON.parse(readCanonicalEvidenceFile(evidenceRoot, ref).bytes);
  const original = originalJson(evidence.graphRequest);
  assert.equal(canonicalGraphIdentity(original).hash, receipt.graphHash);
  const originalModel = selectInstalledModelIdentity(originalJson(evidence.modelObservations[0]), repoId);
  const index = JSON.parse(readFileSync(indexPath, 'utf8'));
  assert.equal(index.schemaVersion, 1);
  assert.ok(Array.isArray(index.observations) && index.observations.length >= 1 && index.observations.length <= 2);
  const results = [];
  for (const ref of index.observations) {
    const f = readCanonicalEvidenceFile(dir, ref);
    const desc = JSON.parse(f.bytes);
    const read = (x) => readCanonicalEvidenceFile(dirname(f.file), x, 32 * 1024 * 1024);
    const json = (k) => JSON.parse(read(desc[k]).bytes);
    assert.equal(desc.format, 'modiff.native-layer-resource-comparison.v1');
    assert.equal(desc.templateId, job.template.id);
    const request = json('request'),
      events = json('events'),
      raw = json('run');
    const mode = layerComparisonMode(request, original);
    assert.ok(!results.some((r) => r.recipe.offloadMode === mode));
    const { task, output } = checkNativeResourceSession(
      { request, ack: json('ack'), events, raw },
      {
        originalTaskId: receipt.taskId,
        type,
        displayType: 'image_collection',
        expectedMediaCount: receipt.decodedOutput.items.length,
      },
    );
    const [path] = request.paths;
    const { layers, decodedImage } = verifyLayerInputs(output, request, path, evidence.input);
    assert.deepEqual(decodedImage, receipt.inputBinding.decodedImage);
    assert.equal(desc.input.sha256, evidence.input.file.sha256);
    assert.ok(read(desc.input).bytes.equals(readCanonicalEvidenceFile(evidenceRoot, evidence.input.file).bytes));
    await verifyLayerCollection(output, desc.outputs, layers, read);
    const installed = selectInstalledModelIdentity(json('install'), repoId);
    assert.ok(installed && originalModel);
    for (const k of ['repoId', 'modelRevision', 'selectedRevision', 'fingerprint'])
      assert.equal(installed[k], originalModel[k]);
    checkNativeWorkerSource(json('source'), task, json('before'), json('after'), worker);
    const completed = events.find((e) => e.type === 'graph_completed');
    const m = task.runtimeMeasurement;
    const comparison = {
      modelSet: receipt.modelSet,
      modelType: type,
      task: receipt.task,
      workflowId: receipt.workflowId,
      taskId: task.task_id,
      outputId: output.id,
      outputHash: output.mediaHash,
      executionDurationSeconds: m.elapsedSeconds,
      peakMemoryBytes: m.peakAllocatedBytes,
    };
    const observed = readRetainedLoaderObservation({ graph: request, task, completed, output, receipt: comparison });
    assert.ok(observed && observed.recipe.offloadMode === mode);
    const sample = path[4],
      steps = request.nodes[sample].params.num_inference_steps.value;
    assert.ok(
      events.some(
        (e) => e.type === 'progress' && e.node === sample && e.current_step === steps && e.total_steps === steps,
      ),
    );
    for (const n of [path[2], sample]) {
      const matches = events.filter((e) => e.type === 'executed' && e.node === n);
      assert.equal(matches.length, 1);
      assert.equal(matches[0].status, 'succeeded');
      assert.equal(matches[0].hasChanged, true);
      assert.ok(matches[0].executionTime.last > 0);
    }
    results.push({
      recipe: observed.recipe,
      evidence: {
        source: 'native_layer_resource_workload',
        candidateId: null,
        artifact: repoId,
        artifactRevision: installed.modelRevision,
        hardwareFingerprint: task.runtimeFingerprint.fingerprint,
        capturedAt: new Date(task.completed_at * 1000).toISOString(),
        executionDurationSeconds: m.elapsedSeconds,
        peakMemoryBytes: m.peakAllocatedBytes,
        peakReservedBytes: m.peakReservedBytes,
        processRssBytes: m.processRssBytes,
        backend: m.backend,
        device: m.device,
        taskId: task.task_id,
        templateId: job.template.id,
        proofPath: 'data/qualification/release/' + ref.path,
        proofSha256: 'sha256:' + ref.sha256,
        bindingStatus: 'legacy_unbound',
        routeBindingHash: null,
        modelSetHash: modelSetIdentity([installed]).hash,
      },
    });
  }
  return results;
}
