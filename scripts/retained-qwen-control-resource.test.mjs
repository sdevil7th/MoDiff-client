import assert from 'node:assert/strict';
import test from 'node:test';
import { retainedQwenControlModels, checkQwenControlSampler } from './retained-qwen-control-resource.mjs';

const adapter = {
  repoId: 'InstantX/Qwen-Image-ControlNet-Union',
  revision: 'b13036f066d6dee7c20513e263d3d673055e9de8',
};
const base = { repoId: 'Qwen/Qwen-Image-2512', revision: '25468b98e3276ca6700de15c6628e51b7de54a26' };
const val = (value) => ({ value }),
  select = (repoId) => val({ source: 'hub', value: repoId });
const graph = () => ({
  nodes: [
    {
      module: 'modules.DiffusersImage',
      action: 'LoadPipeline',
      params: {
        pipeline_class: val('QwenImageControlNetPipeline'),
        mode: val('control_image'),
        model_id: select(base.repoId),
        revision: val(base.revision),
        conditioning_model_id: select(adapter.repoId),
        conditioning_revision: val(adapter.revision),
      },
    },
  ],
});
const installed = (p) => ({
  error: false,
  source: 'modiff-backend',
  models: [
    {
      ...p,
      installed: true,
      complete: true,
      repairRequired: false,
      missingFiles: [],
      corruptFiles: [],
      classNames: ['Example'],
      installReason: 'complete',
      selectedRevision: p.revision,
      modelRevision: p.repoId + '@' + p.revision,
      fingerprint: 'sha256:' + '7'.repeat(64),
      size: 999,
      revisions: [{ hash: p.revision, size: 999, lastModified: 100 }],
    },
  ],
});
test('control checkpoint selection follows its pinned loader fields even when the adapter appears first', () => {
  const actual = retainedQwenControlModels(graph(), [adapter, base], [installed(adapter), installed(base)]);
  assert.deepEqual(
    actual.map((m) => m.resourceInstall.repoId),
    [base.repoId, adapter.repoId],
  );
  assert.throws(() => retainedQwenControlModels(graph(), [base, base], [installed(adapter), installed(base)]));
  assert.throws(() => retainedQwenControlModels(graph(), [adapter, base], [installed(base), installed(base)]));
  const swapped = graph();
  swapped.nodes[0].params.conditioning_model_id = select(base.repoId);
  assert.throws(() => retainedQwenControlModels(swapped, [adapter, base], [installed(adapter), installed(base)]));
  const overridden = graph();
  overridden.nodes[0].params.conditioning_revision.sourceId = 'override';
  assert.throws(() => retainedQwenControlModels(overridden, [adapter, base], [installed(adapter), installed(base)]));
});
test('requires observed control strength, guidance window and true CFG during generation', () => {
  const values = {
    conditioning_scale: 0.9,
    control_guidance_start: 0.1,
    control_guidance_end: 0.8,
    max_sequence_length: 512,
    negative_prompt: 'blur',
  };
  const node = {
    action: 'ControlGenerate',
    params: Object.fromEntries(Object.entries({ ...values, guidance_scale: 4.5 }).map(([k, v]) => [k, val(v)])),
  };
  const observed = {
    fields: Object.fromEntries(
      Object.entries({ ...values, true_cfg_scale: 4.5 }).map(([k, v]) => [k, { source: 'literal', value: v }]),
    ),
  };
  checkQwenControlSampler(node, observed);
  for (const key of Object.keys(observed.fields)) {
    const missing = structuredClone(observed);
    delete missing.fields[key];
    assert.throws(() => checkQwenControlSampler(node, missing));
  }
});
