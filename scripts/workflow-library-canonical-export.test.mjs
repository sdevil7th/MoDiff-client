import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { createServer } from 'vite';
import {
  applyPortableContracts,
  sanitizeCanonicalWorkflowGraph,
  canonicalizeGraphIds,
} from './workflow-library-generator.mjs';
import { retainExistingCanonicalDeviceDefaults } from './workflow-library-contract.mjs';
import { canonicalGraphIdentity } from './live-proof-provenance.mjs';
import { selectReviewedExperimentalWorkflows } from './workflow-library-manifest-state.mjs';

test('portable workflow export preserves the independent tasks of model stages', () => {
  const stage = (module, action, value) => ({
    data: { module, action, params: value ? { mode: { value } } : {} },
  });
  const graph = {
    nodes: [
      stage('modules.DiffusersAudio', 'LoadPipeline', 'text_to_audio'),
      stage('modules.DiffusersVideo', 'Generate', 'text_to_video'),
      stage('modules.DiffusersVideo', 'Generate', 'image_to_video'),
      stage('modules.DiffusersVideo', 'GenerateVideoAudio'),
    ],
  };
  const output = applyPortableContracts(graph, 'text_to_video');
  assert.deepEqual(
    output.nodes.map(({ data }) => data.params.mode.value),
    ['text_to_audio', 'text_to_video', 'image_to_video', 'text_to_video'],
  );
  const soundtrack = stage('modules.DiffusersAudio', 'LoadPipeline');
  soundtrack.data.params.mode = { default: 'text_to_audio', options: ['text_to_audio', 'audio_variation'] };
  applyPortableContracts({ nodes: [soundtrack] }, 'text_to_video');
  assert.equal(soundtrack.data.params.mode.value, 'text_to_audio');
  soundtrack.data.params.mode.value = 'text_to_video';
  assert.throws(() => applyPortableContracts({ nodes: [soundtrack] }, 'text_to_video'), /Invalid portable task/u);
});

test('repeated shot processors retain only unanimous fallback defaults with unchanged multiplicity', () => {
  const make = (id, fallback) => ({
    id,
    data: {
      module: 'modules.Images',
      action: 'Upscale',
      params: { device: { value: 'cuda:0', default: fallback, options: ['cpu', 'cuda:0'] } },
    },
  });
  const original = { nodes: [make('old-a', 'cpu'), make('old-b', 'cpu')] };
  const fresh = { nodes: [make('new-b', 'cuda:0'), make('new-a', 'cuda:0')] };
  retainExistingCanonicalDeviceDefaults(fresh, original);
  assert.deepEqual(
    fresh.nodes.map((n) => n.data.params.device.default),
    ['cpu', 'cpu'],
  );
  assert.deepEqual(
    fresh.nodes.map((n) => n.data.params.device.value),
    ['cuda:0', 'cuda:0'],
  );
  assert.throws(
    () => retainExistingCanonicalDeviceDefaults({ nodes: [make('one', 'cuda:0')] }, original),
    /unambiguous/,
  );
  assert.throws(
    () => retainExistingCanonicalDeviceDefaults(fresh, { nodes: [make('a', 'cpu'), make('b', 'cuda:0')] }),
    /unambiguous/,
  );
});
import { canonicalExecutableWorkflowGraph, loadCanonicalWorkflowExpander } from './canonical-workflow-execution.mjs';

let server, hooks, flowStore, groups, blockSchema, blockRuntime, graphNodeControlParams;
let modelSetupControlGroupLabel, modelSetupControlPresentation;
const modelSetupControlParams = (...args) => modelSetupControlPresentation(...args).params;
let fixture, templates, builder, defaults, exactness, operations;
let requests;
let shared;
const ids = ['qwen_text_rendering', 'cosmos3_super_text_to_image', 'qwen_outpaint_aspect_template'];

before(async () => {
  const storage = new Map();
  globalThis.localStorage = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  };
  globalThis.window = {
    location: { origin: 'http://127.0.0.1:5191' },
    localStorage: globalThis.localStorage,
    dispatchEvent: () => true,
  };
  server = await createServer({
    configFile: false,
    logLevel: 'silent',
    optimizeDeps: { entries: [], noDiscovery: true },
    server: { middlewareMode: true, watch: null },
    appType: 'custom',
  });
  const all = (await server.ssrLoadModule('/src/studio/templates.ts')).STUDIO_TEMPLATES;
  templates = ids.map((id) => all.find((item) => item.id === id));
  assert.ok(templates.every(Boolean));
  ({ useFlowStore: flowStore } = await server.ssrLoadModule('/src/stores/useFlowStore.ts'));
  groups = await server.ssrLoadModule('/src/workflow/visualOperationGroups.ts');
  blockRuntime = await server.ssrLoadModule('/src/studio/blockRuntimeV2.ts');
  ({ modelSetupControlGroupLabel, modelSetupControlPresentation } = await server.ssrLoadModule(
    '/src/workflow/modelSetupControlPresentation.ts',
  ));
  ({ graphNodeControlParams } = await server.ssrLoadModule('/src/studio/graphNodeControls.ts'));
  shared = await server.ssrLoadModule('/src/workflow/operationSharedInputs.ts');
  blockSchema = await server.ssrLoadModule('/src/studio/blockSchemaV2.ts');
  builder = await server.ssrLoadModule('/src/studio/templateOperationWorkflow.ts');
  exactness = await server.ssrLoadModule('/src/studio/templateExactness.ts');
  requests = await server.ssrLoadModule('/src/workflow/operationStarterRequest.ts');
  operations = await server.ssrLoadModule('/src/workflow/operationContracts.ts');
  ({ DEFAULT_STUDIO_FORM: defaults } = await server.ssrLoadModule('/src/studio/modelProfiles.ts'));
  const e2e = await server.ssrLoadModule('/src/utils/e2eHooks.ts');
  e2e.installE2EHooks();
  hooks = window.__MODIFF_E2E__;
  assert.ok(hooks);
  const python = process.env.MODIFF_BACKEND_PYTHON;
  assert.ok(python, 'Use the declared ordinary CPU schema fixture environment.');
  fixture = JSON.parse(
    execFileSync(python, [path.resolve('scripts/template-operation-fixtures.py')], {
      cwd: path.resolve('../MoDiff'),
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      input: JSON.stringify(templates.map((item) => ({ id: item.id, selection: item.executionSelection }))),
      env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' },
    }),
  );
});
after(async () => server?.close());

test('pair regeneration preserves canonical device defaults without changing authored controls or identities', () => {
  const loader = (device) => ({
    id: 'loader',
    data: {
      module: 'modules.ModularDiffusers',
      action: 'ModelsLoader',
      params: { device: { type: 'str', value: 'cuda:0', options: { 'cpu:0': {}, 'cuda:0': {} } } },
      operationAuthoring: {
        operation: { operationId: 'diffusion.load_models', binding: { values: { model_type: 'Example' } } },
        defaults: { device, dtype: 'bfloat16' },
      },
    },
  });
  const preview = (device) => ({
    id: 'preview',
    data: {
      module: 'modules.Image',
      action: 'Preview',
      params: { device: { type: 'str', default: device, options: { 'cpu:0': {}, 'cuda:0': {} } } },
    },
  });
  const original = { nodes: [loader('cpu:0'), preview('cpu:0')], edges: [] };
  const regenerated = { nodes: [preview('cuda:0'), loader('cuda:0')], edges: [] };
  const before = structuredClone(regenerated);
  const retained = retainExistingCanonicalDeviceDefaults(regenerated, original);
  assert.equal(retained.nodes[0].data.params.device.default, 'cpu:0');
  assert.equal(retained.nodes[1].data.operationAuthoring.defaults.device, 'cpu:0');
  assert.equal(retained.nodes[1].data.params.device.value, 'cuda:0', 'The authored CUDA selection is retained.');
  assert.deepEqual(
    retained.nodes[1].data.operationAuthoring.operation,
    before.nodes[1].data.operationAuthoring.operation,
  );
  assert.deepEqual(retained.nodes[1].data.params, before.nodes[1].data.params);
  assert.deepEqual(retained.nodes[0].data.params.device.options, before.nodes[0].data.params.device.options);
  assert.deepEqual(
    original.nodes.map((node) => node.id),
    ['loader', 'preview'],
    'The existing graph is not mutated.',
  );
  const changedIdentity = structuredClone(before);
  changedIdentity.nodes[1].data.operationAuthoring.operation.binding.values.model_type = 'Different';
  retainExistingCanonicalDeviceDefaults(changedIdentity, original);
  assert.equal(changedIdentity.nodes[1].data.operationAuthoring.defaults.device, 'cuda:0');
  const ambiguous = structuredClone(before);
  ambiguous.nodes.push(structuredClone(ambiguous.nodes[0]));
  assert.throws(() => retainExistingCanonicalDeviceDefaults(ambiguous, original), /unambiguous/);
  assert.deepEqual(ambiguous.nodes[0], before.nodes[0], 'A rejected migration must not partially alter defaults.');
  const incompatible = structuredClone(before);
  incompatible.nodes[0].data.params.device.options = { 'cuda:0': {} };
  assert.throws(() => retainExistingCanonicalDeviceDefaults(incompatible, original), /unavailable/);
  assert.equal(incompatible.nodes[1].data.operationAuthoring.defaults.device, 'cuda:0');
  const added = preview('cuda:0');
  added.data.action = 'NewPreview';
  const freshStage = { nodes: [added], edges: [] };
  retainExistingCanonicalDeviceDefaults(freshStage, original);
  assert.equal(added.data.params.device.default, 'cuda:0', 'New stages retain their declared fresh defaults.');
});

