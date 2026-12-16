import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { checkModularNf4Placement, checkPackedDiskPlacement, checkPackedDiskFiles } from './modular-nf4-resource.mjs';
import { checkedModularResourceOutput } from './native-modular-resource-session.mjs';
import {
  checkNf4ArtifactBodies,
  checkNf4Media,
  checkNf4SourceFiles,
  checkNf4WorkerSource,
  checkPortraitLayerCoverage,
  checkPortraitReconstruction,
  verifyNativeNf4ResourceObservation,
} from './native-nf4-resource-observations.mjs';
import selections from '../config/retained-resource-hub-selections.v1.json' with { type: 'json' };

test('FP8 placement requires a measured denoiser count, matching provider and native SSD hook', () => {
  for (const provider of ['quanto', 'torchao']) {
    const placement = {
      source: 'modular-loader',
      schemaVersion: 1,
      device: 'cuda:0',
      components: { transformer: 'group_disk_block' },
      packedTransformer: { provider, layers: 504 },
    };
    const verify = (row) => checkPackedDiskPlacement(row, 'cuda:0', { provider });
    verify(placement);
    for (const altered of [
      { components: { transformer: 'group_cpu_block' } },
      { packedTransformer: { provider, layers: 503 } },
      { packedTransformer: { provider: 'other', layers: 504 } },
      { device: 'cpu' },
      { packedTransformer: undefined },
    ])
      assert.throws(() => verify({ ...placement, ...altered }));
  }
});
import { readCanonicalEvidenceFile } from './release-contract-core.mjs';
import { readResourceWorkloadBaseline } from './retained-resource-baseline.mjs';
import { decodedMediaHash } from './template-gallery-harness.mjs';

test('a nearly transparent portrait layer cannot pass as a separated object', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'modiff-portrait-alpha-'));
  try {
    // Four alpha values of 9 reproduce the rejected near-empty layer. The
    // second 2×2 image straddles half opacity with alpha 0, 127, 128 and 255.
    const images = [
      ['iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFUlEQVR4nGNM6V/DycDAwMAEIkAYABpcAaxcZcsYAAAAAElFTkSuQmCC', 0],
      [
        'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAGElEQVR4nGNM6V/DwMDAUM/CwMDQAGIAACHlAyPehNwZAAAAAElFTkSuQmCC',
        0.5,
      ],
    ];
    for (const [encoded, expected] of images) {
      const path = join(dir, 'layer.png');
      writeFileSync(path, Buffer.from(encoded, 'base64'));
      const decoded = await decodedMediaHash(path, 'image', { measureAlpha: true });
      assert.equal(decoded.coveredRatio, expected);
      for (const index of [1, 2]) {
        if (expected) checkPortraitLayerCoverage(decoded, index);
        else assert.throws(() => checkPortraitLayerCoverage(decoded, index), /visible cutout/u);
      }
    }
    checkPortraitLayerCoverage({ coveredRatio: 1 }, 0);
    assert.throws(() => checkPortraitLayerCoverage({ coveredRatio: 0.035 }, 1), /visible cutout/u);
    assert.throws(() => checkPortraitLayerCoverage({ coveredRatio: 1 }, 2), /visible cutout/u);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a two-input NF4 edit binds both uploaded bodies to the original source and mask roles', () => {
  const mask = { sha256: 'a'.repeat(64), bytes: 5 };
  const source = { sha256: 'b'.repeat(64), bytes: 8 };
  const inputs = [
    { role: 'maskImage', contentHash: 'sha256:bytes:' + mask.sha256, byteSize: mask.bytes },
    { role: 'referenceImages[0]', contentHash: 'sha256:bytes:' + source.sha256, byteSize: source.bytes },
  ];
  const refs = [
    { role: inputs[0].role, file: mask },
    { role: inputs[1].role, file: source },
  ];
  const read = (ref) => ({ bytes: Buffer.alloc(ref.bytes) });
  checkNf4SourceFiles(inputs, { inputs: refs }, read);
  assert.throws(() => checkNf4SourceFiles(inputs, { inputs: refs.slice(1) }, read));
  assert.throws(() => checkNf4SourceFiles(inputs, { inputs: refs.toReversed() }, read));
  assert.throws(() =>
    checkNf4SourceFiles(inputs, { inputs: refs.map((r, i) => ({ ...r, file: refs[1 - i].file })) }, read),
  );
  assert.throws(() => checkNf4SourceFiles(inputs, { input: source, inputs: refs }, read));
});

