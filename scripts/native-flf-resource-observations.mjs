import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { canonicalGraphIdentity, modelSetIdentity, selectInstalledModelIdentity } from './live-proof-provenance.mjs';
import { checkNativeResourceSession } from './native-resource-session.mjs';
import { readLockedFamilyObservations, verifyRetainedFamilyTask } from './retained-image-resource-coverage.mjs';
import { checkedResourceInstall, sameRetainedInstalledSnapshot } from './retained-resource-snapshots.mjs';
import { verifyFirstLastFields } from './wan-first-last-evidence.mjs';
import { verifyRetainedPngUpload } from './private-image-edit-evidence.mjs';
import { validateNativeVariantOutput } from './native-variant-run-evidence.mjs';
import { validateNativeVideoDelivery } from './prompt-variant-evidence.mjs';
import { readCanonicalEvidenceFile } from './release-contract-core.mjs';
import { decodedMediaHash } from './template-gallery-harness.mjs';

const type = 'WanImage2VideoModularPipeline',
  id = 'wan_flf_blue_hour_at_the_tram_shelter',
  workflow = type + ':image_to_video';
const repo = 'Wan-AI/Wan2.1-FLF2V-14B-720P-diffusers',
  revision = '17c30769b1e0b5dcaa1799b117bf20a9c31f59d7';
const worker = {
  commit: 'ca86fdcf9468b632fb7b42748d73b546a5600a22',
  fingerprint: 'sha256:backend-source-v1:18b61d9e8aa5fb46ce7802bc3eb1d2846975955d12c18e2a52eff11c25b76e02',
};

