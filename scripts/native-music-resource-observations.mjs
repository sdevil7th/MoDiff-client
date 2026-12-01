import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { canonicalGraphIdentity, modelSetIdentity, selectInstalledModelIdentity } from './live-proof-provenance.mjs';
import { readRegisteredResourceReference } from './retained-resource-baseline.mjs';
import { readCanonicalEvidenceFile } from './release-contract-core.mjs';
import { checkedResourceInstall, sameRetainedInstalledSnapshot } from './retained-resource-snapshots.mjs';
import { decodedMediaHash, technicalMediaErrors } from './template-gallery-harness.mjs';

const type = 'MiniMaxMusic3ModularPipeline';
const id = 'minimax_music3_chamber_pop';
const repo = 'MiniMaxAI/MiniMax-Music3';
const revision = 'fbdf52fbaaca799592917417eb05f1899f1255ec';
const source = {
  commit: 'ca86fdcf9468b632fb7b42748d73b546a5600a22',
  fingerprint: 'sha256:backend-source-v1:18b61d9e8aa5fb46ce7802bc3eb1d2846975955d12c18e2a52eff11c25b76e02',
};
const originalProof = 'sha256:494419a6a857337d45d3e23a7476abe9ccca4133531c15e4d0b0792dfb6e9d6b';
const originalInventoryReceipt = '520a8c2a96d5f49e57840921e5b31f9c08d9d3bbac877af1df8ff54a28c12c3d';
const group = {
  language_model: 'group_cpu_leaf',
  rvq_depth_decoder: 'group_cpu_leaf',
  condition_encoder: 'group_cpu_block',
  transformer: 'group_cpu_block',
  vocoder: 'resident',
};

// The generic resource recipe describes loading, sampling and decoding. Music3
// also calls independent language/RVQ methods, so a transformer hook alone is
// insufficient to establish placement for this workload.
export function checkMusicPlacement(mode, device, placement) {
  assert.ok(['none', 'group_cpu'].includes(mode));
  assert.match(device, /^cuda:\d+$/u);
  const expected = mode === 'group_cpu' ? group : Object.fromEntries(Object.keys(group).map((k) => [k, 'resident']));
  assert.deepEqual(placement, { schemaVersion: 1, source: 'modular-loader', device, components: expected });
}

function checkWorkload(request, baseline) {
  const restored = structuredClone(request);
  const loaders = Object.values(restored.nodes).filter(
    (n) => n.module === 'modules.ModularDiffusers' && n.action === 'ModelsLoader',
  );
  assert.equal(loaders.length, 1);
  const p = loaders[0].params;
  const mode = p.offload_mode.value;
  assert.equal(p.auto_offload.value, mode !== 'none');
  assert.equal(p.dtype.value, 'bfloat16');
  assert.ok(!p.quant_config.sourceId && !p.quant_config.value);
  // Restore only the two resource fields and reproduce the actual original
  // request, including its complete action graph, prompts, lyrics and seed.
  p.offload_mode.value = 'model_cpu';
  p.auto_offload.value = true;
  assert.equal(canonicalGraphIdentity(restored).hash, baseline.graphHash);
  return mode;
}

function checkExecutableOwners(request, events, output, task) {
  const resolved = output.resolvedExecutionInputs;
  assert.equal(resolved.source, 'backend-execution');
  assert.equal(resolved.taskId, task.task_id);
  assert.equal(resolved.nodeId, output.nodeId);
  assert.equal(resolved.attemptIndex, 0);
  assert.equal(resolved.truncated, false);
  assert.deepEqual(resolved.uncapturedNodeIds, []);
  assert.deepEqual(resolved.nodes.map((n) => n.nodeId).sort(), Object.keys(request.nodes).sort());
  const owners = new Map();
  for (const entry of resolved.nodes) {
    const node = request.nodes[entry.nodeId];
    assert.equal(entry.action, node.action);
    assert.equal(entry.module, node.module);
    assert.ok(!owners.has(entry.action));
    owners.set(entry.action, entry);
    const executions = events.filter((e) => e.type === 'executed' && e.node === entry.nodeId);
    assert.equal(executions.length, 1);
    assert.equal(executions[0].status, 'succeeded');
    assert.equal(executions[0].hasChanged, true);
    assert.ok(executions[0].executionTime.last > 0);
  }
  assert.deepEqual([...owners.keys()].sort(), [
    'Export',
    'ModelsLoader',
    'WorkflowDecodeAudio',
    'WorkflowDenoise',
    'WorkflowSemanticGeneration',
  ]);
  assert.equal(owners.get('Export').nodeId, output.nodeId);
  const semantic = owners.get('WorkflowSemanticGeneration'),
    denoise = owners.get('WorkflowDenoise'),
    exportAudio = owners.get('Export');
  for (const [owner, keys] of [
    [semantic, ['prompt', 'audio_duration', 'seed']],
    [denoise, ['num_inference_steps']],
    [exportAudio, ['sample_rate']],
  ]) {
    for (const key of keys)
      assert.deepEqual(owner.fields[key], { source: 'literal', value: request.nodes[owner.nodeId].params[key].value });
  }
  assert.ok(
    events.some(
      (e) =>
        e.type === 'progress' && e.node === denoise.nodeId && e.total_steps > 0 && e.current_step === e.total_steps,
    ),
  );
  return owners.get('ModelsLoader');
}

