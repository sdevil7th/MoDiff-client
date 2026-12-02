import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  checkCloudImageControls,
  checkVideoResourceExecution,
  checkVideoWorkerSource,
  readNativeVideoResourceObservations,
} from './native-video-resource-observations.mjs';
import { readResourceWorkloadBaseline } from './retained-resource-baseline.mjs';
import { assertRetainedNativeReceipt } from './retained-image-resource-coverage.mjs';
import { projectWanVideoStages } from './retained-wan-video-stages.mjs';
import { readCanonicalEvidenceFile } from './release-contract-core.mjs';
import { reviewedVideoUpscaler, verifiedVideoUpscalerModelSet } from './retained-video-upscaler-dependency.mjs';
import {
  animationRoles,
  normalizeAnimationInputGraph,
  checkAnimationConsumption,
} from './retained-video-conditioning.mjs';
import {
  decodedVideoFrameHashCompatibility,
  technicalMediaErrors,
  technicalQualificationMediaErrors,
  technicalResourceVideoErrors,
} from './template-gallery-harness.mjs';

test('registered frame hashes replay across FFmpeg wheels while frames, timing, audio and task stay bound', () => {
  const frames = (muxer, time = 1, hash = 'b'.repeat(32)) =>
    Buffer.from(
      [
        '#format: frame checksums',
        '#version: 2',
        '#hash: MD5',
        '#software: ' + muxer,
        '0, 0, 0, 1, 900, ' + 'a'.repeat(32),
        '0, ' + time + ', ' + time + ', 1, 900, ' + hash,
        '',
      ].join('\n'),
    );
  const observation = (bytes) => {
    const frameHashCompatibility = decodedVideoFrameHashCompatibility(bytes);
    return {
      frameHashCompatibility,
      receipt: {
        taskId: 'original',
        decodedOutput: { kind: 'video', hash: frameHashCompatibility.rawHash, audio: { hash: 'pcm' } },
      },
    };
  };
  const windows = observation(frames('Lavf61.7.100'));
  const linux = observation(frames('Lavf61.1.100'));
  assert.notEqual(windows.receipt.decodedOutput.hash, linux.receipt.decodedOutput.hash);
  assertRetainedNativeReceipt(windows, linux.receipt);
  assertRetainedNativeReceipt(linux, windows.receipt);
  assert.equal(linux.receipt.decodedOutput.hash, linux.frameHashCompatibility.rawHash);
  assert.throws(
    () => assertRetainedNativeReceipt(observation(frames('Lavf61.1.100', 2)), windows.receipt),
    /frames differ/,
  );
  assert.throws(
    () => assertRetainedNativeReceipt(observation(frames('Lavf61.1.100', 1, 'c'.repeat(32))), windows.receipt),
    /frames differ/,
  );
  assert.throws(() => assertRetainedNativeReceipt({ receipt: linux.receipt }, windows.receipt), /frames differ/);
  assert.throws(() => assertRetainedNativeReceipt(linux, { ...windows.receipt, taskId: 'different' }), /original task/);
  const changedAudio = { ...windows.receipt.decodedOutput, audio: { hash: 'other' } };
  assert.throws(
    () => assertRetainedNativeReceipt(linux, { ...windows.receipt, decodedOutput: changedAudio }),
    /original task/,
  );
});

test('cloud image modes retain the effective edit controls and distinguish true CFG from distilled guidance', () => {
  const field = (value) => ({ value, source: 'literal' });
  const params = {
    negative_prompt: { value: '' },
    max_sequence_length: { value: 512 },
    strength: { value: 0.8 },
    guidance_scale: { value: 4 },
  };
  for (const [model, action, strength] of [
    ['ChromaPipeline', 'Generate', null],
    ['ChromaImg2ImgPipeline', 'Edit', 0.8],
    ['QwenImageEditPipeline', 'Edit', null],
    ['QwenImageEditPlusPipeline', 'Edit', null],
  ]) {
    const node = { action, params };
    const fields = { negative_prompt: field(''), max_sequence_length: field(512), strength: field(strength) };
    fields.guidance_scale = field(model.startsWith('Qwen') ? null : 4);
    if (model.startsWith('Qwen')) fields.true_cfg_scale = field(4);
    checkCloudImageControls(model, node, { fields });
    for (const key of Object.keys(fields)) {
      assert.throws(() => checkCloudImageControls(model, node, { fields: { ...fields, [key]: field('wrong') } }));
    }
    assert.throws(() => checkCloudImageControls(model, { ...node, action: 'Inpaint' }, { fields }));
  }
});

