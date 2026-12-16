import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

let server, presentation;
test('Encode Inputs has a dedicated node renderer, not a conditional Block skin', () => {
  const renderer = readFileSync('src/components/EncodingNode.tsx', 'utf8');
  assert.match(renderer, /<CustomNode\s/);
  assert.doesNotMatch(renderer, /BlockNodeFrame|BlockNodeV2|toggleUserBlockExpanded/);
  assert.match(readFileSync('src/components/Workflow.tsx', 'utf8'), /encoding: EncodingNode/);
});
before(async () => {
  globalThis.window = { location: { origin: 'http://127.0.0.1:5191' } };
  server = await createServer({
    configFile: false,
    logLevel: 'silent',
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, watch: null },
  });
  presentation = await server.ssrLoadModule('/src/workflow/encodingNodePresentation.ts');
});
after(async () => server?.close());

test('documentation sockets are presentation-only and connected/custom sockets survive', () => {
  const params = {
    doc: { type: 'string', label: 'Doc' },
    wiredDoc: { type: 'string', label: 'My documentation', isConnected: true },
    route: { type: 'string' },
    optionalDoc: { type: 'str', label: 'Doc', fieldOptions: { encodingImplementationOutput: 'doc' } },
    requiredRoute: { type: 'route' },
    layers: { type: 'layers' },
    guidanceLayers: { type: 'layers' },
    custom: { type: 'string' },
  };
  const outputs = [
    ['doc', 'doc', 'text'],
    ['wiredDoc', 'doc', 'guidance'],
    ['route', 'route_state_out', 'text'],
    ['layers', 'layers', 'text'],
    ['guidanceLayers', 'layers', 'guidance'],
    ['custom', 'custom', 'text'],
  ].map(([portId, fieldOrPortId, nodeId]) => ({ portId, binding: { fieldOrPortId, nodeId } }));
  const instance = {
    effectiveGraph: {
      nodes: [
        { nodeId: 'text', data: { label: 'Text Encoder' } },
        { nodeId: 'guidance', data: { operationAuthoring: { operation: { nodeType: 'guidance_layers' } } } },
      ],
    },
    effectiveInterface: {
      boundary: {
        outputs,
        inputs: [
          { portId: 'requiredRoute', binding: { fieldOrPortId: 'route_state_in', nodeId: 'text' }, required: true },
        ],
      },
    },
  };
  const before = structuredClone(params);
  const visible = presentation.encodingVisibleConnectors(params, instance);
  assert.deepEqual(Object.keys(visible), ['wiredDoc', 'requiredRoute', 'layers', 'custom']);
  assert.equal(visible.wiredDoc.label, 'My documentation');
  const advanced = presentation.encodingVisibleConnectors(params, instance, true);
  assert.deepEqual(Object.keys(advanced), Object.keys(params));
  assert.equal(advanced.optionalDoc.label, 'Documentation · Image encoder');
  assert.equal(advanced.doc.label, 'Documentation · Text Encoder');
  assert.deepEqual(params, before);
});

test('connected prompt retains local value, disabling only its fallback field', () => {
  const control = { binding: { fieldId: 'prompt', nodeId: 'text' } };
  const local = { value: 'keep this prompt', disabled: false };
  const rendered = presentation.encodingControlParam(control, local, true);
  assert.equal(rendered.value, local.value);
  assert.equal(rendered.disabled, true);
  assert.equal(local.disabled, false);
  assert.equal(presentation.encodingControlParam({ binding: { fieldId: 'seed' } }, local, true), local);
  assert.equal(presentation.encodingControlParam(control, local, false), local);
});

test('custom implementation additions do not turn the generic encoder back into a generic Block', () => {
  const instance = {
    definitionSnapshot: { source: { provider: 'modiff.visual-stages.v1/inputs' } },
    effectiveGraph: {
      nodes: [
        { data: { operationAuthoring: { operation: { nodeType: 'text_encoder', task: 'text_to_image' } } } },
        { data: { label: 'User coded transform' } },
      ],
    },
  };
  assert.equal(presentation.isFocusedImageEncoding(instance), true);
  assert.equal(presentation.isFocusedImageEncoding(undefined), false);
  assert.equal(presentation.isFocusedImageEncoding({ ...instance, effectiveGraph: { nodes: [] } }), false);
});

