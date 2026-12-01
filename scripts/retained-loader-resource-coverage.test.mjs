import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import {
  readRetainedLoaderObservation,
  readRetainedLoaderResourceCoverage,
} from './retained-loader-resource-coverage.mjs';

const val = (value) => ({ value });
function fixture() {
  const model = 'StudioPipeline';
  const revision = 'a'.repeat(40);
  const gpu = 'cuda:0';
  const mode = 'model_cpu';
  const taskId = 'example';
  const node = (module, action, values) => ({
    module,
    action,
    params: Object.fromEntries(Object.entries(values).map(([key, value]) => [key, val(value)])),
  });
  const runtime = 'modules.DiffusersRuntime';
  const quant = node(runtime, 'PipelineQuantizationConfigV2', { backend: 'none', component_overrides: '{}' });
  const recipe = node(runtime, 'DiffusersExecutionRecipe', {
    device: gpu,
    device_map: 'none',
    layerwise_casting: false,
    offload_mode: mode,
  });
  const loader = node('modules.DiffusersImage', 'LoadPipeline', {
    model_id: { source: 'hub', value: 'org/model' },
    revision,
    pipeline_class: model,
    dtype: 'bfloat16',
    auto_offload: true,
    offload_mode: mode,
    device: gpu,
    device_map: 'none',
    quantization_mode: 'none',
  });
  loader.params.execution_recipe = { sourceId: 'recipe', sourceKey: 'execution_recipe' };
  recipe.params.quantization_config = { sourceId: 'quant', sourceKey: 'quantization_config' };
  const nodes = { loader, recipe, quant };
  const measured = {
    elapsedSeconds: 8,
    peakMeasurementVersion: 2,
    peakAllocatedBytes: 1024,
    peakReservedBytes: 1100,
    processRssBytes: 2048,
    backend: 'cuda',
    device: gpu,
  };
  const captured = Object.entries(nodes).map(([nodeId, { module, action, params }]) => {
    const fields = Object.fromEntries(
      Object.entries(params)
        .filter(([, p]) => 'value' in p)
        .map(([key, p]) => [key, { value: key === 'model_id' ? p.value.value : p.value, source: 'literal' }]),
    );
    return {
      nodeId,
      module,
      action,
      fields,
      fieldAccounting: {
        fields: Object.fromEntries(
          Object.entries(fields).map(([key, field]) => [
            key,
            { ...field, inputValue: field.value, disposition: 'consumed' },
          ]),
        ),
      },
    };
  });
  for (const key of ['device', 'auto_offload', 'offload_mode']) {
    const field = captured[0].fieldAccounting.fields[key];
    field.disposition = 'superseded';
    field.reason = 'connected-recipe';
  }
  const outputHash = 'sha256:bytes:' + 'f'.repeat(64);
  const receipt = {
    taskId,
    outputId: 'out',
    outputHash,
    modelType: model,
    modelSet: [{ repoId: 'org/model', revision }],
    executionDurationSeconds: 8,
    peakMemoryBytes: 1024,
  };
  const prep = { resourceMode: 'expert', incomingModelFamily: model, residentRecipeReusable: false };
  const task = {
    task_id: taskId,
    client_run_id: 'c',
    run_input_hash: 'h',
    status: 'completed',
    attempt_index: 0,
    runtimeMeasurement: measured,
    runtimePreparation: prep,
  };
  const completed = {
    type: 'graph_completed',
    task_id: taskId,
    client_run_id: 'c',
    run_input_hash: 'h',
    runtimeMeasurement: structuredClone(measured),
    runtimePreparation: structuredClone(prep),
    resourceRetryHistory: [],
  };
  const output = {
    id: 'out',
    taskId,
    clientRunId: 'c',
    runInputHash: 'h',
    attemptIndex: 0,
    mediaHash: outputHash,
    resolvedExecutionInputs: {
      schemaVersion: 1,
      source: 'backend-execution',
      taskId,
      attemptIndex: 0,
      nodes: captured,
    },
  };
  return { graph: { nodes }, task, completed, output, receipt };
}

const clientRoot = fileURLToPath(new URL('../', import.meta.url));
const backendRoot = resolve(process.env.MODIFF_BACKEND_DIR || resolve(clientRoot, '../MoDiff'));
const registryFile = join(backendRoot, 'data/qualification/release/canonical-workflow-run-receipts.v1.json');