test('animation guides keep their identities and destinations across a change of filename', () => {
  const params = { mode: { value: 'character_animate' } };
  const gen = { key: 'gen', module: 'modules.DiffusersVideo', action: 'Generate', params };
  const g = { nodes: [gen], paths: [] };
  const inputs = [],
    observations = [];
  const originalDecoded = { status: 'complete', inputs: {} };
  for (const [i, [role, type]] of Object.entries(animationRoles).entries()) {
    const hash = String(i).repeat(64),
      locator = '@data/' + type.kind + 's/' + role + '-uploaded';
    const owned = {
      key: role,
      module: type.module,
      action: 'Load',
      params: { file: { display: 'filebrowser', value: [locator] } },
    };
    g.nodes.push(owned);
    g.paths.push([role, 'gen']);
    params[type.input] = { sourceId: role, sourceKey: type.output };
    inputs.push({ role, path: locator, byteSize: 123 + i, contentHash: 'sha256:bytes:' + hash });
    const pixels = { kind: type.kind, sha256: String(i + 3).repeat(64), byteSize: 200, frameCount: 3 };
    const mediaEvidence = {
      schemaVersion: 1,
      source: 'native-builtin-media-v1',
      status: 'complete',
      files: { file: [{ sourceValue: locator, sha256: hash, byteSize: 123 + i }] },
      outputs: { [type.output]: [pixels] },
    };
    observations.push({ nodeId: role, mediaEvidence, fields: { source_hashes: { source: 'literal', value: [hash] } } });
    originalDecoded.inputs[type.kind === 'image' ? 'reference' : type.input] = [pixels];
  }
  const api = { nodes: Object.fromEntries(g.nodes.map((n) => [n.key, n])) };
  const generator = { nodeId: 'gen', mediaEvidence: originalDecoded };
  const prior = inputs.map((i) => ({ ...i, path: i.path.replace('-uploaded', '-original') }));
  const normalized = normalizeAnimationInputGraph(g, prior, inputs);
  assert.equal(normalized.nodes.find((n) => n.key === 'pose').params.file.value[0], inputs[2].contentHash);
  checkAnimationConsumption(api, { nodes: observations }, generator, inputs);
  const swapped = structuredClone(g);
  swapped.nodes[0].params.face_video.sourceId = 'pose';
  assert.throws(() => normalizeAnimationInputGraph(swapped, prior, inputs));
  for (const paths of [
    [['face'], ['pose', 'gen'], ['reference_image_1', 'gen']],
    [
      ['gen', 'face'],
      ['pose', 'gen'],
      ['reference_image_1', 'gen'],
    ],
  ]) {
    assert.throws(() => normalizeAnimationInputGraph({ ...g, paths }, prior, inputs), /same path/);
  }
  const changed = structuredClone(observations);
  changed[1].mediaEvidence.outputs.video[0].sha256 = 'e'.repeat(64);
  assert.throws(() => checkAnimationConsumption(api, { nodes: changed }, generator, inputs));
  assert.throws(() => normalizeAnimationInputGraph(g, prior, inputs.slice(1)));
});

test('a video upscaler must consume and export the reviewed stream using the pinned single-file artifact', () => {
  const repo = 'nateraw/real-esrgan',
    name = 'RealESRGAN_x2plus.pth',
    revision = '42efb9c3eeed1f5c0c8a626cf5f7f4481dfbb094',
    sha256 = '49fafd45f8fd7aa8d31ab2a22d14d91b536c34494a5cfe31eb5d89c2fa266abb',
    size = 67061725;
  const selected = {
    source: 'hub',
    value: repo + '/' + name,
    revision,
    sha256,
    byteSize: size,
    license: 'bsd-3-clause',
  };
  const projection = { repoId: selected.value, revision };
  const g = {
    paths: [['gen', 'up', 'out']],
    nodes: [
      { key: 'gen', module: 'modules.DiffusersVideo', action: 'Generate' },
      {
        key: 'up',
        module: 'modules.Spandrel',
        action: 'Upscaler',
        params: { model_id: { value: selected }, image: { sourceId: 'gen', sourceKey: 'video_out' } },
      },
      {
        key: 'out',
        module: 'modules.Video',
        action: 'Export',
        params: { video: { sourceId: 'up', sourceKey: 'output' } },
      },
    ],
  };
  const raw = {
    error: false,
    source: 'modiff-backend',
    models: [
      {
        repoId: repo,
        installed: true,
        complete: true,
        repairRequired: false,
        missingFiles: [],
        corruptFiles: [],
        size,
        selectedRevision: revision,
        modelRevision: repo + '@' + revision,
        fingerprint: 'sha256:' + 'a'.repeat(64),
        revisions: [{ hash: revision, size, lastModified: 10 }],
      },
    ],
  };
  const baseline = reviewedVideoUpscaler(g, projection, raw);
  const inv = { repoId: repo, revision, files: [{ name, size, sha256 }] };
  const current = structuredClone(raw);
  current.models[0].revisions[0].lastModified++;
  assert.equal(
    verifiedVideoUpscalerModelSet(baseline, { items: [] }, current, inv).items[0].selectedRevision,
    revision,
  );
  const disconnected = structuredClone(g);
  disconnected.nodes[2].params.video.sourceId = 'gen';
  assert.throws(() => reviewedVideoUpscaler(disconnected, projection, raw));
  const different = structuredClone(g);
  different.nodes[1].params.model_id.value.sha256 = 'f'.repeat(64);
  assert.throws(() => reviewedVideoUpscaler(different, projection, raw));
  assert.throws(() =>
    verifiedVideoUpscalerModelSet(baseline, { items: [] }, current, {
      ...inv,
      files: [{ name, size, sha256: 'b'.repeat(64) }],
    }),
  );
  const missing = structuredClone(raw);
  missing.models[0].missingFiles = [name];
  assert.throws(() => verifiedVideoUpscalerModelSet(baseline, { items: [] }, missing, inv));
});

