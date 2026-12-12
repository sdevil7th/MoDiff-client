import assert from 'node:assert/strict';
import { modelSetIdentity, selectInstalledModelIdentity, validateRunProvenance } from './live-proof-provenance.mjs';
import { retainedResourceGraphSignature, RETAINED_BASELINE } from './retained-resource-baseline.mjs';
import { checkedResourceInstall } from './retained-resource-snapshots.mjs';
import { reviewedVideoUpscaler } from './retained-video-upscaler-dependency.mjs';

const moduleName = 'modules.DiffusersVideo';
const recipe = 'wan_vace_cinematic_text_to_video';

export function checkWanVideoStageBindings(graph) {
  const single = (action) => {
    const found = graph.nodes.filter((n) => n.module === moduleName && n.action === action);
    assert.equal(found.length, 1);
    return found[0];
  };
  const loader = single('LoadPipeline'),
    encode = single('EncodeInputs'),
    denoise = single('Denoise'),
    decode = single('DecodeLatents');
  const wire = (target, field, source, output) =>
    assert.deepEqual([target.params[field].sourceId, target.params[field].sourceKey], [source.key, output]);
  for (const target of [encode, denoise, decode]) wire(target, 'pipeline', loader, 'pipeline');
  wire(denoise, 'encoded_inputs', encode, 'encoded_inputs');
  wire(decode, 'latents', denoise, 'latents_out');
  wire(decode, 'latent_binding', denoise, 'latent_binding');
  const ordered = [loader.key, encode.key, denoise.key, decode.key];
  assert.ok(
    graph.paths.some((path) =>
      ordered.every((key, i) => path.includes(key) && (!i || path.indexOf(key) > path.indexOf(ordered[i - 1]))),
    ),
  );
  assert.equal(loader.params.pipeline_class.value, 'WanPipeline');
  return loader;
}

// This recipe's reviewed live proof contains two installed checkpoints and a
// split video sampler. Recheck both original installs against that proof before
// using them as the reference for a private Expert placement measurement.
export function projectWanVideoStages(proof, originalPrimary, originalUpscaler) {
  assert.equal(proof.format, 'modiff.live-proof.provenance.v2');
  assert.deepEqual(validateRunProvenance(proof), []);
  assert.deepEqual(proof.blockers, []);
  assert.equal(proof.template.id, recipe);
  assert.equal(proof.template.lockedSettings.modelType, 'WanVideoPipeline');
  assert.equal(proof.inputs.count, 0);
  assert.equal(proof.output.items.length, 1);
  const graph = proof.graph.canonicalGraph;
  const loader = checkWanVideoStageBindings(graph);
  const model = selectInstalledModelIdentity(originalPrimary, 'Wan-AI/Wan2.1-T2V-1.3B-Diffusers');
  assert.deepEqual(loader.params.model_id.value, { source: 'hub', value: model.repoId });
  assert.equal(loader.params.revision.value, model.selectedRevision);
  const auxiliaryUpscaler = reviewedVideoUpscaler(
    graph,
    { repoId: 'nateraw/real-esrgan/RealESRGAN_x2plus.pth', revision: '42efb9c3eeed1f5c0c8a626cf5f7f4481dfbb094' },
    originalUpscaler,
    'DecodeLatents',
  );
  assert.deepEqual(modelSetIdentity([model, auxiliaryUpscaler.model]), proof.models);
  return {
    format: RETAINED_BASELINE,
    template: proof.template,
    sourceTaskId: proof.taskId,
    models: modelSetIdentity([model]),
    resourceInstall: checkedResourceInstall(originalPrimary, model.repoId),
    graph: proof.graph,
    graphSignature: retainedResourceGraphSignature(graph),
    inputs: proof.inputs,
    auxiliaryUpscaler,
    splitWan: true,
  };
}
