import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import {
  canonicalGraphIdentity,
  modelSetIdentity,
  sha256Value,
  validateRunProvenance,
} from './live-proof-provenance.mjs';
import { readCanonicalEvidenceFile } from './release-contract-core.mjs';
import { decodedMediaHash, loadTemplateRuntime, technicalMediaErrors } from './template-gallery-harness.mjs';
import reviewedFileSets from '../config/retained-resource-hub-selections.v1.json' with { type: 'json' };

// Pinned publisher inventory independently compared with every retained source
// file. MoDiff's native set also includes filesystem timestamps, which change
// when exactly the same bytes are installed on another machine.
export function checkPrivateImageModelSet(source, candidate) {
  for (const proof of [source, candidate]) {
    assert.equal(proof.models.items.length, 1);
    assert.deepEqual(proof.models, modelSetIdentity(proof.models.items));
  }
  if (isDeepStrictEqual(source.models, candidate.models)) return;
  const a = source.models.items[0],
    b = candidate.models.items[0];
  const reviewed = reviewedFileSets.find(
    (entry) =>
      entry.originalModelSetHash === source.models.hash &&
      entry.repoId === a.repoId &&
      entry.revision === a.selectedRevision,
  );
  assert.ok(reviewed, 'The private source installation has no reviewed file inventory.');
  assert.equal(a.revisions.length, 1);
  assert.equal(b.revisions.length, 1);
  const totalBytes = reviewed.files.reduce((sum, [, size]) => sum + size, 0);
  assert.equal(a.revisions[0].size, totalBytes);
  assert.deepEqual({ ...b, revisions: [{ ...b.revisions[0], lastModified: a.revisions[0].lastModified }] }, a);
  const install = candidate.resourceInstall;
  assert.equal(install.repoId, b.repoId);
  assert.equal(install.revision, b.selectedRevision);
  assert.equal(install.fingerprint, b.fingerprint);
  assert.equal(install.size, totalBytes);
  const inventory = candidate.resourceSnapshotInventory;
  assert.equal(inventory.repoId, reviewed.repoId);
  assert.equal(inventory.revision, reviewed.revision);
  assert.equal(inventory.files.length, reviewed.files.length);
  const ordered = inventory.files
    .map(({ name, size, sha256 }) => [name, size, sha256])
    .sort(([l], [r]) => (l < r ? -1 : l > r ? 1 : 0));
  assert.deepEqual(ordered, reviewed.files);
}

// A private, full-workload comparison for a CPU-locked direct image recipe.
// Hardware controls can change only on the nodes that actually consume them.
// This does not qualify the benchmark as a public template or an Auto route.
export function privateImageBenchmarkGraph(source, template, runtime, device, dtype, offloadMode) {
  assert.ok(/^cuda:\d+$/u.test(device) && ['float16', 'bfloat16'].includes(dtype));
  assert.ok(['none', 'model_cpu', 'sequential_cpu'].includes(offloadMode));
  assert.equal(template.mode, 'text_to_image');
  const locked = runtime.lockedSettingsForTemplate(template);
  assert.equal(locked.device, 'cpu:0');
  assert.equal(locked.dtype, 'float32');
  assert.equal(locked.offloadMode, 'none');
  assert.equal(locked.quantizationMode, 'none');
  assert.equal(locked.resourceMode, 'expert');
  assert.deepEqual(source.template.lockedSettings, locked);
  assert.equal(source.template.catalogTemplateLockHash, runtime.templateLockHash(template));
  assert.equal(source.template.promptSettingsHash, runtime.promptSettingsHash(template));
  assert.equal(source.template.id, template.id);
  assert.equal(source.models.items.length, 1);
  assert.equal(source.modelRevision, source.models.items[0].modelRevision);
  assert.deepEqual(source.inputs.items, []);
  assert.deepEqual(source.template.expectedOutput, template.example.expectedOutput);
  assert.equal(source.graph.executionPlan.device, locked.device);
  assert.equal(source.graph.executionPlan.dtype, locked.dtype);
  assert.equal(source.graph.executionPlan.offloadMode, locked.offloadMode);
  const blockers = validateRunProvenance(source);
  // A completed CPU run may have no GPU peak. This accepted exception is
  // solely for the source and can never establish a GPU measurement.
  assert.ok(blockers.every((reason) => reason === 'execution.peakMemoryBytes is invalid.'));
  assert.deepEqual(source.blockers, blockers);
  const graph = structuredClone(source.graph.canonicalGraph);
  const select = (module, action) => {
    const matches = graph.nodes.filter((n) => n.module === module && n.action === action);
    assert.equal(matches.length, 1);
    return matches[0];
  };
  assert.equal(graph.nodes.length, 5);
  const generator = select('modules.DiffusersImage', 'Generate');
  const loader = select('modules.DiffusersImage', 'LoadPipeline');
  const recipe = select('modules.DiffusersRuntime', 'DiffusersExecutionRecipe');
  const quantization = select('modules.DiffusersRuntime', 'PipelineQuantizationConfigV2');
  const preview = select('modules.Image', 'Preview');
  assert.equal(preview.params.image.sourceId, generator.key);
  assert.equal(generator.params.pipeline.sourceId, loader.key);
  assert.equal(loader.params.execution_recipe.sourceId, recipe.key);
  assert.equal(recipe.params.quantization_config.sourceId, quantization.key);
  assert.equal(quantization.params.backend.value, 'none');
  assert.equal(generator.params.seed.value, locked.seed);
  assert.equal(generator.params.prompt.value, locked.prompt);
  assert.equal(loader.params.revision.value, source.models.items[0].selectedRevision);
  const set = (owner, key, from, to) => {
    assert.deepEqual(owner.params[key], { value: from });
    owner.params[key].value = to;
  };
  set(loader, 'dtype', locked.dtype, dtype);
  set(quantization, 'dtype', locked.dtype, dtype);
  set(loader, 'device', locked.device, device);
  set(recipe, 'device', locked.device, device);
  set(loader, 'offload_mode', 'none', offloadMode);
  set(recipe, 'offload_mode', 'none', offloadMode);
  set(loader, 'auto_offload', false, offloadMode !== 'none');
  const settings = { ...locked, device, dtype, offloadMode, autoOffload: offloadMode !== 'none' };
  const benchmark = { ...template, example: { ...template.example, lockedSettings: settings } };
  assert.equal(graph.deterministicMode.promptSettingsHash, source.template.promptSettingsHash);
  graph.deterministicMode.promptSettingsHash = runtime.promptSettingsHash(benchmark);
  return graph;
}