const timing = { width: 768, height: 512, frames: 81, fps: 24, durationSeconds: 3.375 };
const original = { ...timing, kind: 'video', hash: 'sha256:decoded-video-framemd5:' + '1'.repeat(64) };
const decoded = {
  ...timing,
  hasAudio: false,
  uniqueFrameRatio: 1,
  adjacentChangedPixelRatio: 0.12,
  cumulativeChangedPixelRatio: 0.72,
  endToEndChangedPixelRatio: 0.6,
  activeMotionWindowRatio: 0.95,
  strongMotionWindowRatio: 0.8,
  lowMotionFrameRatio: 0.05,
  nearBlackRatio: 0,
  lumaStdDev: 20,
};

test('exact original video timing can qualify a private resource comparison without changing public minimums', () => {
  assert.deepEqual(technicalResourceVideoErrors(decoded, {}, original), []);
  assert.match(technicalMediaErrors(decoded, {}, 'video').join(' '), /duration must be at least/);
  for (const field of Object.keys(timing)) {
    const changed = { ...decoded, [field]: decoded[field] + 1 };
    assert.ok(technicalResourceVideoErrors(changed, {}, original).some((e) => e.includes('original ' + field)));
  }
  assert.match(
    technicalResourceVideoErrors(decoded, {}, { ...original, hash: 'unverified' }).join(' '),
    /no decoded receipt/,
  );
  assert.match(technicalResourceVideoErrors({ ...decoded, nearBlackRatio: 1 }, {}, original).join(' '), /near-black/);
  assert.match(technicalResourceVideoErrors({ ...decoded, uniqueFrameRatio: 0 }, {}, original).join(' '), /unique/);
  assert.match(technicalResourceVideoErrors({ ...decoded, hasAudio: true }, {}, original).join(' '), /audio track/);
});

test('an audiovisual resource comparison preserves audio format, loudness and clipping checks', () => {
  const audio = {
    channels: 2,
    sourceSampleRate: 48000,
    hash: 'decoded-pcm',
    peakAmplitude: 0.8,
    silenceRatio: 0.01,
    clippedSampleRatio: 0,
  };
  const prior = { ...original, audio };
  const current = { ...decoded, hasAudio: true, embeddedAudio: audio, audiovisualMediaHash: 'combined' };
  const expected = { requiresAudio: true };
  assert.deepEqual(technicalResourceVideoErrors(current, expected, prior), []);
  for (const [field, value, message] of [
    ['channels', 1, /format/],
    ['sourceSampleRate', 44100, /format/],
    ['silenceRatio', 1, /silence/],
    ['clippedSampleRatio', 0.2, /clipped/],
    ['peakAmplitude', 0, /silent/],
  ]) {
    assert.match(
      technicalResourceVideoErrors({ ...current, embeddedAudio: { ...audio, [field]: value } }, expected, prior).join(
        ' ',
      ),
      message,
    );
  }
});

const clientRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const backendRoot = resolve(clientRoot, '../MoDiff');
const release = join(backendRoot, 'data/qualification/release');
const index = join(release, 'native-video-resource-observations.v1.json');
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));

async function savedNativeComparison(folder) {
  const record = read(join(folder, 'observation.json'));
  const get = (key) => JSON.parse(readCanonicalEvidenceFile(folder, record[key]).bytes);
  const template = read(join(backendRoot, 'data/release-contract.v1.json')).templates.find(
    (t) => t.id === record.templateId,
  );
  const baseline = await readResourceWorkloadBaseline({ backendRoot, clientRoot, template, allowSoundtrack: true });
  const {
    task,
    outputs: [output],
  } = get('run');
  const payload = { graph: get('request'), acknowledgment: get('ack'), events: get('events'), task, output };
  return {
    output,
    check: () => checkVideoResourceExecution(payload, baseline, template.modelType, baseline.inputs?.items ?? []),
  };
}

