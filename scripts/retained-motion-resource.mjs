import assert from 'node:assert/strict';
import { modelSetIdentity, selectInstalledModelIdentity } from './live-proof-provenance.mjs';
import { checkedResourceInstall, sameRetainedInstalledSnapshot } from './retained-resource-snapshots.mjs';

const primary = ['stable-diffusion-v1-5/stable-diffusion-v1-5', '451f4fe16113bff5a5d2269ed5ad43b0592e9a14'];
const motion = ['guoyww/animatediff-motion-adapter-v1-5-2', '6167b88ffe39b4441fdf2113e77b99a6f56b7906'];
const lcm = ['wangfuyun/AnimateLCM', '3d4d00fc113225e1040f4d3bec504b6ec750c10c'];
const control = ['lllyasviel/control_v11p_sd15_canny', '115a470d547982438f70198e353a921996e2e819'];
const modes = {
  AnimateDiffPipeline: 'text_to_video',
  AnimateDiffPAGPipeline: 'text_to_video',
  AnimateLCMPipeline: 'text_to_video',
  AnimateDiffVideoToVideoPipeline: 'video_to_video',
  AnimateDiffControlNetPipeline: 'control_to_video',
  AnimateDiffVideoToVideoControlNetPipeline: 'control_video_to_video',
};
export const isMotionPipeline = (family) => Object.hasOwn(modes, family);
const roles = {
  text_to_video: [],
  video_to_video: ['source_video'],
  control_to_video: ['control_video'],
  control_video_to_video: ['source_video', 'control_video'],
};

function only(graph, module, action) {
  const matching = graph.nodes.filter((n) => n.module === module && n.action === action);
  assert.equal(matching.length, 1);
  return matching[0];
}

// Match repository roles by immutable selections. Historical receipts sorted
// the motion adapter before the base model on some of the guided routes.
export function retainedMotionModels(family, graph, projected, installs) {
  assert.ok(isMotionPipeline(family));
  const loader = only(graph, 'modules.DiffusersVideo', 'LoadPipeline'),
    generator = only(graph, 'modules.DiffusersVideo', 'Generate');
  assert.equal(loader.params.pipeline_class.value, family);
  assert.equal(generator.params.mode.value, modes[family]);
  assert.equal(generator.params.pipeline.sourceId, loader.key);
  assert.equal(generator.params.pipeline.sourceKey, 'pipeline');
  const second = family === 'AnimateLCMPipeline' ? lcm : motion;
  const pinned = modes[family].startsWith('control') ? [primary, second, control] : [primary, second];
  for (const [key, rev, pair] of [
    ['model_id', 'revision', primary],
    ['motion_adapter_id', 'motion_adapter_revision', second],
  ]) {
    assert.deepEqual(loader.params[key].value, { source: 'hub', value: pair[0] });
    assert.equal(loader.params[rev].value, pair[1]);
  }
  assert.equal(installs.length, pinned.length);
  assert.deepEqual(projected.map((x) => [x.repoId, x.revision]).sort(), [...pinned].sort());
  return pinned.map(([repo, revision]) => {
    const matched = installs.filter((raw) => raw.models.some((m) => m.installed && m.repoId === repo));
    assert.equal(matched.length, 1);
    const raw = matched[0],
      model = selectInstalledModelIdentity(raw, repo),
      resourceInstall = checkedResourceInstall(raw, repo);
    assert.equal(model.modelRevision, repo + '@' + revision);
    assert.equal(resourceInstall.revision, revision);
    return { models: modelSetIdentity([model]), resourceInstall };
  });
}

