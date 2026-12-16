import assert from 'node:assert/strict';
import test from 'node:test';
import { checkWanVideoStageBindings } from './retained-wan-video-stages.mjs';

const stages = ['LoadPipeline', 'EncodeInputs', 'Denoise', 'DecodeLatents'];
const link = (sourceId, sourceKey) => ({ sourceId, sourceKey });
function example() {
  const pipeline = link('LoadPipeline', 'pipeline');
  const fields = [
    { pipeline_class: { value: 'WanPipeline' } },
    { pipeline },
    { pipeline, encoded_inputs: link('EncodeInputs', 'encoded_inputs') },
    { pipeline, latents: link('Denoise', 'latents_out'), latent_binding: link('Denoise', 'latent_binding') },
  ];
  return {
    paths: [[...stages]],
    nodes: stages.map((action, i) => ({
      key: action,
      module: 'modules.DiffusersVideo',
      action,
      params: structuredClone(fields[i]),
    })),
  };
}

test('the approved split Wan graph consumes the encoded and denoised results on a single path', () => {
  assert.equal(checkWanVideoStageBindings(example()).action, 'LoadPipeline');
  for (const change of [
    (g) => (g.paths = [stages.slice(0, 2), stages.slice(2)]),
    (g) => g.paths[0].reverse(),
    (g) => (g.nodes[2].params.encoded_inputs.sourceKey = 'video_out'),
    (g) => (g.nodes[3].params.latents.sourceId = 'EncodeInputs'),
    (g) => (g.nodes[3].params.latent_binding.sourceKey = 'latents_out'),
    (g) => (g.nodes[3].params.pipeline.sourceId = 'another loader'),
    (g) => g.nodes.push(structuredClone(g.nodes[0])),
    (g) => (g.nodes[0].params.pipeline_class.value = 'WanVACEPipeline'),
  ]) {
    const g = example();
    change(g);
    assert.throws(() => checkWanVideoStageBindings(g));
  }
});