for (const mode of ['none', 'model_cpu']) {
  const folder = join(release, 'native-video-resource-observations', 'subway-native-' + mode);
  const descriptor = join(folder, 'observation.json');
  test(
    'a full ' + mode + ' soundtrack export binds both actual model owners without a single output label',
    {
      skip: !existsSync(descriptor),
    },
    async () => {
      const { output, check } = await savedNativeComparison(folder);
      assert.equal(check().offloadMode, mode);
      output.modelType = 'AceStepPipeline';
      assert.throws(check);
      delete output.modelType;
      for (const owner of output.resolvedExecutionInputs.nodes.filter((n) => n.action === 'LoadPipeline')) {
        const actual = owner.fields.pipeline_class;
        owner.fields.pipeline_class = { source: 'literal', value: 'wrong' };
        assert.throws(check);
        owner.fields.pipeline_class = actual;
      }
    },
  );
}

for (const mode of ['none', 'sequential_cpu']) {
  const folder = join(release, 'native-image-resource-observations', 'qwen-guide-' + mode);
  const descriptor = join(folder, 'observation.json');
  test(
    'external Qwen ControlNet retains the applied guidance in a full ' + mode + ' run',
    {
      skip: !existsSync(descriptor),
    },
    async () => {
      const { output, check } = await savedNativeComparison(folder);
      assert.equal(check().offloadMode, mode);
      const owner = output.resolvedExecutionInputs.nodes.find((n) => n.action === 'ControlGenerate');
      for (const key of ['negative_prompt', 'conditioning_scale', 'control_guidance_start', 'control_guidance_end']) {
        const observed = owner.fields[key];
        assert.notEqual(observed.value, null);
        owner.fields[key] = { source: 'literal', value: null };
        assert.throws(check);
        owner.fields[key] = observed;
      }
    },
  );
}
const available = existsSync(index);

const wanDirectory = join(release, 'native-video-resource-observations/wan21-native-resident');
test(
  'split Wan keeps the family in the resource plan and the concrete class in the delivered video',
  { skip: !existsSync(join(wanDirectory, 'observation.json')) },
  async () => {
    const desc = read(join(wanDirectory, 'observation.json'));
    const get = (key) => JSON.parse(readCanonicalEvidenceFile(wanDirectory, desc[key]).bytes);
    const template = read(join(backendRoot, 'data/release-contract.v1.json')).templates.find(
      (t) => t.id === desc.templateId,
    );
    const original = await readResourceWorkloadBaseline({
      clientRoot,
      backendRoot,
      template,
      allowVideoUpscaler: true,
    });
    const baseline = projectWanVideoStages(original, get('originalInstall'), get('originalUpscalerInstall'));
    const {
      task,
      outputs: [output],
    } = get('run');
    const payload = { graph: get('request'), acknowledgment: get('ack'), events: get('events'), task, output };
    assert.equal(template.modelType, 'WanVideoPipeline');
    assert.equal(output.modelType, 'WanPipeline');
    assert.equal(checkVideoResourceExecution(payload, baseline, template.modelType).offloadMode, 'none');
    for (const wrong of ['WanVideoPipeline', 'WanVACEPipeline']) {
      assert.throws(() =>
        checkVideoResourceExecution(
          { ...payload, output: { ...output, modelType: wrong } },
          baseline,
          template.modelType,
        ),
      );
    }
  },
);

test(
  'both independent worker health observations and all execution owners bind to the measured native run',
  { skip: !available },
  async () => {
    const context = {
      clientRoot,
      backendRoot,
      templates: read(join(backendRoot, 'data/release-contract.v1.json')).templates,
      registry: read(join(release, 'canonical-workflow-run-receipts.v1.json')),
    };
    const registered = read(index).observations;
    const rows = await readNativeVideoResourceObservations(context);
    const videoProofs = rows
      .map((r) => r.evidence.proofPath)
      .filter((path) => path.startsWith('data/qualification/release/native-video-resource-observations/'));
    assert.deepEqual(videoProofs.sort(), registered.map((r) => 'data/qualification/release/' + r.path).sort());
    const first = readCanonicalEvidenceFile(release, registered[0]);
    const desc = JSON.parse(first.bytes);
    const get = (key) => JSON.parse(readCanonicalEvidenceFile(dirname(first.file), desc[key]).bytes);
    const template = context.templates.find((t) => t.id === desc.templateId);
    const baseline = await readResourceWorkloadBaseline({ ...context, template });
    const {
      task,
      outputs: [output],
    } = get('run');
    const source = get('source'),
      before = get('before'),
      after = get('after');
    checkVideoWorkerSource(source, task, before, after);
    for (const change of [{ fileCount: 0 }, { capturedAt: '1970-01-01T00:00:00Z' }, { fingerprint: 'other' }]) {
      const altered = { ...before, backend_source: { ...before.backend_source, ...change } };
      assert.throws(() => checkVideoWorkerSource(source, task, altered, after));
      assert.throws(() => checkVideoWorkerSource(source, task, before, altered));
    }
    const corrupt = structuredClone(source);
    corrupt.files[0].sha256 = 'f'.repeat(64);
    assert.throws(() => checkVideoWorkerSource(corrupt, task, before, after));
    const payload = { graph: get('request'), acknowledgment: get('ack'), task, output, events: get('events') };
    const loader = output.resolvedExecutionInputs.nodes.find((n) => n.action === 'LoadPipeline');
    const generator = output.resolvedExecutionInputs.nodes.find((n) =>
      ['Generate', 'GenerateVideoAudio'].includes(n.action),
    );
    for (const mutate of [
      (p) => {
        p.output.resolvedExecutionInputs.nodes.find((n) => n.nodeId === loader.nodeId).fields.device.value = 'cpu';
      },
      (p) => {
        p.events.find((e) => e.type === 'executed' && e.node === generator.nodeId).hasChanged = false;
      },
      (p) => {
        p.graph.nodes[generator.nodeId].params.seed.value++;
      },
      (p) => {
        p.output.nodeId = loader.nodeId;
      },
      (p) => {
        p.task.runtimePreparation.residentRecipeReusable = true;
      },
    ]) {
      const changed = structuredClone(payload);
      mutate(changed);
      assert.throws(() => checkVideoResourceExecution(changed, baseline, template.modelType));
    }
  },
);