test('canonical sanitization preserves weight-loading selectors and existing portable device semantics', () => {
  for (const mode of ['cpu', 'cuda']) {
    const selector = {
      type: 'string',
      default: mode,
      value: mode,
      options: [
        { schemaVersion: 1, value: 'cpu', label: 'cpu', compatibility: 'compatible' },
        { schemaVersion: 1, value: 'cuda', label: 'cuda', compatibility: 'compatible' },
      ],
      fieldOptions: { controlTier: 'advanced' },
    };
    const graph = {
      nodes: [
        {
          id: 'models',
          data: {
            module: 'modules.ModularDiffusers',
            action: 'ModelsLoader',
            params: {
              weight_loading_mode: selector,
              device: { default: 'cuda:1', value: 'cuda:1', options: ['cpu:0', 'cuda:1'] },
              device_map: { default: 'cpu', value: 'cuda', options: ['cpu', 'cuda'] },
              unrelated: { value: 'cuda:1' },
            },
            operationAuthoring: { defaults: { weight_loading_mode: mode, device: 'cuda:1' } },
          },
        },
      ],
      edges: [],
    };
    const before = structuredClone(graph);
    const data = sanitizeCanonicalWorkflowGraph(graph).nodes[0].data;
    assert.deepEqual(data.params.weight_loading_mode, selector, 'Enum values/defaults/options are not device IDs.');
    assert.deepEqual(data.operationAuthoring.defaults, graph.nodes[0].data.operationAuthoring.defaults);
    assert.deepEqual(data.params.device, graph.nodes[0].data.params.device);
    assert.deepEqual(data.params.device_map, graph.nodes[0].data.params.device_map);
    assert.equal(data.params.unrelated.value, 'cpu:0', 'Existing unrelated device-token normalization is retained.');
    assert.deepEqual(graph, before, 'Canonical sanitization does not mutate the saved graph.');
  }
});

function build(id) {
  const template = templates.find((item) => item.id === id);
  const row = fixture.recipes.find((item) => item.id === id);
  const contracts = operations.parseOperationContracts(
    fixture.publicPayload.operationContracts,
    fixture.publicPayload.operationContractSchemaVersion,
  );
  const starter = requests.parseOperationStarter(
    row.starter,
    row.starter.pipelineClass,
    row.starter.task,
    contracts,
    template.executionSelection,
  );
  const device = starter.nodes.find((item) => item.operation.decomposition === 'loader').node.params.device;
  const form = {
    ...defaults,
    ...exactness.getTemplateLockedSettings(template),
    device: device.value ?? device.default,
    autoOffload: false,
    offloadMode: 'none',
  };
  return builder.createTemplateOperationGraph(
    template,
    form,
    starter,
    fixture.registry,
    row.spec,
    fixture.capabilities.find((item) => item.modelType === template.modelType),
  );
}

function semanticApi(graph) {
  const api = flowStore
    .getState()
    .exportGraph('canonical-export-contract', undefined, { sourceGraph: graph, randomizeSeeds: false });
  const names = new Map(Object.entries(api.nodes).map(([id, node]) => [id, `${node.module}.${node.action}`]));
  assert.equal(new Set(names.values()).size, names.size, 'These independently chosen witnesses have unique actions.');
  return Object.entries(api.nodes)
    .map(([id, node]) => ({
      identity: names.get(id),
      params: Object.fromEntries(
        Object.entries(node.params).map(([key, param]) => [
          key,
          param && typeof param === 'object' && 'sourceId' in param
            ? { ...param, sourceId: names.get(param.sourceId) }
            : param,
        ]),
      ),
    }))
    .sort((a, b) => a.identity.localeCompare(b.identity));
}

test('canonical library regrouping preserves ordered executable identity for independent inputs', () => {
  const backend = path.resolve(process.env.MODIFF_BACKEND_DIR || '../MoDiff');
  const manifest = JSON.parse(readFileSync(path.join(backend, 'data/workflow-library-manifest.json'), 'utf8'));
  const witnesses = [
    'AceStepAudioPipeline:audio_continuation',
    'FluxCannyPipeline:control_image',
    'FluxFillPipeline:inpaint',
    'FluxReduxPipeline:multi_image_reference_edit',
  ];
  for (const id of witnesses) {
    const row = manifest.workflows.find((item) => item.id === id);
    assert.ok(row, id);
    const graph = JSON.parse(readFileSync(path.join(backend, 'data/graphs', row.graphPath), 'utf8'));
    const original = structuredClone(graph);
    const grouped = groups.groupNewOperationGraph(graph);
    const identity = (sourceGraph) =>
      canonicalGraphIdentity(
        flowStore
          .getState()
          .exportGraph('library-presentation-regression', undefined, { sourceGraph, randomizeSeeds: false }),
      );
    assert.deepEqual(identity(grouped), identity(graph), `${id}: inputs, references and execution order must survive`);
    assert.deepEqual(graph, original, `${id}: the shipped source must not be mutated`);
  }
});

test('whole-pipeline examples fold connected runtime settings into the shared Model Setup', () => {
  const backend = path.resolve(process.env.MODIFF_BACKEND_DIR || '../MoDiff');
  for (const relative of [
    'studio/sana-sprint-pipeline/text-to-image.json',
    'studio/stable-diffusion-pipeline/text-to-image.json',
  ]) {
    const graph = JSON.parse(readFileSync(path.join(backend, 'data/graphs', relative), 'utf8'));
    const original = structuredClone(graph);
    const grouped = groups.groupNewOperationGraph(graph);
    const setup = grouped.nodes.find((node) => groups.visualOperationGroup(node) === 'setup');
    assert.ok(setup, relative);
    assert.deepEqual(setup.data.blockInstanceV2.effectiveGraph.nodes.map((node) => node.data.action).sort(), [
      'DiffusersExecutionRecipe',
      'LoadPipeline',
      'PipelineQuantizationConfigV2',
    ]);
    const identity = (sourceGraph) =>
      canonicalGraphIdentity(
        flowStore
          .getState()
          .exportGraph('whole-pipeline-presentation', undefined, { sourceGraph, randomizeSeeds: false }),
      );
    assert.deepEqual(identity(grouped), identity(graph));
    assert.equal(
      setup.data.blockInstanceV2.effectiveInterface.boundary.outputs.some((port) =>
        ['execution_recipe', 'quantization_config'].includes(port.binding.fieldOrPortId),
      ),
      false,
      'Connections used only inside Model Setup are not duplicate public sockets.',
    );
    const recipe = setup.data.blockInstanceV2.effectiveGraph.nodes.find(
      (node) => node.data.action === 'DiffusersExecutionRecipe',
    );
    assert.ok(
      setup.data.blockInstanceV2.effectiveInterface.controls.some(
        (control) => control.binding.nodeId === recipe.nodeId && control.binding.fieldId === 'offload_mode',
      ),
    );
    const shared = structuredClone(graph);
    shared.edges.push({
      ...shared.edges.find((edge) => edge.source === 'node-04'),
      id: 'shared-recipe',
      target: 'node-01',
      targetHandle: 'other_recipe',
    });
    const sharedSetup = groups
      .groupNewOperationGraph(shared)
      .nodes.find((node) => groups.visualOperationGroup(node) === 'setup');
    assert.ok(sharedSetup);
    assert.deepEqual(
      sharedSetup.data.blockInstanceV2.effectiveGraph.nodes.map((node) => node.data.action),
      ['LoadPipeline'],
      'A shared supplier and its own supplier remain outside.',
    );
    const invalid = structuredClone(graph);
    invalid.nodes.find((node) => node.data.action === 'LoadPipeline').data.params.pipeline.type = 'unreviewed_pipeline';
    assert.equal(
      groups.groupNewOperationGraph(invalid).nodes.some((node) => groups.visualOperationGroup(node) === 'setup'),
      false,
    );
    assert.deepEqual(graph, original);
  }
});

