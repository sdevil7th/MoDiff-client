import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { canonicalGraphIdentity } from './live-proof-provenance.mjs';
import { modelSetIdentity, selectInstalledModelIdentity } from './live-proof-provenance.mjs';
import { checkedResourceInstall, sameRetainedInstalledSnapshot } from './retained-resource-snapshots.mjs';
import selections from '../config/retained-resource-hub-selections.v1.json' with { type: 'json' };
import {
  assertRetainedResourceGraph,
  assertRetainedOffloadSettings,
  guardRetainedResourceSubmission,
  retainedResourceGraphSignature,
  projectRetainedResourceBaseline,
  readResourceWorkloadBaseline,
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

test('single-image comparison refuses a multi-reference edit before reading its capture', () => {
  const workflowId = 'JoyImageEditPlusPipeline:multi_image_reference_edit';
  const evidence = { format: 'modiff.private.saved-image-edit-native-png.v1', workflowId };
  const template = { modelType: 'JoyImageEditPlusPipeline', canonicalWorkflowId: workflowId };
  assert.throws(
    () => projectRetainedResourceBaseline({ template, native: { evidence } }, {}, {}),
    /single-image edit workflow/,
  );
});

test('the historical FLUX.2-dev full-run selection compares every immutable file across a new cache install', () => {
  const a = selections.find((row) => row.repoId === 'black-forest-labs/FLUX.2-dev');
  const { originalInstall, templateId, taskId, proofLockHash } = a.v2Baseline;
  const revision = a.revision;
  const model = {
    repoId: a.repoId,
    selectedRevision: revision,
    modelRevision: a.repoId + '@' + revision,
    fingerprint: originalInstall.fingerprint,
    revisions: [{ hash: revision, size: originalInstall.size, lastModified: 1795615377 }],
  };
  const newer = structuredClone(model);
  newer.revisions[0].lastModified++;
  const baseline = {
    format: 'modiff.live-proof.provenance.v2',
    models: modelSetIdentity([model]),
    template: { id: templateId },
    taskId,
    proofLockHash,
  };
  const proof = {
    models: modelSetIdentity([newer]),
    resourceNativeModularSession: {},
    resourceInstall: structuredClone(originalInstall),
    resourceSnapshotInventory: {
      repoId: a.repoId,
      revision,
      files: a.files.map(([name, size, sha256]) => ({ name, size, sha256 })),
    },
  };
  assert.equal(a.files.length, 35);
  assert.equal(originalInstall.size, 112823045100);
  assert.ok(sameRetainedInstalledSnapshot(baseline, proof));
  for (const mutate of [
    (b) => {
      b.template.id += '-other';
    },
    (b) => {
      b.taskId += '-other';
    },
    (b) => {
      b.proofLockHash += 'a';
    },
    (_b, p) => {
      delete p.resourceNativeModularSession;
    },
    (_b, p) => {
      p.resourceSnapshotInventory.files.pop();
    },
    (_b, p) => {
      p.resourceSnapshotInventory.files[0].sha256 = '0'.repeat(64);
    },
    (_b, p) => {
      p.resourceInstall.classes.pop();
    },
  ]) {
    const b = structuredClone(baseline),
      p = structuredClone(proof);
    mutate(b, p);
    assert.equal(sameRetainedInstalledSnapshot(b, p), false);
  }
});

const backendRoot = resolve(process.env.MODIFF_BACKEND_DIR ?? '../MoDiff');

test('Krea compares the exact registered reference and independently audited install between hosts', () => {
  const selection = selections.find((row) => row.repoId === 'black-forest-labs/FLUX.1-Krea-dev');
  const v2 = selection.v2Baseline;
  const { repoId, revision } = selection;
  const model = {
    repoId,
    selectedRevision: revision,
    modelRevision: repoId + '@' + revision,
    fingerprint: v2.originalInstall.fingerprint,
    revisions: [{ hash: revision, size: v2.originalInstall.size, lastModified: 1796145777 }],
  };
  const baseline = {
    format: 'modiff.live-proof.provenance.v2',
    taskId: v2.taskId,
    template: { id: v2.templateId },
    proofLockHash: v2.proofLockHash,
    models: modelSetIdentity([model]),
  };
  const installed = structuredClone(model);
  installed.revisions[0].lastModified++;
  const candidate = {
    models: modelSetIdentity([installed]),
    resourceReferenceSha256: v2.referenceSha256,
    resourceInstall: structuredClone(v2.originalInstall),
    resourceSnapshotInventory: {
      repoId,
      revision,
      files: selection.files.map(([name, size, sha256]) => ({ name, size, sha256 })),
    },
  };
  assert.equal(selection.files.length, 26);
  assert.ok(sameRetainedInstalledSnapshot(baseline, candidate));
  for (const change of [
    (p) => {
      delete p.resourceReferenceSha256;
    },
    (p) => {
      p.resourceReferenceSha256 = 'sha256:' + 'f'.repeat(64);
    },
    (p) => {
      p.resourceInstall.fingerprint = 'wrong';
    },
    (p) => {
      p.resourceSnapshotInventory.files[0].size++;
    },
    (p) => {
      p.routeBinding = { outsideOriginal: true };
    },
  ]) {
    const p = structuredClone(candidate);
    change(p);
    assert.equal(sameRetainedInstalledSnapshot(baseline, p), false);
  }
});
const releasePath = resolve(backendRoot, 'data/release-contract.v1.json');
const receiptsPath = resolve(backendRoot, 'data/qualification/release/canonical-workflow-run-receipts.v1.json');
for (const [id, hash, bytes] of [
  ['joy_plus_lavender_on_limestone', '0a41a9c56b98945e60c96ef796660c35b2cab7bf0b36d5e84ab0d97ef97f0a5a', 624887],
  ['chroma_alpine_block_print', '88290a96bc8d52f11f2d1e3c0c0e04c2027661816e54b57d7d4739d731ca1e75', 1509971],
  ['qwen_2511_pale_amber_on_limestone', '0a41a9c56b98945e60c96ef796660c35b2cab7bf0b36d5e84ab0d97ef97f0a5a', 624887],
  ['qwen_cobalt_on_charcoal_slate', '0a41a9c56b98945e60c96ef796660c35b2cab7bf0b36d5e84ab0d97ef97f0a5a', 624887],
])
  test(
    `the retained ${id} binds original file bytes to its executable edit input`,
    {
      skip: !existsSync(receiptsPath) || !existsSync(releasePath),
    },
    async (t) => {
      const template = JSON.parse(readFileSync(releasePath, 'utf8')).templates.find((row) => row.id === id);
      const receipt = JSON.parse(readFileSync(receiptsPath, 'utf8')).receipts.find(
        (row) => row.workflowId === template?.canonicalWorkflowId,
      );
      if (!receipt || !existsSync(resolve(backendRoot, receipt.evidencePath)))
        return t.skip('Saved capture unavailable');
      const baseline = await readResourceWorkloadBaseline({ clientRoot: resolve('.'), backendRoot, template });
      assert.equal(baseline.inputs.count, 1);
      assert.equal(baseline.inputs.items[0].role, 'reference_image_1');
      assert.equal(baseline.inputs.items[0].contentHash, 'sha256:bytes:' + hash);
      assert.equal(baseline.inputs.items[0].byteSize, bytes);
      assertRetainedResourceGraph(baseline, baseline.graph.canonicalGraph, baseline.inputs.items);
      const wrong = structuredClone(baseline.graph.canonicalGraph);
      wrong.nodes.find((node) => node.action === 'Edit').params.image.sourceKey = 'mask';
      assert.throws(() => assertRetainedResourceGraph(baseline, wrong, baseline.inputs.items), /directly consume/);
    },
  );

test('the Qwen edit snapshot retains repeated processor/tokenizer bodies at every original pathname', () => {
  const repoId = 'Qwen/Qwen-Image-Edit';
  const revision = 'ac7f9318f633fc4b5778c59367c8128225f1e3de';
  const selected = selections.find((item) => item.repoId === repoId && item.revision === revision);
  const size = 57718794542;
  const fingerprint = 'sha256:796b9ead56326e9eeb667ed9c2508a70d8ba472f3f68e24fbe6967a26c1bd0a4';
  const model = {
    repoId,
    fingerprint,
    selectedRevision: revision,
    modelRevision: repoId + '@' + revision,
    revisions: [{ hash: revision, size, lastModified: 1794250751 }],
  };
  const resourceInstall = { repoId, fingerprint, revision, size, classes: ['QwenImageEditPipeline'] };
  const baseline = {
    format: 'modiff.reviewed-resource-workload.v1',
    models: modelSetIdentity([model]),
    resourceInstall,
  };
  const newModel = structuredClone(model);
  newModel.revisions[0].lastModified++;
  const candidate = {
    models: modelSetIdentity([newModel]),
    resourceInstall,
    resourceSnapshotInventory: {
      repoId,
      revision,
      files: selected.files.map(([name, size, sha256]) => ({ name, size, sha256 })),
    },
  };
  assert.equal(baseline.models.hash, selected.originalModelSetHash);
  const files = candidate.resourceSnapshotInventory.files;
  assert.equal(files.length, 39);
  assert.equal(
    files.reduce((total, f) => total + f.size, 0),
    57720467613,
  );
  assert.ok(sameRetainedInstalledSnapshot(baseline, candidate));
  const a = files.find((f) => f.name === 'processor/merges.txt');
  const b = files.find((f) => f.name === 'tokenizer/merges.txt');
  assert.equal(a.sha256, b.sha256);
  candidate.resourceSnapshotInventory.files = files.filter((f) => f !== a);
  assert.equal(sameRetainedInstalledSnapshot(baseline, candidate), false);
});

test('the Qwen 2511 edit inventory is a separate 35-file checkpoint', () => {
  const selection = selections.find((row) => row.repoId === 'Qwen/Qwen-Image-Edit-2511');
  assert.equal(selection.revision, '6f3ccc0b56e431dc6a0c2b2039706d7d26f22cb9');
  assert.equal(
    selection.originalModelSetHash,
    'sha256:model-set-v1:a3070856709b822f672250ecc269849d1b2218f2de5c2b95f96dc122f831b910',
  );
  const unique = new Map(selection.files.map(([, size, hash]) => [hash, size]));
  assert.equal(selection.files.length, 35);
  assert.equal(
    [...unique.values()].reduce((n, v) => n + v, 0),
    57718790382,
  );
});

test('the integrated FLUX guide checkpoints preserve distinct transformer weights and exact installs', () => {
  const cases = [
    [
      'FLUX.1-Canny-dev',
      '27c3d8bdc17509b47cf4fd9ba25ab1c7508a69a2',
      'bdf5e2799d902e6a9c94ad9b564c3c2eaff2fe87abaaa91862d86a3becc0c24a',
      43685182867,
    ],
    [
      'FLUX.1-Depth-dev',
      'fb5e9b1bae41b8c8adcea4ea2a87b74dd298f07a',
      'df2674a125b05e808f167db585d14dc7059a6eb5cdc9a6613df2a3ab8a206538',
      43685183091,
    ],
  ];
  const weights = [];
  for (const [model, pin, originalSet, bytes] of cases) {
    const repoId = 'black-forest-labs/' + model;
    const selection = selections.find((entry) => entry.repoId === repoId && entry.revision === pin);
    assert.equal(selection.originalModelSetHash, 'sha256:model-set-v1:' + originalSet);
    assert.equal(selection.files.length, 28);
    assert.equal(new Set(selection.files.map(([name]) => name)).size, 28);
    const unique = new Map(selection.files.map(([, size, hash]) => [hash, size]));
    assert.equal(
      [...unique.values()].reduce((total, size) => total + size, 0),
      bytes,
    );
    weights.push(selection.files.filter(([name]) => name.startsWith('transformer/') && name.endsWith('.safetensors')));
  }
  assert.ok(weights[0].length >= 3);
  assert.deepEqual(
    weights[0].map(([name]) => name),
    weights[1].map(([name]) => name),
  );
  assert.ok(weights[0].every(([, , hash], i) => hash !== weights[1][i][2]));
});