const shapeIndex = join(release, 'native-3d-resource-observations.v1.json');
test(
  'completed Shap-E MP4 sessions verify both offload modes and reject switched or cached placement',
  { skip: !existsSync(shapeIndex) },
  async () => {
    const context = {
      clientRoot,
      backendRoot,
      templates: read(join(backendRoot, 'data/release-contract.v1.json')).templates,
      registry: read(join(release, 'canonical-workflow-run-receipts.v1.json')),
    };
    const template = context.templates.find((t) => t.id === 'shap_e_traffic_cone_turntable');
    const baseline = await readResourceWorkloadBaseline({ ...context, template });
    const verified = [];
    for (const ref of read(shapeIndex).observations) {
      const f = readCanonicalEvidenceFile(release, ref),
        desc = JSON.parse(f.bytes),
        get = (k) => JSON.parse(readCanonicalEvidenceFile(dirname(f.file), desc[k]).bytes);
      const {
          task,
          outputs: [output],
        } = get('run'),
        payload = { graph: get('request'), acknowledgment: get('ack'), events: get('events'), task, output };
      const plan = checkVideoResourceExecution(payload, baseline, template.modelType);
      verified.push(plan.offloadMode);
      const loader = output.resolvedExecutionInputs.nodes.find((n) => n.action === 'LoadPipeline');
      for (const mutate of [
        (p) => {
          p.output.resolvedExecutionInputs.nodes.find((n) => n.nodeId === loader.nodeId).fields.offload_mode.value =
            'model_cpu';
        },
        (p) => {
          p.events.find((e) => e.type === 'executed' && e.node === loader.nodeId).hasChanged = false;
        },
        (p) => {
          p.task.runtimeMeasurement.backend = 'rocm';
        },
      ]) {
        const changed = structuredClone(payload);
        mutate(changed);
        assert.throws(() => checkVideoResourceExecution(changed, baseline, template.modelType));
      }
    }
    assert.deepEqual(verified.sort(), ['none', 'sequential_cpu']);
  },
);

test('private native turntable requires the original dimensions, timing and visual checks even below video delivery size', () => {
  const s = { ...original, width: 256, height: 256 },
    d = { ...decoded, width: 256, height: 256 },
    expect = { width: 256, height: 256 };
  assert.deepEqual(technicalResourceVideoErrors(d, expect, s, true), []);
  assert.match(technicalResourceVideoErrors(d, expect, s).join(' '), /resolution/);
  assert.match(technicalResourceVideoErrors({ ...d, width: 257 }, expect, s, true).join(' '), /original width/);
  assert.match(technicalResourceVideoErrors({ ...d, nearBlackRatio: 1 }, expect, s, true).join(' '), /near-black/);
});