test('Model Setup subsections name built-in runtime controls and preserve authored group names', () => {
  const backend = path.resolve(process.env.MODIFF_BACKEND_DIR || '../MoDiff');
  const pathToEdit = 'data/graphs/studio/stable-diffusion-xl-pipeline/edit-image.json';
  const source = JSON.parse(readFileSync(path.join(backend, pathToEdit), 'utf8'));
  const grouped = groups.groupNewOperationGraph(source);
  const setup = grouped.nodes.find((node) => groups.visualOperationGroup(node) === 'setup');
  assert.ok(setup);
  const instance = setup.data.blockInstanceV2;
  const graph = blockRuntime.blockOperationGraphV2(instance);
  const before = structuredClone(instance);
  const title = 'Diffusers.LoadPipeline';
  const controls = instance.effectiveInterface.controls.filter((control) => control.group === title);
  assert.ok(controls.length > 0);
  assert.equal(modelSetupControlGroupLabel(title, controls, graph), 'Runtime settings');
  assert.equal(modelSetupControlGroupLabel('My loader settings', controls, graph), 'My loader settings');
  const renamed = structuredClone(graph);
  renamed.nodes.find((node) => node.data.blockProjectionNodeId === controls[0].binding.nodeId).data.label =
    'My loader settings';
  assert.equal(modelSetupControlGroupLabel('My loader settings', controls, renamed), 'My loader settings');
  const modularSource = JSON.parse(
    readFileSync(path.join(backend, 'data/graphs/studio/flux-dev-pipeline/text-to-image.json'), 'utf8'),
  );
  const modular = groups
    .groupNewOperationGraph(modularSource)
    .nodes.find((node) => groups.visualOperationGroup(node) === 'setup').data.blockInstanceV2;
  const modularControls = modular.effectiveInterface.controls.filter((control) => control.group === 'Load Models');
  assert.ok(modularControls.some((control) => control.binding.fieldId === 'device'));
  const modularFields = modelSetupControlParams(
    modular,
    blockRuntime.blockOperationGraphV2(modular),
    blockRuntime.blockViewModelV2(modular).controlParams,
  );
  const runtimeFields = Object.keys(modularFields)
    .map((id) => modularControls.find((control) => control.controlId === id)?.binding.fieldId)
    .filter(Boolean);
  assert.equal(runtimeFields[runtimeFields.indexOf('device') + 1], 'attention_backend');
  const attention =
    modularFields[modularControls.find((control) => control.binding.fieldId === 'attention_backend').controlId];
  assert.equal(attention.label, 'Attention');
  assert.equal(attention.fieldOptions.attentionControl, true);
  assert.notEqual(attention.fieldOptions.controlTier, 'advanced');
  assert.equal(
    modelSetupControlGroupLabel('Load Models', modularControls, blockRuntime.blockOperationGraphV2(modular)),
    'Runtime settings',
  );
  const other = instance.effectiveInterface.controls.find((control) => control.group !== title);
  assert.ok(other);
  assert.equal(modelSetupControlGroupLabel(title, [...controls, other], graph), title);
  assert.deepEqual(instance, before);
  const api = (sourceGraph) =>
    canonicalGraphIdentity(
      flowStore.getState().exportGraph('model-setup-subsections', undefined, { sourceGraph, randomizeSeeds: false }),
    );
  assert.deepEqual(api(grouped), api(source));
});

test('older audio, image and video examples give the runtime subsection its own heading', () => {
  const backend = path.resolve(process.env.MODIFF_BACKEND_DIR || '../MoDiff');
  for (const name of [
    'ace-step-audio-pipeline/audio-repaint',
    'lumina2-pipeline/text-to-image',
    'wan-vace-pipeline/control-to-video',
  ]) {
    const source = JSON.parse(readFileSync(path.join(backend, 'data/graphs/studio', name + '.json'), 'utf8'));
    const graph = groups.groupNewOperationGraph(source);
    const setup = graph.nodes.find((node) => groups.visualOperationGroup(node) === 'setup');
    const instance = setup.data.blockInstanceV2;
    const loader = instance.effectiveGraph.nodes.find((node) => node.data.action === 'LoadPipeline');
    assert.ok(loader, name);
    const controls = instance.effectiveInterface.controls.filter((control) => control.binding.nodeId === loader.nodeId);
    assert.ok(controls.length, name);
    assert.equal(
      modelSetupControlGroupLabel(controls[0].group, controls, blockRuntime.blockOperationGraphV2(instance)),
      'Runtime settings',
      name,
    );
  }
});

