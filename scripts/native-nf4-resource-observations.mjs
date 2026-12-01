import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { sha256Value, modelSetIdentity, selectInstalledModelIdentity } from './live-proof-provenance.mjs';
import { checkedModularResourceOutput } from './native-modular-resource-session.mjs';
import { readCanonicalEvidenceFile } from './release-contract-core.mjs';
import { readResourceWorkloadBaseline } from './retained-resource-baseline.mjs';
import { checkedResourceInstall } from './retained-resource-snapshots.mjs';
import { decodedMediaHash, technicalMediaErrors } from './template-gallery-harness.mjs';

const worker = {
  commit: '5b9c7504573f6bf6e84da5824fe217308372989a',
  fingerprint: 'sha256:backend-source-v1:5a0298d109fab9362c5f3b71a5f7694c0e518510c17c71b00397fdb9fb34216c',
  fileCount: 271,
};

export async function readNativeNf4ResourceObservations(context) {
  const root = join(context.backendRoot, 'data', 'qualification', 'release');
  const index = join(root, 'native-nf4-resource-observations.v1.json');
  if (!existsSync(index)) return [];
  const record = JSON.parse(readFileSync(index, 'utf8'));
  assert.equal(record.schemaVersion, 1);
  const comparisons = [];
  for (const ref of record.observations) comparisons.push(await verifyNativeNf4ResourceObservation(context, ref));
  return comparisons;
}

export async function verifyNativeNf4ResourceObservation(context, ref) {
  const root = join(context.backendRoot, 'data', 'qualification', 'release');
  const { checkNativeWorkerSource } = await import('./native-video-resource-observations.mjs');
  const file = readCanonicalEvidenceFile(root, ref),
    desc = JSON.parse(file.bytes);
  const t = context.templates.find((t) => t.id === desc.templateId);
  assert.equal(desc.format, 'modiff.native-nf4-resource-observation.v1');
  assert.equal(t.id, 'qwen_edit_plus_single_image');
  const baseline = await readResourceWorkloadBaseline({ ...context, template: t });
  const member = (k) => readCanonicalEvidenceFile(dirname(file.file), desc[k]),
    read = (k) => JSON.parse(member(k).bytes);
  const request = read('request'),
    raw = read('run'),
    { task } = raw;
  const output = checkedModularResourceOutput({ request, ack: read('ack'), events: read('events'), raw }, baseline);
  assert.equal(output.modelType, t.modelType);
  const source = read('source');
  checkNativeWorkerSource(source, task, read('before'), read('after'), worker);
  const m = task.runtimeMeasurement;
  assert.equal(m.peakMeasurementVersion, 2);
  assert.ok(Number.isSafeInteger(m.peakAllocatedBytes) && m.peakAllocatedBytes > 0);
  assert.ok(Number.isFinite(m.elapsedSeconds) && m.elapsedSeconds > 0);
  assert.equal(m.backend, 'cuda');
  assert.equal(m.device, 'cuda:0');
  const old = baseline.model,
    install = read('install');
  const metadata = checkedResourceInstall(install, old.repoId);
  const id = selectInstalledModelIdentity(install, old.repoId);
  assert.deepEqual(
    [id.repoId, id.modelRevision, id.selectedRevision],
    [old.repoId, old.modelRevision, old.selectedRevision],
  );
  const bodies = read('bodies');
  assert.equal(sha256Value('artifact-body-set-v1', bodies), old.fingerprint);
  assert.equal(
    metadata.size,
    bodies.reduce((n, f) => n + f.bytes, 0),
  );
  assert.equal(metadata.size, old.revisions[0].size);
  const input = member('input');
  assert.equal(baseline.inputs.items.length, 1);
  assert.equal('sha256:bytes:' + desc.input.sha256, baseline.inputs.items[0].contentHash);
  assert.equal(input.bytes.length, baseline.inputs.items[0].byteSize);
  const [item] = output.mediaItems;
  const media = member('image');
  assert.equal(item.mediaHash, 'sha256:bytes:' + desc.image.sha256);
  assert.equal(output.mediaHash, item.mediaHash);
  assert.equal(item.byteSize, media.bytes.length);
  const decoded = await decodedMediaHash(media.file, 'image');
  assert.deepEqual([decoded.width, decoded.height], [item.width, item.height]);
  assert.deepEqual([decoded.width, decoded.height], [baseline.output.items[0].width, baseline.output.items[0].height]);
  assert.deepEqual(technicalMediaErrors(decoded, baseline.template.expectedOutput, 'image'), []);
  const recipe = { modelType: t.modelType, dtype: 'bfloat16', offloadMode: 'model_cpu', quantizationMode: 'bnb_4bit' };
  assert.ok(
    t.resourceRecipes.declaredRecipes.some(
      (r) =>
        r.dtype === recipe.dtype &&
        r.offloadMode === recipe.offloadMode &&
        r.quantizationMode === recipe.quantizationMode,
    ),
  );
  return {
    recipe,
    evidence: {
      source: 'native_image_resource_workload',
      candidateId: null,
      artifact: old.repoId,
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
      templateId: t.id,
      generatedPixelHash: decoded.hash,
      proofPath: 'data/qualification/release/' + ref.path,
      proofSha256: 'sha256:' + ref.sha256,
      bindingStatus: 'legacy_unbound',
      routeBindingHash: null,
      modelSetHash: modelSetIdentity([id]).hash,
    },
  };
}
