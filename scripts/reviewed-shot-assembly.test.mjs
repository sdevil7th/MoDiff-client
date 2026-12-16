import assert from 'node:assert/strict';
import test from 'node:test';
import { canonicalGraphIdentity } from './live-proof-provenance.mjs';
import { verifyShotAssembly } from './reviewed-shot-assembly.mjs';

// Two independent shot runs, followed by a third task that assembles their files.
function example() {
  const value = (v) => ({ value: v });
  const link = (sourceId, sourceKey) => ({ sourceId, sourceKey });
  const node = (module, action, params = {}) => ({ module, action, params });
  const video = 'modules.DiffusersVideo';
  const vc = 'modules.VideoConditioning';
  const repo = 'example/model',
    revision = 'c'.repeat(40);
  const up = { value: 'example/upscale', revision, sha256: '1'.repeat(64) };
  const board = [0, 1].map((i) => ({ title: 'Shot ' + i, prompt: 'View ' + i, seed: i + 1 }));
  const fingerprint = { fingerprint: 'sha256:' + 'a'.repeat(64) };
  const template = {
    id: 'film',
    negativePrompt: 'blur',
    example: { expectedOutput: { frames: 8, width: 32, height: 32 } },
    workflowBlockSettings: {
      qualityVideoSequence: { mode: 'text_to_video', shotsJson: JSON.stringify(board), transitionSeconds: 0, fps: 8 },
    },
  };
  const fresh = {
    nodes: {
      book: node(vc, 'Storyboard', { shots_json: value(JSON.stringify(board)) }),
      model: node(video, 'LoadPipeline', {
        dtype: value('bfloat16'),
        model_id: value({ value: repo }),
        revision: value(revision),
      }),
    },
  };
  const join = node('modules.Video', 'ConcatenateAssets', {
    clips: link('list', 'list'),
    transition_seconds: value(0),
  });
  fresh.nodes.join = join;
  fresh.nodes.list = node('modules.Primitive', 'ToList');
  const shots = [];
  const files = {
    fresh,
    graph: {
      sid: 'mix',
      runtimeHints: { resourceMode: 'expert' },
      nodes: { join, list: node('modules.Primitive', 'ToList') },
    },
  };
  const evidence = { graph: 'graph', fresh: 'fresh', run: 'run', terminal: 'terminal', shots };
  function capture(sid, id, media, count, graph) {
    const task = {
      sid,
      task_id: sid,
      status: 'completed',
      attempt_index: 0,
      runtimeFingerprint: fingerprint,
      runtimePreparation: { resourceMode: 'expert' },
      resourceCandidateId: null,
    };
    const result = {
      sid,
      nodeId: id,
      taskId: sid,
      attemptIndex: 0,
      mediaHash: 'sha256:bytes:' + media,
      mediaItems: [
        {
          mediaHash: 'sha256:bytes:' + media,
          byteSize: 1,
          mediaMetadata: { source: 'encoded-file', frame_count: count, width: 32, height: 32, fps: 8 },
        },
      ],
      resolvedExecutionInputs: {
        taskId: sid,
        nodeId: id,
        source: 'backend-execution',
        truncated: false,
        uncapturedNodeIds: [],
        nodes: Object.entries(graph).map(([nodeId, n]) => ({
          nodeId,
          module: n.module,
          action: n.action,
          fields: { ...n.params },
        })),
      },
    };
    return { task, outputs: [result] };
  }
  for (const [i, entry] of board.entries()) {
    const sid = 'run' + i,
      media = 'shot' + i;
    const stage = (key, module, action, params) => (fresh.nodes[key + i] = node(module, action, params));
    const p = link('model', 'pipeline');
    stage('inputs', vc, 'ShotInputs', {
      storyboard: link('book', 'storyboard'),
      index: value(i),
      use_seed_override: value(false),
      fps: value(8),
    });
    stage('prompt', vc, 'ShotPrompt', {
      storyboard: link('book', 'storyboard'),
      index: value(i),
      prompt_override: value(''),
    });
    stage('encode', video, 'EncodeInputs', {
      prompt: link('prompt' + i, 'prompt'),
      pipeline: p,
      negative_prompt: value('blur'),
      max_sequence_length: value(32),
    });
    stage('sample', video, 'Denoise', {
      pipeline: p,
      mode: value('text_to_video'),
      seed: link('inputs' + i, 'seed'),
      encoded_inputs: link('encode' + i, 'encoded_inputs'),
      width: value(16),
      height: value(16),
      num_frames: value(4),
      num_inference_steps: value(3),
      guidance_scale: value(1),
    });
    stage('decode', video, 'DecodeLatents', {
      pipeline: p,
      latents: link('sample' + i, 'latents_out'),
      output_type: value('pil'),
    });
    stage('up', 'modules.Spandrel', 'Upscaler', { model_id: value(up), image: link('decode' + i, 'video_out') });
    stage('save', 'modules.Video', 'ExportAsset', {
      video: link('up' + i, 'output'),
      fps: link('inputs' + i, 'fps_out'),
    });
    fresh.nodes.list.params[i ? 'item>>>shot-02' : 'item'] = link('save' + i, 'asset');
    const nodes = Object.fromEntries(
      Object.entries(fresh.nodes).filter(([id]) => id === 'model' || id.endsWith(String(i))),
    );
    const run = capture(sid, 'save' + i, media, 4, nodes);
    const field = (action) => run.outputs[0].resolvedExecutionInputs.nodes.find((n) => n.action === action).fields;
    field('EncodeInputs').prompt = value(entry.prompt);
    field('LoadPipeline').model_id = value(repo);
    field('Upscaler').model_id = value(up.value);
    field('Denoise').seed = value(entry.seed);
    field('Denoise').executed_task = value('text_to_video');
    files[sid] = run;
    files['graph' + i] = { sid, nodes };
    files[media] = Buffer.from([i]);
    shots.push({ path: '@data/videos/clip' + i + '.mp4', media, run: sid, graph: 'graph' + i });
  }
  files.graph.nodes.list.params.item = value(shots.map((s) => s.path));
  files.master = Buffer.from([9]);
  files.run = capture('mix', 'join', 'master', 8, files.graph.nodes);
  files.terminal = {
    type: 'graph_completed',
    sid: 'mix',
    task_id: 'mix',
    runtimeFingerprint: fingerprint,
    executionTime: 1,
    runtimeMeasurement: { peakAllocatedBytes: 10 },
  };
  const review = {
    decision: 'approved_private',
    graph: canonicalGraphIdentity(fresh).hash,
    media: 'master',
    modelRevision: repo + '@' + revision,
  };
  const readBlob = (k) => (Buffer.isBuffer(files[k]) ? files[k] : Buffer.from(JSON.stringify(files[k])));
  return { evidence, review, template, readBlob, files };
}

