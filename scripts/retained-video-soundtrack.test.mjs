import assert from 'node:assert/strict';
import test from 'node:test';
import { retainedResourceGraphSignature, assertRetainedOffloadSettings } from './retained-resource-baseline.mjs';
import { videoSoundtrackOwners, checkSoundtrackExecution } from './retained-video-soundtrack.mjs';

const field = (value) => ({ value });
const wire = (sourceId, sourceKey) => ({ sourceId, sourceKey });
function graph() {
  const nodes = [];
  const add = (key, module, action, params) => nodes.push({ key, module: 'modules.' + module, action, params });
  for (const [id, module, family] of [
    ['v', 'DiffusersVideo', 'WanTI2VPipeline'],
    ['a', 'DiffusersAudio', 'AceStepPipeline'],
  ]) {
    add(id + 'q', 'DiffusersRuntime', 'PipelineQuantizationConfigV2', { backend: field('none') });
    add(id + 'r', 'DiffusersRuntime', 'DiffusersExecutionRecipe', {
      quantization_config: wire(id + 'q', 'quantization_config'),
      offload_mode: field('model_cpu'),
    });
    add(id + 'l', module, 'LoadPipeline', {
      execution_recipe: wire(id + 'r', 'execution_recipe'),
      pipeline_class: field(family),
      revision: field('a'.repeat(40)),
      device: field('cuda:0'),
      dtype: field('bfloat16'),
      auto_offload: field(true),
      offload_mode: field('model_cpu'),
      model_id: field({ source: 'hub', value: family }),
    });
    add(id + 'g', module, 'Generate', {
      pipeline: wire(id + 'l', 'pipeline'),
      seed: field(15),
      ...(id === 'a'
        ? {
            lyrics: field(''),
            prompt: field('guitar'),
            audio_duration: field(12),
            num_inference_steps: field(8),
            guidance_scale: field(1),
            sample_rate: field(48000),
          }
        : {}),
    });
  }
  add('fit', 'Audio', 'FitDuration', { audio: wire('ag', 'audio') });
  add('out', 'Video', 'ExportWithAudio', { audio: wire('fit', 'output'), video: wire('vg', 'video_out') });
  return { nodes, paths: [nodes.map((n) => n.key)] };
}

test('only video placement can vary when a reviewed graph also contains a soundtrack', () => {
  const source = graph(),
    before = retainedResourceGraphSignature(source, true);
  assert.throws(() => retainedResourceGraphSignature(source));
  const { primary, soundtrack } = videoSoundtrackOwners(source);
  primary.loader.params.offload_mode.value = 'none';
  primary.loader.params.auto_offload.value = false;
  primary.recipe.params.offload_mode.value = 'none';
  assert.equal(retainedResourceGraphSignature(source, true), before);
  assertRetainedOffloadSettings(source, { dtype: 'bfloat16', offloadMode: 'none', quantizationMode: 'none' }, true);
  soundtrack.sampler.params.seed.value++;
  assert.notEqual(retainedResourceGraphSignature(source, true), before);
  soundtrack.recipe.params.offload_mode.value = 'none';
  assert.throws(() => retainedResourceGraphSignature(source, true));
});

test('rejects swapped or shared owners, bypassed audio fitting and a nonexecuted video connection', () => {
  for (const mutate of [
    ({ soundtrack }) => {
      soundtrack.loader.params.execution_recipe = wire('vr', 'execution_recipe');
    },
    ({ soundtrack }) => {
      soundtrack.recipe.params.quantization_config = wire('vq', 'quantization_config');
    },
    ({ bus }) => {
      bus.params.audio = wire('ag', 'audio');
    },
    ({ bus }) => {
      bus.params.video = wire('ag', 'video_out');
    },
  ]) {
    const g = graph();
    mutate(videoSoundtrackOwners(g));
    assert.throws(() => videoSoundtrackOwners(g));
  }
  const g = graph();
  g.paths[0].reverse();
  assert.throws(() => videoSoundtrackOwners(g));
});

test('requires fresh execution and effective model, audio generation and placement fields from the correct branches', () => {
  const g = graph(),
    request = { nodes: Object.fromEntries(g.nodes.map((n) => [n.key, n])), paths: g.paths };
  const observations = {
    nodes: g.nodes.map((n) => {
      const fields = Object.fromEntries(
        Object.entries(n.params)
          .filter(([, p]) => Object.hasOwn(p, 'value'))
          .map(([k, p]) => [k, { source: 'literal', value: k === 'model_id' ? p.value.value : p.value }]),
      );
      if (n.key === 'ag') fields.output_type = { source: 'literal', value: 'pt' };
      return { module: n.module, action: n.action, nodeId: n.key, fields };
    }),
  };
  const events = g.nodes.map((n) => ({
    type: 'executed',
    node: n.key,
    status: 'succeeded',
    hasChanged: true,
    executionTime: { last: 1 },
  }));
  assert.deepEqual(checkSoundtrackExecution(request, observations, events).offload_mode, {
    source: 'literal',
    value: 'model_cpu',
  });
  for (const id of ['al', 'ag', 'fit', 'out']) {
    const missing = events.filter((e) => e.node !== id);
    assert.throws(() => checkSoundtrackExecution(request, observations, missing));
  }
  const cache = structuredClone(events);
  cache.find((e) => e.node === 'ag').hasChanged = false;
  assert.throws(() => checkSoundtrackExecution(request, observations, cache));
  const wrong = structuredClone(observations);
  wrong.nodes.find((n) => n.nodeId === 'ag').fields.seed.value = 16;
  assert.throws(() => checkSoundtrackExecution(request, wrong, events));
});