test('Guidance presentation excludes unrelated recipes and scopes to image/audio', () => {
  const instance = {
    definitionSnapshot: { source: { kind: 'user', provider: 'modiff.visual-stages.v1/guidance' } },
    effectiveGraph: {
      nodes: [
        { data: { operationAuthoring: { operation: { nodeType: 'guidance', task: 'text_to_image' } } } },
        { data: { operationAuthoring: { operation: { nodeType: 'guidance_layers', task: 'text_to_image' } } } },
      ],
    },
  };
  assert.equal(presentation.isFocusedStageNode(instance), true);
  assert.equal(presentation.isFocusedImageEncoding(instance), false);
  const unrelated = structuredClone(instance);
  unrelated.definitionSnapshot.source.provider = 'user-custom';
  assert.equal(presentation.isFocusedStageNode(unrelated), false);
  const outside = structuredClone(instance);
  outside.effectiveGraph.nodes.forEach((n) => (n.data.operationAuthoring.operation.task = 'other_task'));
  assert.equal(presentation.isFocusedStageNode(outside), false);
});

test('built-in stages use one ordinary node across modalities, including video encoding and generation', () => {
  for (const kind of [
    'assemble',
    'assembleExport',
    'setup',
    'inputs',
    'generate',
    'imageInput',
    'videoInput',
    'references',
    'mask',
    'composite',
    'output',
  ]) {
    const instance = {
      definitionSnapshot: {
        displayName: 'My stage',
        source: { kind: 'user', provider: `modiff.visual-stages.v1/${kind}` },
      },
      effectiveGraph: {
        nodes: [{ data: { operationAuthoring: { operation: { nodeType: 'text_encoder', task: 'image_to_video' } } } }],
      },
    };
    assert.equal(presentation.isFocusedStageNode(instance), true);
    assert.equal(presentation.isFocusedStageNode({ ...instance, effectiveGraph: { nodes: [] } }), false);
  }
  assert.equal(
    presentation.isFocusedStageNode({
      definitionSnapshot: { source: { provider: 'user' } },
      effectiveGraph: { nodes: [{ data: {} }] },
    }),
    false,
  );
});

test('a saved stage with an authored nested composition can still expand as a Block', () => {
  const instance = {
    definitionSnapshot: { source: { kind: 'user', provider: 'modiff.visual-stages.v1/generate' } },
    effectiveGraph: {
      nodes: [
        { nodeId: 'sampler', data: {} },
        { nodeId: 'custom-wrapper', containerInterface: {}, data: {} },
        { nodeId: 'custom-transform', parentNodeId: 'custom-wrapper', data: {} },
      ],
    },
    presentation: { expanded: true },
  };
  assert.equal(presentation.isFocusedStageNode(instance), false);
  assert.equal(
    presentation.isFocusedStageNode({
      ...instance,
      effectiveGraph: { nodes: instance.effectiveGraph.nodes.slice(0, 1) },
    }),
    true,
  );
});

test('GPU options use the physical runtime identity without changing the PyTorch key', async () => {
  const { workflowDeviceLabel } = await server.ssrLoadModule('/src/studio/runtimeOptions.ts');
  const torch = {
    cuda_devices: [
      { index: 0, name: 'Radeon 8060S', backend: 'hip' },
      { index: 1, name: 'NVIDIA A100', backend: 'cuda' },
    ],
  };
  assert.equal(workflowDeviceLabel('cuda:0', 'cuda:0', torch), 'Radeon 8060S · ROCm (cuda:0)');
  assert.equal(workflowDeviceLabel('cuda:1', 'cuda:1', torch), 'NVIDIA A100 · CUDA (cuda:1)');
  assert.equal(workflowDeviceLabel('cuda:2', 'cuda:2', torch), 'cuda:2');
  assert.equal(workflowDeviceLabel('cpu', 'cpu', undefined), 'CPU');
  assert.equal(workflowDeviceLabel('cpu:0', 'cpu:0', undefined), 'CPU (cpu:0)');
});

