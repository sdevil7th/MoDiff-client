import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeMotionInputs } from './retained-motion-resource.mjs';
import { technicalMediaErrors, technicalResourceVideoErrors } from './template-gallery-harness.mjs';

const roleGraph = () => {
  const nodes = [],
    paths = [];
  const link = (sourceId, sourceKey) => ({ sourceId, sourceKey });
  const generator = {
    key: 'gen',
    module: 'modules.DiffusersVideo',
    action: 'Generate',
    params: { mode: { value: 'control_video_to_video' } },
  };
  const inputs = [];
  for (const [idx, role] of ['source_video', 'control_video'].entries()) {
    const file = '@data/videos/' + role + '.mp4',
      src = 'src' + idx,
      norm = 'norm' + idx;
    nodes.push({
      key: src,
      module: 'modules.Video',
      action: 'Load',
      params: { file: { value: [file], display: 'filebrowser' } },
    });
    nodes.push({
      key: norm,
      module: 'modules.VideoConditioning',
      action: 'Normalize',
      params: { video: link(src, 'video') },
    });
    const chain = [src, norm];
    if (idx) {
      nodes.push({
        key: 'edge',
        module: 'modules.VideoConditioning',
        action: 'EdgePreprocessor',
        params: { video: link(norm, 'output') },
      });
      chain.push('edge');
    }
    generator.params[idx ? 'control_video' : 'video'] = link(chain.at(-1), 'output');
    paths.push([...chain, 'gen']);
    inputs.push({ role, path: file, byteSize: 102, contentHash: 'sha256:bytes:' + String(idx + 3).repeat(64) });
  }
  nodes.push(generator);
  return { graph: { nodes, paths }, inputs };
};
test('independently follows the source and guide through normalization and edge extraction', () => {
  const original = roleGraph(),
    renamed = structuredClone(original),
    family = 'AnimateDiffVideoToVideoControlNetPipeline';
  for (const item of renamed.inputs) {
    const x = renamed.graph.nodes.find((n) => n.params.file?.value[0] === item.path);
    item.path = item.path.replace('.mp4', '-upload2.mp4');
    x.params.file.value = [item.path];
  }
  assert.deepEqual(
    normalizeMotionInputs(renamed.graph, family, original.inputs, renamed.inputs),
    normalizeMotionInputs(original.graph, family, original.inputs, original.inputs),
  );
  for (const change of [
    (d) =>
      d.inputs.reverse().forEach((v, i) => {
        v.role = original.inputs[i].role;
      }),
    (d) => {
      d.inputs[0].contentHash = d.inputs[1].contentHash;
    },
    (d) => {
      d.graph.nodes.at(-1).params.control_video.sourceId = 'norm1';
    },
    (d) => {
      d.graph.paths.pop();
    },
    (d) => {
      d.graph.nodes.push({
        key: 'unexpected',
        module: 'modules.Video',
        action: 'Preview',
        params: { video: { sourceId: 'src0', sourceKey: 'video' } },
      });
    },
  ]) {
    const d = structuredClone(renamed);
    change(d);
    assert.throws(() => normalizeMotionInputs(d.graph, family, original.inputs, d.inputs));
  }
});
test('native short motion resource comparisons preserve the approved dimensions and ordinary delivery checks', () => {
  const timing = { width: 512, height: 512, fps: 8, frames: 16, durationSeconds: 2 },
    original = { ...timing, kind: 'video', hash: 'sha256:decoded-video-framemd5:' + 'a'.repeat(64) },
    decoded = { ...timing, kind: 'video', hasAudio: false, uniqueFrameRatio: 1, nearBlackRatio: 0 };
  assert.ok(technicalMediaErrors(decoded, {}, 'video').some((e) => e.includes('resolution')));
  assert.ok(!technicalResourceVideoErrors(decoded, {}, original, false, true).some((e) => e.includes('resolution')));
  for (const timing of [{ width: 510 }, { height: 480 }, { frames: 17 }])
    assert.ok(
      technicalResourceVideoErrors({ ...decoded, ...timing }, {}, { ...original, ...timing }, false, true).some((e) =>
        e.includes('resolution'),
      ),
    );
  assert.ok(
    technicalResourceVideoErrors({ ...decoded, width: 510 }, {}, original, false, true).some((e) =>
      e.includes('original width'),
    ),
  );
});

