import assert from 'node:assert/strict';

// Studio inserts one typed quantization supplier. The original inputs, sampler,
// tensor connections and operation sequence still have to describe the same job.
export function checkModularNf4Graph(candidate, baseline, output, form, layers, request) {
  const graph = structuredClone(candidate);
  const original = baseline.graph.canonicalGraph;
  assert.equal(form.quantizationMode, 'bnb_4bit');
  assert.equal(form.device, 'cuda:0');
  assert.equal(form.dtype, 'bfloat16');
  assert.equal(form.trustRemoteCode, false);
  const placement = output.resolvedExecutionInputs.nodes.find((r) => r.action === 'ModelsLoader')?.inferencePlacement;
  checkModularNf4Placement(placement, form.device, layers);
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
    component: { value: 'qwen_low_vram' },
    quant_type: { value: 'bnb_4bit' },
    bnb_4bit_quant_type: { value: 'nf4' },
    bnb_4bit_compute_dtype: { value: 'bfloat16' },
    bnb_4bit_use_double_quant: { value: layers.doubleQuant ?? true },
    skip_module_names: { value: layers.preserveModules ?? '' },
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
