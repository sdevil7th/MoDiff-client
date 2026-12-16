import assert from 'node:assert/strict';
import { retainedBranchCheckpoints } from './retained-resource-snapshots.mjs';

export const qwenControlImageRoute = {
  action: 'ControlGenerate',
  roles: [{ role: 'control_image', socket: 'control_image' }],
};
const family = 'QwenImageControlNetPipeline';
const adapter = {
  repoId: 'InstantX/Qwen-Image-ControlNet-Union',
  revision: 'b13036f066d6dee7c20513e263d3d673055e9de8',
};
export function retainedQwenControlModels(graph, projected, installs) {
  const owners = graph.nodes.filter((n) => n.module === 'modules.DiffusersImage' && n.action === 'LoadPipeline');
  assert.equal(owners.length, 1);
  const p = owners[0].params;
  assert.equal(p.pipeline_class.value, family);
  assert.equal(p.mode.value, 'control_image');
  const pin = (model, revision) => {
    assert.ok(!p[model].sourceId && !p[revision].sourceId);
    assert.equal(p[model].value.source, 'hub');
    return { repoId: p[model].value.value, revision: p[revision].value };
  };
  const base = pin('model_id', 'revision'),
    control = pin('conditioning_model_id', 'conditioning_revision');
  assert.deepEqual(control, adapter);
  assert.equal(base.repoId, 'Qwen/Qwen-Image-2512');
  return retainedBranchCheckpoints([base, control], projected, installs);
}

export function checkQwenControlSampler(node, observation) {
  assert.equal(node.action, qwenControlImageRoute.action);
  const field = (name, value) => assert.deepEqual(observation.fields[name], { source: 'literal', value });
  for (const name of [
    'conditioning_scale',
    'control_guidance_start',
    'control_guidance_end',
    'max_sequence_length',
    'negative_prompt',
  ]) {
    assert.ok(!node.params[name].sourceId);
    field(name, node.params[name].value);
  }
  field('true_cfg_scale', node.params.guidance_scale.value);
}
