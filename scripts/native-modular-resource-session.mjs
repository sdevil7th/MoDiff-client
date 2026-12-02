import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { hashString, stableStringify } from '../src/studio/stableHash.ts';
import { canonicalGraphIdentity } from './live-proof-provenance.mjs';
import { checkNativeResourceSession } from './native-resource-session.mjs';
import { checkModularQuantizedGraph } from './modular-nf4-resource.mjs';

// These image families share the 60-block transformer and text encoder. The
// receipt must observe every packed layer separately on both components.
const qwenNf4Layers = { transformer: 846, text_encoder: 358 };
const portraitNf4Layers = {
  transformer: 839,
  text_encoder: 358,
  doubleQuant: false,
  preserveModules: 'time_text_embed,img_in,txt_in,norm_out,proj_out,transformer_blocks.0.img_mod',
};

const comparisons = new Map([
  [
    'flux_dev_expert_text_to_image',
    {
      type: 'FluxModularPipeline',
      publicType: 'FluxDevPipeline',
      display: 'image',
      modes: [],
      fp8: { provider: 'quanto', mode: 'quanto_float8' },
    },
  ],
  [
    'flux_kontext_edit',
    {
      type: 'FluxKontextModularPipeline',
      publicType: 'FluxKontextPipeline',
      display: 'image',
      modes: [],
      fp8: { provider: 'torchao', mode: 'torchao_float8' },
    },
  ],
  [
    'qwen_edit_plus_single_image',
    {
      type: 'QwenImageEditPlusModularPipeline',
      display: 'image',
      modes: [],
      nf4Layers: qwenNf4Layers,
    },
  ],
  [
    'qwen_layered_portrait',
    {
      type: 'QwenImageLayeredModularPipeline',
      display: 'image_collection',
      modes: ['none'],
      nf4Layers: portraitNf4Layers,
    },
  ],
  [
    'high_quality',
    {
      type: 'QwenImageModularPipeline',
      display: 'image',
      modes: ['none'],
      nf4Layers: qwenNf4Layers,
    },
  ],
  [
    'qwen_inpaint_object_replace',
    { type: 'QwenImageEditModularPipeline', display: 'image', modes: ['none'], nf4Layers: qwenNf4Layers },
  ],
  ['flux2_dev_text_to_image', { type: 'Flux2ModularPipeline', display: 'image', modes: ['model_cpu', 'group_disk'] }],
]);

// These loader observations come from installed Diffusers hooks or the devices
// of the component's real parameters and buffers after placement.
export function checkModularResourcePlacement(row, type, mode, device) {
  let expected;
  if (type === 'Flux2ModularPipeline' && mode === 'group_disk') {
    expected = { text_encoder: 'group_disk_block', transformer: 'group_disk_block', vae: 'group_cpu_leaf' };
  } else if (
    mode === 'none' &&
    ['QwenImageModularPipeline', 'QwenImageEditModularPipeline', 'QwenImageLayeredModularPipeline'].includes(type)
  ) {
    expected = { text_encoder: 'resident', transformer: 'resident', vae: 'resident' };
  } else {
    return;
  }
  assert.deepEqual(row.inferencePlacement, {
    schemaVersion: 1,
    source: 'modular-loader',
    device,
    components: expected,
  });
}