test(
  'restores a locked single-model cloud recording and original nested image edit when retained locally',
  { skip: !existsSync(registryFile) },
  async (t) => {
    const registry = JSON.parse(readFileSync(registryFile, 'utf8'));
    const contract = JSON.parse(readFileSync(join(backendRoot, 'data/release-contract.v1.json'), 'utf8'));
    const cloud = contract.templates.find((item) => item.id === 'wan_a14b_cloudbreak_over_the_ridges');
    const edit = contract.templates.find(
      (t) =>
        t.modelType === 'ChromaImg2ImgPipeline' &&
        t.lastSuccessfulRealRun?.evidenceMatch === 'current_reviewed_retained_recipe',
    );
    if (!cloud || !edit) {
      t.skip('Pinned local canonical evidence is unavailable.');
      return;
    }
    const signatures = { templates: [cloud, edit], registry, clientRoot, backendRoot };
    const recovered = await readRetainedLoaderResourceCoverage(signatures);
    assert.deepEqual(
      recovered.map((r) => r.recipe.modelType),
      ['Wan22Pipeline', 'ChromaImg2ImgPipeline'],
    );
    for (const { recipe, evidence } of recovered) {
      assert.equal(recipe.offloadMode, 'model_cpu');
      assert.equal(recipe.quantizationMode, 'none');
      assert.equal(evidence.candidateId, null);
      assert.equal(evidence.routeBindingHash, null);
      assert.equal(evidence.bindingStatus, 'legacy_unbound');
      assert.ok(evidence.peakMemoryBytes > 0);
    }
    const changed = structuredClone(cloud);
    changed.lastSuccessfulRealRun.promptSettingsHash = 'new-workload';
    assert.deepEqual(await readRetainedLoaderResourceCoverage({ ...signatures, templates: [changed] }), []);
    delete changed.lastSuccessfulRealRun.catalogTemplateLockHash;
    delete changed.lastSuccessfulRealRun.promptSettingsHash;
    assert.deepEqual(await readRetainedLoaderResourceCoverage({ ...signatures, templates: [changed] }), []);
    const forged = structuredClone(registry);
    const row = forged.receipts.find((r) => r.taskId === recovered[0].evidence.taskId);
    const duplicate = { ...registry, receipts: [...registry.receipts, row] };
    await assert.rejects(
      readRetainedLoaderResourceCoverage({ ...signatures, templates: [cloud], registry: duplicate }),
      /Ambiguous original resource observation/,
    );
    row.observationLimits.fullConsumedFieldAccounting = !row.observationLimits.fullConsumedFieldAccounting;
    await assert.rejects(
      readRetainedLoaderResourceCoverage({ ...signatures, templates: [cloud], registry: forged }),
      /differs from its original task/,
    );
  },
);

test('uses the connected unquantized loader and the measured Expert run', () => {
  const data = fixture();
  assert.deepEqual(readRetainedLoaderObservation(data)?.recipe, {
    modelType: 'StudioPipeline',
    dtype: 'bfloat16',
    offloadMode: 'model_cpu',
    quantizationMode: 'none',
  });
});

test('accepts the post-placement resident CUDA map while preserving the requested evidence', () => {
  const data = fixture();
  for (const [id, key, value] of [
    ['loader', 'auto_offload', false],
    ['loader', 'offload_mode', 'none'],
    ['recipe', 'offload_mode', 'none'],
  ]) {
    data.graph.nodes[id].params[key].value = value;
    const record = data.output.resolvedExecutionInputs.nodes.find((item) => item.nodeId === id);
    record.fields[key].value = value;
    Object.assign(record.fieldAccounting.fields[key], { inputValue: value, value });
  }
  const record = data.output.resolvedExecutionInputs.nodes[0];
  delete record.fields.device_map;
  Object.assign(record.fieldAccounting.fields.device_map, {
    disposition: 'superseded',
    value: 'cuda',
    reason: 'loader-normalization',
  });
  assert.equal(readRetainedLoaderObservation(data)?.recipe.offloadMode, 'none');
  record.fieldAccounting.fields.device_map.value = 'balanced';
  assert.equal(readRetainedLoaderObservation(data), null);
});

