import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { modelSetIdentity, sha256Value } from './live-proof-provenance.mjs';
import { checkedArtifactInventory, sameResourceComponentSnapshots } from './resource-component-snapshots.mjs';

const [anchor] = JSON.parse(readFileSync(new URL('./resource-component-anchors.json', import.meta.url), 'utf8'));
const rootExtras = new Set(['editing.jpg', 'others.jpg', 'realism.jpg', 'flux-2-klein-4b.safetensors']);

function pair() {
  const { repoId, revision, baselineModelSetHash } = anchor;
  const modelIndex =
    JSON.stringify(
      {
        _class_name: 'Flux2KleinPipeline',
        _diffusers_version: '0.37.0.dev0',
        is_distilled: true,
        scheduler: ['diffusers', 'FlowMatchEulerDiscreteScheduler'],
        text_encoder: ['transformers', 'Qwen3ForCausalLM'],
        tokenizer: ['transformers', 'Qwen2TokenizerFast'],
        transformer: ['diffusers', 'Flux2Transformer2DModel'],
        vae: ['diffusers', 'AutoencoderKLFlux2'],
      },
      null,
      2,
    ) + '\n';
  const allFiles = anchor.files.map(([name, size, sha256]) => ({ name, size, sha256 }));
  const retained = allFiles.filter((file) => !rootExtras.has(file.name));
  const baseHash = baselineModelSetHash,
    newHash = 'sha256:model-set-v1:' + '2'.repeat(64);
  function proof(files, hash, lastModified) {
    const modelRevision = repoId + '@' + revision;
    const model = {
      repoId,
      selectedRevision: revision,
      modelRevision,
      revisions: [{ hash: revision, size: files.reduce((sum, f) => sum + f.size, 0), lastModified }],
      fingerprint: 'sha256:' + '3'.repeat(64),
    };
    const values = {
      repo_id: { source: 'hub', value: repoId },
      reviewed_variant: repoId,
      revision,
      workflow_id: 'text2image',
      weight_format: 'native',
      weight_loading_mode: 'cpu',
      trust_remote_code: false,
      model_type: 'Flux2KleinModularPipeline',
    };
    const params = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, { value }]));
    return {
      model,
      models: { count: 1, hash, revisionLock: modelRevision, commitLock: modelRevision, items: [model] },
      graph: {
        canonicalGraph: {
          nodes: [
            { module: 'modules.ModularDiffusers', action: 'ModelsLoader', params },
            ...['EncodePrompt', 'Denoise', 'DecodeLatents'].map((action) => ({
              module: 'modules.ModularDiffusers',
              action,
            })),
            { module: 'modules.Image', action: 'Preview' },
          ],
        },
      },
    };
  }
  const baseline = proof(retained, baseHash, 100),
    candidate = proof(allFiles, newHash, 200);
  candidate.resourceComponentSnapshots = {
    schemaVersion: 1,
    modelIndex,
    baseline: { modelSetHash: baseHash, files: structuredClone(retained) },
    candidate: { modelSetHash: newHash, files: structuredClone(allFiles) },
  };
  return [baseline, candidate];
}

test('matches independent pinned Hub files and the archived baseline subset for the native component loader', () => {
  const [baseline, candidate] = pair();
  assert.equal(sameResourceComponentSnapshots(baseline, candidate), true);
});

test('compares a freshly hashed whole snapshot with the historical saved body digest', () => {
  const [baseline, candidate] = pair();
  const files = [
    { path: 'model_index.json', bytes: 16, sha256: 'a'.repeat(64) },
    { path: 'transformer/weights.safetensors', bytes: 32, sha256: 'b'.repeat(64) },
  ];
  baseline.model.fingerprint = sha256Value('artifact-body-set-v1', files);
  for (const p of [baseline, candidate]) {
    p.model.revisions[0].size = 48;
    p.models = modelSetIdentity([p.model]);
  }
  candidate.taskId = 'live-task';
  delete candidate.resourceComponentSnapshots;
  candidate.resourceArtifactSnapshot = {
    schemaVersion: 1,
    taskId: candidate.taskId,
    modelSetHash: candidate.models.hash,
    modelRevision: candidate.model.modelRevision,
    files,
  };
  assert.equal(sameResourceComponentSnapshots(baseline, candidate), true);
  for (const change of [
    (p) => {
      p.resourceArtifactSnapshot.files[1].sha256 = 'c'.repeat(64);
    },
    (p) => {
      p.resourceArtifactSnapshot.files.pop();
    },
    (p) => {
      p.resourceArtifactSnapshot.files.reverse();
    },
    (p) => {
      p.resourceArtifactSnapshot.taskId = 'other-task';
    },
    (p) => {
      p.resourceArtifactSnapshot.modelSetHash = baseline.models.hash;
    },
    (p) => {
      p.resourceArtifactSnapshot.modelRevision = 'other/repository';
    },
    (p) => {
      p.model.revisions[0].size = 47;
    },
    (p) => {
      p.model.repoId = 'other/repository';
    },
    (p) => {
      p.models.items.push(structuredClone(p.model));
    },
  ]) {
    const invalid = structuredClone(candidate);
    change(invalid);
    assert.equal(sameResourceComponentSnapshots(baseline, invalid), false);
  }
});