test('direct image, audio, video and 3D setup shows effective recipe placement and restores saved loader fallbacks', () => {
  const backend = path.resolve(process.env.MODIFF_BACKEND_DIR || '../MoDiff');
  for (const pathToGraph of [
    'ace-step-audio-pipeline/text-to-audio',
    'ddim-pipeline/unconditional-image',
    'long-cat-audio-di-t-pipeline/text-to-audio',
    'wan-vace-pipeline/control-to-video',
    'shap-e-pipeline/text-to-3d',
  ]) {
    const saved = JSON.parse(readFileSync(path.join(backend, 'data/graphs/studio', `${pathToGraph}.json`), 'utf8'));
    const grouped = groups.groupNewOperationGraph(saved);
    const setup = grouped.nodes.find((node) => groups.visualOperationGroup(node) === 'setup');
    assert.ok(setup, pathToGraph);
    const original = structuredClone(setup);
    const instance = setup.data.blockInstanceV2;
    const graph = blockRuntime.blockOperationGraphV2(instance);
    const recipe = graph.nodes.find((node) => node.data.action === 'DiffusersExecutionRecipe');
    const loader = graph.nodes.find((node) => node.data.action === 'LoadPipeline');
    const params = blockRuntime.blockViewModelV2(instance).controlParams;
    const control = (node, key) =>
      instance.effectiveInterface.controls.find(
        (entry) => entry.binding.nodeId === node.data.blockProjectionNodeId && entry.binding.fieldId === key,
      ).controlId;
    const visible = (g, edges = []) => modelSetupControlParams(instance, g, params, edges);
    const recipeWire = graph.edges.find(
      (edge) => edge.source === recipe.id && edge.target === loader.id && edge.targetHandle === 'execution_recipe',
    );
    assert.ok(recipeWire, pathToGraph);
    const unplugged = { ...graph, edges: graph.edges.filter((edge) => edge !== recipeWire) };
    const unknown = {
      ...graph,
      nodes: graph.nodes.map((node) =>
        node !== recipe
          ? node
          : {
              ...node,
              data: { ...node.data, module: 'custom.local', action: 'UserRecipe' },
            },
      ),
    };
    const inspector = graphNodeControlParams(setup);
    const placementIds = ['device', 'attention_backend', 'offload_mode'].map((key) => control(recipe, key));
    for (const surface of [visible(graph), inspector]) {
      assert.deepEqual(
        Object.keys(surface).slice(0, 3),
        placementIds,
        `${pathToGraph}: effective placement comes first`,
      );
    }
    const outsideRecipe = {
      id: 'other-recipe',
      source: 'upstream',
      sourceHandle: 'execution_recipe',
      target: setup.id,
      targetHandle:
        'block-crossing:input:' + encodeURIComponent(loader.data.blockProjectionNodeId) + ':execution_recipe',
    };
    assert.equal(visible(graph, [outsideRecipe])[placementIds[1]].fieldOptions.attentionSourceId, 'upstream');
    assert.equal(visible(graph)[placementIds[1]].fieldOptions.attentionSourceId, undefined);
    assert.deepEqual([...modelSetupControlPresentation(instance, graph, params).placementIds], placementIds);
    assert.equal(modelSetupControlPresentation(instance, unplugged, params).placementIds.size, 0);
    assert.equal(modelSetupControlPresentation(instance, unknown, params).placementIds.size, 0);
    const custom = structuredClone(instance);
    custom.effectiveInterface.controls.find((entry) => entry.controlId === placementIds[0]).group = 'My settings';
    assert.deepEqual([...modelSetupControlPresentation(custom, graph, params).placementIds], [placementIds[2]]);
    for (const [raw, effective] of [
      ['auto_offload', 'offload_mode'],
      ['offload_mode', 'offload_mode'],
      ['device', 'device'],
    ]) {
      const rawId = control(loader, raw);
      const effectiveId = control(recipe, effective);
      assert.equal(visible(graph)[rawId], undefined, `${pathToGraph}: ${raw}`);
      assert.equal(inspector[rawId], undefined);
      assert.deepEqual(visible(graph)[effectiveId], params[effectiveId]);
      assert.equal(inspector[effectiveId].label, params[effectiveId].label);
      assert.deepEqual(visible(unplugged)[rawId], params[rawId], 'disconnect restores the stored value');
      assert.deepEqual(visible(unknown)[rawId], params[rawId], 'an unknown supplier cannot hide the loader field');
      const customWire = {
        id: 'custom-placement',
        source: 'custom',
        sourceHandle: 'value',
        target: recipe.id,
        targetHandle: effective,
      };
      assert.deepEqual(
        visible({ ...graph, edges: [...graph.edges, customWire] })[rawId],
        params[rawId],
        'a connected custom placement value keeps the original control available',
      );
      assert.deepEqual(visible({ ...unplugged, edges: [...unplugged.edges, recipeWire] }), visible(graph));
    }
    assert.deepEqual(setup, original, 'presenting any of these states preserves the durable graph');
    const reopened = JSON.parse(JSON.stringify(grouped));
    const savedSetup = reopened.nodes.find((node) => node.id === setup.id);
    assert.deepEqual(graphNodeControlParams(savedSetup), inspector);
    const exported = (sourceGraph) =>
      canonicalGraphIdentity(
        flowStore.getState().exportGraph('placement-presentation', undefined, { sourceGraph, randomizeSeeds: false }),
      );
    assert.deepEqual(exported(reopened), exported(saved));
  }
});

test('Mochi required tiling reflects the connected loader and preserves the original recipe through sharing and reopen', async () => {
  const saved = JSON.parse(
    readFileSync(path.resolve('../MoDiff/data/graphs/studio/mochi-pipeline/text-to-video.json'), 'utf8'),
  );
  const grouped = groups.groupNewOperationGraph(saved);
  const setup = grouped.nodes.find((node) => groups.visualOperationGroup(node) === 'setup');
  const instance = setup.data.blockInstanceV2;
  const graph = blockRuntime.blockOperationGraphV2(instance);
  const recipe = graph.nodes.find((node) => node.data.action === 'DiffusersExecutionRecipe');
  const loader = graph.nodes.find((node) => node.data.action === 'LoadPipeline');
  const wire = graph.edges.find((edge) => edge.source === recipe.id && edge.target === loader.id);
  const control = instance.effectiveInterface.controls.find((c) => c.binding.fieldId === 'vae_tiling');
  const params = blockRuntime.blockViewModelV2(instance).controlParams;
  const capability = {
    requiresVaeTiling: true,
    defaultRepo: loader.data.params.model_id.value.value,
    revisionCandidates: [loader.data.params.revision.value],
    executionProfiles: [
      {
        pipeline_class: loader.data.params.pipeline_class.value,
        loader_module: loader.data.module,
        loader_action: loader.data.action,
        default_repo: loader.data.params.model_id.value.value,
      },
    ],
  };
  const catalog = { workflowModelDescriptors: [], studioModelCapabilities: [capability] };
  const shown = (g, authority = catalog) =>
    modelSetupControlParams(instance, g, params, [], authority)[control.controlId];
  const unmodified = structuredClone(grouped);
  assert.equal(params[control.controlId].value, false, 'ship the recorded request exactly');
  assert.equal(shown(graph).value, true);
  assert.equal(shown(graph).disabled, true);
  assert.match(shown(graph).label, /required/u);
  const renamed = structuredClone(instance);
  const renamedControl = renamed.effectiveInterface.controls.find((field) => field.controlId === control.controlId);
  renamedControl.label = 'Tile the decoder';
  renamedControl.group = 'My custom settings';
  const renamedParams = {
    ...params,
    [control.controlId]: { ...params[control.controlId], label: renamedControl.label },
  };
  const effective = modelSetupControlParams(renamed, graph, renamedParams, [], catalog)[control.controlId];
  assert.equal(effective.label, 'Tile the decoder (required by model)');
  assert.equal(effective.value, true);
  assert.deepEqual(shown(graph, { ...catalog, studioModelCapabilities: [] }), params[control.controlId]);
  assert.deepEqual(shown({ ...graph, edges: graph.edges.filter((e) => e !== wire) }), params[control.controlId]);
  const other = structuredClone(loader);
  other.id += '-other';
  other.data.params.pipeline_class.value = 'AllegroPipeline';
  const shared = shown({
    ...graph,
    nodes: [...graph.nodes, other],
    edges: [...graph.edges, { ...wire, id: 'secondary-consumer', target: other.id }],
  });
  assert.equal(shared.value, false);
  assert.ok(!shared.disabled, 'the shared recipe continues to control the other model');
  assert.match(shared.label, /optional/u);
  const switched = structuredClone(graph);
  const replacement = switched.nodes.find((node) => node.id === loader.id);
  replacement.data.params.revision.value = '0'.repeat(40);
  assert.deepEqual(
    shown(switched),
    params[control.controlId],
    'an unreviewed revision cannot claim the model behavior',
  );
  assert.deepEqual(grouped, unmodified);
  const reopened = JSON.parse(JSON.stringify(setup));
  assert.equal(graphNodeControlParams(reopened, [], catalog)[control.controlId].value, true);
  // A previously pinned recipe leaf is still readable while Model Setup is collapsed.
  const { graphParamInputCandidates } = await server.ssrLoadModule('/src/studio/graphNodeControls.ts');
  const { useNodesStore } = await server.ssrLoadModule('/src/stores/useNodeStore.ts');
  const previous = useNodesStore.getState().studioModelCapabilities;
  const pinId = `graph:${recipe.id}:vae_tiling`;
  try {
    useNodesStore.setState({ studioModelCapabilities: [capability] });
    const pin = graphParamInputCandidates(grouped.nodes, [pinId], grouped.edges).find(
      (candidate) => candidate.id === pinId,
    );
    assert.equal(pin.param.value, true);
    assert.equal(pin.param.disabled, true);
  } finally {
    useNodesStore.setState({ studioModelCapabilities: previous });
  }
  const exported = (sourceGraph) =>
    canonicalGraphIdentity(
      flowStore.getState().exportGraph('mochi-tiling', undefined, { sourceGraph, randomizeSeeds: false }),
    );
  assert.deepEqual(exported(JSON.parse(JSON.stringify(grouped))), exported(saved));
});

