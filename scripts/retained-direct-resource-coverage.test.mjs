import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { canonicalJsonHash } from './canonical-json.mjs';
import { observedTextResourcePlan, readRetainedDirectResourceCoverage } from './retained-direct-resource-coverage.mjs';

const source = 'sha256:backend-source-v1:8dd9a4d61d2c9c484e4167e38e7360d6b64a37d278e49771630e428189f5448b';
const revision = '12fd25f77366fa6b3b4b768ec3050bf629380bac';

function textRun() {
  const measurement = {
    backend: 'cuda',
    device: 'cuda:0',
    peakMeasurementVersion: 2,
    peakAllocatedBytes: 558583296,
    elapsedSeconds: 1.859,
  };
  const model = {
    source: { repository: 'HuggingFaceTB/SmolLM2-135M-Instruct', revision },
    loader: { modelAutoClass: 'AutoModelForCausalLM' },
    runtime: {
      device: 'cuda:0',
      modelClass: 'LlamaForCausalLM',
      dtype: 'float32',
      transformersVersion: '5.18.0',
      quantization: { mode: 'none' },
    },
  };
  model.receiptDigest = 'sha256:' + canonicalJsonHash(model);
  const task = {
    task_id: 'test-task',
    status: 'completed',
    phase_timings: { loading: 0.97, denoising: 0.86 },
    runtimeMeasurement: { ...measurement },
    runtimeFingerprint: {
      packages: { torch: '2.11.0+cu128', transformers: '5.18.0' },
      backendSource: { fingerprint: source },
    },
  };
  return {
    task,
    model,
    completed: {
      task_id: task.task_id,
      type: 'graph_completed',
      resourceRetryHistory: [],
      runtimeMeasurement: { ...measurement },
    },
    receipt: {
      workflowId: 'HuggingFaceTextGenerationModel:text_generation',
      taskId: task.task_id,
      proofKind: 'real_backend_prompt_bound_model_variant',
      backendSourceFingerprint: source,
      decodedOutput: { modelReceiptDigest: model.receiptDigest },
      modelSet: [{ repoId: model.source.repository, revision }],
    },
  };
}

function observe({ receipt, task, completed, model }) {
  return observedTextResourcePlan(receipt, task, completed, model);
}

test('the sealed causal-LM placement matches its historical loader and completed task', () => {
  assert.deepEqual(observe(textRun()), {
    device: 'cuda:0',
    dtype: 'float32',
    offloadMode: 'none',
    quantizationMode: 'none',
  });
  for (const mutate of [
    (r) => {
      r.receipt.backendSourceFingerprint = 'different loader';
    },
    (r) => {
      r.task.runtimeFingerprint.backendSource.fingerprint = 'different loader';
    },
    (r) => {
      r.completed.task_id = 'another task';
    },
    (r) => {
      r.task.phase_timings.denoising = 0;
    },
    (r) => {
      r.task.runtimeFingerprint.packages.torch = 'unknown';
    },
    (r) => {
      r.completed.resourceRetryHistory.push({ offloadMode: 'model_cpu' });
    },
    (r) => {
      r.completed.runtimeMeasurement.peakAllocatedBytes -= 1;
    },
    (r) => {
      r.receipt.decodedOutput.modelReceiptDigest = 'another output';
    },
    (r) => {
      r.receipt.modelSet[0].revision = 'other artifact';
    },
  ]) {
    const run = textRun();
    mutate(run);
    assert.throws(() => observe(run), String(mutate));
  }
  for (const values of [{ dtype: 'float16' }, { quantization: { mode: 'bnb_4bit' } }, { device: 'cpu' }]) {
    const run = textRun();
    Object.assign(run.model.runtime, values);
    delete run.model.receiptDigest;
    run.model.receiptDigest = 'sha256:' + canonicalJsonHash(run.model);
    run.receipt.decodedOutput.modelReceiptDigest = run.model.receiptDigest;
    assert.throws(() => observe(run));
  }
});

const clientRoot = fileURLToPath(new URL('../', import.meta.url));
const backendRoot = resolve(process.env.MODIFF_BACKEND_DIR || resolve(clientRoot, '../MoDiff'));
const contract = resolve(backendRoot, 'data/release-contract.v1.json');
const registryPath = resolve(backendRoot, 'data/qualification/release/canonical-workflow-run-receipts.v1.json');
const read = (file) => JSON.parse(readFileSync(file));
const taskIds = ['4ENGa7-QmTdp', 'bA-56DcnGg-2'];
const receipts = existsSync(registryPath) ? read(registryPath).receipts.filter((r) => taskIds.includes(r.taskId)) : [];
const haveArchives =
  existsSync(contract) &&
  receipts.length === 2 &&
  receipts.every((r) => existsSync(resolve(backendRoot, r.evidencePath)));

test(
  'replays both local original runs and rejects changed Gallery or run associations',
  { skip: !haveArchives && 'Private archives are unavailable' },
  async () => {
    const context = {
      templates: read(contract).templates.filter((t) =>
        ['smollm2_rain_gauge', 'marigold_depth_synthetic_ramp'].includes(t.id),
      ),
      registry: read(registryPath),
      backendRoot,
      clientRoot,
    };
    const rows = await readRetainedDirectResourceCoverage(context);
    assert.deepEqual(rows.map(({ evidence: e }) => [e.taskId, e.peakMemoryBytes]).sort(), [
      [taskIds[0], 6891902976],
      [taskIds[1], 558583296],
    ]);
    for (const template of context.templates) {
      const changed = structuredClone(template);
      changed.lastSuccessfulRealRun.mediaHash = changed.lastSuccessfulRealRun.outputHash = 'other-output';
      await assert.rejects(readRetainedDirectResourceCoverage({ ...context, templates: [changed] }));
      const registry = structuredClone(context.registry);
      const registered = registry.receipts.find(
        (r) => r.workflowId === template.canonicalWorkflowId && taskIds.includes(r.taskId),
      );
      registered.peakMemoryBytes += 1;
      await assert.rejects(readRetainedDirectResourceCoverage({ ...context, templates: [template], registry }));
    }
  },
);
