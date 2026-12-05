import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canonicalGraphIdentity } from './live-proof-provenance.mjs';
import { checkFirstLastResidentGraph } from './native-flf-resource-observations.mjs';

const original = {
  paths: [['first', 'last', 'loader', 'encode']],
  nodes: {
    first: { module: 'modules.Image', action: 'Load', params: { file: { value: ['@data/images/start.png'] } } },
    last: { module: 'modules.Image', action: 'Load', params: { file: { value: ['@data/images/end.png'] } } },
    loader: {
      module: 'modules.ModularDiffusers',
      action: 'ModelsLoader',
      params: {
        auto_offload: { value: true },
        offload_mode: { value: 'model_cpu' },
        dtype: { value: 'bfloat16' },
        quant_config: { display: 'input' },
      },
    },
    encode: {
      module: 'modules.ModularDiffusers',
      action: 'ImageEncode',
      params: {
        image: { sourceId: 'first', sourceKey: 'image' },
        last_image: { sourceId: 'last', sourceKey: 'image' },
      },
    },
  },
};
test('a resident first/last-frame comparison preserves source roles and all non-resource fields', () => {
  const hash = canonicalGraphIdentity(original).hash;
  const candidate = structuredClone(original);
  candidate.nodes.loader.params.auto_offload.value = false;
  candidate.nodes.loader.params.offload_mode.value = 'none';
  checkFirstLastResidentGraph(candidate, hash);
  for (const change of [
    (g) => (g.nodes.encode.params.last_image.sourceId = 'first'),
    (g) => (g.nodes.first.params.file.value = ['@data/images/end.png']),
    (g) => (g.nodes.loader.params.dtype.value = 'float16'),
    (g) => (g.nodes.loader.params.auto_offload.value = true),
    (g) => (g.nodes.loader.params.quant_config.value = 'nf4'),
    (g) => g.paths[0].reverse(),
  ]) {
    const altered = structuredClone(candidate);
    change(altered);
    assert.throws(() => checkFirstLastResidentGraph(altered, hash));
  }
});
