import assert from 'node:assert/strict';
import test from 'node:test';
import { sha256Value } from './live-proof-provenance.mjs';
import { normalizedResourceInputGraph, sameResourceFileInputWorkload } from './resource-file-inputs.mjs';

function capture(file, role = 'source_video') {
  const items = [{ role, path: file, byteSize: 42, contentHash: 'sha256:bytes:' + 'a'.repeat(64) }];
  const hash = sha256Value('input-artifacts-v1', items);
  const graph = {
    nodes: [
      {
        key: 'load',
        module: 'modules.Video',
        action: 'Load',
        params: { file: { display: 'filebrowser', value: file } },
      },
      {
        key: 'normalize',
        module: 'modules.VideoConditioning',
        action: 'Normalize',
        params: { video: { sourceId: 'load', sourceKey: 'video' } },
      },
      {
        key: 'encode',
        module: 'modules.DiffusersVideo',
        action: 'EncodeInputs',
        params: { video: { sourceId: 'normalize', sourceKey: 'output' } },
      },
      {
        key: 'generate',
        module: 'modules.DiffusersVideo',
        action: 'Denoise',
        params: { encoded_inputs: { sourceId: 'encode', sourceKey: 'encoded_inputs' } },
      },
    ],
    paths: [['load', 'normalize', 'encode', 'generate']],
  };
  return {
    proof: { inputs: { items, count: 1, hash }, inputArtifactsHash: hash },
    workload: { graph, inputArtifactsHash: hash, steps: 8 },
  };
}

test('recognizes a moved single file only when the unchanged native graph consumes the same role and exact bytes', () => {
  const before = capture('@data/videos/original.mp4'),
    after = capture('/other/volume/source.mp4', 'sourceVideo');
  const accept = (a, b) => sameResourceFileInputWorkload(a.proof, b.proof, a.workload, b.workload);
  assert.equal(accept(before, after), true);
  for (const mutate of [
    (g) => {
      delete g.nodes[1].params.video;
    },
    (g) => {
      g.nodes[2].params.video.sourceId = 'load';
    },
    (g) => {
      g.nodes[3].params.encoded_inputs.sourceKey = 'unrelated';
    },
    (g) => {
      g.paths = [['load', 'normalize', 'encode'], ['generate']];
    },
  ]) {
    const first = structuredClone(before),
      second = structuredClone(after);
    mutate(first.workload.graph);
    mutate(second.workload.graph);
    assert.equal(accept(first, second), false, 'Matching unused inputs do not establish a sampled workload.');
  }
  for (const change of [
    { role: 'control_video' },
    { byteSize: 43 },
    { contentHash: 'sha256:bytes:' + 'b'.repeat(64) },
  ]) {
    const changed = structuredClone(after);
    Object.assign(changed.proof.inputs.items[0], change);
    const hash = sha256Value('input-artifacts-v1', changed.proof.inputs.items);
    changed.proof.inputArtifactsHash = changed.proof.inputs.hash = changed.workload.inputArtifactsHash = hash;
    assert.equal(accept(before, changed), false);
  }
  for (const mutate of [
    (p) => {
      p.proof.inputs.items[0].byteSize++;
    },
    (p) => {
      p.proof.inputs.items[0].contentHash = 'sha256:bytes:' + 'b'.repeat(64);
    },
    (p) => {
      p.proof.inputs.items[0].role = 'mask_video';
    },
    (p) => {
      p.workload.graph.nodes[0].params.file.value = 'unrelated.mp4';
    },
    (p) => {
      p.workload.graph.nodes[0].params.file.sourceId = 'override';
    },
    (p) => {
      p.workload.graph.nodes.push(structuredClone(p.workload.graph.nodes[0]));
    },
    (p) => {
      p.workload.graph.paths[0].reverse();
    },
    (p) => {
      p.workload.steps++;
    },
    (p) => {
      p.proof.inputs.hash = 'other';
    },
    (p) => {
      p.proof.inputs.items.push(p.proof.inputs.items[0]);
    },
  ]) {
    const changed = structuredClone(after);
    mutate(changed);
    assert.equal(accept(before, changed), false);
  }
});

