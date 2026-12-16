import assert from 'node:assert/strict';
import { canonicalGraphIdentity } from './live-proof-provenance.mjs';

function unique(items, predicate, label) {
  const matches = items.filter(predicate);
  assert.equal(matches.length, 1, label);
  return matches[0];
}

function connected(graph, binding, socket, module, action) {
  assert.equal(binding.sourceKey, socket);
  const source = graph.nodes[binding.sourceId];
  assert.equal(source?.module, module);
  assert.equal(source.action, action);
  return source.params;
}

function assembly(graph) {
  const [id, node] = unique(
    Object.entries(graph.nodes),
    ([, n]) => n.module === 'modules.Video' && n.action === 'ConcatenateAssets',
    'one final assembly',
  );
  const clips = connected(graph, node.params.clips, 'list', 'modules.Primitive', 'ToList');
  return { id, clips, transition: node.params.transition_seconds.value };
}

export function reviewedClipOrder(paths, shots) {
  assert.ok(Array.isArray(paths) && paths.length > 1);
  assert.deepEqual(
    paths,
    shots.map((shot) => shot.path),
  );
  assert.equal(new Set(paths).size, paths.length);
  assert.equal(new Set(shots.map((shot) => shot.media)).size, paths.length);
  for (const path of paths) assert.match(path, /^@data\/videos\/[\w.-]+\.mp4$/u);
}

function completedOutput(run, terminal, media, length) {
  const task = run.task;
  assert.match(task.runtimeFingerprint.fingerprint, /^sha256:[a-f0-9]{64}$/u);
  if (terminal) {
    assert.equal(terminal.type, 'graph_completed');
    assert.equal(terminal.sid, task.sid);
    assert.equal(terminal.task_id, task.task_id);
    assert.equal(terminal.runtimeFingerprint.fingerprint, task.runtimeFingerprint.fingerprint);
    assert.ok(['running', 'completed'].includes(task.status));
  } else assert.equal(task.status, 'completed');
  const output = unique(
    run.outputs,
    (o) => o.mediaHash === 'sha256:bytes:' + media && o.taskId === task.task_id,
    'saved output',
  );
  assert.equal(output.sid, task.sid);
  assert.equal(output.attemptIndex, task.attempt_index);
  const item = unique(output.mediaItems, (i) => i.mediaHash === output.mediaHash, 'encoded media');
  assert.equal(item.byteSize, length);
  assert.equal(item.mediaMetadata.source, 'encoded-file');
  const resolved = output.resolvedExecutionInputs;
  assert.equal(resolved.taskId, task.task_id);
  assert.equal(resolved.nodeId, output.nodeId);
  assert.equal(resolved.source, 'backend-execution');
  assert.equal(resolved.truncated, false);
  assert.deepEqual(resolved.uncapturedNodeIds, []);
  return { output, metadata: item.mediaMetadata, resolved: resolved.nodes };
}

// Older app runs retain the effective nested Block graph. New standalone runs
// retain the submitted graph. In both cases bind the pin to the actual upscaler.
function upscalerModel(run, submitted, id) {
  if (submitted) {
    assert.equal(submitted.sid, run.task.sid);
    assert.equal(submitted.nodes[id].action, 'Upscaler');
    return submitted.nodes[id].params.model_id.value;
  }
  const parent = unique(
    run.workflow_snapshot.nodes,
    (node) => id.startsWith('block-v2-node:' + node.id.length + ':' + node.id + ':'),
    'upscaler instance',
  );
  const inner = unique(
    parent.data.blockInstanceV2.effectiveGraph.nodes,
    (n) => id.endsWith(':' + n.nodeId.length + ':' + n.nodeId) && n.data.action === 'Upscaler',
    'upscaler stage',
  );
  return inner.data.params.model_id.value;
}