test('execution recipe switches govern only their own literal settings in raw nodes, Model Setup and inspector', () => {
  const backend = path.resolve(process.env.MODIFF_BACKEND_DIR || '../MoDiff');
  const original = JSON.parse(
    readFileSync(path.join(backend, 'data/graphs/studio/ddim-pipeline/unconditional-image.json'), 'utf8'),
  );
  const sections = {
    layerwise_casting: ['layerwise_casting_components', 'layerwise_storage_dtype', 'layerwise_compute_dtype'],
    channels_last: ['channels_last_components'],
  };
  for (const selected of [null, 'channels_last', 'layerwise_casting']) {
    const saved = structuredClone(original);
    const raw = saved.nodes.find((node) => node.data.action === 'DiffusersExecutionRecipe');
    for (const name of Object.keys(sections)) {
      const field = raw.data.params[name];
      delete raw.data.params[name];
      raw.data.params[name] = { ...field, value: name === selected };
    }
    const before = structuredClone(raw);
    const grouped = groups.groupNewOperationGraph(saved);
    const setup = grouped.nodes.find((node) => groups.visualOperationGroup(node) === 'setup');
    const instance = setup.data.blockInstanceV2;
    const graph = blockRuntime.blockOperationGraphV2(instance);
    const recipe = graph.nodes.find((node) => node.data.action === raw.data.action);
    const id = (name) =>
      instance.effectiveInterface.controls.find(
        (control) => control.binding.nodeId === recipe.data.blockProjectionNodeId && control.binding.fieldId === name,
      ).controlId;
    const params = blockRuntime.blockViewModelV2(instance).controlParams;
    const rawView = graphNodeControlParams(raw);
    const stageView = modelSetupControlParams(instance, graph, params);
    const inspector = graphNodeControlParams(setup);
    for (const [gate, fields] of Object.entries(sections)) {
      assert.equal(rawView[gate].value, selected === gate);
      assert.equal(stageView[id(gate)].value, selected === gate);
      const knownGate = {
        id: 'external-switch',
        source: 'switch',
        sourceHandle: 'value',
        target: recipe.id,
        targetHandle: gate,
      };
      const unknown = modelSetupControlParams(instance, { ...graph, edges: [...graph.edges, knownGate] }, params);
      const rawUnknown = graphNodeControlParams(raw, [{ ...knownGate, target: raw.id }]);
      for (const key of fields) {
        for (const [view, switchId, keyId] of [
          [rawView, gate, key],
          [stageView, id(gate), id(key)],
          [inspector, id(gate), id(key)],
        ]) {
          assert.equal(Object.hasOwn(view, keyId), selected === gate, `${gate}: ${key}`);
          if (selected === gate) assert.ok(Object.keys(view).indexOf(switchId) < Object.keys(view).indexOf(keyId));
        }
        assert.ok(unknown[id(key)] && rawUnknown[key], 'a connected external switch keeps its options accessible');
        const connectedOption = { ...knownGate, targetHandle: key };
        assert.ok(graphNodeControlParams(raw, [{ ...connectedOption, target: raw.id }])[key]);
        assert.ok(
          modelSetupControlParams(instance, { ...graph, edges: [...graph.edges, connectedOption] }, params)[id(key)],
        );
      }
    }
    assert.deepEqual(raw, before, 'opening or editing disclosure must not change authored values');
    assert.deepEqual(graphNodeControlParams(JSON.parse(JSON.stringify(setup))), inspector);
    const custom = { ...raw, data: { ...raw.data, module: 'custom.user' } };
    assert.ok(
      graphNodeControlParams(custom).layerwise_storage_dtype,
      'a similarly shaped custom node keeps its own policy',
    );
  }
});

test('Model Setup shows connected VAE recipe controls and retains each loader fallback', () => {
  const backend = path.resolve(process.env.MODIFF_BACKEND_DIR || '../MoDiff');
  const examples = [
    ['studio/ddim-pipeline/unconditional-image.json', ['slicing', 'tiling']],
    ['studio/long-cat-audio-di-t-pipeline/text-to-audio.json', ['tiling']],
  ];
  for (const [relative, modes] of examples) {
    const source = JSON.parse(readFileSync(path.join(backend, 'data/graphs', relative), 'utf8'));
    const grouped = groups.groupNewOperationGraph(source);
    const setup = grouped.nodes.find((node) => groups.visualOperationGroup(node) === 'setup');
    assert.ok(setup, relative);
    const instance = setup.data.blockInstanceV2;
    const before = structuredClone(instance);
    const graph = blockRuntime.blockOperationGraphV2(instance);
    const view = blockRuntime.blockViewModelV2(instance);
    const visible = modelSetupControlParams(instance, graph, view.controlParams);
    const inspector = graphNodeControlParams(setup);
    const disconnected = {
      ...graph,
      edges: graph.edges.filter((edge) => edge.targetHandle !== 'execution_recipe'),
    };
    const fallback = modelSetupControlParams(instance, disconnected, view.controlParams);
    const competing = {
      ...graph,
      edges: [...graph.edges, ...graph.edges.filter((edge) => edge.targetHandle === 'execution_recipe')],
    };
    const unresolved = modelSetupControlParams(instance, competing, view.controlParams);
    for (const mode of modes) {
      const direct = instance.effectiveInterface.controls.find(
        (control) => control.binding.fieldId === `enable_vae_${mode}`,
      );
      const recipe = instance.effectiveInterface.controls.find((control) => control.binding.fieldId === `vae_${mode}`);
      assert.equal(view.controlParams[direct.controlId].value ?? view.controlParams[direct.controlId].default, true);
      assert.equal(visible[recipe.controlId].value ?? visible[recipe.controlId].default, false);
      assert.equal(Object.hasOwn(visible, direct.controlId), false, relative);
      assert.equal(Object.hasOwn(inspector, direct.controlId), false, relative);
      assert.equal(inspector[recipe.controlId].label, visible[recipe.controlId].label, relative);
      assert.equal(fallback[direct.controlId], view.controlParams[direct.controlId], relative);
      assert.equal(unresolved[direct.controlId], view.controlParams[direct.controlId], relative);
      const customInterface = {
        ...instance,
        effectiveInterface: {
          ...instance.effectiveInterface,
          controls: instance.effectiveInterface.controls.map((control) =>
            control.controlId === direct.controlId ? { ...control, label: 'My fallback' } : control,
          ),
        },
      };
      assert.ok(
        modelSetupControlParams(customInterface, graph, view.controlParams)[direct.controlId],
        `${relative}: retain explicitly named controls`,
      );
    }
    assert.deepEqual(instance, before, `${relative}: render must preserve saved values, graph and interface`);
    const api = (sourceGraph) =>
      canonicalGraphIdentity(
        flowStore.getState().exportGraph('model-setup-precedence', undefined, { sourceGraph, randomizeSeeds: false }),
      );
    assert.deepEqual(api(grouped), api(source), relative);
  }
});

