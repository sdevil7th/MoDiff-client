import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  checkVideoResourceExecution,
  checkVideoWorkerSource,
  readNativeVideoResourceObservations,
} from './native-video-resource-observations.mjs';
import { readResourceWorkloadBaseline } from './retained-resource-baseline.mjs';
import { readCanonicalEvidenceFile } from './release-contract-core.mjs';
import { technicalMediaErrors, technicalResourceVideoErrors } from './template-gallery-harness.mjs';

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
const available = existsSync(index);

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
    const rows = await readNativeVideoResourceObservations(context);
    assert.equal(rows.length, read(index).observations.length);
    const first = readCanonicalEvidenceFile(release, read(index).observations[0]);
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
