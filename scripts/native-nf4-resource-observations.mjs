import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { verifyLayerCollection } from './layer-decomposition-evidence.mjs';
import { sha256Value, modelSetIdentity, selectInstalledModelIdentity } from './live-proof-provenance.mjs';
import { checkedModularResourceOutput } from './native-modular-resource-session.mjs';
import { checkNativeWorkerSource } from './native-video-resource-observations.mjs';
import { readCanonicalEvidenceFile } from './release-contract-core.mjs';
import { readResourceWorkloadBaseline } from './retained-resource-baseline.mjs';
import { checkedResourceInstall } from './retained-resource-snapshots.mjs';
import { decodedMediaHash, technicalMediaErrors } from './template-gallery-harness.mjs';
import selections from '../config/retained-resource-hub-selections.v1.json' with { type: 'json' };

const originalWorker = {
  commit: '5b9c7504573f6bf6e84da5824fe217308372989a',
  fingerprint: 'sha256:backend-source-v1:5a0298d109fab9362c5f3b71a5f7694c0e518510c17c71b00397fdb9fb34216c',
  fileCount: 271,
};
const portraitWorker = {
  commit: '612177780ad21db2fcf4eb48c22df918baf4577e',
  fingerprint: 'sha256:backend-source-v1:247788cb8f3c203ebdf4a3433725be36cdf397ce6b15f52aa712c383590935b7',
  fileCount: 272,
};
const workersByTemplate = new Map([
  ['qwen_edit_plus_single_image', originalWorker],
  ['high_quality', originalWorker],
  ['qwen_inpaint_object_replace', originalWorker],
  ['qwen_layered_portrait', portraitWorker],
]);

const diskWorkloads = new Map([
  [
    'flux_dev_expert_text_to_image',
    {
      mode: 'quanto_float8',
      commit: 'f600475861ec93c0055002e723359f10c09cdc52',
      fingerprint: 'sha256:backend-source-v1:f9af2e24c496177ad43c5911dc7fec636e9a62fa9d442a6f13b4b38e3b11781a',
      fileCount: 275,
    },
  ],
  [
    'flux_kontext_edit',
    {
      mode: 'torchao_float8',
      commit: '0a4fb3efb19b83e2088d9a4e33416556d0cba80b',
      fingerprint: 'sha256:backend-source-v1:f055b5ac8b42fb6e2162feba075eb0a96fd38971971b081f087f93c58de692c4',
      fileCount: 275,
    },
  ],
]);

export function checkNf4WorkerSource(templateId, inventory, task, before, after) {
  const worker = workersByTemplate.get(templateId);
  assert.ok(worker, 'Missing a reviewed NF4 worker for ' + templateId);
  checkNativeWorkerSource(inventory, task, before, after, worker);
}

export async function readNativeNf4ResourceObservations(context) {
  const root = join(context.backendRoot, 'data', 'qualification', 'release');
  const comparisons = [];
  for (const [filename, packed] of [
    ['native-nf4-resource-observations.v1.json', false],
    ['native-fp8-disk-resource-observations.v1.json', true],
  ]) {
    const index = join(root, filename);
    if (!existsSync(index)) continue;
    const record = JSON.parse(readFileSync(index, 'utf8'));
    assert.equal(record.schemaVersion, 1);
    for (const ref of record.observations)
      comparisons.push(await verifyNativeNf4ResourceObservation(context, ref, packed));
  }
  return comparisons;
}

export async function verifyNativeNf4ResourceObservation(context, ref, packed = false) {
  const root = join(context.backendRoot, 'data', 'qualification', 'release');
  const file = readCanonicalEvidenceFile(root, ref),
    desc = JSON.parse(file.bytes);
  const t = context.templates.find((t) => t.id === desc.templateId);
  assert.equal(
    desc.format,
    packed ? 'modiff.native-fp8-disk-resource-observation.v1' : 'modiff.native-nf4-resource-observation.v1',
  );
  assert.ok(t && (packed ? diskWorkloads : workersByTemplate).has(t.id), 'Unknown quantization template');
  const disk = packed && diskWorkloads.get(t.id);
  const baseline = await readResourceWorkloadBaseline({ ...context, template: t });
  const readRef = (ref) => readCanonicalEvidenceFile(dirname(file.file), ref);
  const member = (k) => readRef(desc[k]),
    read = (k) => JSON.parse(member(k).bytes);
  const request = read('request'),
    raw = read('run'),
    { task } = raw;
  const storage = disk && desc.storage ? read('storage') : undefined;
  const output = checkedModularResourceOutput(
    { request, ack: read('ack'), events: read('events'), raw, storage },
    baseline,
  );
  assert.equal(disk ? output.formSnapshot.modelType : output.modelType, t.modelType);
  const quantizationMode = disk ? disk.mode : 'bnb_4bit';
  assert.equal(output.formSnapshot.quantizationMode, quantizationMode);
  const source = read('source');
  if (disk) checkNativeWorkerSource(source, task, read('before'), read('after'), disk);
  else checkNf4WorkerSource(t.id, source, task, read('before'), read('after'));
  const m = task.runtimeMeasurement;
  assert.equal(m.peakMeasurementVersion, 2);
  assert.ok(Number.isSafeInteger(m.peakAllocatedBytes) && m.peakAllocatedBytes > 0);
  assert.ok(Number.isFinite(m.elapsedSeconds) && m.elapsedSeconds > 0);
  assert.equal(m.backend, disk ? 'rocm' : 'cuda');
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
  const decodedEvidence = await checkNf4Media(baseline, output, desc, readRef, context.backendRoot);
  const recipe = {
    modelType: t.modelType,
    dtype: 'bfloat16',
    offloadMode: disk ? 'group_disk' : 'model_cpu',
    quantizationMode,
  };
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

export async function checkNf4Media(baseline, output, descriptor, read, backendRoot) {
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
      checkPortraitLayerCoverage(decoded, i);
    });
    assert.equal(layers.length, expected.length);
    assert.equal(new Set(layers.map((item) => item.hash)).size, layers.length);
    const [source] = descriptor.inputs;
    assert.equal(descriptor.inputs.length, 1);
    assert.equal(source.role, 'referenceImages[0]');
    checkPortraitReconstruction(
      backendRoot,
      read(source.file).file,
      descriptor.images.map((layer) => read(layer.file).file),
    );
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

// The reference telescope and person cover about 8.5% and 14% of this
// portrait. Either can come first. A faint ghost of either is insufficient.
export function checkPortraitLayerCoverage({ coveredRatio }, index) {
  if (index > 0) {
    assert.ok(coveredRatio >= 0.05 && coveredRatio <= 0.99, 'Portrait foreground must contain a visible cutout.');
  }
}

// A run can return three distinct, valid RGBA files made entirely of noise.
// Apply the original portrait review's ordered composite and 8/255 RGB error gate.
export function checkPortraitReconstruction(backendRoot, source, layers) {
  const localPython = join(
    backendRoot,
    '.venv',
    ...(process.platform === 'win32' ? ['Scripts', 'python.exe'] : ['bin', 'python']),
  );
  const python = process.env.MODIFF_BACKEND_PYTHON || (existsSync(localPython) ? localPython : 'python');
  const dir = mkdtempSync(join(tmpdir(), 'modiff-layer-review-'));
  try {
    execFileSync(
      python,
      [
        join(import.meta.dirname, 'template-gallery-layer-sheet.py'),
        '--source',
        source,
        '--layers',
        ...layers,
        '--output',
        join(dir, 'review.png'),
      ],
      { encoding: 'utf8', stdio: 'pipe', timeout: 60000 },
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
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