test('Model Setup hides the stock conditioning controls only when the loader declares it inactive', () => {
  const backend = path.resolve(process.env.MODIFF_BACKEND_DIR || '../MoDiff');
  const graphName = 'stable-diffusion-xl-pipeline/text-to-image';
  const load = (name) => JSON.parse(readFileSync(path.join(backend, `data/graphs/studio/${name}.json`), 'utf8'));
  const projection = (source) => {
    const grouped = groups.groupNewOperationGraph(source);
    const setup = grouped.nodes.find((node) => groups.visualOperationGroup(node) === 'setup');
    assert.ok(setup);
    const instance = setup.data.blockInstanceV2;
    const graph = blockRuntime.blockOperationGraphV2(instance);
    const loader = graph.nodes.find(
      ({ data }) => data.module === 'modules.DiffusersImage' && data.action === 'LoadPipeline',
    );
    assert.ok(loader);
    const field = (fieldId) => {
      const found = instance.effectiveInterface.controls.find(
        (control) =>
          control.binding.nodeId === loader.data.blockProjectionNodeId && control.binding.fieldId === fieldId,
      );
      assert.ok(found, fieldId);
      return found;
    };
    const { controlParams } = blockRuntime.blockViewModelV2(instance);
    const conditioning = field('conditioning_model_id');
    return {
      grouped,
      setup,
      instance,
      graph,
      loader,
      controlParams,
      conditioning,
      conditioningRevision: field('conditioning_revision'),
      modelId: field('model_id').controlId,
    };
  };
  const active = (context, graph = context.graph, edges = [], root = context.setup) => {
    const projected = modelSetupControlParams(context.instance, graph, context.controlParams, edges);
    assert.ok(projected[context.modelId], 'Base model picker remains available');
    const inspector = graphNodeControlParams(root, edges);
    const stageVisible = Object.hasOwn(projected, context.conditioning.controlId);
    const inspectorVisible = Object.hasOwn(inspector, context.conditioning.controlId);
    assert.equal(Object.hasOwn(projected, context.conditioningRevision.controlId), stageVisible);
    assert.equal(Object.hasOwn(inspector, context.conditioningRevision.controlId), inspectorVisible);
    return { stage: stageVisible, inspector: inspectorVisible };
  };
  const source = load(graphName);
  const inactive = projection(source);
  const before = structuredClone(inactive.grouped);
  assert.equal(inactive.loader.data.params.conditioning_kind.value, 'none');
  assert.equal(inactive.controlParams[inactive.conditioning.controlId].display, 'modelselect');
  assert.equal(inactive.controlParams[inactive.conditioning.controlId].hidden, false);
  assert.deepEqual(active(inactive), { stage: false, inspector: false });
  const api = (sourceGraph) =>
    canonicalGraphIdentity(
      flowStore
        .getState()
        .exportGraph('model-setup-conditioning-visibility', undefined, { sourceGraph, randomizeSeeds: false }),
    );
  assert.deepEqual(inactive.grouped, before, 'Projection must preserve the entire saved graph and interface.');
  assert.deepEqual(api(inactive.grouped), api(source));

  for (const [name, kind] of [
    ['stable-diffusion-xl-control-net-pipeline/control-image', 'controlnet'],
    ['stable-diffusion-xl-adapter-pipeline/control-image', 't2i_adapter'],
  ]) {
    const enabled = projection(load(name));
    assert.equal(enabled.loader.data.params.conditioning_kind.value, kind);
    assert.deepEqual(active(enabled), { stage: true, inspector: true }, name);
  }

  const supplier = {
    id: 'typed-value-source',
    type: 'basic',
    position: { x: 0, y: 0 },
    data: {
      module: 'modules.Primitive',
      action: 'TextValue',
      label: 'Text Value',
      params: {
        text: { type: 'string', display: 'text', value: 'a value supplied at execution' },
        output: { type: 'string', display: 'output' },
      },
    },
  };
  for (const fieldOrPortId of ['conditioning_kind', 'conditioning_model_id', 'conditioning_revision']) {
    const edge = {
      id: `dynamically-supplied-${fieldOrPortId}`,
      source: supplier.id,
      sourceHandle: 'output',
      target: inactive.setup.id,
      targetHandle: `block-crossing:input:${encodeURIComponent(inactive.loader.data.blockProjectionNodeId)}:${fieldOrPortId}`,
    };
    const wired = {
      ...inactive.grouped,
      nodes: [...inactive.grouped.nodes, supplier],
      edges: [...inactive.grouped.edges, edge],
    };
    const exportWithSupplier = api(wired);
    const consumer = exportWithSupplier.canonicalGraph.nodes.find(({ action }) => action === 'LoadPipeline');
    assert.equal(consumer.params[fieldOrPortId].sourceKey, 'output');
    assert.deepEqual(active(inactive, inactive.graph, wired.edges), { stage: true, inspector: true }, fieldOrPortId);
    assert.deepEqual(api(wired), exportWithSupplier);
    assert.deepEqual(
      active(inactive),
      { stage: false, inspector: false },
      `Revert after disconnecting ${fieldOrPortId}`,
    );
    assert.deepEqual(inactive.grouped, before);
  }

  const unresolved = load(graphName);
  const unresolvedSelector = unresolved.nodes.find(({ data }) => data.action === 'LoadPipeline').data.params
    .conditioning_kind;
  delete unresolvedSelector.value;
  delete unresolvedSelector.default;
  assert.deepEqual(active(projection(unresolved)), { stage: true, inspector: true }, 'No literal selector authority');

  const interfaceControl = { ...inactive.conditioning, group: 'My loader settings' };
  const customInstance = blockRuntime.replaceBlockEffectiveInterfaceV2(inactive.instance, {
    ...inactive.instance.effectiveInterface,
    controls: inactive.instance.effectiveInterface.controls.map((control) =>
      control.controlId === interfaceControl.controlId ? interfaceControl : control,
    ),
  });
  const custom = { ...inactive.setup, data: { ...inactive.setup.data, blockInstanceV2: customInstance } };
  const customParams = blockRuntime.blockViewModelV2(customInstance).controlParams;
  const customGraph = blockRuntime.blockOperationGraphV2(customInstance);
  const customView = modelSetupControlParams(customInstance, customGraph, customParams);
  assert.equal(customView[interfaceControl.controlId].label, interfaceControl.label);
  assert.equal(graphNodeControlParams(custom)[interfaceControl.controlId].label, interfaceControl.label);
  assert.equal(
    modelSetupControlGroupLabel(interfaceControl.group, [interfaceControl], customGraph),
    interfaceControl.group,
  );
});

test('Model Setup scopes VAE precedence to each owner and distinguishes base model revision', () => {
  const backend = path.resolve(process.env.MODIFF_BACKEND_DIR || '../MoDiff');
  const stageControls = (relative) => {
    const source = JSON.parse(readFileSync(path.join(backend, 'data/graphs', relative), 'utf8'));
    return groups
      .groupNewOperationGraph(source)
      .nodes.filter((node) => groups.visualOperationGroup(node) === 'setup')
      .map((node) => {
        const instance = node.data.blockInstanceV2;
        const before = structuredClone(instance);
        const graph = blockRuntime.blockOperationGraphV2(instance);
        const { controlParams } = blockRuntime.blockViewModelV2(instance);
        const visible = modelSetupControlParams(instance, graph, controlParams);
        assert.deepEqual(instance, before, relative);
        return { instance, graph, controlParams, visible };
      });
  };
  const movie = stageControls('studio/wan-ti2-v-pipeline/text-to-video.json');
  assert.equal(movie.length, 2);
  const audio = movie.find(({ graph }) => graph.nodes.some((node) => node.data.module === 'modules.DiffusersAudio'));
  const video = movie.find(({ graph }) => graph.nodes.some((node) => node.data.module === 'modules.DiffusersVideo'));
  const audioFallback = audio.instance.effectiveInterface.controls.find(
    (control) => control.binding.fieldId === 'enable_vae_tiling',
  );
  assert.equal(Object.hasOwn(audio.visible, audioFallback.controlId), false);
  const videoLoader = video.instance.effectiveGraph.nodes.find((node) => node.data.action === 'LoadPipeline');
  const placementFallbackIds = video.instance.effectiveInterface.controls
    .filter(
      (control) =>
        control.binding.nodeId === videoLoader.nodeId &&
        ['auto_offload', 'offload_mode', 'device'].includes(control.binding.fieldId),
    )
    .map((control) => control.controlId);
  assert.equal(placementFallbackIds.length, 3);
  const disabledRecipeFields = [
    'layerwise_casting_components',
    'layerwise_storage_dtype',
    'layerwise_compute_dtype',
    'channels_last_components',
    'compile_components',
    'compile_backend',
    'compile_mode',
    'compile_fullgraph',
    'compile_dynamic',
    'cache_threshold',
    'cache_options',
    'device_map_overrides',
  ];
  const recipe = video.instance.effectiveGraph.nodes.find((node) => node.data.action === 'DiffusersExecutionRecipe');
  const inactiveRecipeIds = video.instance.effectiveInterface.controls
    .filter(
      (control) => control.binding.nodeId === recipe.nodeId && disabledRecipeFields.includes(control.binding.fieldId),
    )
    .map((control) => control.controlId);
  assert.equal(inactiveRecipeIds.length, disabledRecipeFields.length);
  const otherVideoControls = Object.fromEntries(
    Object.entries(video.controlParams).filter(
      ([id]) => !placementFallbackIds.includes(id) && !inactiveRecipeIds.includes(id),
    ),
  );
  // Attention's caption and controls are presentation metadata. All other exposed fields stay exact.
  const attentionId = video.instance.effectiveInterface.controls.find(
    ({ binding }) => binding.nodeId === recipe.nodeId && binding.fieldId === 'attention_backend',
  ).controlId;
  const attention = video.visible[attentionId];
  assert.equal(attention.label, 'Attention');
  assert.equal(attention.fieldOptions.attentionControl, true);
  assert.deepEqual(video.visible, {
    ...otherVideoControls,
    [attentionId]: { ...otherVideoControls[attentionId], label: 'Attention', fieldOptions: attention.fieldOptions },
  });

  const [adapterExample] = stageControls('studio/flux-dev-pipeline/text-to-image--flux-lora-ghibli-story.json');
  const revisionControls = adapterExample.instance.effectiveInterface.controls.filter(
    (control) => control.binding.fieldId === 'revision',
  );
  assert.equal(revisionControls.length, 2);
  assert.deepEqual(revisionControls.map(({ controlId }) => adapterExample.visible[controlId].label).sort(), [
    'Base model revision',
    'Revision',
  ]);
  assert.notEqual(...revisionControls.map(({ controlId }) => adapterExample.visible[controlId].value));
});