test('layered results need an ordered native collection and the matching preview stage', async () => {
  const baseline = { template: { id: 'qwen_layered_portrait' }, output: { items: [{}, {}, {}] } };
  const output = { displayType: 'image_collection', nodeId: 'preview', resolvedExecutionInputs: { nodes: [] } };
  const read = () => assert.fail('An invalid output reached decoding');
  await assert.rejects(checkNf4Media(baseline, output, { image: {} }, read));
  await assert.rejects(checkNf4Media(baseline, output, { images: [] }, read));
  await assert.rejects(
    checkNf4Media(baseline, { ...output, displayType: 'image', mediaItems: [{}] }, { image: {} }, read),
  );
});

test('a native revision fingerprint needs every file from the exact original model set', () => {
  const source = selections.find((item) => item.repoId === 'Qwen/Qwen-Image-2512');
  const baseline = {
    model: { repoId: source.repoId, selectedRevision: source.revision, fingerprint: 'sha256:checkpoint' },
    models: { hash: source.originalModelSetHash },
  };
  const bodies = source.files.map(([path, bytes, sha256]) => ({ path, bytes, sha256 }));
  checkNf4ArtifactBodies(baseline, baseline.model, bodies);
  assert.throws(() =>
    checkNf4ArtifactBodies({ ...baseline, models: { hash: 'different-install' } }, baseline.model, bodies),
  );
  assert.throws(() =>
    checkNf4ArtifactBodies(baseline, { ...baseline.model, fingerprint: 'different-fingerprint' }, bodies),
  );
  assert.throws(() => checkNf4ArtifactBodies(baseline, baseline.model, bodies.slice(1)));
  assert.throws(() =>
    checkNf4ArtifactBodies(
      baseline,
      baseline.model,
      bodies.map((file, i) => (i === 0 ? { ...file, sha256: '0'.repeat(64) } : file)),
    ),
  );
});

test('modular NF4 comparisons require the two materialized models and attached model CPU hooks', () => {
  const packed = (quantizerClass, count) => ({
    quantizerClass,
    isLoadedIn4bit: true,
    linear4bitLayers: count,
    packedNf4Layers: count,
    doubleQuantizedLayers: count,
    computeDtypes: ['torch.bfloat16'],
    packedDevices: ['cpu'],
    modelCpuOffloadTargets: ['cuda:0'],
  });
  const target = { transformer: 846, text_encoder: 358 };
  const placement = {
    schemaVersion: 1,
    source: 'modular-bnb4-loader',
    device: 'cuda:0',
    quantizedComponents: {
      transformer: packed('BnB4BitDiffusersQuantizer', 846),
      text_encoder: packed('Bnb4BitHfQuantizer', 358),
    },
  };
  checkModularNf4Placement(placement, 'cuda:0', target);
  for (const change of [
    (x) => delete x.text_encoder,
    (x) => x.transformer.packedNf4Layers--,
    (x) => x.text_encoder.doubleQuantizedLayers--,
    (x) => (x.text_encoder.modelCpuOffloadTargets = []),
    (x) => (x.transformer.packedDevices = ['cuda:0']),
    (x) => (x.transformer.computeDtypes = ['torch.float16']),
    (x) => (x.transformer.quantizerClass = 'Quantizer'),
  ]) {
    const bad = structuredClone(placement);
    change(bad.quantizedComponents);
    assert.throws(() => checkModularNf4Placement(bad, 'cuda:0', target));
  }
});

