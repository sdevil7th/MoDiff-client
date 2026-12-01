import assert from 'node:assert/strict';
import test from 'node:test';
import { canonicalGraphIdentity } from './live-proof-provenance.mjs';
import { modelSetIdentity, selectInstalledModelIdentity } from './live-proof-provenance.mjs';
import { checkedResourceInstall, sameRetainedInstalledSnapshot } from './retained-resource-snapshots.mjs';
import selections from '../config/retained-resource-hub-selections.v1.json' with { type: 'json' };
import {
  assertRetainedResourceGraph,
  assertRetainedOffloadSettings,
  guardRetainedResourceSubmission,
  retainedResourceGraphSignature,
} from './retained-resource-baseline.mjs';

const value = (x) => ({ value: x });
const connect = (id, key) => ({ sourceId: id, sourceKey: key });
const recipe = { dtype: 'float16', offloadMode: 'none', quantizationMode: 'none' };
function graph(mode = 'model_cpu') {
  return {
    nodes: {
      plan: {
        module: 'modules.DiffusersRuntime',
        action: 'DiffusersExecutionRecipe',
        params: { offload_mode: value(mode), attention_backend: value('native') },
      },
      quant: {
        module: 'modules.DiffusersRuntime',
        action: 'PipelineQuantizationConfigV2',
        params: { backend: value('none') },
      },
      load: {
        module: 'modules.DiffusersImage',
        action: 'LoadPipeline',
        params: {
          execution_recipe: connect('plan', 'execution_recipe'),
          dtype: value('float16'),
          auto_offload: value(mode !== 'none'),
          offload_mode: value(mode),
        },
      },
      render: {
        module: 'modules.DiffusersImage',
        action: 'Generate',
        params: { pipeline: connect('load', 'pipeline'), prompt: value('A blue cup'), seed: value(42) },
      },
    },
    paths: [['quant', 'plan', 'load', 'render']],
  };
}
const canonical = (g) => canonicalGraphIdentity(g).canonicalGraph;
const baseline = { graphSignature: retainedResourceGraphSignature(canonical(graph())) };

test('retained workload locks every value, wire and deterministic policy except the owned offload controls', () => {
  assertRetainedResourceGraph(baseline, canonical(graph('none')));
  assertRetainedOffloadSettings(canonical(graph('none')), recipe);
  for (const edit of [
    (g) => {
      g.nodes.render.params.prompt.value = 'B';
    },
    (g) => {
      g.nodes.render.params.seed.value = -1;
    },
    (g) => {
      g.nodes.plan.params.attention_backend.value = 'auto';
    },
    (g) => {
      g.nodes.render.params.pipeline.sourceKey = 'other';
    },
    (g) => {
      g.nodes.load.params.execution_recipe.sourceKey = 'other';
    },
    (g) => {
      g.nodes.load.params.dtype.value = 'float32';
    },
    (g) => {
      g.nodes.render.params.offload_mode = value('none');
    },
    (g) => {
      g.nodes.load.params.offload_mode = connect('plan', 'offload_mode');
    },
    (g) => {
      g.deterministicMode = { strict: true };
    },
  ]) {
    const other = graph();
    edit(other);
    assert.throws(() => assertRetainedResourceGraph(baseline, canonical(other)));
  }
  assert.throws(() => assertRetainedOffloadSettings(canonical(graph()), recipe));
});

async function intercepted(candidate, inspectOnly) {
  let handler,
    posted = 0,
    intercepted = 0,
    removed = 0;
  const page = {
    route: async (_pattern, fn) => {
      handler = fn;
    },
    unroute: async (_pattern, fn) => {
      assert.equal(handler, fn);
      removed++;
    },
  };
  const task = guardRetainedResourceSubmission({
    page,
    baseline,
    recipe,
    inspectOnly,
    queue: async () => {
      await handler({
        request: () => ({ method: () => 'POST', postDataJSON: () => candidate }),
        continue: async () => {
          posted++;
        },
        fulfill: async () => {
          intercepted++;
        },
      });
      return { response: {} };
    },
  });
  let error;
  try {
    await task;
  } catch (e) {
    error = e;
  }
  assert.equal(removed, 1);
  return { error, posted, intercepted };
}
test('real submission guard rejects fresh coordinator changes before queueing and dry runs never submit', async () => {
  for (const inspectOnly of [true, false]) {
    const ok = await intercepted(graph('none'), inspectOnly);
    assert.equal(ok.error, undefined);
    assert.equal(ok.posted, Number(!inspectOnly));
    assert.equal(ok.intercepted, Number(inspectOnly));
    const wrong = graph('none');
    wrong.deterministicMode = { enabled: true };
    const bad = await intercepted(wrong, inspectOnly);
    assert.match(bad.error.message, /differs from the reviewed original/);
    assert.equal(bad.posted, 0);
    assert.equal(bad.intercepted, 1);
  }
});