for (const [modelType, revision, shape] of [
  [
    'CogVideoXPipeline',
    'zai-org/CogVideoX-2b@1137dacfc2c9c012bed6a0793f4ecf2ca8e7ba01',
    { width: 720, height: 480, fps: 8, frames: 25, durationSeconds: 3.13 },
  ],
  [
    'LattePipeline',
    'maxin-cn/Latte-1@0653024365272f061fc44d1078134df22842b687',
    { width: 512, height: 512, fps: 8, frames: 16, durationSeconds: 2 },
  ],
])
  test(`private ${modelType} comparisons preserve the exact reviewed resolution and timing`, () => {
    const source = { ...original, ...shape };
    const result = { ...decoded, ...shape };
    const check = (candidate, baseline = source, checkpoint = revision) =>
      technicalResourceVideoErrors(candidate, {}, baseline, false, false, checkpoint);
    assert.deepEqual(check(result), []);
    assert.match(check(result, source, 'other/repo').join(' '), /resolution/);
    assert.match(check({ ...result, fps: 7 }).join(' '), /original fps/);
    assert.match(check({ ...result, width: 704 }, { ...source, width: 704 }).join(' '), /resolution/);
    assert.match(check({ ...result, nearBlackRatio: 1 }).join(' '), /near-black/);
    assert.match(technicalMediaErrors(result, {}, 'video').join(' '), /resolution/);
    const template = {
      modelType,
      example: { expectedOutput: {}, retainedVideoPreview: { ...shape, mediaHash: source.hash } },
    };
    assert.deepEqual(technicalQualificationMediaErrors(result, template, revision, 'video'), []);
    assert.match(
      technicalQualificationMediaErrors(result, { ...template, modelType: 'Other' }, revision, 'video').join(' '),
      /resolution/,
    );
  });

const audioIndex = join(release, 'native-audio-resource-observations.v1.json');
test(
  'audio placement uses the active standard controls and binds each family’s original duration and executed owners',
  { skip: !existsSync(audioIndex) },
  async () => {
    const ctx = {
      clientRoot,
      backendRoot,
      templates: read(join(backendRoot, 'data/release-contract.v1.json')).templates,
      registry: read(join(release, 'canonical-workflow-run-receipts.v1.json')),
    };
    const baselines = new Map();
    for (const r of read(audioIndex).observations) {
      const f = readCanonicalEvidenceFile(release, r),
        d = JSON.parse(f.bytes);
      const t = ctx.templates.find((t) => t.id === d.templateId);
      if (!baselines.has(t.id)) baselines.set(t.id, await readResourceWorkloadBaseline({ ...ctx, template: t }));
      const b = baselines.get(t.id);
      const get = (k) => JSON.parse(readCanonicalEvidenceFile(dirname(f.file), d[k]).bytes);
      const {
          task,
          outputs: [output],
        } = get('run'),
        payload = { task, output, graph: get('request'), events: get('events'), acknowledgment: get('ack') };
      assert.ok(['none', 'sequential_cpu'].includes(checkVideoResourceExecution(payload, b, t.modelType).offloadMode));
      for (const field of ['num_inference_steps', 'guidance_scale', 'sample_rate', 'output_type']) {
        const changed = structuredClone(payload),
          gen = changed.output.resolvedExecutionInputs.nodes.find((n) => n.action === 'Generate');
        gen.fields[field].value = 0;
        assert.throws(() => checkVideoResourceExecution(changed, b, t.modelType));
      }
    }
  },
);

for (const [folder, backend, mode] of [
  ['omnigen-resident', 'cuda', 'none'],
  ['omnigen-sequential_cpu', 'rocm', 'sequential_cpu'],
]) {
  const omniFile = join(release, 'native-image-resource-observations', folder, 'observation.json');
  test(
    `the ${backend} OmniGen comparison binds the measured backend, applied hook and independent worker attestation`,
    {
      skip: !existsSync(omniFile),
    },
    async () => {
      const descriptor = read(omniFile);
      const get = (key) => JSON.parse(readCanonicalEvidenceFile(dirname(omniFile), descriptor[key]).bytes);
      const template = read(join(backendRoot, 'data/release-contract.v1.json')).templates.find(
        (t) => t.id === descriptor.templateId,
      );
      const baseline = await readResourceWorkloadBaseline({ clientRoot, backendRoot, template });
      const {
        task,
        outputs: [output],
      } = get('run');
      const payload = { graph: get('request'), acknowledgment: get('ack'), events: get('events'), task, output };
      assert.equal(task.runtimeMeasurement.backend, backend);
      assert.equal(checkVideoResourceExecution(payload, baseline, template.modelType).offloadMode, mode);
      checkVideoWorkerSource(get('source'), task, get('before'), get('after'));
      for (const change of [
        (p) => {
          const changedBackend = backend === 'cuda' ? 'rocm' : 'cuda';
          p.task.runtimeMeasurement.backend = changedBackend;
          p.events.find((e) => e.type === 'graph_completed').runtimeMeasurement.backend = changedBackend;
        },
        (p) => {
          p.events = p.events.filter((event) => !event.message?.startsWith('Registering pipeline memory ('));
        },
        (p) => {
          for (const event of p.events)
            if (event.message?.startsWith('Registering pipeline memory ('))
              event.message =
                mode === 'none'
                  ? 'Registering pipeline memory (enable_sequential_cpu_offload)'
                  : 'Registering pipeline memory (preserve_device_map)';
        },
        (p) => {
          p.task.runtimeFingerprint.backendSource.fingerprint = 'sha256:backend-source-v1:' + '0'.repeat(64);
        },
        (p) => {
          p.output.resolvedExecutionInputs.nodes.find((n) => n.action === 'Generate').fields.num_inference_steps
            .value--;
        },
      ]) {
        const altered = structuredClone(payload);
        change(altered);
        assert.throws(() => checkVideoResourceExecution(altered, baseline, template.modelType));
      }
    },
  );
}