test('whole-pipeline video inputs combine their actual Load and Normalize operations', () => {
  const backend = path.resolve(process.env.MODIFF_BACKEND_DIR || '../MoDiff');
  for (const relative of [
    'studio/cog-video-x-video-to-video-pipeline/video-to-video.json',
    'studio/animate-diff-video-to-video-pipeline/video-to-video.json',
  ]) {
    const graph = JSON.parse(readFileSync(path.join(backend, 'data/graphs', relative), 'utf8'));
    const grouped = groups.groupNewOperationGraph(graph);
    const input = grouped.nodes.find((node) => groups.visualOperationGroup(node) === 'videoInput');
    assert.ok(input, relative);
    assert.deepEqual(input.data.blockInstanceV2.effectiveGraph.nodes.map((node) => node.data.action).sort(), [
      'Load',
      'Normalize',
    ]);
    const identity = (sourceGraph) =>
      canonicalGraphIdentity(
        flowStore.getState().exportGraph('video-input-presentation', undefined, { sourceGraph, randomizeSeeds: false }),
      );
    assert.deepEqual(identity(grouped), identity(graph));
    const shared = structuredClone(graph);
    const loader = shared.nodes.find((node) => node.data.module === 'modules.Video' && node.data.action === 'Load');
    const wire = shared.edges.find((edge) => edge.source === loader.id);
    shared.edges.push({ ...wire, id: 'shared-video', target: 'external-consumer' });
    assert.equal(
      groups.groupNewOperationGraph(shared).nodes.some((node) => groups.visualOperationGroup(node) === 'videoInput'),
      false,
      'A separately consumed original clip stays visible.',
    );
  }
});

test('whole-pipeline Generate retains its authored executable fields during live canvas replacement', async () => {
  const backend = path.resolve(process.env.MODIFF_BACKEND_DIR || '../MoDiff');
  const graph = JSON.parse(
    readFileSync(path.join(backend, 'data/graphs/studio/aura-flow-pipeline/text-to-image.json'), 'utf8'),
  );
  const { useNodesStore } = await server.ssrLoadModule('/src/stores/useNodeStore.ts');
  const previous = useNodesStore.getState().nodesRegistry;
  const identity = (sourceGraph) =>
    canonicalGraphIdentity(
      flowStore.getState().exportGraph('live-legacy-fields', undefined, { sourceGraph, randomizeSeeds: false }),
    );
  const expected = identity(graph);
  try {
    assert.equal(fixture.registry['modules.DiffusersImage.Generate'].params.use_guidance_scale_2.hidden, true);
    useNodesStore.setState({ nodesRegistry: fixture.registry });
    flowStore.getState().replaceGraph(groups.groupNewOperationGraph(graph), { clearRemovedCache: false });
    const live = { nodes: flowStore.getState().nodes, edges: flowStore.getState().edges };
    assert.deepEqual(identity(live), expected, 'Opening a reviewed example must not add inactive guidance overrides.');
    const generate = live.nodes.find(
      (node) => node.data.module === 'modules.DiffusersImage' && node.data.action === 'Generate',
    );
    assert.ok(generate, 'Whole native generation has the same editable Generate stage.');
    assert.equal(generate.data.blockInstanceV2, undefined);
  } finally {
    useNodesStore.setState({ nodesRegistry: previous });
  }
});

test('legacy modular setup and native caption stages retain their authored fields during canvas hydration', async () => {
  const backend = path.resolve(process.env.MODIFF_BACKEND_DIR || '../MoDiff');
  const { useNodesStore } = await server.ssrLoadModule('/src/stores/useNodeStore.ts');
  const previous = useNodesStore.getState().nodesRegistry;
  const identity = (sourceGraph) =>
    canonicalGraphIdentity(
      flowStore.getState().exportGraph('live-legacy-controls', undefined, { sourceGraph, randomizeSeeds: false }),
    );
  try {
    useNodesStore.setState({ nodesRegistry: fixture.registry });
    for (const file of [
      'hugging-face-image-text-to-text-model/image-to-text.json',
      'mini-max-music3-modular-pipeline/text-to-audio.json',
      'wan-image2-video-modular-pipeline/image-to-video.json',
    ]) {
      const graph = JSON.parse(readFileSync(path.join(backend, 'data/graphs/studio', file), 'utf8'));
      const expected = identity(graph);
      flowStore.getState().replaceGraph(groups.groupNewOperationGraph(graph), { clearRemovedCache: false });
      assert.deepEqual(
        identity({ nodes: flowStore.getState().nodes, edges: flowStore.getState().edges }),
        expected,
        `${file}: opening must not introduce absent schema defaults`,
      );
    }
  } finally {
    useNodesStore.setState({ nodesRegistry: previous });
  }
});

test('every bundled example opens as stages without changing its ordered API or rewriting saved presentation', async () => {
  const backend = path.resolve(process.env.MODIFF_BACKEND_DIR || '../MoDiff');
  const manifest = JSON.parse(readFileSync(path.join(backend, 'data/workflow-library-manifest.json'), 'utf8'));
  const variants = JSON.parse(readFileSync(path.resolve('config/canonical-template-variants.v1.json'), 'utf8'));
  const rows = [
    ...manifest.workflows,
    ...selectReviewedExperimentalWorkflows(manifest.experimentalWorkflows, variants),
  ];
  const { exampleWorkflowSnapshotFromGraph } = await server.ssrLoadModule('/src/studio/exampleWorkflow.ts');
  const { workflowSnapshotFromGraph } = await server.ssrLoadModule('/src/studio/workflowInference.ts');
  const { materializeBlockProjectionV2, setBlockPresentationV2, storyboardStageKindV2 } = await server.ssrLoadModule(
    '/src/studio/blockRuntimeV2.ts',
  );
  const { isFocusedStageNode } = await server.ssrLoadModule('/src/workflow/encodingNodePresentation.ts');
  const identity = (sourceGraph) =>
    canonicalGraphIdentity(
      flowStore.getState().exportGraph('library-stage-restore', undefined, { sourceGraph, randomizeSeeds: false }),
    );
  assert.equal(rows.length, 220, 'Audit the full current library, including declared experimental examples.');
  for (const row of rows) {
    const graph = JSON.parse(readFileSync(path.join(backend, 'data/graphs', row.graphPath), 'utf8'));
    const original = structuredClone(graph);
    const expected = identity(graph);
    let opened = exampleWorkflowSnapshotFromGraph(graph, 'default', defaults);
    for (const node of opened.nodes.filter((node) => node.data.blockInstanceV2))
      assert.deepEqual(
        node.position,
        node.data.blockInstanceV2.presentation.position,
        `${row.id}: one durable position authority`,
      );
    assert.deepEqual(identity(opened), expected, row.id);
    for (const stage of opened.nodes.filter(groups.visualOperationGroup)) {
      assert.ok(isFocusedStageNode(stage.data.blockInstanceV2), `${row.id}: ${stage.data.label} opens as a node`);
      const exposed = groups.unpackVisualOperationGroups(opened, new Set([stage.id])).graph;
      assert.deepEqual(
        identity(exposed),
        expected,
        `${row.id}: exposing ${stage.data.label} preserves all remaining groups' order`,
      );
    }
    const saved = JSON.parse(JSON.stringify(opened));
    for (let reload = 0; reload < 3; reload++) {
      opened = workflowSnapshotFromGraph(JSON.parse(JSON.stringify(opened)), 'default', defaults);
      assert.deepEqual(identity(opened), expected, `${row.id}: reload ${reload + 1}`);
      assert.deepEqual(opened.nodes, saved.nodes, `${row.id}: saved nodes retain their presentation`);
      assert.deepEqual(opened.edges, saved.edges, `${row.id}: saved wires retain their presentation`);
    }
    assert.deepEqual(graph, original, `${row.id}: shipped bytes retain their identity`);
    if (row.id.includes('long_showcase') || row.id.includes('animated_story') || row.id.includes('lyric_music_video')) {
      const shots = opened.nodes.filter((node) => /^Shot \d+/.test(node.data.label ?? ''));
      assert.ok(shots.length > 1, `${row.id}: separate Shot groups`);
      for (const shot of shots) {
        // An older saved instance could have expanded the inner stages.
        const previous = shot.data.blockInstanceV2;
        const instance = setBlockPresentationV2(previous, { expanded: true, collapsedContainerNodeIds: [] });
        const projection = materializeBlockProjectionV2({
          ...shot,
          data: { ...shot.data, blockInstanceV2: instance },
        });
        const stages = projection.nodes.filter((node) =>
          storyboardStageKindV2(instance, node.data.blockProjectionNodeId),
        );
        assert.deepEqual(
          stages.map((node) => node.data.label).sort(),
          [
            'Encode Inputs',
            'Generate',
            ...(previous.effectiveGraph.nodes.some(
              (node) => node.data.module === 'modules.Image' && node.data.action === 'Load',
            )
              ? ['Image Input']
              : []),
          ],
          `${row.id}: one compact card per stage inside ${shot.data.label}`,
        );
        assert.ok(stages.every((node) => node.data.blockProjectionContainerExpanded === false));
        assert.ok(projection.nodes.every((node) => stages.every((stage) => stage.id !== node.parentId)));
        assert.deepEqual(
          identity({
            ...opened,
            nodes: opened.nodes.flatMap((node) => (node.id === shot.id ? projection.nodes : [node])),
            edges: [...opened.edges, ...projection.edges],
          }),
          expected,
          `${row.id}: shot disclosure keeps the executable recipe`,
        );
      }
    }
  }
});