export function privateImageBenchmarkIdentity(source, device, dtype) {
  return sha256Value('private-image-resource-benchmark-v1', {
    sourceProof: source.proofLockHash,
    sourceTask: source.taskId,
    model: source.modelRevision,
    templateId: source.template.id,
    device,
    dtype,
  });
}

export async function guardPrivateImageBenchmark(page, expected, queue) {
  const endpoint = /\/graph(?:\?.*)?$/u;
  let error;
  let checked = false;
  const guard = async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    try {
      assert.equal(checked, false);
      assert.deepEqual(canonicalGraphIdentity(route.request().postDataJSON()).canonicalGraph, expected);
      checked = true;
    } catch (failure) {
      error = failure;
      return route.fulfill({ status: 409, body: 'Private benchmark workload mismatch.' });
    }
    return route.continue();
  };
  await page.route(endpoint, guard);
  try {
    const result = await queue();
    if (error) throw error;
    assert.ok(checked, 'The benchmark did not reach the native graph submission.');
    return result;
  } finally {
    await page.unroute(endpoint, guard);
  }
}

export function checkPrivateImageBenchmarkRun(source, run, template, runtime, contract, role) {
  const { device, dtype, offloadMode } = run.privateBenchmark ?? {};
  assert.ok(['reference', 'comparison'].includes(role));
  if (role === 'reference') assert.equal(offloadMode, 'none');
  assert.equal(run.privateBenchmark.role, role);
  assert.equal(run.privateBenchmark.id, privateImageBenchmarkIdentity(source, device, dtype));
  assert.equal(run.privateBenchmark.sourceTask, source.taskId);
  assert.notEqual(run.taskId, source.taskId);
  assert.deepEqual(run.blockers, []);
  assert.deepEqual(validateRunProvenance(run), []);
  assert.equal(contract.id, template.id);
  assert.equal(source.modelRevision, contract.exactModelRevision);
  assert.equal(source.template.catalogTemplateLockHash, contract.lastSuccessfulRealRun.catalogTemplateLockHash);
  assert.equal(source.template.promptSettingsHash, contract.lastSuccessfulRealRun.promptSettingsHash);
  assert.deepEqual(run.template, source.template);
  assert.deepEqual(run.inputs, source.inputs);
  checkPrivateImageModelSet(source, run);
  assert.equal(run.runtime.backendSource.fingerprint, source.runtime.backendSource.fingerprint);
  assert.equal(run.runtime.backendContract.fingerprint, source.runtime.backendContract.fingerprint);
  assert.deepEqual(
    run.graph.canonicalGraph,
    privateImageBenchmarkGraph(source, template, runtime, device, dtype, offloadMode),
  );
  const plan = run.graph.executionPlan;
  assert.equal(plan.device, device);
  assert.equal(plan.dtype, dtype);
  assert.equal(plan.offloadMode, offloadMode);
  assert.equal(plan.autoOffload, offloadMode !== 'none');
  assert.equal(plan.quantizationMode, 'none');
  assert.equal(plan.modelType, contract.modelType);
  const recipe = { modelType: plan.modelType, dtype, offloadMode, quantizationMode: plan.quantizationMode };
  assert.ok(
    contract.resourceRecipes.declaredRecipes.some(
      (r) => r.dtype === dtype && r.offloadMode === offloadMode && r.quantizationMode === plan.quantizationMode,
    ),
  );
  const measured = run.execution.measurement;
  assert.ok(['rocm', 'cuda'].includes(measured.backend));
  assert.equal(measured.device, device);
  assert.ok(Number.isSafeInteger(measured.peakAllocatedBytes) && measured.peakAllocatedBytes > 0);
  assert.equal(run.execution.peakMemoryBytes, measured.peakAllocatedBytes);
  assert.ok(measured.elapsedSeconds > 0 && measured.elapsedSeconds === run.execution.elapsedSeconds);
  assert.equal(run.output.items.length, 1);
  return recipe;
}