for (const [indexName, expectedWorkflow] of [
  ['native-image-edit-resource-observations.v1.json', 'sdxl_pix2pix_pale_amber_glass'],
  ['native-windows-video-resource-observations.v1.json', 'stable_video_lighthouse_headland'],
]) {
  const file = join(release, indexName);
  test(
    expectedWorkflow + ' binds the new effective placement, source content, task and delivery',
    { skip: !existsSync(file) },
    async () => {
      const template = read(join(backendRoot, 'data/release-contract.v1.json')).templates.find(
        (t) => t.id === expectedWorkflow,
      );
      const baseline = await readResourceWorkloadBaseline({ clientRoot, backendRoot, template });
      const descriptor = read(file)
        .observations.map((ref) => readCanonicalEvidenceFile(release, ref))
        .find((f) => JSON.parse(f.bytes).templateId === expectedWorkflow);
      const d = JSON.parse(descriptor.bytes),
        get = (k) => JSON.parse(readCanonicalEvidenceFile(dirname(descriptor.file), d[k]).bytes);
      const {
          task,
          outputs: [output],
        } = get('run'),
        graph = get('request'),
        events = get('events'),
        acknowledgment = get('ack');
      const image = template.modelType === 'StableDiffusionXLInstructPix2PixPipeline';
      const uploaded = get(image ? 'firstReferenceUpload' : 'upload');
      const inputs = [{ ...baseline.inputs.items[0], path: uploaded.path }];
      const payload = { task, output, graph, events, acknowledgment };
      assert.equal(
        checkVideoResourceExecution(payload, baseline, template.modelType, inputs).offloadMode,
        image ? 'model_cpu' : 'none',
      );
      const runtime = output.resolvedExecutionInputs.nodes.find((n) => n.action === 'DiffusersExecutionRecipe').nodeId;
      const sampler = output.resolvedExecutionInputs.nodes.find((n) => ['Edit', 'Generate'].includes(n.action)).nodeId;
      const loader = output.resolvedExecutionInputs.nodes.find(
        (n) => n.module === 'modules.Image' && n.action === 'Load',
      ).nodeId;
      const owner = (p, id) => p.output.resolvedExecutionInputs.nodes.find((n) => n.nodeId === id);
      for (const mutate of [
        (p) => {
          owner(p, runtime).fields.offload_mode.value = 'sequential_cpu';
        },
        (p) => {
          owner(p, sampler).fields.executed_task.value = 'inpaint_image';
        },
        (p) => {
          owner(p, sampler).fields.output_type.value = 'latent';
        },
        (p) => {
          owner(p, loader).fields.source_hashes.value = ['f'.repeat(64)];
        },
        (p) => {
          p.events.find((e) => e.type === 'executed' && e.node === sampler).hasChanged = false;
        },
      ]) {
        const changed = structuredClone(payload);
        mutate(changed);
        assert.throws(() => checkVideoResourceExecution(changed, baseline, template.modelType, inputs));
      }
    },
  );
}

