import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';

import { canonicalEvidenceWritePath } from './release-contract-core.mjs';
import { canonicalGraphIdentity } from './live-proof-provenance.mjs';
import { verifyShotAssembly } from './reviewed-shot-assembly.mjs';

const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const digest = /^[a-f0-9]{64}$/u;
const json = (bytes) => JSON.parse(bytes.toString('utf8'));

/** An exact template replay is independent of a model's canonical workflow or hardware qualification. */
export function readNativeTemplateReview({ backendRoot, template, review, lock, promptHash, inputHash }) {
  if (
    !review ||
    review.id !== template.id ||
    review.templateLock !== lock ||
    review.promptHash !== promptHash ||
    review.inputContract !== (inputHash ?? null)
  )
    return null;
  assert.match(review.evidence, digest);
  const root = 'data/qualification/release/native-template-replays';
  const refPath = (name) => canonicalEvidenceWritePath(backendRoot, root + '/' + name);
  const descriptorPath = refPath(review.evidence + '.json');
  if (!existsSync(descriptorPath)) return null;
  const bytes = readFileSync(descriptorPath);
  assert.equal(sha(bytes), review.evidence);
  const evidence = json(bytes);
  function readBlob(hash) {
    assert.match(hash, digest);
    const value = readFileSync(refPath(hash));
    assert.equal(sha(value), hash);
    return value;
  }
  if (evidence.format === 'modiff.reviewed-shot-assembly.v1') {
    return {
      ...verifyShotAssembly({ evidence, review, template, readBlob }),
      provenanceHash: 'sha256:' + review.evidence,
      provenancePath: root + '/' + review.evidence + '.json',
    };
  }
  assert.equal(evidence.format, 'modiff.native-template-replay.v1');
  const graph = json(readBlob(evidence.graph));
  const fresh = json(readBlob(evidence.fresh));
  for (const source of evidence.sources) {
    assert.equal(readBlob(source.hash).length, source.bytes);
    const node = fresh.nodes[source.node];
    assert.ok(
      node && node.action === 'Load' && ['modules.Image', 'modules.Video', 'modules.Audio'].includes(node.module),
    );
    assert.ok(/^@data\/(audio|images|videos|inputs)\//u.test(source.path) && !source.path.includes('..'));
    const current = node.params.file.value;
    if (source.field) {
      const binding = template.inputBindings.find((row) => row.field === source.field && row.origin === 'template');
      assert.equal(binding?.defaultAssets?.[0]?.runtimeSha256, 'sha256:bytes:' + source.hash);
      assert.deepEqual(current, source.path);
    } else {
      assert.deepEqual(current, []);
      node.params.file.value = [source.path];
    }
  }
  const loaders = Object.entries(graph.nodes).filter(
    ([, n]) => n.action === 'Load' && ['modules.Audio', 'modules.Image', 'modules.Video'].includes(n.module),
  );
  assert.deepEqual(loaders.map(([id]) => id).sort(), evidence.sources.map((s) => s.node).sort());
  const identity = canonicalGraphIdentity(graph).hash;
  assert.equal(identity, canonicalGraphIdentity(fresh).hash);
  assert.equal(identity, review.graph);
  const run = json(readBlob(evidence.run));
  const terminal = json(readBlob(evidence.terminal));
  assert.equal(terminal.type, 'graph_completed');
  assert.equal(run.task.status, 'completed');
  assert.equal(run.task.task_id, terminal.task_id);
  assert.equal(terminal.sid, graph.sid);
  assert.equal(run.task.sid, graph.sid);
  const media = readBlob(review.media);
  const output = run.outputs.find(
    (item) => item.mediaHash === 'sha256:bytes:' + review.media && item.taskId === terminal.task_id,
  );
  assert.ok(output && graph.nodes[output.nodeId]?.params[output.fieldKey]);
  const file = output.mediaItems.find((item) => item.mediaHash === output.mediaHash);
  assert.equal(file.byteSize, media.length);
  const expected = template.example.expectedOutput;
  for (const [key, stored] of [
    ['width', 'width'],
    ['height', 'height'],
    ['frames', 'frame_count'],
  ]) {
    if (expected?.[key]) assert.equal(file.mediaMetadata[stored], expected[key]);
  }
  const resolved = output.resolvedExecutionInputs;
  assert.equal(resolved.source, 'backend-execution');
  assert.equal(resolved.taskId, terminal.task_id);
  assert.equal(resolved.truncated, false);
  assert.deepEqual(resolved.uncapturedNodeIds, []);
  const nodes = new Map(resolved.nodes.map((n) => [n.nodeId, n]));
  for (const [id, node] of Object.entries(graph.nodes)) {
    assert.equal(nodes.get(id)?.module, node.module);
    assert.equal(nodes.get(id)?.action, node.action);
  }
  const settings = template.workflowBlockSettings?.retainedSoundMix;
  const resourceMode = run.task.runtimePreparation?.resourceMode;
  assert.equal(resourceMode, graph.runtimeHints.resourceMode);
  if (fresh.runtimeHints?.resourceMode) assert.equal(resourceMode, fresh.runtimeHints.resourceMode);
  assert.equal(resourceMode, 'expert');
  assert.equal(terminal.resourceCandidateId ?? null, run.task.resourceCandidateId);
  assert.equal(run.task.resourceCandidateId, null);
  let modelRevision = null;
  if (settings) {
    assert.equal(template.modelType, 'BuiltinVideoOperation');
    assert.equal(evidence.sources.length, 3);
    const find = (module, action) =>
      Object.values(graph.nodes).find((n) => n.module === module && n.action === action)?.params;
    const mixer = find('modules.Audio', 'MixLayer'),
      trim = find('modules.Audio', 'TrimPad');
    assert.equal(mixer.level_db.value, settings.levelDb);
    assert.equal(mixer.start_seconds.value, settings.startSeconds);
    assert.equal(trim.duration_seconds.value, settings.durationSeconds);
    assert.equal(trim.target_sample_rate.value, settings.sampleRate);
    assert.ok(find('modules.Video', 'MuxAudioAsset'));
    assert.equal(evidence.sources.filter((s) => s.field).length, 3);
  } else {
    function stage(action) {
      const matches = Object.entries(graph.nodes).filter(([, n]) => n.action === action);
      assert.equal(matches.length, 1, action);
      const [id, node] = matches[0];
      return { params: node.params, observed: nodes.get(id).fields };
    }
    const loader = stage('LoadPipeline');
    const pin = loader.params.revision.value;
    assert.match(pin, /^[a-f0-9]{40}$/u);
    assert.equal(loader.observed.revision.value, pin);
    assert.equal(loader.observed.model_id.value, loader.params.model_id.value.value);
    modelRevision = loader.params.model_id.value.value + '@' + pin;
    assert.equal(modelRevision, review.modelRevision);
    const encoded = stage('EncodeInputs');
    const sampler = stage('Denoise');
    assert.equal(encoded.params.prompt.value, template.prompt);
    assert.equal(encoded.params.negative_prompt.value, template.negativePrompt);
    assert.equal(encoded.observed.prompt.value, template.prompt);
    assert.equal(encoded.observed.negative_prompt.value, template.negativePrompt);
    assert.equal(sampler.params.seed.value, template.example.lockedSeed);
    assert.equal(sampler.observed.seed.value, template.example.lockedSeed);
    for (const [field, key] of [
      ['width', 'width'],
      ['height', 'height'],
      ['num_frames', 'numFrames'],
      ['num_inference_steps', 'steps'],
      ['guidance_scale', 'guidanceScale'],
    ]) {
      assert.equal(sampler.params[field].value, template.example.lockedSettings[key]);
      assert.equal(sampler.observed[field].value, sampler.params[field].value);
    }
    if (sampler.params.secondary_guidance_scale)
      assert.equal(sampler.observed.secondary_guidance_scale.value, sampler.params.secondary_guidance_scale.value);
    assert.equal(file.mediaMetadata.fps, template.example.lockedSettings.fps);
    for (const source of evidence.sources)
      assert.ok(nodes.get(source.node)?.fields.source_hashes?.value?.includes(source.hash));
  }
  assert.equal(review.decision, 'approved_private');
  assert.match(terminal.runtimeFingerprint.fingerprint, /^sha256:[a-f0-9]{64}$/u);
  assert.equal(terminal.runtimeFingerprint.fingerprint, run.task.runtimeFingerprint.fingerprint);
  assert.ok(Number.isFinite(terminal.executionTime) && terminal.executionTime > 0);
  assert.ok(
    Number.isSafeInteger(terminal.runtimeMeasurement.peakAllocatedBytes) &&
      terminal.runtimeMeasurement.peakAllocatedBytes >= 0,
  );
  return {
    templateId: template.id,
    proofKind: 'native_template_replay',
    evidenceMatch: 'exact_reviewed_template_replay',
    taskId: terminal.task_id,
    graphHash: identity,
    modelRevision,
    resourceMode,
    resourceCandidateId: run.task.resourceCandidateId,
    outputHash: output.mediaHash,
    runtimeFingerprint: terminal.runtimeFingerprint.fingerprint,
    executionDurationSeconds: terminal.executionTime,
    peakMemoryBytes: terminal.runtimeMeasurement.peakAllocatedBytes,
    provenanceHash: 'sha256:' + review.evidence,
    provenancePath: root + '/' + review.evidence + '.json',
    capturedAt: output.createdAt,
  };
}