test('an existing flash warning requires exact independently checked encoded and decoded identities', async () => {
  const { inheritedMotionDiagnostics } = await import('./native-video-resource-observations.mjs');
  const flash = 'video contains one or more isolated full-frame luminance flashes';
  const file = 'sha256:bytes:' + '1'.repeat(64),
    frames = 'sha256:decoded-video-framemd5:' + '2'.repeat(64);
  const receipt = { outputHash: file, decodedOutput: { hash: frames } };
  assert.deepEqual(inheritedMotionDiagnostics([flash, 'corrupt'], receipt, file, frames), {
    errors: ['corrupt'],
    inheritedWarnings: [flash],
  });
  for (const [e, d] of [
    [file, 'different'],
    ['different', frames],
    ['', ''],
  ])
    assert.deepEqual(inheritedMotionDiagnostics([flash], receipt, e, d), { errors: [flash], inheritedWarnings: [] });
});

test('motion, base and ControlNet installations must match the exact roles and pins', async () => {
  const { retainedMotionModels } = await import('./retained-motion-resource.mjs');
  const g = roleGraph().graph,
    family = 'AnimateDiffVideoToVideoControlNetPipeline';
  const models = [
    ['stable-diffusion-v1-5/stable-diffusion-v1-5', '451f4fe16113bff5a5d2269ed5ad43b0592e9a14'],
    ['guoyww/animatediff-motion-adapter-v1-5-2', '6167b88ffe39b4441fdf2113e77b99a6f56b7906'],
    ['lllyasviel/control_v11p_sd15_canny', '115a470d547982438f70198e353a921996e2e819'],
  ];
  g.nodes.at(-1).params.pipeline = { sourceId: 'pipeline', sourceKey: 'pipeline' };
  const params = { pipeline_class: { value: family } };
  for (const [i, key, revision] of [
    [0, 'model_id', 'revision'],
    [1, 'motion_adapter_id', 'motion_adapter_revision'],
  ]) {
    params[key] = { value: { source: 'hub', value: models[i][0] } };
    params[revision] = { value: models[i][1] };
  }
  g.nodes.push({ key: 'pipeline', action: 'LoadPipeline', module: 'modules.DiffusersVideo', params });
  const projected = models.map(([repoId, revision]) => ({ repoId, revision }));
  const installs = models.map(([repoId, revision]) => ({
    source: 'modiff-backend',
    error: false,
    models: [
      {
        repoId,
        selectedRevision: revision,
        modelRevision: repoId + '@' + revision,
        installed: true,
        complete: true,
        repairRequired: false,
        missingFiles: [],
        corruptFiles: [],
        classNames: ['fixture'],
        size: 2,
        fingerprint: 'sha256:' + '3'.repeat(64),
        revisions: [{ size: 2, hash: revision, lastModified: 1 }],
        installReason: 'complete',
      },
    ],
  }));
  assert.equal(
    retainedMotionModels(family, g, projected, [...installs].reverse())[0].resourceInstall.repoId,
    models[0][0],
  );
  assert.throws(() => retainedMotionModels(family, g, projected, installs.slice(0, 2)));
  assert.throws(() => retainedMotionModels(family, g, projected, [...installs.slice(0, 2), installs[1]]));
  const broken = structuredClone(g);
  broken.nodes.at(-1).params.motion_adapter_revision.value = models[0][1];
  assert.throws(() => retainedMotionModels(family, broken, projected, installs));
  const corrupted = structuredClone(installs);
  corrupted[2].models[0].corruptFiles.push('weight');
  assert.throws(() => retainedMotionModels(family, g, projected, corrupted));
});
