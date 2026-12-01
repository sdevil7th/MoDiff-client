import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { modelSetIdentity, sha256Value } from './live-proof-provenance.mjs';

const reviewedAnchors = JSON.parse(readFileSync(new URL('./resource-component-anchors.json', import.meta.url), 'utf8'));

// A plain model_index.json maps from_pretrained components to named subfolders.
// The native five-stage text-to-image graph cannot select a standalone checkpoint.
// Keep other source formats, model overrides and auxiliary components on exact
// model-set matching until their file selection can also be independently proved.
function componentLoader(proof, repoId, revision, pipelineClass) {
  const nodes = proof.graph.canonicalGraph.nodes;
  assert.deepEqual(nodes.map((n) => n.module + '.' + n.action).sort(), [
    'modules.Image.Preview',
    'modules.ModularDiffusers.DecodeLatents',
    'modules.ModularDiffusers.Denoise',
    'modules.ModularDiffusers.EncodePrompt',
    'modules.ModularDiffusers.ModelsLoader',
  ]);
  const owner = nodes.find((node) => node.action === 'ModelsLoader');
  const value = (key) => owner.params[key]?.value;
  assert(Object.values(owner.params).every((param) => !param.sourceId && !param.sourceKey));
  assert.deepEqual(value('repo_id'), { source: 'hub', value: repoId });
  assert.equal(value('reviewed_variant'), repoId);
  assert.equal(value('revision'), revision);
  assert.equal(value('workflow_id'), 'text2image');
  assert.equal(value('weight_format'), 'native');
  assert.equal(value('weight_loading_mode'), 'cpu');
  assert.equal(value('trust_remote_code'), false);
  assert.equal(value('model_type'), pipelineClass);
  for (const key of [
    'controlnet',
    'unet',
    'vae',
    'image_encoder',
    'text_encoders',
    'pipeline_components',
    'lora_list',
    'quant_config',
  ]) {
    assert(value(key) == null);
  }
}

function checkedFiles(snapshot, proof, modelIndexBytes, componentNames, publishedFiles) {
  const [model] = proof.models.items;
  assert.equal(snapshot.modelSetHash, proof.models.hash);
  assert(Array.isArray(snapshot.files) && snapshot.files.length > 0 && snapshot.files.length <= 512);
  const layout = new Map();
  let totalBytes = 0;
  for (const { name, size, sha256 } of snapshot.files) {
    assert(typeof name === 'string' && name.length <= 512 && /^[\w.-]+(?:\/[\w.-]+)*$/u.test(name));
    assert(!name.split('/').some((part) => ['.', '..'].includes(part)) && !layout.has(name));
    assert(Number.isSafeInteger(size) && size >= 0 && /^[a-f0-9]{64}$/u.test(sha256));
    assert.deepEqual(publishedFiles.get(name), [size, sha256]);
    layout.set(name, { size, sha256 });
    totalBytes += size;
  }
  assert(Number.isSafeInteger(totalBytes));
  assert.equal(totalBytes, model.revisions[0].size);
  assert.deepEqual(layout.get('model_index.json'), {
    size: modelIndexBytes.length,
    sha256: createHash('sha256').update(modelIndexBytes).digest('hex'),
  });
  assert(!layout.has('modular_model_index.json'));
  for (const component of componentNames) assert([...layout.keys()].some((file) => file.startsWith(component + '/')));
  assert([...layout.keys()].some((file) => file.includes('/') && file.endsWith('.safetensors')));
  return layout;
}

// Some historical acquisitions recorded a digest of every file body. This
// path requires the identical full inventory; it allows no missing files.
function sameCompleteArtifactSnapshot(baseline, candidate) {
  const evidence = candidate.resourceArtifactSnapshot;
  assert.equal(evidence.schemaVersion, 1);
  assert(candidate.taskId && evidence.taskId === candidate.taskId);
  assert.equal(evidence.modelSetHash, candidate.models.hash);
  assert.equal(evidence.modelRevision, candidate.model.modelRevision);
  return matchesCompleteArtifactFiles(baseline, candidate, evidence.files);
}

function matchesCompleteArtifactFiles(baseline, candidate, files) {
  assert.match(baseline.model.fingerprint, /^sha256:artifact-body-set-v1:[a-f0-9]{64}$/u);
  assert.match(candidate.model.fingerprint, /^sha256:[a-f0-9]{64}$/u);
  assert.match(baseline.model.selectedRevision, /^[a-f0-9]{40}$/u);
  const { repoId, selectedRevision } = baseline.model;
  const modelRevision = repoId + '@' + selectedRevision;
  assert(Array.isArray(files) && files.length > 0 && files.length <= 512);
  let total = 0;
  const blobSizes = new Map();
  let previous = '';
  for (const { path, bytes, sha256 } of files) {
    assert(typeof path === 'string' && path.length <= 512 && /^[\w.-]+(?:\/[\w.-]+)*$/u.test(path));
    assert(path > previous && !path.split('/').some((part) => ['.', '..'].includes(part)));
    assert(Number.isSafeInteger(bytes) && bytes >= 0 && /^[a-f0-9]{64}$/u.test(sha256));
    previous = path;
    total += bytes;
    if (blobSizes.has(sha256)) assert.equal(blobSizes.get(sha256), bytes);
    blobSizes.set(sha256, bytes);
  }
  assert(Number.isSafeInteger(total) && total > 0);
  const uniqueBytes = [...blobSizes.values()].reduce((sum, bytes) => sum + bytes, 0);
  for (const proof of [baseline, candidate]) {
    assert.deepEqual(proof.models, modelSetIdentity([proof.model]));
    assert.equal(proof.model.repoId, repoId);
    assert.equal(proof.model.selectedRevision, selectedRevision);
    assert.equal(proof.model.modelRevision, modelRevision);
    assert.equal(proof.model.revisions.length, 1);
    assert.equal(proof.model.revisions[0].hash, selectedRevision);
  }
  // The original full body digest counts every named file. A shared Hub
  // cache can point two names to one blob and report its physical size once.
  assert.equal(baseline.model.revisions[0].size, total);
  assert([total, uniqueBytes].includes(candidate.model.revisions[0].size));
  return sha256Value('artifact-body-set-v1', files) === baseline.model.fingerprint;
}

