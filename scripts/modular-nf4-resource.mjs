import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

// Studio inserts one typed quantization supplier. The original inputs, sampler,
// tensor connections and operation sequence still have to describe the same job.
export function checkModularNf4Graph(candidate, baseline, output, form, layers, request) {
  return checkModularQuantizedGraph(candidate, baseline, output, form, { nf4: layers }, request);
}

export function checkModularQuantizedGraph(candidate, baseline, output, form, { nf4, fp8, storage, task }, request) {
  const graph = structuredClone(candidate);
  const original = baseline.graph.canonicalGraph;
  assert.equal(form.quantizationMode, fp8?.mode ?? 'bnb_4bit');
  assert.equal(form.device, 'cuda:0');
  assert.equal(form.dtype, 'bfloat16');
  assert.equal(form.trustRemoteCode, false);
  const ownerRow = output.resolvedExecutionInputs.nodes.find((r) => r.action === 'ModelsLoader');
  const placement = ownerRow?.inferencePlacement;
  if (fp8 && storage) {
    checkPackedDiskFiles(storage, ownerRow.nodeId, task, fp8.provider);
    if (placement) checkPackedDiskPlacement(placement, form.device, fp8);
  } else if (fp8) checkPackedDiskPlacement(placement, form.device, fp8);
  else checkModularNf4Placement(placement, form.device, nf4);
  const owner = (g, module, action) => {
    const found = g.nodes.filter((n) => n.module === module && n.action === action);
    assert.equal(found.length, 1);
    return found[0];
  };
  const modular = 'modules.ModularDiffusers';
  const loader = owner(graph, modular, 'ModelsLoader');
  const old = owner(original, modular, 'ModelsLoader');
  const quant = owner(graph, modular, 'QuantizationConfigNode');
  assert.deepEqual(quant.params, {
    model_id: { display: 'modelselect', value: { source: 'hub', value: baseline.model.repoId } },
    subfolder: { value: 'transformer' },
    component: { value: fp8 ? 'transformer' : 'qwen_low_vram' },
    quant_type: { value: form.quantizationMode },
    bnb_4bit_quant_type: { value: 'nf4' },
    bnb_4bit_compute_dtype: { value: fp8 ? '' : 'bfloat16' },
    bnb_4bit_use_double_quant: { value: fp8 ? false : (nf4.doubleQuant ?? true) },
    skip_module_names: { value: nf4?.preserveModules ?? '' },
    llm_int8_has_fp16_weight: { value: false },
    llm_int8_threshold: { display: 'slider', value: 6 },
    llm_int8_skip_modules: { display: 'select', value: [] },
    load_layers_button: { display: 'ui_button' },
  });
  assert.equal(loader.params.quant_config.sourceId, quant.key);
  assert.equal(loader.params.quant_config.sourceKey, 'quantization_config');
  assert.deepEqual(old.params.quant_config, { display: 'input' });
  assert.equal(loader.params.revision.value, baseline.model.selectedRevision);
  assert.deepEqual(loader.params.repo_id.value, quant.params.model_id.value);
  loader.params.quant_config = old.params.quant_config;
  for (const [key, value] of Object.entries({
    weight_format: 'native',
    weight_loading_mode: 'cpu',
    inpaint_compatibility: 'native',
  })) {
    if (old.params[key] === undefined && loader.params[key] !== undefined) {
      assert.deepEqual(loader.params[key], { value });
      delete loader.params[key];
    }
  }
  for (const key of ['auto_offload', 'offload_mode']) loader.params[key] = old.params[key];

  const sources = baseline.inputs.items;
  if (sources.length) {
    const encoder = owner(graph, modular, 'ImageEncode');
    const rows = output.resolvedExecutionInputs.nodes;
    const rawEncoders = rows.filter((n) => n.module === modular && n.action === 'ImageEncode');
    assert.equal(rawEncoders.length, 1);
    const rawEncoder = request.nodes[rawEncoders[0].nodeId];
    const loads = graph.nodes.filter((n) => n.module === 'modules.Image' && n.action === 'Load');
    assert.equal(loads.length, sources.length);
    assert.equal(form.referenceImages.length, 1);
    const used = new Set();
    for (const file of sources) {
      const mask = file.role === 'maskImage';
      assert.ok(mask || file.role === 'referenceImages[0]');
      const port = mask ? 'mask_image' : 'image';
      const binding = encoder.params[port];
      const load = loads.find((n) => n.key === binding.sourceId);
      assert.ok(load && !used.has(load.key));
      used.add(load.key);
      assert.equal(binding.sourceKey, 'image');
      assert.deepEqual(load.params.file.value, mask ? form.maskImage : form.referenceImages);
      const rawBinding = rawEncoder.params[port];
      assert.equal(rawBinding.sourceKey, 'image');
      const row = rows.find((n) => n.nodeId === rawBinding.sourceId);
      assert.equal(row.module, 'modules.Image');
      assert.equal(row.action, 'Load');
      assert.deepEqual(row.fields.source_hashes, {
        source: 'literal',
        value: [file.contentHash.replace(/^sha256:bytes:/u, '')],
      });
      load.params.file.value = mask ? file.path : [file.path];
    }
  }
  // Preview receives already decoded images; its device cannot change the sampler.
  const preview = owner(graph, 'modules.Image', 'Preview'),
    oldPreview = owner(original, 'modules.Image', 'Preview');
  assert.equal(preview.params.image.sourceId, owner(graph, modular, 'DecodeLatents').key);
  assert.equal(preview.params.image.sourceKey, 'images');
  assert.equal(preview.params.vae.sourceId, undefined);
  assert.equal(preview.params.device.value, form.device);
  preview.params.device = oldPreview.params.device;
  const schedule = (g) => {
    assert.equal(g.paths.length, 1);
    const [order] = g.paths;
    assert.deepEqual([...order].sort(), g.nodes.map((n) => n.key).sort());
    for (const n of g.nodes)
      for (const p of Object.values(n.params)) {
        if (p.sourceId) assert.ok(order.includes(p.sourceId) && order.indexOf(p.sourceId) < order.indexOf(n.key));
      }
  };
  schedule(candidate);
  schedule(original);
  graph.nodes = graph.nodes.filter((n) => n.key !== quant.key);
  graph.paths = original.paths;
  graph.nodes.sort((a, b) => a.key.localeCompare(b.key));
  const expected = structuredClone(original);
  expected.nodes.sort((a, b) => a.key.localeCompare(b.key));
  assert.deepEqual(graph, expected);
}

