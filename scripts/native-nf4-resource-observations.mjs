import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { verifyLayerCollection } from './layer-decomposition-evidence.mjs';
import { sha256Value, modelSetIdentity, selectInstalledModelIdentity } from './live-proof-provenance.mjs';
import { checkedModularResourceOutput } from './native-modular-resource-session.mjs';
import { readCanonicalEvidenceFile } from './release-contract-core.mjs';
import { readResourceWorkloadBaseline } from './retained-resource-baseline.mjs';
import { checkedResourceInstall } from './retained-resource-snapshots.mjs';
import { decodedMediaHash, technicalMediaErrors } from './template-gallery-harness.mjs';
import selections from '../config/retained-resource-hub-selections.v1.json' with { type: 'json' };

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
  assert.ok(
    ['qwen_edit_plus_single_image', 'high_quality', 'qwen_inpaint_object_replace', 'qwen_layered_portrait'].includes(
      t.id,
    ),
  );
  const baseline = await readResourceWorkloadBaseline({ ...context, template: t });
  const readRef = (ref) => readCanonicalEvidenceFile(dirname(file.file), ref);
  const member = (k) => readRef(desc[k]),
    read = (k) => JSON.parse(member(k).bytes);
  const request = read('request'),
    raw = read('run'),
    { task } = raw;
  const output = checkedModularResourceOutput({ request, ack: read('ack'), events: read('events'), raw }, baseline);
  assert.equal(output.modelType, t.modelType);
  assert.equal(output.formSnapshot.quantizationMode, 'bnb_4bit');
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
  checkNf4ArtifactBodies(baseline, id, bodies);
  // Native Hub caches may store equal tokenizer/processor files as shared
  // blobs. All named file bodies have already been verified above.
  const logical = bodies.reduce((sum, f) => sum + f.bytes, 0);
  const unique = [...new Map(bodies.map((f) => [f.sha256, f.bytes])).values()].reduce((a, b) => a + b, 0);
  for (const size of [metadata.size, old.revisions[0].size]) assert.ok(size === logical || size === unique);
  checkNf4SourceFiles(baseline.inputs.items, desc, readRef);
  const decodedEvidence = await checkNf4Media(baseline, output, desc, readRef);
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
      ...decodedEvidence,
      proofPath: 'data/qualification/release/' + ref.path,
      proofSha256: 'sha256:' + ref.sha256,
      bindingStatus: 'legacy_unbound',
      routeBindingHash: null,
      modelSetHash: modelSetIdentity([id]).hash,
    },
  };
}

export function checkNf4SourceFiles(inputs, descriptor, read) {
  assert.ok(!(descriptor.input && descriptor.inputs));
  const refs = descriptor.inputs ?? (descriptor.input ? [{ role: 'referenceImages[0]', file: descriptor.input }] : []);
  assert.deepEqual(
    refs.map((ref) => ref.role),
    inputs.map((item) => item.role),
  );
  for (const [i, ref] of refs.entries()) {
    const { bytes } = read(ref.file);
    assert.equal('sha256:bytes:' + ref.file.sha256, inputs[i].contentHash);
    assert.equal(bytes.length, inputs[i].byteSize);
  }
}

export async function checkNf4Media(baseline, output, descriptor, read) {
  const expected = baseline.output.items;
  if (output.displayType === 'image_collection') {
    assert.equal(baseline.template.id, 'qwen_layered_portrait');
    assert.equal(descriptor.image, undefined);
    const previews = output.resolvedExecutionInputs.nodes.filter(
      (n) => n.action === 'Preview' && n.module === 'modules.Image' && n.nodeId === output.nodeId,
    );
    assert.equal(previews.length, 1);
    const captured = previews[0].mediaEvidence;
    assert.equal(captured.status, 'complete');
    const layers = await verifyLayerCollection(output, descriptor.images, captured.inputs.image, read, (decoded, i) => {
      assert.deepEqual([decoded.width, decoded.height], [expected[i].width, expected[i].height]);
      assert.deepEqual(technicalMediaErrors(decoded, baseline.template.expectedOutput, 'image'), []);
    });
    assert.equal(layers.length, expected.length);
    assert.equal(new Set(layers.map((item) => item.hash)).size, layers.length);
    return { generatedPixelHashes: layers.map((item) => item.hash) };
  }
  assert.equal(output.displayType, 'image');
  assert.equal(descriptor.images, undefined);
  assert.deepEqual([expected.length, output.mediaItems.length], [1, 1]);
  const [item] = output.mediaItems;
  const media = read(descriptor.image);
  assert.equal(item.mediaHash, 'sha256:bytes:' + descriptor.image.sha256);
  assert.equal(output.mediaHash, item.mediaHash);
  assert.equal(item.byteSize, media.bytes.length);
  const decoded = await decodedMediaHash(media.file, 'image');
  assert.deepEqual([decoded.width, decoded.height], [item.width, item.height]);
  assert.deepEqual([decoded.width, decoded.height], [expected[0].width, expected[0].height]);
  assert.deepEqual(technicalMediaErrors(decoded, baseline.template.expectedOutput, 'image'), []);
  return { generatedPixelHash: decoded.hash };
}

// Some historical runs hash entire files. Other runs preserve the native
// repository/revision fingerprint and a reviewed selection of publisher files.
export function checkNf4ArtifactBodies(baseline, currentModel, bodies) {
  const old = baseline.model;
  if (old.fingerprint.startsWith('sha256:artifact-body-set-v1:')) {
    assert.equal(sha256Value('artifact-body-set-v1', bodies), old.fingerprint);
    return;
  }
  const selection = selections.find(
    (item) =>
      item.repoId === old.repoId &&
      item.revision === old.selectedRevision &&
      item.originalModelSetHash === baseline.models.hash,
  );
  assert.ok(selection, 'Missing a reviewed selection for the original installed model set');
  assert.equal(currentModel.fingerprint, old.fingerprint);
  assert.deepEqual(
    bodies.map(({ path, bytes, sha256 }) => [path, bytes, sha256]),
    selection.files,
  );
}