// The original acquisition hashed every named file. Compare the new machine's
// physical inventory before admission and again against its completed run.
export function checkedArtifactInventory(baseline, candidate, inventory) {
  assert.equal(inventory.repoId, candidate.model.repoId);
  assert.equal(inventory.revision, candidate.model.selectedRevision);
  assert(Array.isArray(inventory.files) && inventory.files.length <= 512);
  const files = inventory.files
    .map(({ name, size, sha256 }) => ({ path: name, bytes: size, sha256 }))
    .sort((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0));
  assert(matchesCompleteArtifactFiles(baseline, candidate, files), 'File bodies differ from the original acquisition.');
  return files;
}

export function sameResourceComponentSnapshots(baseline, candidate) {
  try {
    if (candidate.resourceArtifactSnapshot) return sameCompleteArtifactSnapshot(baseline, candidate);
    const evidence = candidate.resourceComponentSnapshots;
    assert.equal(evidence.schemaVersion, 1);
    assert.equal(baseline.models.items.length, 1);
    assert.equal(candidate.models.items.length, 1);
    const [before] = baseline.models.items,
      [after] = candidate.models.items;
    const anchor = reviewedAnchors.find(
      (entry) =>
        entry.repoId === before.repoId &&
        entry.revision === before.selectedRevision &&
        entry.baselineModelSetHash === baseline.models.hash,
    );
    assert(anchor);
    assert.equal(before.revisions.length, 1);
    assert.equal(after.revisions.length, 1);
    assert.match(before.selectedRevision, /^[a-f0-9]{40}$/u);
    assert.match(before.fingerprint, /^sha256:[a-f0-9]{64}$/u);
    assert.equal(before.modelRevision, before.repoId + '@' + before.selectedRevision);
    assert.equal(before.revisions[0].hash, before.selectedRevision);
    assert.equal(after.revisions[0].hash, before.selectedRevision);
    // Ignore cache timestamp and total size only after verifying both full inventories.
    const identity = ({ revisions, ...item }) => ({
      ...item,
      revisions: revisions.map(({ size, lastModified, ...rest }) => rest),
    });
    assert.deepEqual(identity(before), identity(after));
    for (const proof of [baseline, candidate]) {
      assert.equal(proof.models.count, 1);
      assert.equal(proof.models.commitLock, before.modelRevision);
      assert.equal(proof.models.revisionLock, before.modelRevision);
      assert.deepEqual(proof.model, proof.models.items[0]);
    }
    assert(typeof evidence.modelIndex === 'string' && Buffer.byteLength(evidence.modelIndex) <= 32768);
    const index = JSON.parse(evidence.modelIndex);
    assert.match(index._class_name, /^\w+Pipeline$/u);
    const componentNames = Object.keys(index).filter((name) => Array.isArray(index[name]));
    assert(
      componentNames.length > 0 && componentNames.every((name) => /^\w+$/u.test(name) && index[name].length === 2),
    );
    const pipelineClass = index._class_name.replace(/Pipeline$/u, 'ModularPipeline');
    for (const proof of [baseline, candidate])
      componentLoader(proof, before.repoId, before.selectedRevision, pipelineClass);
    const indexBytes = Buffer.from(evidence.modelIndex);
    const publishedFiles = new Map(anchor.files.map(([name, size, digest]) => [name, [size, digest]]));
    const left = checkedFiles(evidence.baseline, baseline, indexBytes, componentNames, publishedFiles);
    const right = checkedFiles(evidence.candidate, candidate, indexBytes, componentNames, publishedFiles);
    const rows = [...left.keys()].sort().map((name) => [name, left.get(name).size, left.get(name).sha256]);
    assert.equal(createHash('sha256').update(JSON.stringify(rows)).digest('hex'), anchor.baselineFilesSha256);
    for (const name of new Set([...left.keys(), ...right.keys()])) {
      if (left.has(name) && right.has(name)) assert.deepEqual(left.get(name), right.get(name));
      else assert(/^[^/]+\.(?:jpe?g|png|webp|safetensors)$/u.test(name));
    }
    return true;
  } catch {
    return false;
  }
}