export function verifyShotAssembly({ evidence, review, template, readBlob }) {
  const read = (hash) => JSON.parse(readBlob(hash));
  const fresh = read(evidence.fresh);
  const identity = canonicalGraphIdentity(fresh).hash;
  assert.equal(identity, review.graph);
  assert.equal(review.decision, 'approved_private');
  const settings = template.workflowBlockSettings.qualityVideoSequence;
  assert.equal(settings.mode, 'text_to_video');
  const recipe = JSON.parse(settings.shotsJson);
  const published = assembly(fresh);
  const submitted = read(evidence.graph);
  const edit = assembly(submitted);
  assert.equal(Object.keys(submitted.nodes).length, 2);
  assert.equal(edit.transition, settings.transitionSeconds);
  assert.equal(published.transition, edit.transition);
  assert.equal(evidence.shots.length, recipe.length);
  reviewedClipOrder(edit.clips.item.value, evidence.shots);
  for (const [key, binding] of Object.entries(edit.clips)) {
    assert.ok(!binding.sourceId);
    if (key !== 'item') assert.equal(binding.value, undefined);
  }
  assert.equal(Object.keys(published.clips).length, recipe.length);
  const shotTasks = evidence.shots.map((shot, index) => {
    const run = read(shot.run);
    const { output, metadata, resolved } = completedOutput(
      run,
      shot.terminal && read(shot.terminal),
      shot.media,
      readBlob(shot.media).length,
    );
    const recorded = (module, action) => unique(resolved, (n) => n.module === module && n.action === action, action);
    const video = 'modules.DiffusersVideo';
    const wire = index === 0 ? 'item' : 'item>>>shot-' + String(index + 1).padStart(2, '0');
    const save = connected(fresh, published.clips[wire], 'asset', 'modules.Video', 'ExportAsset');
    const up = connected(fresh, save.video, 'output', 'modules.Spandrel', 'Upscaler');
    const decode = connected(fresh, up.image, 'video_out', video, 'DecodeLatents');
    const sample = connected(fresh, decode.latents, 'latents_out', video, 'Denoise');
    const encode = connected(fresh, sample.encoded_inputs, 'encoded_inputs', video, 'EncodeInputs');
    const model = connected(fresh, encode.pipeline, 'pipeline', video, 'LoadPipeline');
    assert.equal(encode.pipeline.sourceId, sample.pipeline.sourceId);
    assert.equal(decode.pipeline.sourceId, sample.pipeline.sourceId);
    const prompt = connected(fresh, encode.prompt, 'prompt', 'modules.VideoConditioning', 'ShotPrompt');
    const inputs = connected(fresh, sample.seed, 'seed', 'modules.VideoConditioning', 'ShotInputs');
    assert.equal(save.fps.sourceId, sample.seed.sourceId);
    assert.equal(save.fps.sourceKey, 'fps_out');
    assert.equal(prompt.storyboard.sourceId, inputs.storyboard.sourceId);
    const board = connected(fresh, prompt.storyboard, 'storyboard', 'modules.VideoConditioning', 'Storyboard');
    const entry = JSON.parse(board.shots_json.value)[index];
    assert.equal(prompt.index.value, index);
    assert.equal(inputs.index.value, index);
    assert.equal(prompt.prompt_override.value, '');
    assert.equal(inputs.use_seed_override.value, false);
    assert.deepEqual(entry, { title: recipe[index].title, prompt: recipe[index].prompt, seed: recipe[index].seed });
    const generator = recorded(video, 'LoadPipeline').fields;
    assert.match(model.revision.value, /^[a-f0-9]{40}$/u);
    assert.equal(model.model_id.value.value, generator.model_id.value);
    assert.equal(model.revision.value, generator.revision.value);
    assert.equal(model.dtype.value, generator.dtype.value);
    assert.equal(review.modelRevision, generator.model_id.value + '@' + generator.revision.value);
    const encoded = recorded(video, 'EncodeInputs').fields;
    assert.equal(encoded.prompt.value, entry.prompt);
    assert.equal(encoded.negative_prompt.value, encode.negative_prompt.value);
    assert.equal(encode.negative_prompt.value, recipe[index].negative_prompt ?? template.negativePrompt);
    assert.equal(encoded.max_sequence_length.value, encode.max_sequence_length.value);
    const denoised = recorded(video, 'Denoise').fields;
    assert.equal(denoised.seed.value, entry.seed);
    assert.equal(denoised.executed_task.value, sample.mode.value);
    for (const key of ['width', 'height', 'num_frames', 'num_inference_steps', 'guidance_scale'])
      assert.equal(denoised[key].value, sample[key].value);
    assert.equal(recorded(video, 'DecodeLatents').fields.output_type.value, decode.output_type.value);
    const scaled = recorded('modules.Spandrel', 'Upscaler');
    assert.equal(scaled.fields.model_id.value, up.model_id.value.value);
    assert.deepEqual(upscalerModel(run, shot.graph && read(shot.graph), scaled.nodeId), up.model_id.value);
    assert.equal(recorded('modules.Video', 'ExportAsset').nodeId, output.nodeId);
    assert.equal(metadata.frame_count, sample.num_frames.value);
    assert.equal(metadata.fps, inputs.fps.value);
    assert.equal(metadata.fps, settings.fps);
    for (const key of ['width', 'height']) assert.equal(metadata[key], template.example.expectedOutput[key]);
    return {
      taskId: run.task.task_id,
      outputHash: output.mediaHash,
      runtimeFingerprint: run.task.runtimeFingerprint.fingerprint,
    };
  });
  const terminal = read(evidence.terminal);
  const run = read(evidence.run);
  const { metadata, resolved, output } = completedOutput(run, terminal, review.media, readBlob(review.media).length);
  assert.equal(run.task.sid, submitted.sid);
  assert.equal(run.task.status, 'completed');
  assert.equal(output.nodeId, edit.id);
  assert.deepEqual(
    resolved.map((n) => [n.nodeId, n.module, n.action]).sort(),
    Object.entries(submitted.nodes)
      .map(([id, n]) => [id, n.module, n.action])
      .sort(),
  );
  assert.equal(metadata.frame_count, template.example.expectedOutput.frames);
  assert.equal(metadata.fps, settings.fps);
  for (const key of ['width', 'height']) assert.equal(metadata[key], template.example.expectedOutput[key]);
  assert.equal(submitted.runtimeHints.resourceMode, 'expert');
  assert.equal(run.task.runtimePreparation.resourceMode, 'expert');
  assert.equal(run.task.resourceCandidateId, null);
  assert.ok(terminal.executionTime > 0 && Number.isFinite(terminal.executionTime));
  assert.ok(
    Number.isSafeInteger(terminal.runtimeMeasurement.peakAllocatedBytes) &&
      terminal.runtimeMeasurement.peakAllocatedBytes > 0,
  );
  return {
    templateId: template.id,
    proofKind: 'native_shots_and_assembly',
    evidenceMatch: 'reviewed_shots_and_assembly',
    graphHash: identity,
    assemblyGraphHash: canonicalGraphIdentity(submitted).hash,
    modelRevision: review.modelRevision,
    shotTasks,
    taskId: run.task.task_id,
    outputHash: output.mediaHash,
    resourceMode: 'expert',
    resourceCandidateId: null,
    runtimeFingerprint: run.task.runtimeFingerprint.fingerprint,
    measurementScope: 'assembly_only',
    executionDurationSeconds: terminal.executionTime,
    peakMemoryBytes: terminal.runtimeMeasurement.peakAllocatedBytes,
    capturedAt: output.createdAt,
  };
}
