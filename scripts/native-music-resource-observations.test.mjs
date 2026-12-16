import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { canonicalGraphIdentity } from './live-proof-provenance.mjs';
import { checkMusicPlacement, checkMusicResourceExecution } from './native-music-resource-observations.mjs';

const family = 'MiniMaxMusic3ModularPipeline';
const grouped = {
  language_model: 'group_cpu_leaf',
  rvq_depth_decoder: 'group_cpu_leaf',
  transformer: 'group_cpu_block',
  condition_encoder: 'group_cpu_block',
  vocoder: 'resident',
};
const placement = (components) => ({ schemaVersion: 1, source: 'modular-loader', device: 'cuda:0', components });

const client = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const release = join(client, '..', 'MoDiff', 'data', 'qualification', 'release');
const proof = join(release, 'template-provenance', 'minimax_music3_chamber_pop.494419a6a857337d.json');
const index = join(release, 'native-music3-resource-observations.v1.json');
const read = (p) => JSON.parse(readFileSync(p));

test(
  'checks captured audio owner, actual execution, quantified placement and source-bound seed',
  {
    skip: !existsSync(index) || !existsSync(proof),
  },
  () => {
    for (const ref of read(index).observations) {
      const descriptor = read(join(release, ref.path));
      const member = (key) => read(join(release, dirname(ref.path), descriptor[key].path));
      const observed = { request: member('request'), ack: member('ack'), events: member('events'), raw: member('run') };
      const original = read(proof);
      const plan = checkMusicResourceExecution(observed, original);
      assert.ok(['none', 'group_cpu'].includes(plan.offloadMode));
      for (const change of [
        (copy) => {
          copy.raw.task.runtimeMeasurement.peakAllocatedBytes = 0;
        },
        (copy) => {
          copy.events.find((e) => e.type === 'executed').hasChanged = false;
        },
        (copy) => {
          copy.raw.outputs[0].resolvedExecutionInputs.nodes.find((n) => n.action === 'WorkflowSemanticGeneration')
            .fields.seed.value++;
        },
        (copy) => {
          delete copy.raw.outputs[0].resolvedExecutionInputs.nodes.find((n) => n.action === 'ModelsLoader')
            .inferencePlacement.components.rvq_depth_decoder;
        },
        (copy) => {
          copy.ack.task_id = original.taskId;
        },
      ]) {
        const copy = structuredClone(observed);
        change(copy);
        assert.throws(() => checkMusicResourceExecution(copy, original));
      }
    }
  },
);

test('requires observed placement of every Music3 owner including the resident vocoder', () => {
  checkMusicPlacement('group_cpu', 'cuda:0', placement(grouped));
  const resident = Object.fromEntries(Object.keys(grouped).map((k) => [k, 'resident']));
  checkMusicPlacement('none', 'cuda:0', placement(resident));
  for (const key of Object.keys(grouped)) {
    const incomplete = { ...grouped };
    delete incomplete[key];
    assert.throws(() => checkMusicPlacement('group_cpu', 'cuda:0', placement(incomplete)));
  }
  for (const key of ['rvq_depth_decoder', 'language_model'])
    assert.throws(() =>
      checkMusicPlacement('group_cpu', 'cuda:0', placement({ ...grouped, [key]: 'group_cpu_block' })),
    );
  assert.throws(() => checkMusicPlacement('group_cpu', 'cuda:0', placement({ ...grouped, vocoder: 'group_cpu_leaf' })));
  assert.throws(() => checkMusicPlacement('group_cpu', 'cuda:1', placement(grouped)));
  assert.throws(() => checkMusicPlacement('none', 'cuda:0', placement(grouped)));
});

test('changing the lyrics or duration cannot qualify against an earlier Music3 graph', () => {
  const literal = (value) => ({ value });
  const original = {
    nodes: {
      loader: {
        module: 'modules.ModularDiffusers',
        action: 'ModelsLoader',
        params: {
          model_type: literal(family),
          dtype: literal('bfloat16'),
          quant_config: { display: 'input' },
          auto_offload: literal(true),
          offload_mode: literal('model_cpu'),
        },
      },
      sem: {
        module: 'modules.ModularDiffusers',
        action: 'WorkflowSemanticGeneration',
        params: { lyrics: literal('Old song'), audio_duration: literal(60) },
      },
    },
    paths: [['loader', 'sem']],
  };
  const baseline = { graphHash: canonicalGraphIdentity(original).hash };
  for (const [field, value] of Object.entries({ lyrics: 'Changed song', audio_duration: 45 })) {
    const request = structuredClone(original);
    request.nodes.sem.params[field].value = value;
    request.nodes.loader.params.auto_offload.value = false;
    request.nodes.loader.params.offload_mode.value = 'none';
    assert.throws(
      () => checkMusicResourceExecution({ request, raw: { task: {}, outputs: [] } }, baseline),
      /canonical-graph-v1/u,
    );
  }
});