export function checkMusicResourceExecution({ request, ack, events, raw }, baseline) {
  const { task, outputs } = raw;
  const mode = checkWorkload(request, baseline);
  assert.notEqual(task.task_id, baseline.taskId);
  assert.equal(task.status, 'completed');
  assert.equal(task.attempt_index, 0);
  assert.equal(task.resourceCandidateId, null);
  assert.equal(task.runtimePreparation.resourceMode, 'expert');
  assert.equal(task.runtimePreparation.residentRecipeReusable, false);
  assert.equal(task.runtimePreparation.incomingModelFamily, type);
  assert.equal(ack.error, false);
  assert.equal(ack.task_id, task.task_id);
  assert.equal(ack.sid, task.sid);
  assert.equal(task.sid, request.sid);
  assert.equal(task.client_run_id, request.runtimeHints.clientRunId);
  assert.equal(task.workflow_tab_id, request.runtimeHints.workflowTabId);
  assert.equal(task.run_input_hash, request.runtimeHints.runInputHash);
  assert.deepEqual(task.workflow_snapshot, request.runtimeHints.workflowSnapshot);
  assert.ok(events.every((e) => e.task_id === task.task_id));
  const completed = events.filter((e) => e.type === 'graph_completed');
  assert.equal(completed.length, 1);
  const [end] = completed;
  for (const k of [
    'sid',
    'client_run_id',
    'workflow_tab_id',
    'run_input_hash',
    'runtimeFingerprint',
    'runtimeMeasurement',
    'runtimePreparation',
  ])
    assert.deepEqual(end[k], task[k]);
  assert.deepEqual(end.runtimeHints.workflowSnapshot, task.workflow_snapshot);
  assert.deepEqual(end.resourceRetryHistory, []);
  assert.equal(outputs.length, 1);
  const [output] = outputs;
  assert.equal(output.taskId, task.task_id);
  assert.equal(output.backendProvenance.backendExecutionId, task.task_id);
  assert.equal(output.nodeId, task.current_node);
  assert.equal(output.sid, task.sid);
  assert.equal(output.clientRunId, task.client_run_id);
  assert.equal(output.workflowTabId, task.workflow_tab_id);
  assert.equal(output.runInputHash, task.run_input_hash);
  assert.equal(output.displayType, 'audio');
  assert.equal(output.modelType, type);
  assert.equal(output.attemptIndex, 0);
  assert.equal(output.mediaItems.length, 1);
  const loader = checkExecutableOwners(request, events, output, task);
  const m = task.runtimeMeasurement;
  assert.equal(m.peakMeasurementVersion, 2);
  assert.equal(m.backend, 'rocm');
  assert.ok(Number.isSafeInteger(m.peakAllocatedBytes) && m.peakAllocatedBytes > 0);
  assert.ok(Number.isFinite(m.elapsedSeconds) && m.elapsedSeconds > 0);
  checkMusicPlacement(mode, m.device, loader.inferencePlacement);
  for (const [key, value] of Object.entries({
    model_type: type,
    repo_id: repo,
    revision,
    dtype: 'bfloat16',
    device: m.device,
    offload_mode: mode,
    auto_offload: mode !== 'none',
    quant_config: null,
  }))
    assert.deepEqual(loader.fields[key], { value, source: 'literal' });
  return { dtype: 'bfloat16', offloadMode: mode, quantizationMode: 'none' };
}

