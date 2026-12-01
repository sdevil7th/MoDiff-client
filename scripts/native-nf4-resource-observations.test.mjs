import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { checkModularNf4Placement } from './modular-nf4-resource.mjs';
import { checkedModularResourceOutput } from './native-modular-resource-session.mjs';
import { verifyNativeNf4ResourceObservation } from './native-nf4-resource-observations.mjs';
import { readCanonicalEvidenceFile } from './release-contract-core.mjs';
import { readResourceWorkloadBaseline } from './retained-resource-baseline.mjs';

test('modular NF4 comparisons require the two materialized models and attached model CPU hooks', () => {
  const packed = (quantizerClass, count) => ({
    quantizerClass,
    isLoadedIn4bit: true,
    linear4bitLayers: count,
    packedNf4Layers: count,
    doubleQuantizedLayers: count,
    computeDtypes: ['torch.bfloat16'],
    packedDevices: ['cpu'],
    modelCpuOffloadTargets: ['cuda:0'],
  });
  const target = { transformer: 846, text_encoder: 358 };
  const placement = {
    schemaVersion: 1,
    source: 'modular-bnb4-loader',
    device: 'cuda:0',
    quantizedComponents: {
      transformer: packed('BnB4BitDiffusersQuantizer', 846),
      text_encoder: packed('Bnb4BitHfQuantizer', 358),
    },
  };
  checkModularNf4Placement(placement, 'cuda:0', target);
  for (const change of [
    (x) => delete x.text_encoder,
    (x) => x.transformer.packedNf4Layers--,
    (x) => x.text_encoder.doubleQuantizedLayers--,
    (x) => (x.text_encoder.modelCpuOffloadTargets = []),
    (x) => (x.transformer.packedDevices = ['cuda:0']),
    (x) => (x.transformer.computeDtypes = ['torch.float16']),
    (x) => (x.transformer.quantizerClass = 'Quantizer'),
  ]) {
    const bad = structuredClone(placement);
    change(bad.quantizedComponents);
    assert.throws(() => checkModularNf4Placement(bad, 'cuda:0', target));
  }
});

const clientRoot = resolve(import.meta.dirname, '..');
const backendRoot = resolve(process.env.MODIFF_BACKEND_DIR ?? join(clientRoot, '../MoDiff'));
const root = join(backendRoot, 'data/qualification/release');
const index = join(root, 'native-nf4-resource-observations.v1.json');
test(
  'the registered Windows NF4 comparison binds the original input, supplier, sampled output and measured placement',
  { skip: !existsSync(index) },
  async () => {
    const context = {
      clientRoot,
      backendRoot,
      templates: JSON.parse(readFileSync(join(backendRoot, 'data/release-contract.v1.json'))).templates,
    };
    for (const ref of JSON.parse(readFileSync(index)).observations) {
      const result = await verifyNativeNf4ResourceObservation(context, ref);
      assert.equal(result.recipe.quantizationMode, 'bnb_4bit');
      const file = readCanonicalEvidenceFile(root, ref),
        desc = JSON.parse(file.bytes);
      const read = (k) => JSON.parse(readCanonicalEvidenceFile(dirname(file.file), desc[k]).bytes);
      const template = context.templates.find((t) => t.id === desc.templateId);
      const base = await readResourceWorkloadBaseline({ ...context, template });
      const payload = { request: read('request'), events: read('events'), raw: read('run'), ack: read('ack') };
      const find = (p, action) => p.raw.outputs[0].resolvedExecutionInputs.nodes.find((n) => n.action === action);
      for (const mutate of [
        (p) => (find(p, 'ModelsLoader').inferencePlacement.quantizedComponents.transformer.modelCpuOffloadTargets = []),
        (p) => (find(p, 'Load').fields.source_hashes.value = ['0'.repeat(64)]),
        (p) => (p.request.nodes[find(p, 'ModelsLoader').nodeId].params.quant_config.sourceKey = 'other'),
        (p) => p.request.nodes[find(p, 'Denoise').nodeId].params.num_inference_steps.value++,
        (p) => (p.events = p.events.filter((e) => e.type !== 'progress')),
      ]) {
        const bad = structuredClone(payload);
        mutate(bad);
        assert.throws(() => checkedModularResourceOutput(bad, base));
      }
    }
  },
);