for (const action of ['Generate', 'GenerateVideoAudio', 'Edit'])
  test(action + ' can relocate a source only with matching bytes, role and wiring', () => {
    const item = {
      role: 'reference_image_1',
      path: '@data/images/a.png',
      byteSize: 13,
      contentHash: 'sha256:bytes:' + 'a'.repeat(64),
    };
    const g = graph();
    g.nodes.image = {
      module: 'modules.Image',
      action: 'Load',
      params: { file: { display: 'filebrowser', value: [item.path] } },
    };
    const socket = action === 'Edit' ? 'image' : 'reference_images';
    g.nodes.render.module = action === 'Edit' ? 'modules.DiffusersImage' : 'modules.DiffusersVideo';
    g.nodes.render.action = action;
    g.nodes.render.params[socket] = connect('image', 'image');
    g.paths[0].unshift('image');
    const identity = canonical(g);
    identity.nodes.find((n) => n.module === 'modules.Image').params.file.value = [item.contentHash];
    const original = { graphSignature: retainedResourceGraphSignature(identity), inputs: { count: 1, items: [item] } };
    const moved = { ...item, path: '@data/images/relocated.png' };
    g.nodes.image.params.file.value = [moved.path];
    assertRetainedResourceGraph(original, canonical(g), [moved]);
    assert.throws(() => assertRetainedResourceGraph(original, canonical(g), []));
    for (const wrong of [
      { ...moved, role: 'mask' },
      { ...moved, byteSize: 2 },
      { ...moved, contentHash: 'sha256:bytes:' + 'd'.repeat(64) },
    ]) {
      assert.throws(() => assertRetainedResourceGraph(original, canonical(g), [wrong]));
    }
    for (const paths of [
      [['image'], ['quant', 'plan', 'load', 'render']],
      [['quant', 'plan', 'load', 'render', 'image']],
    ]) {
      const split = canonical({ ...g, paths });
      const claimed = structuredClone(split);
      claimed.nodes.find((n) => n.module === 'modules.Image').params.file.value = [item.contentHash];
      const reference = { ...original, graphSignature: retainedResourceGraphSignature(claimed) };
      assert.throws(
        () => assertRetainedResourceGraph(reference, split, [moved]),
        /before generation on one execution path/,
      );
    }
    const secondConsumer = structuredClone(g);
    secondConsumer.nodes.load.params.ignored = connect('image', 'image');
    assert.throws(() => assertRetainedResourceGraph(original, canonical(secondConsumer), [moved]), /directly consume/);
    g.nodes.render.params[socket].sourceKey = 'mask';
    assert.throws(() => assertRetainedResourceGraph(original, canonical(g), [moved]), /directly consume/);
  });

test('a new cache timestamp requires the same reviewed install and all published file hashes', () => {
  const reviewed = selections[0],
    { repoId, revision } = reviewed;
  const row = {
    repoId,
    selectedRevision: revision,
    modelRevision: repoId + '@' + revision,
    installed: true,
    complete: true,
    repairRequired: false,
    missingFiles: [],
    corruptFiles: [],
    classNames: ['WanPipeline'],
    installReason: 'All sharded weight index references are present.',
    size: 126199197011,
    fingerprint: 'sha256:f4a72ad167009a9d20d0e78875d7f05ac1de6286a78ac5adfcdc0d071147c8d7',
    revisions: [{ hash: revision, size: 126199197011, lastModified: 1795561093 }],
  };
  const before = { error: false, source: 'modiff-backend', models: [row] },
    after = structuredClone(before);
  after.models[0].revisions[0].lastModified++;
  const models = (payload) => modelSetIdentity([selectInstalledModelIdentity(payload, repoId)]);
  const b = {
    format: 'modiff.reviewed-resource-workload.v1',
    models: models(before),
    resourceInstall: checkedResourceInstall(before, repoId),
  };
  const c = {
    models: models(after),
    resourceInstall: checkedResourceInstall(after, repoId),
    resourceSnapshotInventory: {
      repoId,
      revision,
      files: reviewed.files.map(([name, size, sha256]) => ({ name, size, sha256 })),
    },
  };
  assert.equal(b.models.hash, reviewed.originalModelSetHash);
  assert.notEqual(b.models.hash, c.models.hash);
  assert.ok(sameRetainedInstalledSnapshot(b, c));
  for (const edit of [
    (x) => {
      x.resourceSnapshotInventory.files.pop();
    },
    (x) => {
      x.resourceSnapshotInventory.files[0].sha256 = 'a'.repeat(64);
    },
    (x) => {
      x.models.items[0].revisions[0].size--;
    },
    (x) => {
      x.routeBinding = {};
    },
    (x) => {
      x.resourceInstall.classes = ['other'];
    },
    (x) => {
      x.resourceSnapshotInventory.revision = 'b'.repeat(40);
    },
    (x) => {
      delete x.resourceInstall;
    },
  ]) {
    const bad = structuredClone(c);
    edit(bad);
    assert.equal(sameRetainedInstalledSnapshot(b, bad), false);
  }
  after.models[0].repairRequired = true;
  assert.throws(() => checkedResourceInstall(after, repoId));
});