test('stock dropdowns describe default weights, precision, model roles and implementation values without edits', async () => {
  const { default: SelectField } = await server.ssrLoadModule('/src/fields/SelectField.tsx');
  const render = (action, fieldKey, value, label, module = 'modules.ModularDiffusers') => {
    const props = Object.freeze({
      module,
      action,
      nodeId: 'original',
      fieldKey,
      value,
      label: 'Setting',
      options: [
        {
          schemaVersion: 1,
          value,
          label,
          compatibility: 'compatible',
          availability: 'installed',
          installationState: 'installed',
        },
        'another',
      ],
      updateStore: () => assert.fail('Displaying the label changed the stored value'),
    });
    return renderToStaticMarkup(createElement(SelectField, props));
  };
  assert.match(render('AutoModelLoader', 'model_type', '', ''), /Choose a component/);
  assert.match(render('AutoModelLoader', 'variant', '', ''), /Default weights/);
  assert.match(render('QuantizationConfigNode', 'bnb_4bit_compute_dtype', '', ''), /Default precision/);
  assert.match(render('QuantizationConfigNode', 'quant_type', 'bnb_4bit', 'bnb_4bit'), /4-bit BnB/);
  assert.match(
    render('LoadPipeline', 'mode', 'text_to_audio', 'text_to_audio', 'modules.DiffusersAudio'),
    /Text to audio/,
  );
  assert.match(render('LoadPipeline', 'mode', 'text_to_audio', 'My own label'), /My own label/);
  assert.match(render('LoadPipeline', 'mode', 'text_to_audio', 'text_to_audio', 'custom.Audio'), /text_to_audio/);
  assert.match(render('LoadPipeline', 'model_id', 'text_to_audio', 'text_to_audio'), /text_to_audio/);
  assert.match(render('LoadPipeline', 'offload_mode', 'constructor', 'constructor'), /constructor/);

  const layers = {
    nodeId: 'layers',
    module: 'modules.ModularDiffusers',
    action: 'Layers',
    fieldKey: 'blocks_select',
    label: 'Blocks',
    value: [],
    fieldOptions: { multiple: true },
    options: [{ schemaVersion: 1, label: '', value: '' }],
  };
  const hint = renderToStaticMarkup(createElement(SelectField, { ...layers, disabled: true }));
  assert.match(hint, /Connect Layers/);
  assert.doesNotMatch(hint, /modiff-disabled|opacity-60|aria-haspopup/);
  assert.match(renderToStaticMarkup(createElement(SelectField, { ...layers, value: ['saved.block'] })), /saved.block/);
  assert.doesNotMatch(
    renderToStaticMarkup(createElement(SelectField, { ...layers, options: ['stage.block'] })),
    /Connect Layers/,
  );
});