export function checkFirstLastResidentGraph(request, originalHash) {
  const restored = structuredClone(request);
  const loaders = Object.values(restored.nodes).filter(
    (n) => n.module === 'modules.ModularDiffusers' && n.action === 'ModelsLoader',
  );
  assert.equal(loaders.length, 1);
  const p = loaders[0].params;
  assert.deepEqual(p.auto_offload, { value: false });
  assert.deepEqual(p.offload_mode, { value: 'none' });
  assert.equal(p.dtype.value, 'bfloat16');
  assert.deepEqual(p.quant_config, { display: 'input' });
  p.auto_offload.value = true;
  p.offload_mode.value = 'model_cpu';
  assert.equal(canonicalGraphIdentity(restored).hash, originalHash);
}
function checkResidentTask({ request, ack, events, raw }, baseline, inputs) {
  checkFirstLastResidentGraph(request, baseline.graphHash);
  const { task, output } = checkNativeResourceSession(
    { request, ack, events, raw },
    { originalTaskId: baseline.taskId, type, displayType: 'video' },
  );
  verifyFirstLastFields(output, request, inputs);
  for (const owner of output.resolvedExecutionInputs.nodes) {
    const done = events.filter((e) => e.type === 'executed' && e.node === owner.nodeId);
    assert.equal(done.length, 1);
    assert.equal(done[0].status, 'succeeded');
    assert.equal(done[0].hasChanged, true);
    assert.ok(done[0].executionTime.last > 0);
  }
  const owners = output.resolvedExecutionInputs.nodes;
  const sample = owners.find((n) => n.action === 'Denoise'),
    loader = owners.find((n) => n.action === 'ModelsLoader');
  const steps = sample.fields.num_inference_steps.value;
  assert.ok(
    events.some(
      (e) => e.type === 'progress' && e.node === sample.nodeId && e.current_step === steps && e.total_steps === steps,
    ),
  );
  const m = task.runtimeMeasurement;
  assert.equal(m.backend, 'rocm');
  assert.equal(m.device, 'cuda:0');
  assert.equal(m.peakMeasurementVersion, 2);
  assert.ok(m.peakAllocatedBytes > 0 && m.peakReservedBytes >= m.peakAllocatedBytes && m.elapsedSeconds > 0);
  assert.deepEqual(loader.inferencePlacement, {
    schemaVersion: 1,
    source: 'modular-loader',
    device: m.device,
    components: { transformer: 'resident', vae: 'resident', text_encoder: 'resident', image_encoder: 'resident' },
  });
  return { task, output };
}
export async function readNativeFirstLastResourceObservations(context) {
  const root = join(context.backendRoot, 'data', 'qualification', 'release'),
    index = join(root, 'native-flf-resource-observations.v1.json');
  if (!existsSync(index)) return [];
  const { checkNativeWorkerSource } = await import('./native-video-resource-observations.mjs');
  const original = await readLockedFamilyObservations(
    context,
    'retained-gallery-batch-recipe-locks.v1.json',
    (w) => w === workflow,
    (job) => {
      verifyRetainedFamilyTask(job, repo + '@' + revision);
      return job;
    },
  );
  assert.equal(original.length, 1);
  const [{ native, template }] = original;
  const { receipt, evidence, evidenceRoot } = native;
  assert.equal(template.id, id);
  const originalInstall = JSON.parse(readCanonicalEvidenceFile(evidenceRoot, evidence.modelObservations[0]).bytes),
    modelSet = (r) => modelSetIdentity([selectInstalledModelIdentity(r, repo)]);
  const listed = JSON.parse(readFileSync(index));
  assert.equal(listed.schemaVersion, 1);
  assert.equal(listed.observations.length, 1);
  const [ref] = listed.observations;
  const df = readCanonicalEvidenceFile(root, ref),
    desc = JSON.parse(df.bytes);
  assert.equal(desc.schemaVersion, 1);
  assert.equal(desc.format, 'modiff.native-flf-resource-observation.v1');
  assert.equal(desc.templateId, id);
  const get = (k) => readCanonicalEvidenceFile(dirname(df.file), desc[k]),
    json = (k) => JSON.parse(get(k).bytes),
    request = json('request'),
    inputs = {};
  const geometry = { width: receipt.decodedOutput.width, height: receipt.decodedOutput.height };
  for (const [i, role] of ['first', 'last'].entries()) {
    const locked = evidence.inputs[i],
      artifact = get(role);
    assert.equal(desc[role].sha256, locked.file.sha256);
    const decoded = await decodedMediaHash(artifact.file, 'image');
    assert.deepEqual({ width: decoded.width, height: decoded.height }, geometry);
    inputs[role] = { ...locked, geometry };
    verifyRetainedPngUpload(json(role + 'Upload'), inputs[role], geometry, artifact.bytes);
  }
  const { task, output } = checkResidentTask(
    { request, ack: json('ack'), events: json('events'), raw: json('run') },
    receipt,
    inputs,
  );
  const install = json('install'),
    current = modelSet(install);
  assert.ok(
    sameRetainedInstalledSnapshot(
      {
        format: 'modiff.reviewed-resource-workload.v1',
        models: modelSet(originalInstall),
        resourceInstall: checkedResourceInstall(originalInstall, repo),
      },
      {
        models: current,
        resourceInstall: checkedResourceInstall(install, repo),
        resourceSnapshotInventory: json('inventory'),
      },
    ),
  );
  checkNativeWorkerSource(json('source'), task, json('before'), json('after'), worker);
  const clip = get('video');
  const item = validateNativeVariantOutput({
    output,
    outputRef: { mediaType: 'video', backendPath: output.mediaItems[0].backendPath, file: desc.video },
    task,
    bytes: clip.bytes,
    displayType: 'video',
    contentType: 'video/mp4',
  });
  const decoded = await decodedMediaHash(clip.file, 'video');
  validateNativeVideoDelivery(decoded, item, {
    ...geometry,
    frames: receipt.decodedOutput.frames,
    fps: receipt.decodedOutput.fps,
  });
  assert.ok(get('video').bytes.equals(clip.bytes));
  const m = task.runtimeMeasurement,
    plan = { dtype: 'bfloat16', offloadMode: 'none', quantizationMode: 'none' };
  assert.ok(template.resourceRecipes.declaredRecipes.some((r) => Object.keys(plan).every((k) => r[k] === plan[k])));
  return [
    {
      recipe: { modelType: type, ...plan },
      evidence: {
        source: 'native_video_resource_workload',
        candidateId: null,
        artifact: repo,
        artifactRevision: repo + '@' + revision,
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
        proofPath: 'data/qualification/release/' + ref.path,
        proofSha256: 'sha256:' + ref.sha256,
        bindingStatus: 'legacy_unbound',
        routeBindingHash: null,
        modelSetHash: current.hash,
      },
    },
  ];
}