function rolePaths(graph, family) {
  const gen = only(graph, 'modules.DiffusersVideo', 'Generate'),
    mode = modes[family];
  assert.equal(gen.params.mode.value, mode);
  const expected = roles[mode],
    raw = graph.nodes.filter((n) => n.module === 'modules.Video' && n.action === 'Load');
  assert.equal(raw.length, expected.length);
  const used = new Set();
  const prior = (consumer, input, output, module, action) => {
    const wire = consumer.params[input];
    assert.equal(wire?.sourceKey, output);
    const n = graph.nodes.find((v) => v.key === wire.sourceId);
    assert.equal(n?.module, module);
    assert.equal(n.action, action);
    assert.ok(graph.paths.some((p) => p.indexOf(n.key) >= 0 && p.indexOf(consumer.key) > p.indexOf(n.key)));
    const consumers = graph.nodes.flatMap((x) =>
      Object.entries(x.params)
        .filter(([, p]) => p?.sourceId === n.key)
        .map(([k]) => [x.key, k]),
    );
    assert.deepEqual(consumers, [[consumer.key, input]]);
    return n;
  };
  return expected.map((role) => {
    const guided = role === 'control_video',
      input = guided ? 'control_video' : 'video';
    let n = gen,
      pin = input;
    if (guided) {
      n = prior(n, pin, 'output', 'modules.VideoConditioning', 'EdgePreprocessor');
      pin = 'video';
    }
    const normal = prior(n, pin, 'output', 'modules.VideoConditioning', 'Normalize');
    const loader = prior(normal, 'video', 'video', 'modules.Video', 'Load');
    assert.ok(!used.has(loader.key));
    used.add(loader.key);
    const file = loader.params.file;
    assert.equal(file.display, 'filebrowser');
    assert.ok(!file.sourceId && !file.sourceKey);
    assert.equal(file.value.length, 1);
    assert.match(file.value[0], /^@data\/videos\//u);
    return { role, loader, path: file.value[0] };
  });
}
export function normalizeMotionInputs(graph, family, source, inputs) {
  const copy = structuredClone(graph),
    traced = rolePaths(copy, family);
  assert.equal(source.length, traced.length);
  assert.equal(inputs.length, traced.length);
  for (const { role, loader, path } of traced) {
    const now = inputs.find((i) => i.path === path),
      before = source.find((i) => i.role === role);
    assert.equal(now?.role, role);
    assert.ok(before);
    assert.equal(now.contentHash, before.contentHash);
    assert.match(now.contentHash, /^sha256:bytes:[a-f0-9]{64}$/u);
    assert.equal(now.byteSize, before.byteSize);
    assert.ok(Number.isSafeInteger(now.byteSize) && now.byteSize > 0);
    loader.params.file.value = ['role:' + role + '|' + now.contentHash];
  }
  return copy;
}
export const motionSourceRoles = (graph, family) => rolePaths(graph, family).map(({ role, path }) => ({ role, path }));
export function verifiedMotionCheckpoint(original, payload, inventory) {
  const repo = original.resourceInstall.repoId,
    models = modelSetIdentity([selectInstalledModelIdentity(payload, repo)]);
  const resourceInstall = checkedResourceInstall(payload, repo);
  assert.ok(
    sameRetainedInstalledSnapshot(
      { format: 'modiff.reviewed-resource-workload.v1', ...original },
      { models, resourceInstall, resourceSnapshotInventory: inventory },
    ),
  );
  return models.items[0];
}

export function checkMotionConsumption(graph, family, inputs, observed, events) {
  const loader = observed.nodes.find((n) => n.module === 'modules.DiffusersVideo' && n.action === 'LoadPipeline');
  const generator = observed.nodes.find((n) => n.module === 'modules.DiffusersVideo' && n.action === 'Generate');
  assert.deepEqual(generator.fields.executed_task, { source: 'literal', value: modes[family] });
  const required = ['MotionAdapter', 'SD1.5 base'];
  if (modes[family].startsWith('control')) required.push('ControlNet');
  for (const component of required)
    assert.ok(
      events.some(
        (e) =>
          e.node === loader.nodeId &&
          e.type === 'progress' &&
          e.phase === 'loading' &&
          e.message === 'Loading ' + family + ' ' + component,
      ),
    );
  // The pinned native sampler requires the source and/or control videos for
  // this exact task. Its preprocessors are deterministic graph owners. Bind
  // the bytes actually decoded and require each preprocessing owner to execute.
  for (const item of inputs) {
    const record = Object.entries(graph.nodes).filter(
      ([, n]) => n.module === 'modules.Video' && n.action === 'Load' && n.params.file?.value?.[0] === item.path,
    );
    assert.equal(record.length, 1);
    const owner = observed.nodes.find((n) => n.nodeId === record[0][0]),
      ev = owner.mediaEvidence;
    assert.equal(ev?.source, 'native-builtin-media-v1');
    assert.equal(ev.status, 'complete');
    assert.deepEqual(ev.files.file, [
      { sourceValue: item.path, sha256: item.contentHash.slice('sha256:bytes:'.length), byteSize: item.byteSize },
    ]);
    const [output] = ev.outputs.video;
    assert.equal(output?.kind, 'video');
    assert.match(output.sha256, /^[a-f0-9]{64}$/u);
    assert.ok(output.frameCount > 1 && output.byteSize > 0);
  }
}