const clientRoot = resolve(import.meta.dirname, '..');
const backendRoot = resolve(process.env.MODIFF_BACKEND_DIR ?? join(clientRoot, '../MoDiff'));
test('a layered portrait must reconstruct the source in its delivered order', () => {
  const dir = mkdtempSync(join(tmpdir(), 'modiff-test-portrait-'));
  try {
    const light = join(dir, 'light.ppm'),
      dark = join(dir, 'dark.ppm');
    writeFileSync(light, 'P3\n1 1\n255\n220 220 220\n');
    writeFileSync(dark, 'P3\n1 1\n255\n20 20 20\n');
    checkPortraitReconstruction(backendRoot, light, [dark, dark, light]);
    assert.throws(() => checkPortraitReconstruction(backendRoot, light, [light, dark, dark]), /Recomposition exceeds/u);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
const root = join(backendRoot, 'data/qualification/release');
const index = join(root, 'native-nf4-resource-observations.v1.json');
const diskIndex = join(root, 'native-fp8-disk-resource-observations.v1.json');
test(
  'saved FP8 runs bind their hardware, original recipe, output and physical disk evidence',
  { skip: !existsSync(diskIndex) },
  async () => {
    const context = {
      clientRoot,
      backendRoot,
      templates: JSON.parse(readFileSync(join(backendRoot, 'data/release-contract.v1.json'))).templates,
    };
    for (const ref of JSON.parse(readFileSync(diskIndex)).observations) {
      const result = await verifyNativeNf4ResourceObservation(context, ref, true);
      assert.equal(result.recipe.offloadMode, 'group_disk');
      assert.equal(result.evidence.backend, 'rocm');
      const file = readCanonicalEvidenceFile(root, ref);
      const desc = JSON.parse(file.bytes);
      if (!desc.storage) continue;
      const read = (k) => JSON.parse(readCanonicalEvidenceFile(dirname(file.file), desc[k]).bytes);
      const storage = read('storage');
      const task = read('run').task;
      for (const alter of [
        (s) => (s.taskId += 'x'),
        (s) => (s.ownerDirectory += 'x'),
        (s) => (s.files[0].modifiedAt = task.started_at - 1),
        (s) => s.files.pop(),
        (s) => s.files[0].bytes++,
        (s) => {
          Object.values(s.files[0].tensors).find((t) => t.dtype === 'F8_E4M3').dtype = 'BF16';
        },
      ]) {
        const changed = structuredClone(storage);
        alter(changed);
        assert.throws(() =>
          checkPackedDiskFiles(changed, storage.ownerNodeId, task, result.recipe.quantizationMode.split('_')[0]),
        );
      }
    }
  },
);
test(
  'the registered Windows NF4 comparison binds the original input, supplier, sampled output and measured placement',
  { skip: !existsSync(index) },
  async () => {
    const context = {
      clientRoot,
      backendRoot,
      templates: JSON.parse(readFileSync(join(backendRoot, 'data/release-contract.v1.json'))).templates,
    };
    for (const ref of JSON.parse(readFileSync(index)).observations) {
      const result = await verifyNativeNf4ResourceObservation(context, ref);
      assert.equal(result.recipe.quantizationMode, 'bnb_4bit');
      const file = readCanonicalEvidenceFile(root, ref),
        desc = JSON.parse(file.bytes);
      const read = (k) => JSON.parse(readCanonicalEvidenceFile(dirname(file.file), desc[k]).bytes);
      const otherTemplate = desc.templateId === 'qwen_layered_portrait' ? 'high_quality' : 'qwen_layered_portrait';
      assert.throws(() =>
        checkNf4WorkerSource(otherTemplate, read('source'), read('run').task, read('before'), read('after')),
      );
      const template = context.templates.find((t) => t.id === desc.templateId);
      const base = await readResourceWorkloadBaseline({ ...context, template });
      const payload = { request: read('request'), events: read('events'), raw: read('run'), ack: read('ack') };
      const find = (p, action) => p.raw.outputs[0].resolvedExecutionInputs.nodes.find((n) => n.action === action);
      for (const mutate of [
        (p) => (find(p, 'ModelsLoader').inferencePlacement.quantizedComponents.transformer.modelCpuOffloadTargets = []),
        ...(base.inputs.items.length ? [(p) => (find(p, 'Load').fields.source_hashes.value = ['0'.repeat(64)])] : []),
        (p) => (p.request.nodes[find(p, 'ModelsLoader').nodeId].params.quant_config.sourceKey = 'other'),
        (p) => p.request.nodes[find(p, 'Denoise').nodeId].params.num_inference_steps.value++,
        (p) => (p.events = p.events.filter((e) => e.type !== 'progress')),
      ]) {
        const bad = structuredClone(payload);
        mutate(bad);
        assert.throws(() => checkedModularResourceOutput(bad, base));
      }
    }
  },
);