test('legacy A/V placement requires the reviewed runtime and both measured phases', () => {
  const data = fixture();
  const fingerprint = 'sha256:backend-source-v1:b29a5b0d317aaa781ae2a5205b46b518eea5a3d68a214eb0968dba4ac0660af7';
  data.graph.nodes.loader.module = data.output.resolvedExecutionInputs.nodes[0].module = 'modules.DiffusersAudio';
  delete data.output.resolvedExecutionInputs.nodes[0].fieldAccounting;
  data.receipt.backendSourceFingerprint = fingerprint;
  data.task.runtimeFingerprint = { backendSource: { fingerprint } };
  data.task.phase_timings = { loading: 1, component_placement: 0.2 };
  assert.equal(readRetainedLoaderObservation(data)?.recipe.offloadMode, 'model_cpu');
  data.task.phase_timings.component_placement = 0;
  assert.equal(readRetainedLoaderObservation(data), null);
  data.task.phase_timings.component_placement = 0.2;
  data.task.runtimeFingerprint.backendSource.fingerprint = 'different';
  assert.equal(readRetainedLoaderObservation(data), null);
});

test('refuses unconsumed, unrelated, ambiguous and fallback resource settings', () => {
  for (const mutate of [
    (f) => {
      f.output.resolvedExecutionInputs.nodes[0].fieldAccounting.fields.offload_mode.reason = 'ignored';
    },
    (f) => {
      f.output.resolvedExecutionInputs.nodes[0].fieldAccounting.fields.offload_mode.value = 'none';
    },
    (f) => {
      f.output.resolvedExecutionInputs.nodes[0].fieldAccounting.fields.dtype.disposition = 'inactive';
    },
    (f) => {
      f.output.resolvedExecutionInputs.nodes[0].fieldAccounting.fields.device_map.value = 'balanced';
    },
    (f) => {
      f.graph.nodes.quant.params.component_overrides = val('{"transformer":"bnb_4bit"}');
    },
    (f) => {
      f.graph.nodes.quant.params.component_overrides = { sourceId: 'external', sourceKey: 'json' };
    },
    (f) => {
      f.output.resolvedExecutionInputs.nodes[2].fieldAccounting.fields.component_overrides.value =
        '{"transformer":"bnb_4bit"}';
    },
    (f) => {
      f.graph.nodes.loader.module = f.output.resolvedExecutionInputs.nodes[0].module = 'modules.DiffusersAudio';
      delete f.output.resolvedExecutionInputs.nodes[0].fieldAccounting;
    },
    (f) => {
      delete f.graph.nodes.recipe.params.quantization_config;
    },
    (f) => {
      f.graph.nodes.loader.params.execution_recipe.sourceKey = 'other';
    },
    (f) => {
      f.output.resolvedExecutionInputs.nodes[2].fieldAccounting.fields.backend.disposition = 'inactive';
    },
    (f) => {
      f.graph.nodes.loader.params.prequantized_transformer = { sourceId: 'another', sourceKey: 'model' };
    },
    (f) => {
      f.graph.nodes.loader.params.quantization_mode = val('bnb_4bit');
    },
    (f) => {
      f.graph.nodes.recipe.params.device_map = val('balanced');
    },
    (f) => {
      f.output.resolvedExecutionInputs.nodes[0].fields.dtype.value = 'float16';
    },
    (f) => {
      f.output.resolvedExecutionInputs.nodes[0].fields.auto_offload.value = false;
    },
    (f) => {
      f.receipt.observationLimits = { retainedLoaderOffloadFallback: 'sequential_cpu' };
    },
    (f) => {
      f.graph.nodes.other = structuredClone(f.graph.nodes.loader);
    },
    (f) => {
      f.completed.resourceRetryHistory = [{ offloadMode: 'other' }];
    },
    (f) => {
      f.task.runtimePreparation.residentRecipeReusable = true;
    },
    (f) => {
      f.task.runtimePreparation.resourceMode = 'auto';
    },
    (f) => {
      f.output.taskId = 'other';
    },
    (f) => {
      f.output.mediaHash = 'other';
    },
    (f) => {
      f.completed.runtimeMeasurement.peakAllocatedBytes++;
    },
    (f) => {
      f.receipt.modelSet[0].revision = 'b'.repeat(40);
    },
  ]) {
    const data = fixture();
    mutate(data);
    assert.equal(readRetainedLoaderObservation(data), null, String(mutate));
  }
});