test('integrated Flux edits preserve both typed images and ordered execution across app uploads', async () => {
  const {
    fluxControlImageRoute: route,
    normalizedTypedImageGraph,
    typedImageInputs,
  } = await import('./retained-flux-control-resource.mjs');
  const image = (key) => ({
    key,
    module: 'modules.Image',
    action: 'Load',
    params: { file: { display: 'filebrowser', value: ['@data/images/' + key + '.png'] } },
  });
  const wire = (key, socket) => ({ sourceId: key, sourceKey: socket });
  const graph = {
    nodes: [
      image('source'),
      image('guide'),
      { key: 'model', module: 'modules.DiffusersImage', action: 'LoadPipeline', params: {} },
      {
        key: 'edit',
        module: 'modules.DiffusersImage',
        action: 'ControlEdit',
        params: {
          pipeline: wire('model', 'pipeline'),
          image: wire('source', 'image'),
          control_image: wire('guide', 'image'),
        },
      },
      { key: 'preview', module: 'modules.Image', action: 'Preview', params: { image: wire('edit', 'images') } },
    ],
    paths: [['source', 'model', 'guide', 'edit', 'preview']],
  };
  const inputs = typedImageInputs(graph, route).map(({ role, path }, i) => ({
    role,
    path,
    contentHash: 'sha256:bytes:' + String(i).repeat(64),
    byteSize: i + 5,
  }));
  const moved = structuredClone(graph);
  moved.nodes[0].params.file.value = ['@data/images/new-source.png'];
  assert.deepEqual(
    normalizedTypedImageGraph(moved, route, inputs, [{ ...inputs[0], path: '@data/images/new-source.png' }, inputs[1]]),
    normalizedTypedImageGraph(graph, route, inputs, inputs),
  );
  for (const change of [
    (g) => (g.paths = [['model', 'source', 'edit', 'preview'], ['guide']]),
    (g) => (g.paths = [['model', 'source', 'edit', 'preview', 'guide']]),
    (g) => (g.nodes[3].params.control_image = wire('source', 'image')),
    (g) => (g.nodes[4].params.image = wire('source', 'image')),
    (g) => (g.nodes[3].params.control_image = wire('guide', 'mask')),
    (g) => (g.nodes[0].params.file.value = ['@data/images/sub/../x.png']),
  ]) {
    const altered = structuredClone(graph);
    change(altered);
    assert.throws(() => normalizedTypedImageGraph(altered, route, inputs, inputs));
  }
  assert.throws(() =>
    normalizedTypedImageGraph(graph, route, inputs, [{ ...inputs[0], contentHash: inputs[1].contentHash }, inputs[1]]),
  );
  assert.throws(() => normalizedTypedImageGraph(graph, route, inputs, [inputs[0], { ...inputs[1], byteSize: 36 }]));
});

test('disk group observations require the live task, specific registered loader and both measured spilled components', async () => {
  const { createHash } = await import('node:crypto');
  const { verifyFluxControlDiskActivity } = await import('./retained-flux-control-resource.mjs');
  const task = { task_id: 'cloud-job', started_at: 100, completed_at: 200 };
  const observation = {
    schemaVersion: 1,
    taskId: task.task_id,
    loader: 'loader123',
    namespace: 'owner-' + createHash('sha256').update('loader123').digest('hex'),
    beforeBytes: 0,
    emptyAt: 98,
    observedAt: 150,
    components: {
      transformer: { files: 30, bytes: 20 * 1024 ** 3 },
      text_encoder_2: { files: 12, bytes: 9 * 1024 ** 3 },
    },
  };
  verifyFluxControlDiskActivity(observation, task, 'loader123');
  for (const change of [
    (v) => (v.taskId = 'unrelated'),
    (v) => (v.namespace = 'other'),
    (v) => (v.beforeBytes = 1),
    (v) => (v.emptyAt = 100.1),
    (v) => (v.observedAt = 89),
    (v) => (v.observedAt = 202),
    (v) => delete v.components.transformer,
    (v) => (v.components.text_encoder_2.files = 0),
    (v) => (v.components.transformer.bytes = 1024),
  ]) {
    const mutated = structuredClone(observation);
    change(mutated);
    assert.throws(() => verifyFluxControlDiskActivity(mutated, task, 'loader123'));
  }
  assert.throws(() => verifyFluxControlDiskActivity(observation, task, 'other-loader'));
});

for (const [id, task] of [
  ['flux_canny_black_ink_cube', '4gv8bcow7Kk7'],
  ['flux_depth_marine_teal_bow_edit', 'GSYDNu2yTddj'],
]) {
  test(`the original ${id} preserves distinct source and control bytes`, async (t) => {
    const root = resolve('../MoDiff');
    const registry = join(root, 'data/qualification/release/canonical-workflow-run-receipts.v1.json');
    if (!existsSync(registry)) return t.skip('Saved private registry unavailable');
    const row = JSON.parse(readFileSync(registry, 'utf8')).receipts.find((r) => r.taskId === task);
    if (!row || !existsSync(resolve(root, row.evidencePath))) return t.skip('Saved private evidence unavailable');
    const template = JSON.parse(readFileSync(join(root, 'data/release-contract.v1.json'), 'utf8')).templates.find(
      (r) => r.id === id,
    );
    const baseline = await readResourceWorkloadBaseline({ clientRoot: resolve('.'), backendRoot: root, template });
    assert.equal(baseline.sourceTaskId, task);
    assert.equal(baseline.integratedFluxControl, true);
    assert.deepEqual(
      baseline.inputs.items.map((r) => r.role),
      ['reference_image_1', 'control_image'],
    );
    assert.notEqual(baseline.inputs.items[0].contentHash, baseline.inputs.items[1].contentHash);
    const { assertRetainedResourceGraph } = await import('./retained-resource-baseline.mjs');
    assertRetainedResourceGraph(baseline, baseline.graph.canonicalGraph, baseline.inputs.items);
    const swapped = baseline.inputs.items.map((r, i) => ({ ...r, role: baseline.inputs.items[1 - i].role }));
    assert.throws(() => assertRetainedResourceGraph(baseline, baseline.graph.canonicalGraph, swapped));
  });
}