export function checkPackedDiskPlacement(placement, device, fp8) {
  assert.equal(placement?.source, 'modular-loader');
  assert.equal(placement.schemaVersion, 1);
  assert.equal(placement.device, device);
  assert.equal(placement.components.transformer, 'group_disk_block');
  assert.deepEqual(placement.packedTransformer, { provider: fp8.provider, layers: 504 });
}

// Older workers omitted placement from the terminal row. The real Diffusers
// SSD files identify their owner and were written during the recorded task.
export function checkPackedDiskFiles(storage, nodeId, task, provider) {
  assert.ok(['quanto', 'torchao'].includes(provider));
  const scaleDtype = provider === 'quanto' ? 'BF16' : 'F32';
  assert.equal(storage.format, 'modiff.diffusers-group-safetensors.v1');
  assert.equal(storage.taskId, task.task_id);
  assert.equal(storage.ownerNodeId, nodeId);
  assert.equal(storage.ownerDirectory, 'owner-' + createHash('sha256').update(nodeId).digest('hex'));
  assert.equal(storage.component, 'transformer');
  assert.equal(storage.files.length, 30);
  assert.equal(new Set(storage.files.map((f) => f.name)).size, 30);
  const weights = [],
    scales = [];
  let packedBytes = 0;
  for (const file of storage.files) {
    assert.match(file.name, /^group_[a-f0-9]{16}\.safetensors$/u);
    assert.match(file.sha256, /^[a-f0-9]{64}$/u);
    assert.ok(file.modifiedAt >= task.started_at && file.modifiedAt <= task.completed_at);
    assert.ok(Number.isSafeInteger(file.headerBytes) && file.headerBytes > 0 && file.headerBytes < 2 ** 22);
    let offset = 0;
    const tensors = Object.values(file.tensors).sort((a, b) => a.data_offsets[0] - b.data_offsets[0]);
    for (const { dtype, shape, data_offsets } of tensors) {
      assert.ok(['BF16', 'F8_E4M3', scaleDtype].includes(dtype));
      assert.ok(shape.every((n) => Number.isSafeInteger(n) && n > 0));
      const bytes = shape.reduce((a, b) => a * b, { BF16: 2, F8_E4M3: 1, F32: 4 }[dtype]);
      assert.deepEqual(data_offsets, [offset, offset + bytes]);
      offset += bytes;
      if (dtype === 'F8_E4M3') {
        assert.ok(shape.length === 2 && shape[1] > 1);
        weights.push(shape[0]);
        packedBytes += bytes;
      } else if (shape.length === 2 && shape[1] === 1) {
        assert.equal(dtype, scaleDtype);
        scales.push(shape[0]);
      }
    }
    assert.equal(file.bytes, 8 + file.headerBytes + offset);
  }
  assert.equal(weights.length, 504);
  assert.equal(packedBytes, 11_898_322_944);
  assert.deepEqual(
    weights.sort((a, b) => a - b),
    scales.sort((a, b) => a - b),
  );
}

export function checkModularNf4Placement(placement, device, layers) {
  assert.equal(placement?.source, 'modular-bnb4-loader');
  assert.equal(placement.schemaVersion, 1);
  assert.equal(placement.device, device);
  assert.deepEqual(Object.keys(placement.quantizedComponents).sort(), ['text_encoder', 'transformer']);
  for (const [role, quantizerClass] of Object.entries({
    transformer: 'BnB4BitDiffusersQuantizer',
    text_encoder: 'Bnb4BitHfQuantizer',
  })) {
    assert.deepEqual(placement.quantizedComponents[role], {
      quantizerClass,
      isLoadedIn4bit: true,
      linear4bitLayers: layers[role],
      packedNf4Layers: layers[role],
      doubleQuantizedLayers: layers.doubleQuant === false ? 0 : layers[role],
      computeDtypes: ['torch.bfloat16'],
      packedDevices: ['cpu'],
      modelCpuOffloadTargets: [device],
    });
  }
}
