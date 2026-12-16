import assert from 'node:assert/strict';
import test from 'node:test';
import { layerComparisonMode } from './native-layer-resource-observations.mjs';
const original = {
  nodes: {
    load: {
      module: 'modules.DiffusersImage',
      action: 'LoadPipeline',
      params: { auto_offload: { value: true }, offload_mode: { value: 'model_cpu' } },
    },
    recipe: {
      module: 'modules.DiffusersRuntime',
      action: 'DiffusersExecutionRecipe',
      params: { offload_mode: { value: 'model_cpu' } },
    },
    split: {
      module: 'modules.DiffusersImage',
      action: 'LayerDecompose',
      params: { layers: { value: 4 }, image: { sourceId: 'load', sourceKey: 'original' } },
    },
  },
  paths: [['load', 'recipe', 'split']],
};
function candidate(mode) {
  const r = structuredClone(original);
  r.nodes.load.params.offload_mode.value = mode;
  r.nodes.load.params.auto_offload.value = mode !== 'none';
  r.nodes.recipe.params.offload_mode.value = mode;
  return r;
}
test('layer resource comparison preserves every setting and binding outside placement', () => {
  for (const mode of ['none', 'sequential_cpu']) assert.equal(layerComparisonMode(candidate(mode), original), mode);
  for (const change of [
    (r) => (r.nodes.split.params.layers.value = 3),
    (r) => (r.nodes.split.params.image.sourceKey = 'other'),
    (r) => (r.nodes.recipe.params.offload_mode.value = 'group_disk'),
    (r) => (r.nodes.load.params.auto_offload.value = true),
    (r) => r.paths[0].reverse(),
  ]) {
    const r = candidate('none');
    change(r);
    assert.throws(() => layerComparisonMode(r, original));
  }
});
