import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { canonicalGraphIdentity } from './live-proof-provenance.mjs';
import { readNativeTemplateReview } from './native-template-review.mjs';

test('a private template replay verifies the authoring graph, source files, native completion, reviewed bytes and mix settings', () => {
  using root = mkdtempDisposableSync(join(tmpdir(), 'modiff-replay-'));
  const store = join(root.path, 'data/qualification/release/native-template-replays');
  mkdirSync(store, { recursive: true });
  const put = (value, extension = '') => {
    const bytes = Buffer.from(typeof value === 'string' ? value : JSON.stringify(value));
    const h = createHash('sha256').update(bytes).digest('hex');
    writeFileSync(join(store, h + extension), bytes);
    return h;
  };
  const nodes = {};
  const fields = ['sourceVideo', 'sourceAudio', 'referenceAudio'];
  const sources = fields.map((field, i) => {
    const file = '@data/inputs/' + field;
    const hash = put(field);
    nodes[field] = { module: i ? 'modules.Audio' : 'modules.Video', action: 'Load', params: { file: { value: file } } };
    return { node: field, field, path: file, hash, bytes: field.length };
  });
  const wire = (sourceId, sourceKey) => ({ display: 'input', sourceId, sourceKey });
  nodes.trim = {
    module: 'modules.Audio',
    action: 'TrimPad',
    params: {
      audio: wire('sourceAudio', 'audio'),
      duration_seconds: { value: 2 },
      target_sample_rate: { value: 48000 },
    },
  };
  nodes.mix = {
    module: 'modules.Audio',
    action: 'MixLayer',
    params: {
      main: wire('trim', 'output'),
      layer: wire('referenceAudio', 'audio'),
      level_db: { value: 0 },
      start_seconds: { value: 0 },
    },
  };
  nodes.output = {
    module: 'modules.Video',
    action: 'MuxAudioAsset',
    params: {
      video: wire('sourceVideo', 'filename'),
      audio: wire('mix', 'output'),
      preview: { display: 'ui_video', sourceKey: 'file' },
    },
  };
  const graph = {
    sid: 's',
    nodes,
    paths: [[...fields, 'trim', 'mix', 'output']],
    runtimeHints: { resourceMode: 'expert' },
  };
  const media = put('test movie');
  const terminal = {
    sid: 's',
    type: 'graph_completed',
    task_id: 't',
    executionTime: 1,
    resourceCandidateId: null,
    runtimeFingerprint: { fingerprint: 'sha256:' + '1'.repeat(64) },
    runtimeMeasurement: { peakAllocatedBytes: 1 },
  };
  const run = {
    task: {
      task_id: 't',
      sid: 's',
      status: 'completed',
      resourceCandidateId: null,
      runtimePreparation: { resourceMode: 'expert' },
      runtimeFingerprint: terminal.runtimeFingerprint,
    },
    outputs: [
      {
        taskId: 't',
        nodeId: 'output',
        fieldKey: 'preview',
        mediaHash: 'sha256:bytes:' + media,
        mediaItems: [
          { mediaHash: 'sha256:bytes:' + media, byteSize: 10, mediaMetadata: { width: 8, height: 4, frame_count: 3 } },
        ],
        resolvedExecutionInputs: {
          source: 'backend-execution',
          taskId: 't',
          truncated: false,
          uncapturedNodeIds: [],
          nodes: Object.entries(nodes).map(([nodeId, { module, action }]) => ({ nodeId, module, action })),
        },
      },
    ],
  };
  const template = {
    id: 'test',
    modelType: 'BuiltinVideoOperation',
    inputBindings: sources.map((s) => ({
      field: s.field,
      origin: 'template',
      defaultAssets: [{ runtimeSha256: 'sha256:bytes:' + s.hash }],
    })),
    example: { lockedSettings: { resourceMode: 'expert' }, expectedOutput: { width: 8, height: 4, frames: 3 } },
    workflowBlockSettings: { retainedSoundMix: { durationSeconds: 2, sampleRate: 48000, levelDb: 0, startSeconds: 0 } },
  };
  const evidence = {
    format: 'modiff.native-template-replay.v1',
    fresh: put(graph),
    graph: put(graph),
    run: put(run),
    terminal: put(terminal),
    sources,
  };
  const review = {
    id: 'test',
    evidence: put(evidence, '.json'),
    decision: 'approved_private',
    graph: canonicalGraphIdentity(graph).hash,
    templateLock: 'lock',
    promptHash: 'prompt',
    inputContract: 'inputs',
    media,
  };
  const args = { backendRoot: root.path, template, review, lock: 'lock', promptHash: 'prompt', inputHash: 'inputs' };
  assert.equal(readNativeTemplateReview(args).taskId, 't');
  assert.equal(readNativeTemplateReview({ ...args, lock: 'other' }), null);
  assert.equal(readNativeTemplateReview({ ...args, inputHash: 'other' }), null);
  assert.throws(() => readNativeTemplateReview({ ...args, review: { ...review, decision: 'pending' } }));
  function tamper(modification) {
    const changed = structuredClone(evidence);
    Object.assign(changed, modification);
    return () => readNativeTemplateReview({ ...args, review: { ...review, evidence: put(changed, '.json') } });
  }
  assert.throws(tamper({ terminal: put({ ...terminal, type: 'graph_failed' }) }));
  assert.throws(tamper({ terminal: put({ ...terminal, runtimeMeasurement: {} }) }));
  const fresh = structuredClone(graph);
  fresh.nodes.mix.params.level_db.value = -18;
  assert.throws(tamper({ fresh: put(fresh) }));
  const wrong = structuredClone(template);
  wrong.workflowBlockSettings.retainedSoundMix.levelDb = -18;
  assert.throws(() => readNativeTemplateReview({ ...args, template: wrong }));
  const data = readFileSync(join(store, media));
  data[0] ^= 255;
  writeFileSync(join(store, media), data);
  assert.throws(() => readNativeTemplateReview(args));
});
