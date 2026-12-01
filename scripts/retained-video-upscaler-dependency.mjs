import assert from 'node:assert/strict';
import { modelSetIdentity, selectInstalledModelIdentity } from './live-proof-provenance.mjs';

// The approved video graph pins this exact single-file x2 upscaler. A
// filesystem timestamp can change when moving the weights to another machine.
const repoId = 'nateraw/real-esrgan',
  filename = 'RealESRGAN_x2plus.pth';
const upscaler = {
  source: 'hub',
  value: repoId + '/' + filename,
  revision: '42efb9c3eeed1f5c0c8a626cf5f7f4481dfbb094',
  sha256: '49fafd45f8fd7aa8d31ab2a22d14d91b536c34494a5cfe31eb5d89c2fa266abb',
  byteSize: 67061725,
  license: 'bsd-3-clause',
};

function upscalerInstall(raw) {
  assert.equal(raw.error, false);
  assert.equal(raw.source, 'modiff-backend');
  const rows = raw.models.filter((row) => row.repoId === repoId);
  assert.equal(rows.length, 1);
  const [row] = rows;
  assert.ok(row.installed && row.complete && row.repairRequired === false);
  assert.deepEqual(row.missingFiles, []);
  assert.deepEqual(row.corruptFiles, []);
  assert.equal(row.size, upscaler.byteSize);
  const model = selectInstalledModelIdentity(raw, repoId);
  assert.equal(model.selectedRevision, upscaler.revision);
  assert.equal(model.modelRevision, repoId + '@' + upscaler.revision);
  assert.match(model.fingerprint, /^sha256:[0-9a-f]{64}$/u);
  assert.equal(model.revisions.length, 1);
  assert.equal(model.revisions[0].size, upscaler.byteSize);
  assert.equal(model.revisions[0].hash, upscaler.revision);
  return model;
}

export function reviewedVideoUpscaler(graph, projection, original, producerAction = 'Generate') {
  assert.deepEqual(projection, { repoId: upscaler.value, revision: upscaler.revision });
  const single = (module, action) => {
    const nodes = graph.nodes.filter((n) => n.module === module && n.action === action);
    assert.equal(nodes.length, 1);
    return nodes[0];
  };
  assert.ok(['Generate', 'DecodeLatents'].includes(producerAction));
  const gen = single('modules.DiffusersVideo', producerAction),
    up = single('modules.Spandrel', 'Upscaler'),
    out = single('modules.Video', 'Export');
  assert.deepEqual(up.params.model_id.value, upscaler);
  assert.deepEqual([up.params.image.sourceId, up.params.image.sourceKey], [gen.key, 'video_out']);
  assert.deepEqual([out.params.video.sourceId, out.params.video.sourceKey], [up.key, 'output']);
  assert.ok(
    graph.paths.some(
      (p) =>
        p.includes(gen.key) &&
        p.indexOf(up.key) === p.indexOf(gen.key) + 1 &&
        p.indexOf(out.key) === p.indexOf(up.key) + 1,
    ),
  );
  return { model: upscalerInstall(original), canonicalNodeKey: up.key };
}

export function verifiedVideoUpscalerModelSet(baseline, primary, raw, inventory) {
  const original = baseline.model,
    current = upscalerInstall(raw);
  assert.deepEqual(
    { ...current, revisions: [{ ...current.revisions[0], lastModified: original.revisions[0].lastModified }] },
    original,
  );
  assert.equal(inventory.repoId, repoId);
  assert.equal(inventory.revision, upscaler.revision);
  assert.deepEqual(
    inventory.files.map(({ name, size, sha256 }) => ({ name, size, sha256 })),
    [{ name: filename, size: upscaler.byteSize, sha256: upscaler.sha256 }],
  );
  return modelSetIdentity([...primary.items, current]);
}