test('an integrated video generator must use the exact normalized source on one execution path', () => {
  const original = capture('@data/videos/tram.mp4');
  const input = original.proof.inputs.items[0];
  const graph = original.workload.graph;
  graph.nodes.splice(2, 1);
  graph.nodes[2].action = 'Generate';
  graph.nodes[2].params = { video: { sourceId: 'normalize', sourceKey: 'output' } };
  graph.paths = [['load', 'normalize', 'generate']];
  assert.equal(normalizedResourceInputGraph(graph, input).nodes[0].params.file.value, input.contentHash);
  assert.equal(graph.nodes[0].params.file.value, input.path);
  assert.equal(normalizedResourceInputGraph(graph, { ...input, role: 'control_video' }), null);
  for (const edit of [
    (g) => {
      g.nodes[2].params.control_video = g.nodes[2].params.video;
      delete g.nodes[2].params.video;
    },
    (g) => {
      g.nodes[1].params.video.sourceKey = 'thumbnail';
    },
    (g) => {
      g.nodes[2].params.video.sourceKey = 'mask';
    },
    (g) => {
      g.paths = [['load', 'normalize'], ['generate']];
    },
    (g) => {
      g.paths[0].reverse();
    },
  ]) {
    const wrong = structuredClone(graph);
    edit(wrong);
    assert.equal(normalizedResourceInputGraph(wrong, input), null);
  }
});

test('relocated mask and reference must supply both inputs to the same executed image sampler', () => {
  function captured(folder) {
    const socket = (sourceId, sourceKey) => ({ sourceId, sourceKey });
    const items = [
      { role: 'maskImage', path: folder + '/mask.png', byteSize: 22, contentHash: 'sha256:bytes:' + 'a'.repeat(64) },
      {
        role: 'referenceImages[0]',
        path: folder + '/source.png',
        byteSize: 33,
        contentHash: 'sha256:bytes:' + 'b'.repeat(64),
      },
    ];
    const hash = sha256Value('input-artifacts-v1', items);
    const nodes = items.map((item, index) => ({
      key: ['mask', 'source'][index],
      module: 'modules.Image',
      action: 'Load',
      params: { file: { display: 'filebrowser', value: [item.path] } },
    }));
    nodes.push(
      {
        key: 'vae',
        module: 'modules.ModularDiffusers',
        action: 'ImageEncode',
        params: { image: socket('source', 'image'), mask_image: socket('mask', 'image') },
      },
      {
        key: 'sample',
        module: 'modules.ModularDiffusers',
        action: 'Denoise',
        params: { image_latents: socket('vae', 'image_latents'), route_state_in: socket('vae', 'route_state_out') },
      },
    );
    const graph = { nodes, paths: [['source', 'mask', 'vae', 'sample']] };
    return {
      proof: { inputs: { items, count: 2, hash }, inputArtifactsHash: hash },
      workload: { graph, inputArtifactsHash: hash },
    };
  }
  const check = (edit = () => {}) => {
    const l = captured('@data/images'),
      r = captured('/relocated');
    edit(l.workload.graph);
    edit(r.workload.graph);
    return sameResourceFileInputWorkload(l.proof, r.proof, l.workload, r.workload);
  };
  assert.equal(check(), true);
  const native = (graph) => {
    const [encoder, sampler] = graph.nodes.slice(2);
    const pipeline = { sourceId: 'pipeline', sourceKey: 'pipeline' };
    graph.nodes.push({ key: 'pipeline', module: 'modules.DiffusersImage', action: 'LoadPipeline', params: {} });
    encoder.module = sampler.module = 'modules.DiffusersImage';
    encoder.action = 'EncodeInputs';
    encoder.params.pipeline = pipeline;
    sampler.params = { pipeline, encoded_inputs: { sourceId: encoder.key, sourceKey: 'encoded_inputs' } };
    graph.paths[0].unshift('pipeline');
  };
  assert.equal(check(native), true, 'generic Diffusers mask and image feed one sampler with the same pipeline');
  for (const mutate of [
    (g) => {
      g.nodes[2].params.mask_image.sourceId = 'source';
    },
    (g) => {
      g.nodes[3].params.encoded_inputs.sourceKey = 'thumbnail';
    },
    (g) => {
      g.nodes[3].params.pipeline = { sourceId: 'other', sourceKey: 'pipeline' };
    },
    (g) => {
      g.paths = [['pipeline', 'source', 'vae', 'sample'], ['mask']];
    },
    (g) => {
      g.nodes.push({ ...g.nodes[3], key: 'second-sample' });
    },
  ]) {
    assert.equal(
      check((g) => {
        native(g);
        mutate(g);
      }),
      false,
    );
  }
  for (const edit of [
    (g) => {
      g.nodes[2].params.mask_image.sourceId = 'source';
    },
    (g) => {
      g.nodes[2].params.image.sourceKey = 'thumbnail';
    },
    (g) => {
      g.nodes[3].params.route_state_in.sourceKey = 'image_latents';
    },
    (g) => {
      delete g.nodes[3].params.image_latents;
    },
    (g) => {
      g.paths = [['source', 'vae', 'sample'], ['mask']];
    },
    (g) => {
      g.nodes[0].params.file.sourceId = 'override';
    },
    (g) => {
      g.nodes.push({ ...g.nodes[0], key: 'extra' });
    },
  ])
    assert.equal(check(edit), false);
});