test('projected dropdown captions follow the bound stage and retain aliases, custom labels and raw values', async () => {
  const { default: NodeContent } = await server.ssrLoadModule('/src/components/NodeContent.tsx');
  const { useFlowStore } = await server.ssrLoadModule('/src/stores/useFlowStore.ts');
  const initial = useFlowStore.getInitialState();
  const previous = initial.nodes;
  function render(module, action, fieldId, value, label = value) {
    const nodeId = 'stage-node-05';
    const controlId = nodeId + ':' + fieldId;
    const ownerId = 'model-setup';
    const binding = { nodeId, fieldId };
    const field = {
      display: 'select',
      type: 'string',
      label: 'Setting',
      value,
      options: [
        {
          schemaVersion: 1,
          value,
          label,
          compatibility: 'compatible',
          availability: 'installed',
          installationState: 'installed',
        },
        'other',
      ],
    };
    const instance = {
      instanceId: ownerId,
      definitionSnapshot: { source: { kind: 'user', provider: 'modiff.visual-stages.v1/setup' } },
      effectiveGraph: { nodes: [{ nodeId, data: { module, action, params: { [fieldId]: field } } }], edges: [] },
      effectiveInterface: { controls: [{ controlId, binding }], boundary: { inputs: [], outputs: [] } },
    };
    const projected = {
      ...field,
      fieldOptions: {
        blockBindingV2: {
          schemaVersion: 2,
          direction: 'control',
          ownerId,
          nodeId,
          fieldOrPortId: fieldId,
          logicalId: controlId,
        },
      },
    };
    const params = { [controlId]: projected };
    initial.nodes = [{ id: ownerId, data: { module: 'MoDiff', action: 'BlockV2', params, blockInstanceV2: instance } }];
    const before = structuredClone(initial.nodes);
    const html = renderToStaticMarkup(
      createElement(NodeContent, {
        module: 'MoDiff',
        action: 'BlockV2',
        nodeId: ownerId,
        params,
        mode: 'controls',
        updateStore: () => assert.fail('Displaying the caption must not edit the graph'),
      }),
    );
    assert.deepEqual(initial.nodes, before);
    assert.ok(html.includes(`data-key="${controlId}"`), 'the public field retains its alias');
    return html;
  }
  try {
    for (const [value, caption] of [
      ['text_to_audio', 'Text to audio'],
      ['audio_variation', 'Audio variation'],
      ['audio_continuation', 'Audio continuation'],
      ['audio_repaint', 'Audio repaint'],
    ]) {
      assert.ok(
        render('modules.DiffusersAudio', 'LoadPipeline', 'mode', value).includes(`title="${caption}"`),
        caption,
      );
    }
    assert.match(
      render('modules.DiffusersRuntime', 'DiffusersExecutionRecipe', 'attention_backend', '_native_efficient'),
      /PyTorch memory-efficient SDPA/,
    );
    assert.match(
      render('modules.DiffusersAudio', 'LoadPipeline', 'mode', 'text_to_audio', 'Sound experiment'),
      /Sound experiment/,
    );
    assert.match(render('custom.Audio', 'LoadPipeline', 'mode', 'text_to_audio'), /title="text_to_audio"/);
    assert.match(
      render('custom.Audio', 'LoadPipeline', 'attention_backend', '_native_efficient'),
      /title="_native_efficient"/,
    );
    assert.match(
      render(
        'modules.DiffusersRuntime',
        'DiffusersExecutionRecipe',
        'attention_backend',
        '_native_efficient',
        'Chosen by artist',
      ),
      /Chosen by artist/,
    );
    assert.match(
      render('modules.DiffusersAudio', 'LoadPipeline', 'model_id', 'text_to_audio'),
      /title="text_to_audio"/,
    );
  } finally {
    initial.nodes = previous;
  }
});

test('saved Metal device aliases pick the available option in the rendered field without editing the graph', async () => {
  const { default: SelectField } = await server.ssrLoadModule('/src/fields/SelectField.tsx');
  const descriptor = (value, available) => ({
    schemaVersion: 1,
    value,
    label: 'Apple GPU',
    compatibility: available ? 'compatible' : 'incompatible',
    availability: available ? 'installed' : 'unavailable',
    installationState: available ? 'installed' : 'unavailable',
  });
  const cases = [
    ['device', 'mps', 'mps:0', true, 'Apple GPU'],
    ['generator_device', 'mps:0', 'mps', true, 'Apple GPU'],
    ['device', 'mps', 'mps:0', false, 'mps (unavailable)'],
    ['device', 'mps:1', 'mps:0', true, 'mps:1 (unavailable)'],
    ['preset', 'mps', 'mps:0', true, 'mps (unavailable)'],
  ];
  for (const [fieldKey, saved, declared, available, expected] of cases) {
    const props = Object.freeze({
      nodeId: 'restored',
      fieldKey,
      value: saved,
      label: 'Device',
      options: [descriptor(declared, available), 'cpu'],
      updateStore: () => assert.fail('Rendering changed the saved workflow'),
    });
    const html = renderToStaticMarkup(createElement(SelectField, props));
    assert.ok(html.includes(`title="${expected}"`), `${fieldKey}=${saved}, option ${declared} should show ${expected}`);
    assert.equal(props.value, saved);
  }
});
