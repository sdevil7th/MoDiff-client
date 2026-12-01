import assert from 'node:assert/strict';
import { modelSetIdentity, selectInstalledModelIdentity } from './live-proof-provenance.mjs';
import { checkedResourceInstall } from './retained-resource-snapshots.mjs';

// This comparison changes placement for the video branch only. Resolve owners
// by their wires so graph ordering cannot swap the video and soundtrack plans.
export function videoSoundtrackOwners(graph) {
  const { nodes } = graph;
  assert.equal(nodes.length, 10);
  const single = (module, action) => {
    const matches = nodes.filter((node) => node.module === module && node.action === action);
    assert.equal(matches.length, 1, 'Expected exactly one ' + module + '.' + action);
    return matches[0];
  };
  const source = (node, field, port, module, action) => {
    const link = node.params[field];
    const owner = nodes.find((other) => other.key === link?.sourceId);
    assert.ok(
      owner && owner.module === module && owner.action === action && link.sourceKey === port,
      'Unexpected source of ' + node.action + '.' + field,
    );
    assert.ok(graph.paths.some((path) => path.includes(owner.key) && path.indexOf(owner.key) < path.indexOf(node.key)));
    return owner;
  };
  const bus = single('modules.Video', 'ExportWithAudio');
  const fit = source(bus, 'audio', 'output', 'modules.Audio', 'FitDuration');
  const audio = source(fit, 'audio', 'audio', 'modules.DiffusersAudio', 'Generate');
  const video = source(bus, 'video', 'video_out', 'modules.DiffusersVideo', 'Generate');
  const branch = (sampler, family) => {
    const loader = source(sampler, 'pipeline', 'pipeline', sampler.module, 'LoadPipeline');
    assert.equal(loader.params.pipeline_class.value, family);
    const recipe = source(
      loader,
      'execution_recipe',
      'execution_recipe',
      'modules.DiffusersRuntime',
      'DiffusersExecutionRecipe',
    );
    const quant = source(
      recipe,
      'quantization_config',
      'quantization_config',
      'modules.DiffusersRuntime',
      'PipelineQuantizationConfigV2',
    );
    assert.equal(quant.params.backend.value, 'none');
    return { loader, recipe, quant, sampler };
  };
  const primary = branch(video, 'WanTI2VPipeline'),
    soundtrack = branch(audio, 'AceStepPipeline');
  assert.notEqual(primary.recipe.key, soundtrack.recipe.key);
  assert.notEqual(primary.quant.key, soundtrack.quant.key);
  assert.equal(soundtrack.loader.params.auto_offload.value, true);
  assert.equal(soundtrack.loader.params.offload_mode.value, 'model_cpu');
  assert.equal(soundtrack.recipe.params.offload_mode.value, 'model_cpu');
  assert.equal(soundtrack.loader.params.dtype.value, 'bfloat16');
  return { primary, soundtrack, fit, bus };
}

export function retainedSoundtrackModels(graph, projected, installs) {
  const { primary, soundtrack } = videoSoundtrackOwners(graph);
  assert.equal(projected.length, 2);
  assert.equal(installs.length, 2);
  return [primary, soundtrack].map(({ loader }) => {
    const repo = loader.params.model_id.value.value,
      revision = loader.params.revision.value;
    assert.match(revision, /^[a-f0-9]{40}$/u);
    assert.equal(projected.filter((p) => p.repoId === repo && p.revision === revision).length, 1);
    const raw = installs.filter((p) => p.models.some((m) => m.installed && m.repoId === repo));
    assert.equal(raw.length, 1);
    const resourceInstall = checkedResourceInstall(raw[0], repo);
    assert.equal(resourceInstall.revision, revision);
    const model = selectInstalledModelIdentity(raw[0], repo);
    assert.equal(model.modelRevision, repo + '@' + revision);
    return { resourceInstall, models: modelSetIdentity([model]) };
  });
}

export function checkSoundtrackExecution(graph, observed, events) {
  const nodes = Object.entries(graph.nodes).map(([key, node]) => ({ ...node, key }));
  const { primary, soundtrack, fit, bus } = videoSoundtrackOwners({ nodes, paths: graph.paths });
  const fields = (owner) => {
    const observations = observed.nodes.filter(
      (o) => o.nodeId === owner.key && o.module === owner.module && o.action === owner.action,
    );
    assert.equal(observations.length, 1);
    return observations[0].fields;
  };
  for (const owner of [soundtrack.loader, soundtrack.sampler, fit, bus]) {
    const ran = events.filter((e) => e.node === owner.key && e.type === 'executed');
    assert.equal(ran.length, 1);
    assert.ok(ran[0].status === 'succeeded' && ran[0].hasChanged === true && ran[0].executionTime?.last > 0);
  }
  const loaded = fields(soundtrack.loader);
  for (const name of ['pipeline_class', 'revision', 'dtype', 'offload_mode', 'auto_offload', 'device'])
    assert.deepEqual(loaded[name], { source: 'literal', value: soundtrack.loader.params[name].value });
  assert.deepEqual(loaded.model_id, { source: 'literal', value: soundtrack.loader.params.model_id.value.value });
  assert.deepEqual(fields(soundtrack.recipe).offload_mode, { source: 'literal', value: 'model_cpu' });
  const generated = fields(soundtrack.sampler);
  for (const name of [
    'prompt',
    'lyrics',
    'seed',
    'audio_duration',
    'num_inference_steps',
    'guidance_scale',
    'sample_rate',
  ])
    assert.deepEqual(generated[name], { source: 'literal', value: soundtrack.sampler.params[name].value });
  assert.deepEqual(generated.output_type, { source: 'literal', value: 'pt' });
  return fields(primary.recipe);
}