test('qualification reports each shot and attributes the assembly measurements to its own task', () => {
  const result = verifyShotAssembly(example());
  assert.deepEqual(
    result.shotTasks.map((s) => s.taskId),
    ['run0', 'run1'],
  );
  assert.equal(result.taskId, 'mix');
  assert.equal(result.measurementScope, 'assembly_only');
});

test('an ordered edit needs every matching shot, its settings, media, and its own successful run', () => {
  const changes = [
    (x) => x.evidence.shots.reverse(),
    (x) => x.evidence.shots.pop(),
    (x) => (x.files.run0.task.status = 'running'),
    (x) => (x.files.terminal.task_id = 'run0'),
    (x) => (x.files.run0.outputs[0].resolvedExecutionInputs.truncated = true),
    (x) =>
      (x.files.run0.outputs[0].resolvedExecutionInputs.nodes.find(
        (n) => n.action === 'EncodeInputs',
      ).fields.prompt.value = 'other'),
    (x) =>
      (x.files.run1.outputs[0].resolvedExecutionInputs.nodes.find((n) => n.action === 'Denoise').fields.seed.value =
        99),
    (x) => x.files.run1.outputs[0].mediaItems[0].byteSize++,
    (x) => (x.files.graph.nodes.join.params.transition_seconds.value = 1),
    (x) =>
      (x.files.graph1.nodes.up1 = { ...x.files.graph1.nodes.up1, params: { model_id: { value: { value: 'other' } } } }),
  ];
  for (const change of changes) {
    const x = example();
    change(x);
    assert.throws(() => verifyShotAssembly(x), assert.AssertionError);
  }
});