export async function readNativeMusicResourceObservations(context) {
  const root = join(context.backendRoot, 'data', 'qualification', 'release');
  const indexPath = join(root, 'native-music3-resource-observations.v1.json');
  if (!existsSync(indexPath)) return [];
  const { checkNativeWorkerSource } = await import('./native-video-resource-observations.mjs');
  const template = context.templates.find((t) => t.id === id);
  assert.equal(template.modelType, type);
  const baseline = readRegisteredResourceReference({ ...context, template, referenceSha256: originalProof });
  const index = JSON.parse(readFileSync(indexPath));
  assert.equal(index.schemaVersion, 1);
  const results = [],
    seen = new Set();
  for (const ref of index.observations) {
    const file = readCanonicalEvidenceFile(root, ref),
      desc = JSON.parse(file.bytes);
    assert.equal(desc.format, 'modiff.native-music3-resource-observation.v1');
    assert.equal(desc.templateId, id);
    const member = (k) => readCanonicalEvidenceFile(dirname(file.file), desc[k]);
    const read = (k) => JSON.parse(member(k).bytes);
    const raw = read('run'),
      {
        task,
        outputs: [output],
      } = raw,
      request = read('request');
    const plan = checkMusicResourceExecution({ request, ack: read('ack'), events: read('events'), raw }, baseline);
    assert.ok(!seen.has(plan.offloadMode));
    seen.add(plan.offloadMode);
    assert.ok(template.resourceRecipes.declaredRecipes.some((r) => Object.keys(plan).every((k) => r[k] === plan[k])));
    checkNativeWorkerSource(read('source'), task, read('before'), read('after'), source);
    assert.equal(desc.authority.sha256, originalInventoryReceipt);
    const authority = read('authority');
    const receipt = authority.appExactFileSelection;
    assert.equal(receipt.id, repo);
    assert.equal(receipt.planned_revision, revision);
    assert.ok(receipt.cached && receipt.installed && receipt.complete && receipt.repair_required === false);
    for (const key of ['active_files', 'missing_files', 'corrupt_files']) assert.deepEqual(receipt[key], []);
    const install = read('install'),
      current = modelSetIdentity([selectInstalledModelIdentity(install, repo)]);
    const old = baseline.models.items[0];
    const oldInstall = {
      repoId: repo,
      revision,
      fingerprint: old.fingerprint,
      size: old.revisions[0].size,
      classes: [...receipt.class_names].sort(),
      reason: receipt.install_reason,
    };
    const inventory = read('inventory');
    assert.deepEqual([...receipt.planned_files].sort(), inventory.files.map((f) => f.name).sort());
    assert.ok(
      sameRetainedInstalledSnapshot(
        { format: 'modiff.reviewed-resource-workload.v1', models: baseline.models, resourceInstall: oldInstall },
        {
          models: current,
          resourceInstall: checkedResourceInstall(install, repo),
          resourceSnapshotInventory: inventory,
        },
      ),
    );
    const wav = member('audio');
    assert.equal(output.mediaHash, 'sha256:bytes:' + desc.audio.sha256);
    assert.equal(output.mediaItems[0].mediaHash, output.mediaHash);
    assert.equal(output.mediaItems[0].byteSize, wav.bytes.length);
    const decoded = await decodedMediaHash(wav.file, 'audio');
    assert.ok(member('audio').bytes.equals(wav.bytes));
    assert.equal(decoded.channels, baseline.channels);
    const exportRate = baseline.graph.canonicalGraph.nodes.find(
      (n) => n.module === 'modules.Audio' && n.action === 'Export',
    ).params.sample_rate.value;
    assert.equal(decoded.sourceSampleRate, exportRate);
    // The upstream semantic generator uses audio_duration as an upper bound
    // and stops when its stop code is sampled. A different device can reach
    // that code earlier. Preserve and report the actual completed waveform.
    assert.equal(authority.controls.durationUpperBoundSeconds, baseline.template.lockedSettings.audioDuration);
    assert.ok(
      decoded.durationSeconds >= 1 && decoded.durationSeconds <= baseline.template.lockedSettings.audioDuration + 0.2,
    );
    assert.deepEqual(technicalMediaErrors(decoded, baseline.template.expectedOutput, 'audio'), []);
    const m = task.runtimeMeasurement;
    results.push({
      recipe: { modelType: type, ...plan },
      evidence: {
        source: 'native_audio_resource_workload',
        candidateId: null,
        artifact: repo,
        artifactRevision: old.modelRevision,
        hardwareFingerprint: task.runtimeFingerprint.fingerprint,
        capturedAt: new Date(task.completed_at * 1000).toISOString(),
        executionDurationSeconds: m.elapsedSeconds,
        peakMemoryBytes: m.peakAllocatedBytes,
        peakReservedBytes: m.peakReservedBytes,
        processRssBytes: m.processRssBytes,
        backend: m.backend,
        device: m.device,
        taskId: task.task_id,
        templateId: id,
        generatedAudioDurationSeconds: decoded.durationSeconds,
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