test('rejects even identically forged file hashes on both sides', () => {
  const [baseline, candidate] = pair();
  for (const side of ['baseline', 'candidate']) {
    candidate.resourceComponentSnapshots[side].files.find(
      (f) => f.name === 'transformer/diffusion_pytorch_model.safetensors',
    ).sha256 = 'f'.repeat(64);
  }
  assert.equal(sameResourceComponentSnapshots(baseline, candidate), false);
});

test('accepts physical Hub bytes only when duplicate bodies exactly account for the difference', () => {
  const files = [
    { path: 'a/config.json', bytes: 16, sha256: 'a'.repeat(64) },
    { path: 'b/config.json', bytes: 16, sha256: 'a'.repeat(64) },
    { path: 'c/weights.safetensors', bytes: 24, sha256: 'b'.repeat(64) },
  ];
  function captured(inventory = files, measuredSize = 40) {
    const [baseline, candidate] = pair();
    baseline.model.fingerprint = sha256Value('artifact-body-set-v1', inventory);
    baseline.model.revisions[0].size = inventory.reduce((sum, file) => sum + file.bytes, 0);
    candidate.model.revisions[0].size = measuredSize;
    for (const proof of [baseline, candidate]) proof.models = modelSetIdentity([proof.model]);
    candidate.taskId = 'fresh-task';
    candidate.resourceArtifactSnapshot = {
      schemaVersion: 1,
      taskId: candidate.taskId,
      modelSetHash: candidate.models.hash,
      modelRevision: candidate.model.modelRevision,
      files: structuredClone(inventory),
    };
    return [baseline, candidate];
  }
  assert.equal(sameResourceComponentSnapshots(...captured()), true);
  const [original, current] = captured();
  const inventory = {
    repoId: current.model.repoId,
    revision: current.model.selectedRevision,
    files: files.map(({ path: name, bytes: size, sha256 }) => ({ name, size, sha256 })).reverse(),
  };
  assert.deepEqual(checkedArtifactInventory(original, current, inventory), files);
  for (const change of [
    { repoId: 'different/checkpoint' },
    { revision: 'f'.repeat(40) },
    { files: inventory.files.slice(1) },
    { files: [...inventory.files, inventory.files[0]] },
    { files: inventory.files.map((file) => ({ ...file, sha256: '0'.repeat(64) })) },
  ]) {
    assert.throws(() => checkedArtifactInventory(original, current, { ...inventory, ...change }));
  }
  assert.equal(sameResourceComponentSnapshots(...captured(files, 56)), true);
  assert.equal(sameResourceComponentSnapshots(...captured(files, 41)), false);
  const contradictory = structuredClone(files);
  contradictory[1].bytes = 17;
  assert.equal(sameResourceComponentSnapshots(...captured(contradictory, 57)), false);
  const [baseline, candidate] = captured();
  candidate.resourceArtifactSnapshot.files.splice(1, 1);
  assert.equal(sameResourceComponentSnapshots(baseline, candidate), false);
});

test('requires the immutable baseline, original extent and byte-checked index, and actual component loading', () => {
  const cases = {
    'unknown original snapshot': (a, b) => {
      a.models.hash = b.resourceComponentSnapshots.baseline.modelSetHash = 'sha256:model-set-v1:unreviewed';
    },
    'different revision': (_a, b) => {
      b.model.revisions[0].hash = '5'.repeat(40);
    },
    'borrowed VAE': (_a, b) => {
      b.graph.canonicalGraph.nodes[0].params.vae = { sourceId: 'external' };
    },
    'checkpoint loader': (_a, b) => {
      b.graph.canonicalGraph.nodes[0].params.weight_format.value = 'gguf';
    },
    'quant override': (_a, b) => {
      b.graph.canonicalGraph.nodes[0].params.quant_config = { value: 'int4' };
    },
    'different graph': (_a, b) => {
      b.graph.canonicalGraph.nodes.pop();
    },
    'no file evidence': (_a, b) => {
      delete b.resourceComponentSnapshots;
    },
    'changed model index': (_a, b) => {
      b.resourceComponentSnapshots.modelIndex += ' ';
    },
    'missing component': (_a, b) => {
      const files = b.resourceComponentSnapshots.candidate.files;
      const i = files.findIndex((f) => f.name === 'vae/config.json');
      b.model.revisions[0].size -= files[i].size;
      files.splice(i, 1);
    },
    'extra model': (_a, b) => {
      b.models.items.push(b.model);
    },
    'changed source inventory size': (a) => {
      a.model.revisions[0].size++;
    },
    'invented root file': (_a, b) => {
      b.resourceComponentSnapshots.candidate.files.find((f) => f.name === 'realism.jpg').name = 'other.jpg';
    },
    'invented load configuration': (_a, b) => {
      b.resourceComponentSnapshots.candidate.files.find((f) => f.name === 'realism.jpg').name =
        'modular_model_index.json';
    },
  };
  for (const [description, mutate] of Object.entries(cases)) {
    const [a, b] = pair();
    mutate(a, b);
    assert.equal(sameResourceComponentSnapshots(a, b), false, description);
  }
});
