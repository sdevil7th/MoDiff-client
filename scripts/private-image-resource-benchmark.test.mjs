import assert from 'node:assert/strict';
import { existsSync, readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { canonicalGraphIdentity, modelSetIdentity } from './live-proof-provenance.mjs';
import {
  checkPrivateImageBenchmarkRun,
  checkPrivateImageModelSet,
  guardPrivateImageBenchmark,
  privateImageBenchmarkIdentity,
  privateImageBenchmarkGraph,
} from './private-image-resource-benchmark.mjs';
import { loadTemplateRuntime } from './template-gallery-harness.mjs';
import { parseArgs } from './template-gallery-runner.mjs';
import { registerPrivateImageResourceBenchmark } from './register-private-image-resource-benchmark.mjs';

test('a bad private package leaves the existing registry byte-for-byte intact and releases its lock', async () => {
  const temp = mkdtempSync(join(tmpdir(), 'modiff-benchmark-'));
  try {
    const release = join(temp, 'data', 'qualification', 'release');
    mkdirSync(release, { recursive: true });
    const index = join(release, 'private-image-resource-benchmarks.v1.json');
    const original = JSON.stringify({ format: 'modiff.private-image-resource-benchmarks.v1', benchmarks: [] });
    writeFileSync(index, original);
    writeFileSync(join(temp, 'proof.json'), '{}');
    const ref = { path: 'proof.json', bytes: 2, sha256: '0'.repeat(64) };
    const bundle = {
      format: 'modiff.private-image-resource-package.v1',
      source: { proof: ref, image: ref },
      reference: { proof: ref, image: ref },
      comparisons: [],
    };
    const file = join(temp, 'package.json');
    writeFileSync(file, JSON.stringify(bundle));
    await assert.rejects(registerPrivateImageResourceBenchmark(file, process.cwd(), temp), /hash differs/u);
    assert.equal(readFileSync(index, 'utf8'), original);
    assert.equal(existsSync(index + '.lock'), false);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});

const options = [
  '--template',
  'image',
  '--private-image-benchmark-source',
  'cpu-source.json',
  '--private-image-benchmark-role',
  'reference',
  '--private-image-benchmark-device',
  'cuda:0',
  '--dtype',
  'float16',
  '--offload-mode',
  'none',
  '--resource-mode',
  'expert',
  '--quantization-mode',
  'none',
];

test('benchmark capture is private, uses one run and requires independent expert placement', () => {
  const parse = (args) => parseArgs(['node', 'script', ...args]);
  assert.equal(parse(options).runs, 1);
  for (const option of ['--publish', '--record-qualification', '--record-resource-qualification', '--source-only'])
    assert.throws(() => parse([...options, option]), /private image benchmark/iu);
  assert.throws(() => parse([...options, '--offload-mode', 'model_cpu']), /private image benchmark/iu);
  assert.throws(
    () => parse(options.filter((x) => x !== '--private-image-benchmark-source' && x !== 'cpu-source.json')),
    /CPU source/,
  );
});

test('guard checks the graph about to be submitted and stops a changed prompt before inference', async () => {
  const graph = {
    nodes: {
      generate: {
        module: 'modules.DiffusersImage',
        action: 'Generate',
        params: { prompt: { value: 'one leaf' }, seed: { value: 42 } },
      },
    },
    paths: [['generate']],
  };
  const expected = canonicalGraphIdentity(graph).canonicalGraph;
  let intercept;
  const calls = [];
  const page = {
    route: async (_pattern, handler) => {
      intercept = handler;
    },
    unroute: async () => calls.push('unroute'),
  };
  const submit = async () => {
    await intercept({
      request: () => ({ method: () => 'POST', postDataJSON: () => graph }),
      continue: async () => calls.push('submit'),
      fulfill: async () => calls.push('stop'),
    });
    return { ok: true };
  };
  await guardPrivateImageBenchmark(page, expected, submit);
  assert.deepEqual(calls, ['submit', 'unroute']);
  graph.nodes.generate.params.prompt.value = 'changed';
  await assert.rejects(guardPrivateImageBenchmark(page, expected, submit));
  assert.deepEqual(calls, ['submit', 'unroute', 'stop', 'unroute']);
});

const sourcePath = process.env.MODIFF_BENCHMARK_CPU_SOURCE;
test(
  'real CPU source projects each placement without changing wire bindings, seed or prompt',
  { skip: !sourcePath || !existsSync(sourcePath) },
  async () => {
    const source = JSON.parse(readFileSync(sourcePath, 'utf8'));
    const runtime = await loadTemplateRuntime(process.cwd());
    const template = runtime.templates.find((t) => t.id === source.template.id);
    const cpu = structuredClone(source.graph.canonicalGraph);
    for (const placement of ['none', 'model_cpu', 'sequential_cpu']) {
      const graph = privateImageBenchmarkGraph(source, template, runtime, 'cuda:0', 'float16', placement);
      const owner = graph.nodes.find((n) => n.action === 'LoadPipeline');
      assert.equal(owner.params.offload_mode.value, placement);
      assert.equal(owner.params.auto_offload.value, placement !== 'none');
      assert.deepEqual(
        graph.nodes.find((n) => n.action === 'Generate'),
        cpu.nodes.find((n) => n.action === 'Generate'),
      );
      assert.deepEqual(graph.paths, cpu.paths);
    }
    assert.deepEqual(source.graph.canonicalGraph, cpu);
    assert.notEqual(
      privateImageBenchmarkIdentity(source, 'cuda:0', 'float16'),
      privateImageBenchmarkIdentity(source, 'cuda:0', 'bfloat16'),
    );
    const invalid = structuredClone(source);
    invalid.graph.canonicalGraph.nodes.find((n) => n.action === 'Generate').params.seed.value++;
    assert.throws(() => privateImageBenchmarkGraph(invalid, template, runtime, 'cuda:0', 'float16', 'none'));
    if (process.env.MODIFF_BENCHMARK_DRY_GRAPH)
      assert.deepEqual(
        privateImageBenchmarkGraph(source, template, runtime, 'cuda:0', 'float16', 'none'),
        JSON.parse(readFileSync(process.env.MODIFF_BENCHMARK_DRY_GRAPH, 'utf8')),
      );
    const forged = {
      ...source,
      privateBenchmark: {
        role: 'reference',
        sourceTask: source.taskId,
        device: 'cuda:0',
        dtype: 'float16',
        offloadMode: 'none',
        id: privateImageBenchmarkIdentity(source, 'cuda:0', 'float16'),
      },
    };
    assert.throws(() => checkPrivateImageBenchmarkRun(source, forged, template, runtime, {}, 'reference'));
    checkPrivateImageModelSet(source, source);
  },
);

const inventoryPath = process.env.MODIFF_BENCHMARK_FILE_INVENTORY;
test(
  'a physically relocated private checkpoint verifies its entire pinned publisher file list',
  { skip: !sourcePath || !inventoryPath },
  () => {
    const source = JSON.parse(readFileSync(sourcePath, 'utf8')),
      inventory = JSON.parse(readFileSync(inventoryPath, 'utf8'));
    const model = structuredClone(source.models.items[0]);
    model.revisions[0].lastModified += 123;
    const candidate = {
      models: modelSetIdentity([model]),
      resourceInstall: {
        repoId: model.repoId,
        revision: model.selectedRevision,
        fingerprint: model.fingerprint,
        size: model.revisions[0].size,
      },
      resourceSnapshotInventory: inventory,
    };
    checkPrivateImageModelSet(source, candidate);
    for (const mutate of [
      (p) => {
        p.resourceSnapshotInventory.files[0].sha256 = '0'.repeat(64);
      },
      (p) => {
        p.resourceSnapshotInventory.files.pop();
      },
      (p) => {
        p.resourceInstall.size -= 1;
      },
      (p) => {
        p.models.items[0].selectedRevision = '0'.repeat(40);
        p.models = modelSetIdentity(p.models.items);
      },
    ]) {
      const bad = structuredClone(candidate);
      mutate(bad);
      assert.throws(() => checkPrivateImageModelSet(source, bad));
    }
  },
);