// Resource comparisons use the original locked graph. The native /graph API
// stores the visual graph on its output, but a browser usually supplies the
// apiGraphSnapshot. Join the actual POST to its native ack and executed rows
// here; never add this derived field to the original backend output.
export function checkedModularResourceOutput(observation, baseline) {
  const { request, events, raw } = observation;
  assert.equal(baseline.format, 'modiff.live-proof.provenance.v2');
  const { id } = baseline.template;
  const profile = comparisons.get(id);
  assert.ok(profile, 'Missing reviewed modular resource comparison for ' + id);
  const { type } = profile;
  const { task, output } = checkNativeResourceSession(observation, {
    originalTaskId: baseline.taskId,
    type,
    displayType: profile.display,
    expectedMediaCount: baseline.output.count,
  });
  const form = request.runtimeHints.workflowSnapshot.studioForm;
  if (profile.publicType) assert.equal(form.modelType, profile.publicType);
  const nf4 = form.quantizationMode === 'bnb_4bit';
  const fp8 = profile.fp8;
  if (nf4) assert.ok(profile.nf4Layers, 'No measured NF4 component contract for this template');
  else if (fp8) assert.equal(form.quantizationMode, fp8.mode);
  else assert.equal(form.quantizationMode, 'none');
  assert.equal(request.runtimeHints.workflowSnapshot.activeTemplateId, id);
  assert.equal(output.templateId, id);
  assert.deepEqual(output.formSnapshot, form);
  assert.deepEqual(
    output.graphSnapshot,
    Object.fromEntries(['nodes', 'edges', 'viewport'].map((k) => [k, request.runtimeHints.workflowSnapshot[k]])),
  );
  // A Studio submission hashes the form and graph together. Native scripted
  // resource sessions use their recorded graph-only correlation instead.
  const correlation =
    nf4 || fp8
      ? hashString(
          stableStringify({
            form,
            nodes: request.nodes,
            paths: request.paths,
            deterministicMode: request.deterministicMode,
            provenance: request.provenance,
            ...(request.runtimeHints.executionPurpose
              ? {
                  loopsPresent: Object.hasOwn(request, 'loops'),
                  loops: request.loops ?? null,
                  executionPurpose: request.runtimeHints.executionPurpose,
                }
              : {}),
          }),
        )
      : createHash('sha256').update(JSON.stringify(request.nodes)).digest('hex').slice(0, 8);
  assert.equal(request.runtimeHints.runInputHash, 'run_' + correlation);
  if (output.apiGraphSnapshot !== undefined) assert.deepEqual(output.apiGraphSnapshot, request);
  const canonical = structuredClone(canonicalGraphIdentity(request).canonicalGraph);
  const orig = baseline.graph.canonicalGraph;
  const owner = (g) => {
    const rows = g.nodes.filter((n) => n.module === 'modules.ModularDiffusers' && n.action === 'ModelsLoader');
    assert.equal(rows.length, 1);
    return rows[0];
  };
  const a = owner(canonical),
    b = owner(orig);
  const mode = a.params.offload_mode.value;
  assert.ok(nf4 ? mode === 'model_cpu' : fp8 ? mode === 'group_disk' : profile.modes.includes(mode));
  assert.equal(a.params.model_type.value, type);
  assert.deepEqual(a.params.auto_offload, { value: mode !== 'none' });
  assert.equal(form.resourceMode, 'expert');
  assert.equal(form.offloadMode, mode);
  assert.equal(form.autoOffload, mode !== 'none');
  if (nf4 || fp8) {
    assert.equal(task.runtimeMeasurement.backend, fp8 ? 'rocm' : 'cuda');
    checkModularQuantizedGraph(
      canonical,
      baseline,
      output,
      form,
      { nf4: profile.nf4Layers, fp8, storage: observation.storage, task },
      request,
    );
  } else {
    assert.notEqual(mode, b.params.offload_mode.value);
    for (const key of ['auto_offload', 'offload_mode']) a.params[key] = b.params[key];
    assert.deepEqual(canonical, orig);
  }
  const end = events.find((event) => event.type === 'graph_completed');
  const rows = output.resolvedExecutionInputs;
  assert.equal(rows.source, 'backend-execution');
  assert.equal(rows.taskId, task.task_id);
  assert.equal(rows.truncated, false);
  assert.deepEqual(rows.uncapturedNodeIds, []);
  const fullIds = Object.keys(request.nodes).sort();
  assert.deepEqual(rows.nodes.map((n) => n.nodeId).sort(), fullIds);
  const executed = events.filter((e) => e.type === 'executed');
  assert.deepEqual(executed.map((e) => e.node).sort(), fullIds);
  for (const row of rows.nodes) {
    const node = request.nodes[row.nodeId],
      event = executed.find((e) => e.node === row.nodeId);
    assert.equal(row.module, node.module);
    assert.equal(row.action, node.action);
    assert.equal(event.name, node.module + '.' + node.action);
    assert.equal(event.status, 'succeeded');
    assert.equal(event.attempt_index, 0);
    assert.equal(event.client_run_id, task.client_run_id);
    assert.equal(event.run_input_hash, task.run_input_hash);
    assert.equal(event.workflow_tab_id, task.workflow_tab_id);
    if (['ModelsLoader', 'EncodePrompt', 'ImageEncode', 'Denoise', 'DecodeLatents'].includes(node.action)) {
      assert.equal(event.hasChanged, true);
      assert.ok(event.executionTime.last > 0);
    }
    if (node.action === 'Denoise') {
      const steps = node.params.num_inference_steps.value;
      assert.deepEqual(row.fields.num_inference_steps, { source: 'literal', value: steps });
      assert.ok(
        events.some(
          (e) => e.node === row.nodeId && e.type === 'progress' && e.current_step === steps && e.total_steps === steps,
        ),
      );
    }
    if (node.action === 'ModelsLoader') {
      for (const k of ['dtype', 'device', 'offload_mode', 'auto_offload', 'revision', 'model_type']) {
        assert.deepEqual(row.fields[k], { source: 'literal', value: node.params[k].value });
      }
      checkModularResourcePlacement(row, type, mode, node.params.device.value);
    }
  }
  assert.ok(task.runtimeMeasurement.elapsedSeconds > 0 && task.runtimeMeasurement.peakAllocatedBytes > 0);
  assert.equal(end.runtimeMeasurement.peakAllocatedBytes, task.runtimeMeasurement.peakAllocatedBytes);
  return { ...output, apiGraphSnapshot: request };
}

export function verifyNativeModularResourceProof(proof, baseline) {
  const session = proof.resourceNativeModularSession;
  const output = checkedModularResourceOutput(session, baseline);
  const task = session.raw.task;
  assert.equal(proof.taskId, task.task_id);
  assert.equal(proof.graphHash, canonicalGraphIdentity(session.request).hash);
  assert.equal(proof.graph.executionPlan.offloadMode, output.formSnapshot.offloadMode);
  assert.equal(proof.backendReportedRuntimeFingerprint, task.runtimeFingerprint.fingerprint);
  assert.equal(proof.backendSourceFingerprint, task.runtimeFingerprint.backendSource.fingerprint);
  assert.equal(proof.execution.peakMemoryBytes, task.runtimeMeasurement.peakAllocatedBytes);
  assert.equal(proof.execution.elapsedSeconds, task.runtimeMeasurement.elapsedSeconds);
  assert.equal(proof.output.items.length, output.mediaItems.length);
  for (const [i, item] of output.mediaItems.entries()) {
    const measured = proof.output.items[i];
    assert.deepEqual(
      [measured.backendMediaHash, measured.byteSize, measured.width, measured.height],
      [item.mediaHash, item.byteSize, item.width, item.height],
    );
    assert.equal(item.mediaHash, measured.encodedSha256.replace('sha256:', 'sha256:bytes:'));
  }
}