test('canonical library projection preserves real Cosmos/Qwen controls, wires and owner identity without rewriting grouped saves', async () => {
  for (const id of ids) {
    const graph = build(id);
    const expectedApi = semanticApi(graph);
    const expectedOwners = groups
      .unpackVisualOperationGroups(graph)
      .graph.nodes.filter((node) => node.data.operationAuthoring?.operation.decomposition === 'loader')
      .map((node) => node.data.operationAuthoring.operation.binding);
    assert.ok(graph.nodes.some(groups.visualOperationGroup));
    flowStore.setState({ nodes: structuredClone(graph.nodes), edges: structuredClone(graph.edges) });
    const ordinarySave = await hooks.prepareWorkflowGraphForExport();
    const definitionHashes = ordinarySave.nodes
      .filter(groups.visualOperationGroup)
      .map((node) => node.data.blockInstanceV2.definitionSnapshot.contentHash);
    const exported = await hooks.prepareWorkflowGraphForExport({ canonicalLibrary: true });
    assert.equal(exported.nodes.some(groups.visualOperationGroup), false, id);
    assert.deepEqual(semanticApi(exported), expectedApi, id);
    assert.deepEqual(
      exported.nodes
        .filter((node) => node.data.operationAuthoring?.operation.decomposition === 'loader')
        .map((node) => node.data.operationAuthoring.operation.binding),
      expectedOwners,
      id,
    );
    const sanitized = sanitizeCanonicalWorkflowGraph(exported);
    assert.deepEqual(semanticApi(sanitized), expectedApi, 'Only transient UI/preview state may be removed.');
    if (id === ids[2]) {
      const encoder = sanitized.nodes.find((node) => node.data.action === 'ImageEncode');
      assert.equal(
        shared.sharedOperationInput(sanitized.nodes, sanitized.edges, encoder.id, 'seed')?.members.length,
        2,
        'The actual masked workflow exposes its single state-owned seed before ID canonicalization.',
      );
    }
    const canonical = canonicalizeGraphIds(structuredClone(sanitized), shared.remapOperationAuthoring);
    assert.deepEqual(
      semanticApi(canonical),
      expectedApi,
      'Canonical IDs preserve every executable parameter and wire.',
    );
    for (const node of canonical.nodes) {
      for (const binding of node.data.operationAuthoring?.sharedInputs ?? []) {
        assert.ok(
          canonical.nodes.some((owner) => owner.id === binding.loaderId),
          'The editing owner must use its canonical ID.',
        );
      }
    }
    if (id === ids[2]) {
      const encoder = canonical.nodes.find((node) => node.data.action === 'ImageEncode');
      assert.equal(
        shared.sharedOperationInput(canonical.nodes, canonical.edges, encoder.id, 'seed')?.members.length,
        2,
      );
    }
    assert.deepEqual(
      flowStore
        .getState()
        .nodes.filter(groups.visualOperationGroup)
        .map((node) => node.data.blockInstanceV2.definitionSnapshot.contentHash),
      definitionHashes,
    );
    assert.ok((await hooks.prepareWorkflowGraphForExport()).nodes.some(groups.visualOperationGroup));
  }
});

test('canonical projection leaves user Blocks intact and rejects malformed visual definition hashes', async () => {
  const graph = build(ids[0]);
  const root = graph.nodes.find((node) => groups.visualOperationGroup(node) === 'inputs');
  const definition = structuredClone(root.data.blockInstanceV2.definitionSnapshot);
  definition.source.provider = 'operator-authored-example';
  definition.contentHash = blockSchema.blockDefinitionContentHashV2(definition);
  root.data.blockInstanceV2.definitionSnapshot = blockSchema.normalizeBlockDefinitionV2(definition);
  root.data.blockInstanceV2.definitionRef.contentHash = definition.contentHash;
  flowStore.setState({ nodes: structuredClone(graph.nodes), edges: structuredClone(graph.edges) });
  const exported = await hooks.prepareWorkflowGraphForExport({ canonicalLibrary: true });
  const retained = exported.nodes.find((node) => node.id === root.id);
  assert.ok(retained?.data.blockInstanceV2);
  assert.deepEqual(retained.data.blockInstanceV2.definitionSnapshot, definition);
  const malformed = build(ids[0]);
  flowStore.setState({ nodes: malformed.nodes, edges: malformed.edges });
  flowStore.getState().nodes.find(groups.visualOperationGroup).data.blockInstanceV2.definitionSnapshot.contentHash =
    'block-definition-v2-00000000';
  await assert.rejects(hooks.prepareWorkflowGraphForExport({ canonicalLibrary: true }), /contentHash/);
});

test('portable canonical IDs preserve executable Blocks without changing the grouped source or its definition', async () => {
  const graph = build(ids[0]);
  const root = graph.nodes.find((node) => groups.visualOperationGroup(node) === 'inputs');
  const definition = structuredClone(root.data.blockInstanceV2.definitionSnapshot);
  definition.source.provider = 'operator-authored-example';
  definition.contentHash = blockSchema.blockDefinitionContentHashV2(definition);
  root.data.blockInstanceV2.definitionSnapshot = blockSchema.normalizeBlockDefinitionV2(definition);
  root.data.blockInstanceV2.definitionRef.contentHash = definition.contentHash;
  const before = structuredClone(graph);
  const expectedApi = semanticApi(graph);
  const expand = await loadCanonicalWorkflowExpander(server);
  const portable = canonicalExecutableWorkflowGraph(graph, expand);
  const canonical = canonicalizeGraphIds(sanitizeCanonicalWorkflowGraph(portable), shared.remapOperationAuthoring);
  assert.deepEqual(semanticApi(canonical), expectedApi);
  assert.equal(
    canonical.nodes.some((node) => node.data.blockInstanceV2),
    false,
  );
  assert.deepEqual(graph, before, 'Canonical publication does not rewrite the ordinary grouped canvas.');
  const broken = structuredClone(graph);
  broken.nodes.find((node) => node.data.blockInstanceV2).data.blockInstanceV2.instanceId = 'wrong-root';
  assert.throws(() => canonicalExecutableWorkflowGraph(broken, expand), /canvas id/);
});