// The index and all rendered media live in the local qualification workspace.
// Each benchmark names its own resident reference, independent of Gallery.
export async function readPrivateImageResourceBenchmarks({ clientRoot, backendRoot, templates, proposedIndex }) {
  const release = join(backendRoot, 'data', 'qualification', 'release');
  const indexPath = join(release, 'private-image-resource-benchmarks.v1.json');
  if (!proposedIndex && !existsSync(indexPath)) return [];
  const index = proposedIndex ?? JSON.parse(readFileSync(indexPath, 'utf8'));
  assert.equal(index.format, 'modiff.private-image-resource-benchmarks.v1');
  assert.ok(Array.isArray(index.benchmarks));
  const runtime = await loadTemplateRuntime(clientRoot);
  const result = [];
  const seenTasks = new Set();
  for (const benchmark of index.benchmarks) {
    const record = (ref) => JSON.parse(readCanonicalEvidenceFile(release, ref).bytes);
    const { source, reference, comparisons } = record(benchmark);
    const cpu = record(source.proof);
    const template = runtime.templates.find((t) => t.id === cpu.template.id);
    const contract = templates.find((t) => t.id === cpu.template.id);
    const usedModes = new Set();
    const checkImage = async (entry, run) => {
      const media = readCanonicalEvidenceFile(release, entry.image);
      const decoded = await decodedMediaHash(media.file, 'image');
      assert.deepEqual(technicalMediaErrors(decoded, cpu.template.expectedOutput, 'image'), []);
      assert.equal(run.output.items.length, 1);
      assert.equal(run.output.items[0].encodedSha256, 'sha256:' + entry.image.sha256);
      assert.equal(run.output.items[0].decodedSha256, decoded.hash);
      assert.equal(run.output.items[0].byteSize, entry.image.bytes);
    };
    await checkImage(source, cpu);
    const readRun = async (entry, role) => {
      const run = record(entry.proof);
      const recipe = checkPrivateImageBenchmarkRun(cpu, run, template, runtime, contract, role);
      assert.ok(!seenTasks.has(run.taskId), 'Reference and comparison tasks must be independent.');
      seenTasks.add(run.taskId);
      await checkImage(entry, run);
      return { run, recipe };
    };
    const { run: referenceRun } = await readRun(reference, 'reference');
    assert.ok(Array.isArray(comparisons) && comparisons.length <= 3);
    for (const item of comparisons) {
      const { run, recipe } = await readRun(item, 'comparison');
      assert.equal(run.privateBenchmark.id, referenceRun.privateBenchmark.id);
      assert.equal(run.runtimeFingerprint, referenceRun.runtimeFingerprint);
      assert.deepEqual(run.models, referenceRun.models);
      assert.ok(!usedModes.has(recipe.offloadMode));
      usedModes.add(recipe.offloadMode);
      const measured = run.execution.measurement;
      result.push({
        recipe,
        evidence: {
          source: 'private_full_image_resource_benchmark',
          candidateId: null,
          artifact: run.models.items[0].repoId,
          artifactRevision: run.modelRevision,
          hardwareFingerprint: run.runtimeFingerprint,
          capturedAt: run.capturedAt,
          executionDurationSeconds: measured.elapsedSeconds,
          peakMemoryBytes: measured.peakAllocatedBytes,
          peakReservedBytes: measured.peakReservedBytes,
          processRssBytes: measured.processRssBytes,
          backend: measured.backend,
          device: measured.device,
          templateId: contract.id,
          taskId: run.taskId,
          proofPath: 'data/qualification/release/' + benchmark.path,
          proofSha256: 'sha256:' + benchmark.sha256,
          bindingStatus: 'legacy_unbound',
          routeBindingHash: null,
          modelSetHash: run.models.hash,
        },
      });
    }
  }
  return result;
}
