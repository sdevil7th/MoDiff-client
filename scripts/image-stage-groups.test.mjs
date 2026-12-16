import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { canonicalGraphIdentity } from './live-proof-provenance.mjs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { createServer } from 'vite';

import { runInNewContext } from 'node:vm';
import { createHash } from 'node:crypto';

test('Auto names a missing model and task recipe without internal graph IDs', async () => {
  const { autoRunIssue } = await server.ssrLoadModule('/src/studio/workflowAutoExecutionV2.ts');
  assert.equal(
    autoRunIssue("block-v2-node:28:visual-123: No Auto recipe is declared for the exact model/task pair 'Model:task'."),
    'No Auto recipe for this model and task. Choose Custom to set up the run.',
  );
  assert.equal(autoRunIssue('Insufficient memory'), 'Insufficient memory');
});

test('only a prediction from the matching edited source and Save node returns to Depth map', async () => {
  const { rememberDepth, matchingDepth } = await server.ssrLoadModule('/src/components/sourceEditor/depthResult.ts');
  const path = '@data/studio/outputs/run-output-123_item_00.png';
  const job = { tab: 'target', output: 'out', reader: 'in', predictor: 'map', digest: 'a'.repeat(64) };
  const reader = {
    nodeId: 'in',
    module: 'modules.Image',
    action: 'Load',
    fields: { source_hashes: { value: [job.digest] } },
  };
  const predict = { nodeId: 'map', module: 'modules.DiffusersImage', action: 'PredictMap' };
  const proof = { nodeId: 'out', nodes: [reader, predict] };
  const result = { nodeId: 'out', fieldKey: 'saved_images', backendMediaPath: path, resolvedExecutionInputs: proof };
  rememberDepth('source', job);
  assert.equal(matchingDepth('unrelated', [result]), undefined);
  assert.equal(matchingDepth('source', [result]), path);
  for (const change of [
    { nodeId: 'other' },
    { workflowTabId: 'other' },
    { fieldKey: 'other' },
    { backendMediaPath: '@data/studio/outputs/../private.png' },
    { resolvedExecutionInputs: undefined },
    { resolvedExecutionInputs: { ...proof, nodes: [reader] } },
    {
      resolvedExecutionInputs: {
        ...proof,
        nodes: [predict, { ...reader, fields: { source_hashes: { value: ['b'.repeat(64)] } } }],
      },
    },
  ])
    assert.equal(matchingDepth('source', [{ ...result, ...change }]), undefined);
  assert.equal(matchingDepth('source', [{ ...result, resolvedExecutionInputs: undefined }, result]), undefined);
  rememberDepth('source', { ...job, output: 'replacement' });
  assert.equal(matchingDepth('source', [result]), undefined);
});

test('the installed model category follows scoped execution tasks even if its repository name suggests something else', async () => {
  const { modelTaskCategory } = await server.ssrLoadModule('/src/workflow/workflowTaskBrowser.ts');
  const descriptor = { pipeline: 'LocalPipeline', profileId: 'private.image', repo: 'example/video-audio' };
  const task = (task, id = descriptor.profileId) => ({ task, executionProfileIds: [id] });
  const support = (...tasks) => [
    { pipelineClass: 'Unrelated', tasks: [task('text_to_audio')] },
    {
      pipelineClass: descriptor.pipeline,
      tasks: [task('text_to_video', 'other.id'), ...tasks.map((name) => task(name))],
    },
  ];
  assert.equal(modelTaskCategory(descriptor, support('text_to_image', 'edit_image')), 'Image');
  assert.equal(modelTaskCategory(descriptor, support('image_to_video')), 'Video');
  assert.equal(modelTaskCategory(descriptor, support('text_to_audio')), 'Audio');
  assert.equal(modelTaskCategory(descriptor, support('text_to_audio', 'edit_image')), undefined);
  assert.equal(modelTaskCategory(descriptor, support()), undefined);
});

test('catalog compaction preserves strings, keys, nested arrays and object identity', async () => {
  const { compactCatalog } = await server.ssrLoadModule('/scripts/compact-catalog.ts');
  const values = Array.from(
    { length: 800 },
    (_, i) => createHash('sha256').update(String(i)).digest('hex') + ' "\n café',
  );
  const rows = Array.from({ length: 4 }, () =>
    values.map((value) => ({ [values[0]]: value, aliases: [value] })),
  ).flat();
  const original = 'const _$0=1; const rows=' + JSON.stringify(rows) + '; rows';
  const packed = compactCatalog(original);
  assert.notEqual(packed, original);
  const loaded = runInNewContext(packed);
  assert.equal(JSON.stringify(loaded), JSON.stringify(rows));
  assert.notEqual(loaded[0].aliases, loaded[800].aliases);
});

let server, authoring, groups, guidance, shared, adapters, runtime;

test('private image cards require an installed matching profile and filter by title, model and task', async () => {
  const { expertTab } = await server.ssrLoadModule('/src/studio/expertTemplates.ts');
  const previous = { nodes: [], edges: [], studioForm: { resourceMode: 'auto' } };
  const opened = expertTab(previous);
  assert.equal(opened.studioForm.resourceMode, 'expert');
  assert.equal(previous.studioForm.resourceMode, 'auto');
  assert.equal(opened.nodes, previous.nodes);
  const { parseExpertTemplates, expertMatches } = await server.ssrLoadModule('/src/studio/expertTemplates.ts');
  const profile = { profileId: 'test:image', repo: 'test/image', label: 'Example Artist', evaluationOnly: true };
  const card = {
    id: 'alpine-sunrise',
    title: 'Alpine Sunrise 4K',
    mode: 'edit_image',
    profileId: profile.profileId,
    repo: profile.repo,
    revision: 'a'.repeat(40),
    preview: 'inputs/expert-templates/alpine-sunrise.png',
    source: null,
    description: 'Repaint the hull.',
  };
  const parse = (value) => parseExpertTemplates(value, [profile]);
  const [item] = parse([card]);
  const { expertReadiness } = await server.ssrLoadModule('/src/studio/expertTemplates.ts');
  assert.match(expertReadiness(item, false, [], [], null), /runtime/u);
  const selected = {
    ...profile,
    inventory: {
      executionStatus: 'expert_only',
      nativeSelection: { repo: card.repo, revision: card.revision, downloadFiles: ['model.safetensors'] },
    },
  };
  const [ready] = parseExpertTemplates([card], [selected]);
  assert.throws(() => parseExpertTemplates([{ ...card, revision: 'b'.repeat(40) }], [selected]));
  assert.equal(expertReadiness(ready, true, [], [], null), 'Review terms');
  assert.equal(expertReadiness(ready, false, [], [], null), 'Set up model files');
  const filter = { category: 'edit', modelType: 'all', difficulty: 'all', query: '4k artist' };
  assert.ok(expertMatches(item, filter));
  assert.ok(expertMatches(item, { ...filter, category: 'recommended', query: 'hull' }));
  assert.ok(expertMatches(item, { ...filter, category: 'all', modelType: 'label:Example Artist' }));
  for (const change of [
    { category: 'image' },
    { difficulty: 'starter' },
    { mode: 'text_to_image' },
    { modelType: 'label:Other' },
    { query: 'portrait' },
  ])
    assert.equal(expertMatches(item, { ...filter, ...change }), false);
  assert.throws(() => parseExpertTemplates([card], [{ ...profile, evaluationOnly: false }]));
  assert.throws(() => parse([card, card]));
  for (const change of [
    { id: '../file' },
    { repo: 'unmatched' },
    { source: 'https://example.com/image.png' },
    { preview: 'inputs/expert-templates/../example.png' },
    { revision: 'main' },
    { mode: 'unknown' },
  ])
    assert.throws(() => parse([{ ...card, ...change }]));
});

test('restoration only reveals tuning when both switches are on and keeps a supplied value visible', async () => {
  const { nodeControlSwitches, visibleGatedNodeControls } = await server.ssrLoadModule(
    '/src/workflow/gatedNodeControls.ts',
  );
  const fields = {
    snapback: { type: 'bool', value: false },
    restoration_advanced: { type: 'bool', value: true },
    restoration_threshold: { type: 'float', value: 18 },
    restoration_feather: { type: 'float', value: 35 },
    restoration_blur: { type: 'float', value: 6 },
    restoration_shading: { type: 'bool', value: false },
  };
  const switches = nodeControlSwitches('modules.DiffusersImage.Edit');
  const visible = (wire) => Object.keys(visibleGatedNodeControls(switches, fields, fields, (k) => k === wire));
  assert.deepEqual(visible(), ['snapback']);
  assert.deepEqual(visible('restoration_threshold'), ['snapback', 'restoration_threshold']);
  fields.snapback.value = true;
  assert.deepEqual(visible(), Object.keys(fields));
  fields.restoration_advanced.value = false;
  assert.deepEqual(visible(), ['snapback', 'restoration_advanced']);
  assert.equal(fields.restoration_threshold.value, 18);
});

test('source size hides only literal dimensions and preserves a connected input', async () => {
  const { nodeControlSwitches, visibleGatedNodeControls } = await server.ssrLoadModule(
    '/src/workflow/gatedNodeControls.ts',
  );
  const switches = nodeControlSwitches('modules.DiffusersImage.Edit');
  const fields = {
    width: { value: 3840 },
    height: { value: 2160 },
    edit_size: { type: 'string', value: 'Match first image' },
    snapback: { type: 'bool', value: true },
  };
  const visible = (connected) =>
    Object.keys(visibleGatedNodeControls(switches, fields, fields, (key) => connected === key));
  assert.deepEqual(visible(), ['edit_size', 'snapback']);
  assert.deepEqual(visible('width'), ['edit_size', 'width', 'snapback']);
  fields.edit_size.value = 'Custom';
  assert.deepEqual(visible(), ['edit_size', 'width', 'height', 'snapback']);
  assert.equal(fields.width.value, 3840);
});

test('guided prompts preserve native order, reject unknown properties and preserve plain instructions', async () => {
  const { readGuide, openCaption, saveCaption } = await server.ssrLoadModule('/src/fields/captionGuide.ts');
  const text = { key: 'summary', label: 'Summary', kind: 'text' };
  const guide = readGuide({
    title: 'Direct the edit',
    fields: [
      {
        key: 'instruction',
        label: 'Edit',
        kind: 'group',
        fields: [
          text,
          {
            key: 'changes',
            label: 'Change',
            kind: 'list',
            fields: [
              { key: 'type', kind: 'choice', label: 'Task', choices: { object: 'Object', text: 'Text' } },
              { key: 'box', label: 'Placement', kind: 'box', optional: true },
              { key: 'letters', kind: 'text', label: 'Words', when: { type: 'text' } },
              text,
            ],
          },
        ],
      },
    ],
  });
  assert.equal(readGuide({ title: 'Invalid', fields: [{ ...text, key: '__proto__' }] }), null);
  assert.equal(readGuide({ title: 'Invalid', fields: [text, text] }), null);
  const draft = openCaption(guide, 'Change the boat');
  assert.equal(draft.instruction.summary, 'Change the boat');
  draft.instruction.changes.push({ summary: 'Blue', type: 'text', letters: 'SUN', box: [50, 25, 900, 800] });
  const raw = saveCaption(guide, draft);
  assert.deepEqual(Object.keys(JSON.parse(raw).instruction.changes[0]), ['type', 'box', 'letters', 'summary']);
  assert.equal(saveCaption(guide, openCaption(guide, raw)), raw);
  assert.throws(() => openCaption(guide, '{"unexpected":1}'));
  assert.throws(() => openCaption(guide, raw.replace('900', '5')));
  draft.instruction.changes[0].type = 'object';
  assert.ok(!saveCaption(guide, draft).includes('SUN'));
});
before(async () => {
  const storage = new Map();
  globalThis.localStorage = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  };
  globalThis.window = {
    dispatchEvent: () => true,
    location: { origin: 'http://127.0.0.1:5191' },
    localStorage: globalThis.localStorage,
    sessionStorage: globalThis.localStorage,
  };
  server = await createServer({
    configFile: false,
    logLevel: 'silent',
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, watch: null },
    appType: 'custom',
  });
  authoring = await server.ssrLoadModule('/src/workflow/operationAuthoring.ts');
  groups = await server.ssrLoadModule('/src/workflow/visualOperationGroups.ts');
  guidance = await server.ssrLoadModule('/src/workflow/guidanceNodeFields.ts');
  shared = await server.ssrLoadModule('/src/workflow/operationSharedInputs.ts');
  adapters = await server.ssrLoadModule('/src/workflow/modelSetupAdapters.ts');
  runtime = await server.ssrLoadModule('/src/studio/blockRuntimeV2.ts');
});
after(async () => server?.close());

test('video guidance-only stages use the ordinary card while mixed and nested groups keep their interfaces', async () => {
  const { isFocusedStageNode } = await server.ssrLoadModule('/src/workflow/encodingNodePresentation.ts');
  const member = (nodeType, task) => ({ data: { operationAuthoring: { operation: { nodeType, task } } } });
  for (const task of ['text_to_video', 'image_to_video', 'flf2v']) {
    const nodes = [member('guidance', task)];
    const instance = {
      definitionSnapshot: { source: { kind: 'user', provider: 'modiff.visual-stages.v1/guidance' } },
      effectiveGraph: { nodes },
    };
    assert.equal(isFocusedStageNode(instance), true, task);
    nodes.unshift(member('guidance_layers', task));
    assert.equal(isFocusedStageNode(instance), true);
    nodes.push(member('video_processor', task));
    assert.equal(isFocusedStageNode(instance), false);
    nodes.pop();
    nodes[0].parentNodeId = 'nested';
    assert.equal(isFocusedStageNode(instance), false);
  }
});

test('saved text generators expose sampling filters only when they can have an effect', async () => {
  const { graphNodeControlParams } = await server.ssrLoadModule('/src/studio/graphNodeControls.ts');
  const sampleKeys = ['temperature', 'top_k', 'top_p'];
  for (const [folder, filename, action] of [
    ['hugging-face-text-generation-model', 'text-generation', 'GenerateText'],
    ['hugging-face-image-text-to-text-model', 'image-to-text', 'GenerateImageVideoText'],
    ['hugging-face-any-to-any-model', 'text-generation', 'GenerateAnyToAny'],
  ]) {
    const graph = JSON.parse(readFileSync(path.resolve('../MoDiff/data/graphs/studio', folder, filename + '.json')));
    const generator = graph.nodes.find((node) => node.data.action === action);
    const original = structuredClone(generator);
    const keys = (node, edges = graph.edges) =>
      Object.keys(graphNodeControlParams(node, edges, undefined, graph.nodes));
    const off = keys(generator);
    assert.ok(off.includes('do_sample') && off.includes('num_beams') && off.includes('repetition_penalty'));
    assert.ok(
      sampleKeys.every((key) => !off.includes(key)),
      action,
    );
    const sampling = structuredClone(generator);
    sampling.data.params.do_sample.value = true;
    const on = keys(sampling);
    assert.ok(sampleKeys.every((key) => on.indexOf(key) > on.indexOf('do_sample')));
    const wire = (targetHandle) => ({ id: 'source', source: 'scalar', target: generator.id, targetHandle });
    assert.ok(sampleKeys.every((key) => keys(generator, [wire('do_sample')]).includes(key)));
    assert.deepEqual(
      sampleKeys.filter((key) => keys(generator, [wire('top_p')]).includes(key)),
      ['top_p'],
    );
    const custom = structuredClone(generator);
    custom.data.module = 'custom.Authored';
    assert.ok(sampleKeys.every((key) => keys(custom).includes(key)));
    assert.deepEqual(generator, original);
  }
});

test('optional video guidance, shot seed and attention scale preserve saved values and wired suppliers', async () => {
  const { graphNodeControlParams } = await server.ssrLoadModule('/src/studio/graphNodeControls.ts');
  const { visibleStageMediaOptions } = await server.ssrLoadModule('/src/workflow/gatedNodeControls.ts');
  const sequence = 'ace-step-audio-pipeline/text-to-audio--ace-step-lyric-music-video';
  for (const [file, module, action, toggle, amount] of [
    ['wan-vace-pipeline/text-to-video', 'DiffusersVideo', 'Generate', 'use_guidance_scale_2', 'guidance_scale_2'],
    [sequence, 'DiffusersVideo', 'Denoise', 'use_guidance_scale_2', 'guidance_scale_2'],
    [
      'ltx2-condition-pipeline/image-to-video',
      'DiffusersVideo',
      'GenerateVideoAudio',
      'use_guidance_scale_2',
      'guidance_scale_2',
    ],
    [null, 'DiffusersVideo', 'GenerateSequence', 'use_guidance_scale_2', 'guidance_scale_2'],
    [null, 'DiffusersVideo', 'GenerateLTX2', 'use_guidance_scale_2', 'guidance_scale_2'],
    [sequence, 'VideoConditioning', 'ShotInputs', 'use_seed_override', 'seed_override'],
    [null, 'Tensor', 'AttentionArguments', 'enable_lora_scale', 'lora_scale'],
  ]) {
    const graph = file && JSON.parse(readFileSync(path.resolve('../MoDiff/data/graphs/studio', file + '.json')));
    const node = graph
      ? graph.nodes.find((n) => n.data.action === action)
      : {
          id: action,
          data: {
            module: 'modules.' + module,
            action,
            params: {
              [amount]: { type: 'float' },
              [toggle]: { type: 'bool' },
            },
          },
        };
    const params = node.data.params;
    if (params[toggle].hidden) {
      // The saved model does not offer this override. A compatible model can reveal both controls.
      const unavailable = graphNodeControlParams(node, [], undefined, graph.nodes);
      assert.ok(!unavailable[toggle] && !unavailable[amount]);
      params[toggle].hidden = false;
      params[amount].hidden = false;
    }
    params[toggle].value = false;
    params[amount].value = 7;
    const before = structuredClone(params);
    const fields = (wired) =>
      Object.keys(
        graphNodeControlParams(node, wired ? [{ target: node.id, targetHandle: wired }] : [], undefined, [node]),
      );
    assert.ok(fields().includes(toggle) && !fields().includes(amount), action);
    assert.ok(fields(amount).includes(amount) && fields(toggle).includes(amount), action);
    assert.deepEqual(params, before);
    params[toggle].value = true;
    assert.ok(fields().indexOf(toggle) < fields().indexOf(amount), action);
    assert.equal(params[amount].value, 7);

    const instance = {
      instanceId: 'stage',
      effectiveGraph: { nodes: [{ nodeId: 'member', data: node.data }], edges: [] },
      effectiveInterface: {
        controls: [
          [amount, 'amount'],
          [toggle, 'enabled'],
        ].map(([fieldId, controlId]) => ({ controlId, binding: { nodeId: 'member', fieldId } })),
        boundary: {
          inputs: [{ portId: 'external', binding: { nodeId: 'member', fieldOrPortId: amount } }],
          outputs: [],
        },
      },
    };
    const controls = { amount: { ...params[amount] }, enabled: { ...params[toggle], value: false } };
    const projected = (edges = []) => Object.keys(visibleStageMediaOptions(instance, controls, edges));
    assert.deepEqual(projected(), ['enabled']);
    assert.deepEqual(projected([{ target: 'stage', targetHandle: 'external' }]), ['enabled', 'amount']);
    instance.effectiveGraph.edges.push({ targetNodeId: 'member', targetPortId: toggle });
    assert.deepEqual(projected(), ['enabled', 'amount']);
    assert.equal(controls.amount.value, 7);
  }
});

test('only the built-in raw guider and modular offload controls follow their literal activation switch', async () => {
  const { orderedActiveNodeControls: entries } = await server.ssrLoadModule('/src/workflow/gatedNodeControls.ts');
  const guider = {
    guider: { value: 'ClassifierFreeGuidance' },
    guidance_scale: { value: 7 },
    enabled: { value: false },
    result: { display: 'output' },
  };
  const id = 'modules.ModularDiffusers.Guider';
  const keys = (action, shown, full = shown, connected = false) =>
    entries(action, shown, full, connected).map(([key]) => key);
  assert.deepEqual(keys(id, guider), ['enabled', 'result']);
  assert.deepEqual(keys(id, { guidance_scale: guider.guidance_scale }, guider), []);
  assert.deepEqual(keys(id, guider, guider, true), ['enabled', 'guider', 'guidance_scale', 'result']);
  assert.deepEqual(keys(id, guider, { ...guider, enabled: { default: true } }), [
    'enabled',
    'guider',
    'guidance_scale',
    'result',
  ]);
  assert.deepEqual(keys('custom.Other.Guider', guider), Object.keys(guider));
  const loader = { auto_offload: { value: false }, offload_mode: { value: 'group_cpu' }, device: { value: 'cpu' } };
  for (const key of ['modules.ModularDiffusers.ModelsLoader', 'modules.ModularDiffusers.AutoModelLoader']) {
    assert.deepEqual(keys(key, loader), ['auto_offload', 'device']);
    assert.deepEqual(keys(key, loader, loader, true), Object.keys(loader));
    assert.deepEqual(
      keys(key, loader, { ...loader, auto_offload: { signal: 'flag', value: false } }),
      Object.keys(loader),
    );
    assert.equal(loader.offload_mode.value, 'group_cpu');
  }
});

test('show a disabled loader’s remembered offload choice when the selected adapter policy consumes it', async () => {
  const { adapterConsumesOffloadMode, orderedActiveNodeControls } = await server.ssrLoadModule(
    '/src/workflow/gatedNodeControls.ts',
  );
  const params = {
    repo_id: { value: { source: 'hub', value: 'studio/example' } },
    model_type: { value: 'Pipeline' },
    auto_offload: { value: false },
    offload_mode: { value: 'group_cpu' },
  };
  const policy = {
    pipeline_class: 'Pipeline',
    default_repo: 'studio/example',
    adapterAuthoring: { requiredControls: { offload_mode: 'none' } },
  };
  const declared = { workflowModelDescriptors: [{ adapterAuthoringProfile: policy }], studioModelCapabilities: [] };
  assert.equal(adapterConsumesOffloadMode(params, declared), true);
  assert.equal(
    adapterConsumesOffloadMode(params, {
      workflowModelDescriptors: [],
      studioModelCapabilities: [{ executionProfiles: [policy] }],
    }),
    true,
  );
  assert.equal(adapterConsumesOffloadMode({ ...params, model_type: { value: 'OtherPipeline' } }, declared), false);
  assert.equal(
    adapterConsumesOffloadMode({ ...params, repo_id: { value: { source: 'hub', value: 'studio/other' } } }, declared),
    false,
  );
  const keys = orderedActiveNodeControls('modules.ModularDiffusers.ModelsLoader', params, params, false, true).map(
    ([key]) => key,
  );
  assert.ok(keys.includes('offload_mode'));
  assert.equal(params.offload_mode.value, 'group_cpu');
});

test('execution cards show options for enabled compilation, cache and manual placement', async () => {
  const { nodeControlSwitches, visibleGatedNodeControls } = await server.ssrLoadModule(
    '/src/workflow/gatedNodeControls.ts',
  );
  for (const action of ['DiffusersExecutionRecipe', 'ApplyPipelineRuntimeConfig']) {
    const gates = nodeControlSwitches('modules.DiffusersRuntime.' + action);
    const fields = {
      compile_backend: { value: 'inductor' },
      regional_compile: { type: 'bool', value: false },
      cache_threshold: { value: 0.125 },
      cache_options: { display: 'textarea', value: '{"threshold":0.25}' },
      denoiser_cache: { type: 'string', value: 'none' },
      ...(action === 'DiffusersExecutionRecipe' && {
        device_map_overrides: { display: 'textarea', value: '{"unet":0}' },
        device_map: { type: 'string', value: 'auto' },
      }),
    };
    const saved = structuredClone(fields);
    const visible = (connected = () => false) =>
      Object.keys(visibleGatedNodeControls(gates, fields, fields, connected));
    assert.deepEqual(
      visible(),
      Object.keys(fields).filter((key) => ['regional_compile', 'denoiser_cache', 'device_map'].includes(key)),
    );
    assert.deepEqual(fields, saved);
    assert.ok(visible((key) => key === 'cache_threshold').includes('cache_threshold'));
    assert.ok(visible((key) => key === 'regional_compile').includes('compile_backend'));
    fields.regional_compile.value = true;
    fields.denoiser_cache.value = 'first_block';
    if (fields.device_map) fields.device_map.value = 'manual';
    for (const key of Object.keys(fields)) assert.ok(visible().includes(key), key);
    assert.ok(visible().indexOf('regional_compile') < visible().indexOf('compile_backend'));
    fields.denoiser_cache.value = 'none';
    fields.cache_options.value = '{unfinished';
    assert.ok(visible().includes('cache_options'), 'Invalid saved JSON remains accessible for correction');
  }
});

test('capability discovery retry belongs only to the reported image or audio capability remedy', () => {
  for (const message of [
    'The selected image model profile is unavailable or ambiguous. Refresh capabilities.',
    'Refresh current audio model capabilities before editing LoRA.',
    'Refresh model capabilities before adding LoRA.',
  ])
    assert.equal(adapters.adapterCapabilitiesRefreshable(message), true);
  for (const message of [
    null,
    'The selected image model does not support LoRA.',
    'Refresh the selected audio pipeline signal before editing LoRA.',
  ])
    assert.equal(adapters.adapterCapabilitiesRefreshable(message), false);
});

test('whole-pipeline examples keep one-action generation on the ordinary node', () => {
  const backend = path.resolve(process.env.MODIFF_BACKEND_DIR || '../MoDiff');
  const cases = [
    ['sana-sprint-pipeline/text-to-image', 'Generate'],
    ['qwen-image-edit-pipeline/edit-image', 'Edit'],
    ['stable-diffusion-pipeline/control-inpaint', 'ControlInpaint'],
    ['wan-vace-pipeline/text-to-video', 'Generate'],
    ['long-cat-audio-di-t-pipeline/text-to-audio', 'Generate'],
  ];
  for (const [graphPath, action] of cases) {
    const graph = JSON.parse(readFileSync(path.join(backend, 'data/graphs/studio', graphPath + '.json'), 'utf8'));
    const before = structuredClone(graph);
    const draft = groups.groupNewOperationGraph(graph);
    const original = graph.nodes.find((node) => node.data.action === action);
    const actual = draft.nodes.find((node) => node.id === original.id);
    assert.ok(actual, graphPath + ' must show ' + action + ' directly');
    assert.equal(actual.data.blockInstanceV2, undefined);
    assert.deepEqual(actual.data.params, original.data.params);
    assert.ok(draft.nodes.some((node) => groups.visualOperationGroup(node) === 'setup'));
    assert.deepEqual(graph, before);
  }
});

test('bundled examples fold exclusively owned media preparation even when a processor consumes its result', async () => {
  const backend = path.resolve(process.env.MODIFF_BACKEND_DIR || '../MoDiff', 'data/graphs');
  const { useFlowStore, normalizePersistedFlowState } = await server.ssrLoadModule('/src/stores/useFlowStore.ts');
  const exported = (sourceGraph) =>
    canonicalGraphIdentity(
      useFlowStore.getState().exportGraph('stage-check', undefined, { sourceGraph, randomizeSeeds: false }),
    );
  const cases = [
    ['studio/animate-diff-control-net-pipeline/control-to-video', 'videoInput', ['Load', 'Normalize']],
    [
      'studio/animate-diff-video-to-video-control-net-pipeline/control-video-to-video',
      'videoInput',
      ['Load', 'Normalize'],
    ],
    ['studio/wan-vace-pipeline/video-inpaint', 'mask', ['AlignMask', 'Load']],
    ...['flux3-distilled-modular-pipeline', 'flux3-modular-pipeline'].map((family) => [
      'experimental/' +
        family +
        '/edit-image--flux3-klein-' +
        (family.startsWith('flux3-distilled') ? '' : 'base-') +
        'fp8r512-multi-reference-edit',
      'composite',
      ['Resize', 'Resize', 'Resize', 'CropImage', 'MaskComposite'],
    ]),
  ];
  for (const [file, kind, expected] of cases) {
    const graph = JSON.parse(readFileSync(path.join(backend, file + '.json'), 'utf8'));
    const before = structuredClone(graph);
    const hasStage = (grouped) =>
      grouped.nodes.some(
        (n) =>
          groups.visualOperationGroup(n) === kind &&
          JSON.stringify(n.data.blockInstanceV2.effectiveGraph.nodes.map((m) => m.data.action).sort()) ===
            JSON.stringify([...expected].sort()) &&
          (kind !== 'videoInput' ||
            n.data.blockInstanceV2.effectiveGraph.nodes.some((m) => m.data.studioRole === 'loadControlVideo')),
      );
    const grouped = groups.groupNewOperationGraph(graph);
    assert.ok(hasStage(grouped), file);
    if (
      graph.nodes.some((n) => n.data.studioRole === 'loadControlVideo') &&
      graph.nodes.some((n) => n.data.studioRole === 'loadVideo')
    ) {
      const pickers = grouped.nodes
        .filter((n) => groups.visualOperationGroup(n) === 'videoInput')
        .flatMap((n) => n.data.blockInstanceV2.effectiveInterface.controls)
        .filter((control) => control.binding.fieldId === 'file')
        .map((control) => control.label);
      assert.deepEqual(pickers.sort(), ['Control video', 'Source video']);
    }
    assert.deepEqual(exported(grouped), exported(graph), file);
    assert.deepEqual(exported(normalizePersistedFlowState(structuredClone(grouped))), exported(graph), file);
    assert.deepEqual(graph, before);
    // A second consumer uses the unprepared input/foreground. Folding it would hide a real branch.
    const member = graph.nodes.find((n) =>
      kind === 'composite'
        ? n.data.action === 'CropImage'
        : n.data.studioRole === (kind === 'mask' ? 'loadMaskVideo' : 'loadControlVideo'),
    );
    const wire = graph.edges.find((e) => e.source === member.id);
    const preview = structuredClone(graph.nodes.find((n) => n.id === wire.target));
    preview.id = 'independent-consumer';
    graph.nodes.push(preview);
    graph.edges.push({ ...wire, id: 'extra-output-consumer', target: preview.id });
    assert.equal(hasStage(groups.groupNewOperationGraph(graph)), false, file);
  }
});

function ordinaryImage({ task = 'text_to_image', withGuidance = true } = {}) {
  const pipelineClass = 'FutureImagePipeline';
  const field = (type, display, value) => ({ type, display, ...(value === undefined ? {} : { value }) });
  const stage = (id, action, nodeType, params) => ({
    node: { type: 'custom', module: 'modules.Test', action, label: action, category: 'Test', params },
    operation: {
      pipelineClass,
      task,
      operationId: `diffusion.${id}`,
      nodeKey: `modules.Test.${action}`,
      nodeType,
      blockName: ['loader', 'guidance'].includes(nodeType) ? null : nodeType,
      decomposition: nodeType === 'loader' ? 'loader' : nodeType === 'guidance' ? 'bundle' : 'block',
      support: 'declared',
      workflowId: task,
      binding: { pipelineClass, values: {} },
      ports: Object.entries(params).map(([name, param]) => ({
        name,
        semanticName: name,
        direction: param.display === 'output' ? 'output' : 'input',
        roles: ['value'],
        types: [param.type],
        required: false,
        hidden: false,
        semantics: { kind: 'value', scope: null, state: null, owner: 'none', members: [] },
      })),
    },
  });
  const nodes = [
    stage('load_models', 'LoadModels', 'loader', {
      models: field('models', 'output'),
      lora_list: field('custom_lora', 'input'),
    }),
    stage('encode_prompt', 'EncodePrompt', 'text_encoder', {
      models: field('models', 'input'),
      prompt: field('string', 'textarea', 'An authored prompt'),
      seed: field('int', 'number', 42),
      guider: field('custom_guider', 'input'),
      embeddings: field('embeddings', 'output'),
    }),
    stage('denoise', 'Denoise', 'denoise', {
      models: field('models', 'input'),
      embeddings: field('embeddings', 'input'),
      guider: field('custom_guider', 'input'),
      seed: field('int', 'number', 42),
      latents: field('latents', 'output'),
    }),
    stage('decode_latents', 'DecodeLatents', 'decoder', {
      models: field('models', 'input'),
      latents: field('latents', 'input'),
      images: field('image', 'output'),
    }),
  ];
  if (withGuidance)
    nodes.push(
      stage('guidance', 'Guider', 'guidance', {
        enabled: { type: 'boolean', value: false },
        use_original_formulation: { type: 'boolean', value: true },
        guidance_scale: { type: 'float', display: 'slider', value: 4, min: 0, max: 20 },
        guider: { type: 'string', value: 'ClassifierFreeGuidance', onChange: 'updateNode' },
        guider_out: field('custom_guider', 'output'),
      }),
    );
  const edges = [
    ...['encode_prompt', 'denoise', 'decode_latents'].map((id) => ({
      source: 'diffusion.load_models',
      sourceHandle: 'models',
      target: `diffusion.${id}`,
      targetHandle: 'models',
    })),
    {
      source: 'diffusion.encode_prompt',
      sourceHandle: 'embeddings',
      target: 'diffusion.denoise',
      targetHandle: 'embeddings',
    },
    {
      source: 'diffusion.denoise',
      sourceHandle: 'latents',
      target: 'diffusion.decode_latents',
      targetHandle: 'latents',
    },
    ...(withGuidance
      ? ['encode_prompt', 'denoise'].map((id) => ({
          source: 'diffusion.guidance',
          sourceHandle: 'guider_out',
          target: `diffusion.${id}`,
          targetHandle: 'guider',
        }))
      : []),
  ];
  const graph = authoring.createOperationStarter(
    {
      pipelineClass,
      task,
      workflowId: task,
      nodes,
      edges,
      requiredInputs: [],
      upstreamBlocks: [],
      sharedInputs: [
        {
          name: 'seed',
          members: [
            { operationId: 'diffusion.encode_prompt', field: 'seed' },
            { operationId: 'diffusion.denoise', field: 'seed' },
          ],
        },
      ],
    },
    { x: 0, y: 0 },
  );
  graph.nodes.push({
    id: 'preview-image',
    type: 'custom',
    position: { x: 1600, y: 0 },
    data: {
      module: 'modules.Image',
      action: 'Preview',
      label: 'Preview Image',
      category: 'Image',
      params: {
        image: field('image', 'input'),
        preview: field('image', 'ui_image', '@data/outputs/retained.webp'),
      },
    },
  });
  graph.edges.push({
    id: 'preview-wire',
    source: graph.nodes.find((n) => n.data.action === 'DecodeLatents').id,
    sourceHandle: 'images',
    target: 'preview-image',
    targetHandle: 'image',
  });
  return graph;
}

test('fresh native image presents four real stages and keeps guidance, preview and shared seeds', () => {
  const ordinary = ordinaryImage();
  const before = structuredClone(ordinary);
  const graph = groups.groupNewOperationGraph(ordinary);
  assert.deepEqual(graph.nodes.map((n) => n.data.label).sort(), [
    'Denoise',
    'Encode Inputs',
    'Image Output',
    'Model Setup',
  ]);
  assert.deepEqual(ordinary, before, 'creation cannot mutate its input graph');
  const flat = groups.unpackVisualOperationGroups(graph).graph;
  assert.equal(flat.nodes.length, ordinary.nodes.length);
  assert.equal(flat.edges.length, ordinary.edges.length);
  const input = graph.nodes.find((n) => groups.visualOperationGroup(n) === 'inputs');
  assert.deepEqual(
    guidance
      .guidanceFields(input.data.blockInstanceV2)
      .map((f) => f.field)
      .sort(),
    ['enabled', 'guidance_scale', 'guider', 'use_original_formulation'],
  );
  assert.ok(input.data.blockInstanceV2.effectiveInterface.controls.some((c) => c.binding.fieldId === 'enabled'));
  assert.equal(
    guidance.guidanceFields(input.data.blockInstanceV2).find((f) => f.field === 'enabled').param.value,
    false,
  );
  const encoder = flat.nodes.find((n) => n.data.action === 'EncodePrompt');
  const owner = flat.nodes.find((n) => n.data.action === 'LoadModels');
  assert.equal(shared.sharedOperationInput(flat.nodes, flat.edges, encoder.id, 'seed').members.length, 2);
  assert.equal(encoder.data.operationAuthoring.sharedInputs[0].loaderId, owner.id);
  assert.equal(
    flat.nodes.find((n) => n.data.action === 'Preview').data.params.preview.value,
    '@data/outputs/retained.webp',
  );
});

test('guidance enable is first and toggling it preserves the authored hidden settings', () => {
  const ordinary = ordinaryImage();
  const grouped = groups.groupNewOperationGraph(ordinary);
  const instance = grouped.nodes.find((node) => groups.visualOperationGroup(node) === 'inputs').data.blockInstanceV2;
  const before = structuredClone(instance);
  assert.deepEqual(
    guidance.visibleGuidanceFields(instance, new Set()).map((item) => item.field),
    ['enabled'],
  );
  assert.deepEqual(instance, before);
  const activation = guidance.guidanceFields(instance).find((item) => item.field === 'enabled');
  const enabled = runtime.setBlockInstanceValueV2(instance, activation.id, true);
  const visible = guidance.visibleGuidanceFields(enabled, new Set());
  assert.equal(visible[0].field, 'enabled');
  assert.equal(visible.find((item) => item.field === 'guidance_scale').param.value, 4);
  assert.equal(visible.find((item) => item.field === 'use_original_formulation').param.value, true);
  const disabled = runtime.setBlockInstanceValueV2(enabled, activation.id, false);
  assert.deepEqual(
    guidance.visibleGuidanceFields(disabled, new Set()).map((item) => item.field),
    ['enabled'],
  );
  assert.equal(disabled.effectiveGraph.graphHash, instance.effectiveGraph.graphHash);
});

test('unsupported guidance leaves no empty section; audio retains its existing separate presentation', () => {
  const image = groups.groupNewOperationGraph(ordinaryImage({ withGuidance: false }));
  assert.equal(image.nodes.length, 4);
  const inputs = image.nodes.find((n) => groups.visualOperationGroup(n) === 'inputs');
  assert.deepEqual(guidance.guidanceFields(inputs.data.blockInstanceV2), []);
  const audio = groups.groupNewOperationGraph(ordinaryImage({ task: 'text_to_audio' }));
  assert.ok(audio.nodes.some((n) => groups.visualOperationGroup(n) === 'guidance'));
  assert.ok(!audio.nodes.some((n) => ['setup', 'output'].includes(groups.visualOperationGroup(n))));
});

test('combined presentation survives Guidance capability removal and return; legacy separate groups stay separate', () => {
  const combined = groups.groupNewOperationGraph(ordinaryImage());
  const original = groups.unpackVisualOperationGroups(combined);
  const guider = original.graph.nodes.find((node) => node.data.action === 'Guider');
  const without = {
    nodes: original.graph.nodes.filter((node) => node.id !== guider.id),
    edges: original.graph.edges.filter((edge) => edge.source !== guider.id && edge.target !== guider.id),
  };
  const absent = groups.restoreVisualOperationGroups(without, original);
  assert.equal(
    guidance.guidanceFields(
      absent.nodes.find((node) => groups.visualOperationGroup(node) === 'inputs').data.blockInstanceV2,
    ).length,
    0,
  );
  const projected = groups.unpackVisualOperationGroups(absent);
  const returned = groups.restoreVisualOperationGroups(
    {
      nodes: [...projected.graph.nodes, guider],
      edges: [...projected.graph.edges, ...original.graph.edges.filter((edge) => edge.source === guider.id)],
    },
    projected,
  );
  assert.equal(returned.nodes.length, 4);
  assert.equal(
    guidance.guidanceFields(
      returned.nodes.find((node) => groups.visualOperationGroup(node) === 'inputs').data.blockInstanceV2,
    ).length,
    4,
  );
  const legacy = ordinaryImage();
  const owner = legacy.nodes.find((node) => node.data.action === 'LoadModels');
  const separate = groups.groupOperationStages(legacy, owner.id);
  const roundtrip = groups.restoreVisualOperationGroups(
    groups.unpackVisualOperationGroups(separate).graph,
    groups.unpackVisualOperationGroups(separate),
  );
  assert.ok(roundtrip.nodes.some((node) => groups.visualOperationGroup(node) === 'guidance'));
  assert.equal(
    guidance.guidanceFields(
      roundtrip.nodes.find((node) => groups.visualOperationGroup(node) === 'inputs').data.blockInstanceV2,
    ).length,
    0,
  );
});

test('explicit Combine retains Guidance values, sealed labels, removed controls and immutable old definitions', () => {
  const ordinary = ordinaryImage();
  const owner = ordinary.nodes.find((node) => node.data.action === 'LoadModels');
  const graph = groups.groupOperationStages(ordinary, owner.id);
  const guide = graph.nodes.find((node) => groups.visualOperationGroup(node) === 'guidance');
  const instance = guide.data.blockInstanceV2;
  const controls = instance.effectiveInterface.controls
    .filter((control) => control.binding.fieldId !== 'use_original_formulation')
    .map((control, order) => ({
      ...control,
      order,
      ...(control.binding.fieldId === 'enabled' ? { label: 'Authored activation', sealed: true } : {}),
    }));
  const customized = runtime.replaceBlockEffectiveInterfaceV2(instance, {
    boundary: instance.effectiveInterface.boundary,
    controls,
  });
  graph.nodes = graph.nodes.map((node) => (node.id === guide.id ? runtime.createBlockRootNodeV2(customized) : node));
  const before = structuredClone(graph);
  const combined = groups.combineOperationInputStages(graph, owner.id);
  assert.deepEqual(graph, before);
  assert.equal(combined.nodes.length, before.nodes.length - 1);
  assert.ok(!combined.nodes.some((node) => groups.visualOperationGroup(node) === 'guidance'));
  const input = combined.nodes.find((node) => groups.visualOperationGroup(node) === 'inputs');
  const enabled = input.data.blockInstanceV2.effectiveInterface.controls.find(
    (control) => control.binding.fieldId === 'enabled',
  );
  assert.equal(enabled.label, 'Authored activation');
  assert.equal(enabled.sealed, true);
  assert.ok(
    !input.data.blockInstanceV2.effectiveInterface.controls.some(
      (control) => control.binding.fieldId === 'use_original_formulation',
    ),
  );
  assert.equal(
    guidance.guidanceFields(input.data.blockInstanceV2).find((item) => item.field === 'enabled').param.value,
    false,
  );
  const flat = groups.unpackVisualOperationGroups(combined).graph;
  assert.equal(flat.nodes.length, ordinary.nodes.length);
  assert.equal(flat.edges.length, ordinary.edges.length);
});

function adapterRegistry(native = true) {
  return {
    [native ? 'modules.ModularDiffusers.Lora' : 'modules.DiffusersImage.LoadAdapter']: {
      type: 'custom',
      module: native ? 'modules.ModularDiffusers' : 'modules.DiffusersImage',
      action: native ? 'Lora' : 'LoadAdapter',
      label: 'LoRA',
      category: 'Models',
      params: {
        model: { type: 'string', display: 'model', label: 'Adapter model' },
        scale: { type: 'float', display: 'slider', label: 'Adapter scale', default: 1, min: 0, max: 2, isInput: true },
        revision: { type: 'string', display: 'text' },
        expected_sha256: { type: 'string', display: 'text' },
        weight_name: { type: 'string', display: 'text' },
        ...(native
          ? {
              previous_loras: { type: 'custom_lora', display: 'input' },
              lora: { type: 'custom_lora', display: 'output' },
            }
          : {
              pipeline: { type: 'pipeline', display: 'input' },
              output: { type: 'pipeline', display: 'output' },
              replace_existing: { type: 'boolean', display: 'checkbox', default: true },
            }),
      },
    },
  };
}
const localAdapter = (value) => ({ model: { source: 'local', value }, scale: 0.75 });
// These tests exercise graph preservation with a synthetic backend declaration;
// the independent authority suite uses actual selected backend image schemas.
function adapterImage() {
  const graph = ordinaryImage();
  const owner = graph.nodes.find((node) => node.data.action === 'LoadModels');
  Object.assign(owner.data.params, {
    model_type: { type: 'string', value: 'FutureImagePipeline' },
    pipeline_class: { type: 'string', value: 'FutureImagePipeline' },
    repo_id: { type: 'string', display: 'model', value: { source: 'hub', value: 'reviewed/image' } },
    model_id: { type: 'string', display: 'model', value: { source: 'hub', value: 'reviewed/image' } },
    revision: { type: 'string', value: 'a'.repeat(40) },
    execution_profile_id: { type: 'string', value: 'future-image:reviewed' },
  });
  return graph;
}
function planAdapterEdit(graph, rootId, edit) {
  if (edit.kind === 'remove') return adapters.planModelSetupAdapterEdit(graph, rootId, edit);
  const chain = adapters.modelSetupAdapterChain(graph, rootId);
  const operation = chain.owner.data.operationAuthoring.operation;
  const key = `${chain.owner.data.module}.${chain.owner.data.action}`;
  const registry = {
    ...Object.fromEntries(chain.adapters.map((node) => [`${node.data.module}.${node.data.action}`, node.data])),
    ...edit.registry,
    [key]: structuredClone(chain.owner.data),
  };
  const authority = {
    nodesRegistry: registry,
    studioModelCapabilitiesAuthoritative: true,
    studioExecutionSpecInvalid: false,
    discoveryRequests: { nodes: { status: 'success' }, capabilities: { status: 'success' } },
    operationContracts: [operation],
    pipelineSupport: [
      {
        pipelineClass: operation.pipelineClass,
        tasks: [
          {
            task: operation.task,
            operationIds: [operation.operationId],
            executionProfileIds: ['future-image:reviewed'],
          },
        ],
      },
    ],
    studioModelCapabilities: [
      {
        modelType: operation.pipelineClass,
        defaultRepo: 'reviewed/image',
        supportsLora: true,
        revisionCandidates: ['a'.repeat(40)],
        executionProfiles: [
          {
            id: 'future-image:reviewed',
            pipeline_class: operation.pipelineClass,
            model_type: operation.pipelineClass,
            loader_module: chain.owner.data.module,
            loader_action: chain.owner.data.action,
            default_repo: 'reviewed/image',
            repository_revisions: [{ repo: 'reviewed/image', revision: 'a'.repeat(40) }],
            modes: ['text_to_image'],
          },
        ],
      },
    ],
  };
  return adapters.planModelSetupAdapterEdit(graph, rootId, { ...edit, registry }, authority);
}

test('adapter Add rejects blank/mutable Hub selections before insertion and uses declared sockets', () => {
  const graph = groups.groupNewOperationGraph(adapterImage());
  const root = graph.nodes.find((node) => groups.visualOperationGroup(node) === 'setup');
  const before = structuredClone(graph);
  const registry = adapterRegistry();
  assert.throws(() => planAdapterEdit(graph, root.id, { kind: 'add', values: {}, registry }), /Select a Hub or local/);
  assert.throws(
    () =>
      planAdapterEdit(graph, root.id, {
        kind: 'add',
        values: { model: { source: 'hub', value: 'owner/lora' } },
        registry,
      }),
    /commit revision/,
  );
  assert.throws(
    () =>
      planAdapterEdit(graph, root.id, {
        kind: 'add',
        values: {
          model: { source: 'hub', value: 'owner/lora' },
          revision: 'a'.repeat(40),
          expected_sha256: 'b'.repeat(64),
          weight_name: '../adapter.safetensors',
        },
        registry,
      }),
    /contained/,
  );
  const invalid = structuredClone(registry);
  invalid['modules.ModularDiffusers.Lora'].params.lora.type = 'image';
  assert.throws(
    () =>
      planAdapterEdit(graph, root.id, {
        kind: 'add',
        values: localAdapter('@models/lora/one.safetensors'),
        registry: invalid,
      }),
    /compatible chain sockets/,
  );
  assert.deepEqual(graph, before);
});

test('owned native adapters add, reorder and remove without losing scale wires or a shared external prefix', () => {
  const ordinary = adapterImage();
  const owner = ordinary.nodes.find((node) => node.data.action === 'LoadModels');
  const registry = adapterRegistry();
  const prefix = {
    id: 'shared-adapter',
    type: 'custom',
    position: { x: -400, y: 0 },
    data: structuredClone(registry['modules.ModularDiffusers.Lora']),
  };
  prefix.data.params.model.value = { source: 'local', value: '@models/lora/shared.safetensors' };
  const sink = {
    id: 'external-consumer',
    type: 'custom',
    position: { x: -400, y: 400 },
    data: {
      module: 'modules.Test',
      action: 'OtherConsumer',
      params: { adapters: { type: 'custom_lora', display: 'input' } },
    },
  };
  ordinary.nodes.push(prefix, sink);
  ordinary.edges.push(
    { id: 'shared-owner', source: prefix.id, sourceHandle: 'lora', target: owner.id, targetHandle: 'lora_list' },
    { id: 'shared-other', source: prefix.id, sourceHandle: 'lora', target: sink.id, targetHandle: 'adapters' },
  );
  let graph = groups.groupNewOperationGraph(ordinary);
  const root = graph.nodes.find((node) => groups.visualOperationGroup(node) === 'setup');
  assert.ok(
    graph.nodes.some((node) => node.id === prefix.id),
    'shared descriptors stay external',
  );
  for (const path of ['one', 'two'])
    graph = planAdapterEdit(graph, root.id, {
      kind: 'add',
      values: localAdapter(`@models/lora/${path}.safetensors`),
      registry,
    });
  const original = adapters.modelSetupAdapterChain(graph, root.id);
  assert.equal(original.adapters.length, 2);
  const scaleNode = {
    id: 'scale-supplier',
    type: 'custom',
    position: { x: 0, y: 700 },
    data: { module: 'modules.Test', action: 'Scale', params: { value: { type: 'float', display: 'output' } } },
  };
  const flat = original.unpacked.graph;
  flat.nodes.push(scaleNode);
  flat.edges.push({
    id: 'scale-wire',
    source: scaleNode.id,
    sourceHandle: 'value',
    target: original.adapters[0].id,
    targetHandle: 'scale',
  });
  graph = groups.restoreVisualOperationGroups(flat, original.unpacked);
  graph = planAdapterEdit(graph, root.id, {
    kind: 'move',
    nodeId: original.adapters[1].id,
    offset: -1,
  });
  const reordered = adapters.modelSetupAdapterChain(graph, root.id);
  assert.deepEqual(
    reordered.adapters.map((node) => node.data.params.model.value.value),
    ['@models/lora/two.safetensors', '@models/lora/one.safetensors'],
  );
  assert.ok(
    reordered.unpacked.graph.edges.some((edge) => edge.id === 'scale-wire' && edge.target === original.adapters[0].id),
  );
  assert.ok(reordered.unpacked.graph.edges.some((edge) => edge.id === 'shared-other' && edge.source === prefix.id));
  const instance = graph.nodes.find((node) => node.id === root.id).data.blockInstanceV2;
  const control = instance.effectiveInterface.controls.find(
    (item) => item.binding.fieldId === 'model' && `${root.id}/${item.binding.nodeId}` === original.adapters[0].id,
  );
  const sealed = runtime.replaceBlockEffectiveInterfaceV2(instance, {
    boundary: instance.effectiveInterface.boundary,
    controls: instance.effectiveInterface.controls.map((item) => (item === control ? { ...item, sealed: true } : item)),
  });
  const sealedGraph = {
    ...graph,
    nodes: graph.nodes.map((node) => (node.id === root.id ? runtime.createBlockRootNodeV2(sealed) : node)),
  };
  assert.throws(
    () => planAdapterEdit(sealedGraph, root.id, { kind: 'remove', nodeId: original.adapters[0].id }),
    /sealed/,
  );
  for (const node of reordered.adapters) graph = planAdapterEdit(graph, root.id, { kind: 'remove', nodeId: node.id });
  const final = adapters.modelSetupAdapterChain(graph, root.id);
  assert.equal(final.adapters.length, 0);
  assert.equal(final.prefix.source, prefix.id);
  assert.ok(final.unpacked.graph.edges.some((edge) => edge.id === 'shared-other'));
  assert.ok(final.unpacked.graph.nodes.some((node) => node.id === scaleNode.id));
});

test('whole-pipeline adapter chains use the same graph edits and reject replacement that would unload prior rows', () => {
  const ordinary = adapterImage();
  const owner = ordinary.nodes.find((node) => node.data.action === 'LoadModels');
  delete owner.data.params.lora_list;
  owner.data.params.pipeline = { type: 'pipeline', display: 'output' };
  const denoise = ordinary.nodes.find((node) => node.data.action === 'Denoise');
  denoise.data.params.pipeline = { type: 'pipeline', display: 'input' };
  ordinary.edges.push({
    id: 'direct-pipeline',
    source: owner.id,
    sourceHandle: 'pipeline',
    target: denoise.id,
    targetHandle: 'pipeline',
  });
  let graph = groups.groupNewOperationGraph(ordinary);
  const root = graph.nodes.find((node) => groups.visualOperationGroup(node) === 'setup');
  const registry = adapterRegistry(false);
  graph = planAdapterEdit(graph, root.id, {
    kind: 'add',
    values: localAdapter('@models/lora/one.safetensors'),
    registry,
  });
  assert.throws(
    () =>
      planAdapterEdit(graph, root.id, {
        kind: 'add',
        values: localAdapter('@models/lora/two.safetensors'),
        registry,
      }),
    /Only the first adapter/,
  );
  graph = planAdapterEdit(graph, root.id, {
    kind: 'add',
    values: { ...localAdapter('@models/lora/two.safetensors'), replace_existing: false },
    registry,
  });
  const chain = adapters.modelSetupAdapterChain(graph, root.id);
  assert.equal(chain.adapters.length, 2);
  assert.throws(
    () => planAdapterEdit(graph, root.id, { kind: 'move', nodeId: chain.adapters[0].id, offset: 1 }),
    /Only the first adapter/,
  );
  for (const node of chain.adapters) graph = planAdapterEdit(graph, root.id, { kind: 'remove', nodeId: node.id });
  const final = adapters.modelSetupAdapterChain(graph, root.id);
  assert.equal(final.adapters.length, 0);
  assert.equal(final.prefix.source, final.owner.id);
  assert.equal(final.tail[0].target, denoise.id);
});

test('backend-declared auxiliary guidance without an operation hint joins Inputs through its exclusive typed owner wires', () => {
  const graph = ordinaryImage(),
    guider = graph.nodes.find((node) => node.data.action === 'Guider');
  delete guider.data.operationAuthoring;
  guider.data.studioRole = 'guider';
  const grouped = groups.groupNewOperationGraph(graph);
  assert.equal(grouped.nodes.length, 4);
  const inputs = grouped.nodes.find((node) => groups.visualOperationGroup(node) === 'inputs');
  assert.ok(inputs.data.blockInstanceV2.effectiveGraph.nodes.some((node) => node.data.studioRole === 'guider'));
  assert.ok(
    inputs.data.blockInstanceV2.effectiveInterface.controls.some(
      (control) => control.binding.fieldId === 'guidance_scale',
    ),
  );
});
for (const [name, change] of [
  [
    'missing typed output',
    (graph, node) => {
      delete node.data.params.guider_out;
    },
  ],
  [
    'wrong output type',
    (graph, node) => {
      node.data.params.guider_out.type = 'string';
    },
  ],
  [
    'nested node',
    (graph, node) => {
      node.parentId = 'custom-parent';
    },
  ],
  [
    'shared foreign owner wire',
    (graph, node) => {
      graph.edges.push({
        id: 'foreign',
        source: node.id,
        sourceHandle: 'guider_out',
        target: 'foreign-stage',
        targetHandle: 'guider',
      });
    },
  ],
])
  test(`auxiliary guidance is not adopted with ${name}`, () => {
    const graph = ordinaryImage(),
      guider = graph.nodes.find((node) => node.data.action === 'Guider');
    delete guider.data.operationAuthoring;
    guider.data.studioRole = 'guider';
    change(graph, guider);
    const grouped = groups.groupNewOperationGraph(graph);
    assert.ok(grouped.nodes.some((node) => node.id === guider.id));
  });

test('restoration uses the connected photo, never rewires a competing mask or a disabled receiver', async () => {
  const { sourceDestinations, connectedTool } = await server.ssrLoadModule(
    '/src/components/sourceEditor/sourceDestinations.ts',
  );
  const { editorSources } = await server.ssrLoadModule('/src/components/sourceEditor/sourceConnections.ts');
  const source = {
    id: 'source',
    data: {
      module: 'modules.Image',
      action: 'Load',
      label: 'Photo',
      params: {
        file: { value: 'test.png' },
        edit_mask: { type: 'image', display: 'output', hidden: true },
        image: { type: 'image', display: 'output' },
      },
    },
  };
  const target = {
    id: 'edit',
    data: {
      module: 'modules.DiffusersImage',
      action: 'Edit',
      label: 'Edit',
      params: {
        image: { type: 'image', display: 'input' },
        snapback: { value: true },
        restoration_mask: { type: 'image', display: 'input' },
      },
    },
  };
  const graph = {
    nodes: [source, target],
    edges: [{ id: 'ref', source: 'source', sourceHandle: 'image', target: 'edit', targetHandle: 'image' }],
  };
  const options = () => sourceDestinations(graph, 'source', 'mask');
  assert.equal(connectedTool(graph, 'source', 'image'), 'mask');
  assert.equal(options()[0].bindings[0].input, 'restoration_mask');
  assert.equal(editorSources(graph, 'edit', 'restoration_mask')[0].handle, 'edit_mask');
  for (const state of [{ value: false }, { hidden: true, value: true }, { isConnected: true, value: true }]) {
    target.data.params.snapback = state;
    assert.deepEqual(options(), []);
    assert.deepEqual(editorSources(graph, 'edit', 'restoration_mask'), []);
  }
  target.data.params.snapback = { value: true };
  graph.edges.push({
    id: 'another',
    source: 'elsewhere',
    sourceHandle: 'image',
    target: 'edit',
    targetHandle: 'restoration_mask',
  });
  assert.deepEqual(options(), []);
});

test('Continue editing uses the selected original, including older branches, never a cache URL or unrelated tab', async () => {
  const { editVersions } = await server.ssrLoadModule('/src/studio/imageContinuation.ts');
  const item = (id, index = 0) => ({
    index,
    displayType: 'image',
    backendPath: '@data/studio/outputs/' + id + '_item_0' + index + '.webp',
    url: '/cache/overwritten',
  });
  const output = (id, workflowTabId = 'work', parent) => ({
    nodeId: 'preview',
    fieldKey: 'image',
    workflowTabId,
    displayType: 'image',
    id,
    createdAt: id === 'last' ? 3 : id === 'second' ? 2 : 1,
    mediaItems: [item(id)],
    ...(parent
      ? {
          graphSnapshot: {
            nodes: [
              {
                id: 'source',
                data: { module: 'modules.Image', action: 'Load', params: { file: { value: [parent] } } },
              },
              { id: 'preview' },
            ],
            edges: [{ source: 'source', sourceHandle: 'image', target: 'preview', targetHandle: 'image' }],
          },
        }
      : {}),
  });
  const original = { ...output('first', 'previous'), mediaItems: [item('first'), item('first', 1)] };
  const second = output('second', 'work', item('first', 1).backendPath);
  const current = output('last', 'work', item('second').backendPath);
  const versions = editVersions([current, output('unrelated', 'other'), second, original], 'work', 'preview', 'image');
  assert.deepEqual(
    versions.map((v) => v.file),
    [item('last').backendPath, item('second').backendPath, item('first', 1).backendPath],
  );
  assert.equal(versions.at(-1).index, 1);
  const restored = [current, second, original, output('unrelated', 'other')];
  assert.deepEqual(editVersions(restored, 'new-tab', 'preview', 'image'), []);
  assert.deepEqual(
    editVersions(restored, 'new-tab', 'preview', 'image', 'second').map((v) => v.file),
    versions.map((v) => v.file),
  );
  // The exported graph takes priority over a stale form or visual snapshot.
  // Only the selected first image is a parent, even when a mask, guide and
  // second reference are also retained results.
  const load = (...paths) => ({ module: 'modules.Image', action: 'Load', params: { file: { value: paths } } });
  const connection = (sourceId) => ({ sourceId, sourceKey: 'image' });
  const other = output('unrelated', 'other');
  const otherPath = other.mediaItems[0].backendPath;
  const apiGraphSnapshot = {
    nodes: {
      preview: { params: { image: connection('editor') } },
      editor: {
        params: {
          image: connection('primary'),
          mask: connection('guide'),
          control_image: connection('guide'),
          reference_images: connection('guide'),
          feedback: connection('preview'),
        },
      },
      guide: load(otherPath),
      primary: load(item('first', 1).backendPath, otherPath),
    },
  };
  const branch = editVersions([{ ...current, apiGraphSnapshot }, other, original], 'work', 'preview', 'image', 'last');
  assert.deepEqual(
    branch.map((v) => v.file),
    [item('last').backendPath, item('first', 1).backendPath],
  );
  assert.deepEqual(editVersions([current], null, 'preview', 'image'), []);
  for (const bad of [
    { ...current, workflowTabId: null },
    { ...current, fieldKey: 'other' },
    { ...current, displayType: 'video' },
    { ...current, mediaItems: [{ ...item('last'), displayType: 'audio' }] },
    ...[
      '@data/studio/outputs/../private.png',
      'https://example.com/test.png',
      '/cache/img',
      '@data/studio/outputs/other_item_00.png',
      undefined,
    ].map((backendPath) => ({ ...current, mediaItems: [{ ...item('last'), backendPath }] })),
  ])
    assert.equal(editVersions([bad], 'work', 'preview', 'image').length, 0);
});
test('Continue editing targets only the primary image across shipped image workflows', async () => {
  const { editSource, replaceFirstImage, withEditSource } = await server.ssrLoadModule(
    '/src/studio/imageContinuation.ts',
  );
  const { useFlowStore } = await server.ssrLoadModule('/src/stores/useFlowStore.ts');
  const { globSync } = await import('node:fs');
  const directory = path.resolve(process.env.MODIFF_BACKEND_DIR || '../MoDiff', 'data/graphs/studio');
  const files = globSync(
    '*/{edit-image,control-edit-image,control-inpaint,inpaint,outpaint,multi-image-reference-edit}.json',
    { cwd: directory },
  );
  assert.ok(files.length >= 40);
  for (const file of files) {
    const graph = JSON.parse(readFileSync(path.join(directory, file), 'utf8'));
    const preview = graph.nodes.find((n) => n.data.action === 'Preview');
    assert.ok(preview, file);
    const target = editSource(graph, preview.id);
    assert.ok(target, file);
    const edge = graph.edges.find((e) => e.source === target.id && e.targetHandle === 'image');
    assert.ok(edge, file);
    assert.notEqual(graph.nodes.find((n) => n.id === edge.target).data.action, 'Canny', file);
    const original = structuredClone(graph);
    const input = '@data/studio/outputs/example_item_00.webp';
    const changed = withEditSource(graph, target, input);
    const exported = useFlowStore
      .getState()
      .exportGraph('continue', undefined, { sourceGraph: changed, randomizeSeeds: false });
    const files = Object.values(exported.nodes).filter(
      (n) => n.action === 'Load' && n.params.file?.value?.[0] === input,
    );
    assert.equal(files.length, 1, file);
    const grouped = groups.groupNewOperationGraph(graph);
    const reader = editSource(grouped);
    assert.ok(reader, file);
    const groupedEdit = withEditSource(grouped, reader, input);
    const api = useFlowStore
      .getState()
      .exportGraph('continue', undefined, { sourceGraph: groupedEdit, randomizeSeeds: false });
    const previewId = Object.keys(api.nodes).find((id) => api.nodes[id].action === 'Preview');
    assert.ok(previewId, file);
    assert.equal(editSource(groupedEdit, previewId)?.value?.[0], input, file);
    assert.equal(
      Object.values(api.nodes).filter((n) => n.action === 'Load' && n.params.file?.value?.[0] === input).length,
      1,
      file,
    );
    assert.deepEqual(graph, original, file);
    assert.equal(editSource(graph, 'unknown-preview'), undefined, file);
    graph.edges.push({ ...edge, sourceHandle: 'edit_mask', targetHandle: 'mask_image' });
    assert.equal(editSource(graph, preview.id), undefined, file);
  }
  assert.deepEqual(replaceFirstImage(['old', 'style', 'pose'], 'new'), ['new', 'style', 'pose']);
  assert.deepEqual(replaceFirstImage('old', 'new'), ['new']);
});

test('Continue editing distinguishes generation from editing in saved evaluation workflows', async () => {
  const { editSource, withEditSource } = await server.ssrLoadModule('/src/studio/imageContinuation.ts');
  const directory = path.resolve(process.env.MODIFF_BACKEND_DIR || '../MoDiff', 'examples/image/ideogram-4.6');
  for (const file of [
    'first-light-on-the-lake-4k',
    'letterpress-at-dawn',
    'golden-hull-4k',
    'porcelain-in-cobalt',
    'two-references-one-still-life',
  ]) {
    const graph = JSON.parse(readFileSync(path.join(directory, file + '.workflow.json'), 'utf8'));
    const preview = graph.nodes.find((n) => n.data.action === 'Preview');
    assert.ok(preview, file);
    if (graph.nodes.some((n) => n.data.action === 'Generate')) {
      assert.equal(editSource(graph, preview.id), undefined, file);
      continue;
    }
    const reader = graph.nodes.find((n) => n.data.action === 'Load');
    const sources = ['@data/images/subject.png'];
    if (file.startsWith('two-references')) sources.push('@data/images/palette.png');
    reader.data.params.file.value = sources;
    const input = editSource(graph, preview.id);
    assert.ok(input, file);
    const selected = '@data/studio/outputs/review_item_00.webp';
    const next = withEditSource(graph, input, selected);
    assert.deepEqual(editSource(next, preview.id).value, [selected, ...sources.slice(1)], file);
    assert.deepEqual(editSource(graph, preview.id).value, sources, file);
  }
});

function captionFixture(file, useFlowStore) {
  const directory = path.resolve(process.env.MODIFF_BACKEND_DIR || '../MoDiff', 'examples/image/ideogram-4.6');
  const graph = JSON.parse(readFileSync(path.join(directory, file + '.workflow.json'), 'utf8'));
  const owner = graph.nodes.find((n) => ['Generate', 'Edit'].includes(n.data.action));
  const edit = owner.data.action === 'Edit';
  const files = file.startsWith('two-') ? ['a.png', 'b.png'] : ['a.png'];
  if (edit) graph.nodes.find((n) => n.data.action === 'Load').data.params.file.value = files;
  const setup = graph.nodes.find((n) => n.data.blockInstanceV2).data;
  const device = setup.blockInstanceV2.effectiveInterface.controls.find((c) => c.binding.fieldId === 'device');
  setup.blockInstanceV2 = runtime.setBlockInstanceValueV2(setup.blockInstanceV2, device.controlId, 'cuda:0');
  const api = JSON.parse(
    JSON.stringify(
      useFlowStore.getState().exportGraph('session', owner.id, { sourceGraph: graph, randomizeSeeds: false }),
    ),
  );
  const op = api.nodes[owner.id],
    loader = api.nodes[op.params.pipeline.sourceId];
  const declaration = {
    schemaVersion: 1,
    label: 'Enhance',
    pipelineClass: loader.params.pipeline_class.value,
    modelId: loader.params.model_id.value.value,
    revision: loader.params.revision.value,
    profileId: loader.params.execution_profile_id.value,
    modes: [loader.params.mode.value],
    maxReferences: 8,
    maxPromptCharacters: 8192,
    maxCaptionCharacters: 65536,
    dtypes: ['bfloat16'],
    deviceTypes: ['cuda'],
  };
  const reg = {
    'custom.Provider.Propose': {
      module: 'custom.Provider',
      action: 'Propose',
      params: {
        pipeline: { type: 'image_diffusion_pipeline', display: 'input', promptPreview: declaration },
        expected_references: { type: 'int' },
        caption: { type: 'string', display: 'output' },
      },
    },
  };
  return { api, owner, op, loader, reg, declaration, files, edit, graph };
}
test('a local caption preview uses only the exact connected model and ordered files, never the sampler', async () => {
  const { captionProvider, planCaptionPreview } = await server.ssrLoadModule('/src/studio/pipelinePromptPreview.ts');
  const { useFlowStore } = await server.ssrLoadModule('/src/stores/useFlowStore.ts');
  for (const file of [
    'letterpress-at-dawn',
    'first-light-on-the-lake-4k',
    'golden-hull-4k',
    'porcelain-in-cobalt',
    'two-references-one-still-life',
  ]) {
    const { api, owner, op, loader, reg, declaration, files, edit } = captionFixture(file, useFlowStore);
    const provider = captionProvider(reg, owner.data);
    assert.ok(provider, file);
    assert.equal(captionProvider({}, owner.data), undefined);
    const legacy = structuredClone(reg);
    delete legacy['custom.Provider.Propose'].params.expected_references;
    assert.equal(captionProvider(legacy, owner.data), undefined);
    assert.equal(
      captionProvider(
        { ...reg, 'custom.Other.Propose': { ...reg['custom.Provider.Propose'], module: 'custom.Other' } },
        owner.data,
      ),
      undefined,
    );
    assert.equal(loader.params.device.value, 'cuda:0');
    const original = structuredClone(api);
    const plan = planCaptionPreview(api, owner.id, provider, 'preview');
    assert.deepEqual(api, original);
    assert.deepEqual(
      Object.values(plan.graph.nodes).map((n) => n.action),
      edit ? ['LoadPipeline', 'Load', 'Propose'] : ['LoadPipeline', 'Propose'],
    );
    assert.equal(plan.graph.nodes.preview.params.prompt.value, op.params.prompt.value);
    assert.equal(plan.graph.nodes.preview.params.expected_references.value, edit ? files.length : 0);
    assert.equal(plan.graph.nodes.preview.params.seed.value, 173);
    assert.equal(planCaptionPreview(api, owner.id, provider, 'retry', 174).graph.nodes.retry.params.seed.value, 174);
    assert.equal(op.params.seed.value, 173);
    assert.equal(plan.graph.paths.length, 1);
    assert.equal(plan.graph.paths[0].at(-1), 'preview');
    if (edit) {
      assert.deepEqual(plan.graph.nodes.preview.params.reference, op.params.image);
      const reader = api.nodes[op.params.image.sourceId];
      assert.deepEqual(plan.graph.nodes[op.params.image.sourceId].params.file.value, files);
      reader.action = 'Generate';
      assert.throws(() => planCaptionPreview(api, owner.id, provider, 'preview'), /directly/);
      reader.action = 'Load';
      for (const path of [
        'https://remote.invalid/photo.png',
        ' HTTP://remote.invalid/test',
        '//host/file',
        '\\\\host\\file',
      ]) {
        reader.params.file.value = [path];
        assert.throws(() => planCaptionPreview(api, owner.id, provider, 'preview'), /local images/);
      }
      reader.module = 'modules.MediaSource';
      reader.action = 'ReadLocalMedia';
      reader.params.file.value = ['@data/images/source.png'];
      assert.equal(planCaptionPreview(api, owner.id, provider, 'preview').references, 1);
      reader.params.file.value = ['a.png', 'b.png'];
      assert.throws(() => planCaptionPreview(api, owner.id, provider, 'preview'), /one local image/);
      reader.module = 'modules.Image';
      reader.action = 'Load';
      reader.params.file.value = Array(9).fill('a.png');
      assert.throws(
        () => planCaptionPreview(api, owner.id, provider, 'preview'),
        files.length > 1 ? /8/ : /one local image/,
      );
      reader.params.file.value = files;
    } else assert.equal(plan.graph.nodes.preview.params.reference.sourceId, undefined);
    loader.params.device.value = 'cpu';
    assert.throws(() => planCaptionPreview(api, owner.id, provider, 'preview'), /device/);
    loader.params.device.value = 'cuda:0';
    loader.params.revision.value = '1'.repeat(40);
    assert.throws(() => planCaptionPreview(api, owner.id, provider, 'preview'), /Model Setup/);
    loader.params.revision.value = declaration.revision;
    op.params.prompt.sourceId = 'another';
    assert.throws(() => planCaptionPreview(api, owner.id, provider, 'preview'), /prompt/i);
  }
});

test('caption suggestions stay private until Apply and restore after Undo, Save and reopening without the provider', async (t) => {
  const { useFlowStore } = await server.ssrLoadModule('/src/stores/useFlowStore.ts');
  const { useNodesStore } = await server.ssrLoadModule('/src/stores/useNodeStore.ts');
  const { useStudioStore } = await server.ssrLoadModule('/src/stores/useStudioStore.ts');
  const { useWebsocketStore } = await server.ssrLoadModule('/src/stores/useWebsocketStore.ts');
  const { useSettingsStore } = await server.ssrLoadModule('/src/stores/useSettingsStore.ts');
  const { usagePolicyAcknowledgementKey } = await server.ssrLoadModule('/src/studio/modelUsagePolicies.ts');
  const {
    prepareCaption,
    retryCaption,
    applyCaption,
    restoreCaption,
    startCaption,
    checkCaption,
    stopCaption,
    captionPolicies,
  } = await server.ssrLoadModule('/src/studio/pipelinePromptRun.ts');
  for (const store of [useFlowStore, useNodesStore, useStudioStore, useWebsocketStore, useSettingsStore]) {
    const saved = store.getState();
    t.after(() => store.setState(saved, true));
  }
  const { owner, graph, reg } = captionFixture('two-references-one-still-life', useFlowStore);
  useFlowStore.setState({ ...graph, historyPast: [], historyFuture: [] });
  useNodesStore.setState({ nodesRegistry: reg, instance: 'worker' });
  useWebsocketStore.setState({ sid: 'session', isConnected: true });
  const form = useStudioStore.getState().form;
  useStudioStore.setState({ form: { ...form, resourceMode: 'auto' } });
  const prepare = () => prepareCaption(owner.id);
  assert.throws(prepare, /Custom memory/);
  useStudioStore.setState({ form: { ...form, resourceMode: 'expert' } });
  const request = prepare();
  assert.equal(request.references, 2);
  const flow = useFlowStore.getState();
  const original = flow.toObject();
  const prompt = () => useFlowStore.getState().nodes.find((n) => n.id === owner.id).data.params.prompt;
  const proposal = 'A plate with a gold rim.';
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });
  let sent,
    stopped = 0,
    cleared = [];
  const queue = { current: null, queued: {}, recent: [] };
  let online = true,
    worker = 'worker';
  globalThis.fetch = async (url, options = {}) => {
    const pathname = new URL(url, 'http://localhost').pathname;
    if (!online) throw new TypeError('Failed to fetch');
    if (pathname.endsWith('/runtime/status')) return Response.json({ ready: true, instance: worker });
    if (pathname.endsWith('/queue')) return Response.json(queue);
    if (pathname.endsWith('/graph')) {
      sent = JSON.parse(options.body);
      return Response.json({ task_id: 'request', message: 'Queued' });
    }
    if (pathname.endsWith('/stop/request')) {
      stopped++;
      return Response.json({ error: false, task_id: 'request' });
    }
    if (pathname.endsWith('/cache/' + request.id + '/caption/0'))
      return new Response(proposal, {
        headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Length': String(proposal.length) },
      });
    if (pathname.endsWith('/cache') && options.method === 'DELETE') {
      cleared = JSON.parse(options.body).nodes;
      return Response.json({ error: false, nodes: cleared });
    }
    throw Error('Unexpected path ' + pathname);
  };
  useSettingsStore.setState({ modelTermsAcknowledgements: {} });
  await assert.rejects(startCaption(request), /model terms/);
  assert.equal(sent, undefined);
  const policies = captionPolicies(request);
  assert.equal(policies[0].repository, request.provider.declaration.modelId);
  assert.equal(policies[0].revision, request.provider.declaration.revision);
  useSettingsStore.setState({ modelTermsAcknowledgements: { [usagePolicyAcknowledgementKey(policies)]: Date.now() } });
  queue.queued.other = { task_id: 'other', status: 'queued' };
  await assert.rejects(startCaption(request), /queue/);
  assert.equal(sent, undefined);
  queue.queued = {};
  const job = await startCaption(request);
  assert.equal(sent.nodes[request.id].params.prompt.value, prompt().value);
  assert.equal(sent.runtimeHints.clientRunId, job.clientRunId);
  queue.current = { task_id: 'other', status: 'running' };
  await stopCaption(job);
  assert.equal(stopped, 0);
  queue.current = { task_id: 'request', status: 'running' };
  assert.equal((await checkCaption(job)).status, 'waiting');
  await stopCaption(job);
  assert.equal(stopped, 1);
  queue.current = null;
  queue.recent = [
    {
      task_id: 'request',
      status: 'cancelled',
      sid: 'session',
      client_run_id: job.clientRunId,
      run_input_hash: job.runInputHash,
    },
  ];
  assert.equal((await checkCaption(job)).status, 'cancelled');
  assert.deepEqual(cleared, [request.id]);
  cleared = [];
  online = false;
  const { workerUnavailable } = await server.ssrLoadModule('/src/studio/pipelinePromptRun.ts');
  await assert.rejects(checkCaption(job), workerUnavailable);
  online = true;
  worker = 'replacement';
  await assert.rejects(checkCaption(job), workerUnavailable);
  useWebsocketStore.setState({ sid: 'next-session' });
  useNodesStore.setState({ instance: worker });
  const recovered = await checkCaption(job);
  assert.equal(recovered.status, 'cancelled');
  assert.equal(recovered.request.graph.sid, 'next-session');
  assert.notEqual(recovered.request.id, job.request.id);
  assert.equal(recovered.request.seed, job.request.seed);
  assert.deepEqual(cleared, []);
  assert.equal(sent.runtimeHints.clientRunId, job.clientRunId);
  await assert.rejects(startCaption(request), /worker changed/);
  queue.recent[0].status = 'completed';
  await assert.rejects(checkCaption(job), /worker restarted/);
  useWebsocketStore.setState({ sid: 'session' });
  worker = 'worker';
  useNodesStore.setState({ instance: worker });
  queue.recent = [
    {
      task_id: 'request',
      status: 'completed',
      sid: 'session',
      client_run_id: 'other',
      run_input_hash: job.runInputHash,
    },
  ];
  await assert.rejects(checkCaption(job), /verify/);
  queue.recent[0].client_run_id = job.clientRunId;
  const output = await checkCaption(job);
  assert.equal(output.caption, proposal);
  assert.deepEqual(flow.toObject(), original);
  const retry = retryCaption(request);
  assert.notEqual(request.id, retry.id);
  assert.equal(retry.seed, 174);
  const reader = graph.nodes.find((n) => n.data.action === 'Load');
  flow.setParam(reader.id, 'file', ['b.png', 'a.png']);
  assert.throws(() => applyCaption(request, proposal), /changed/);
  assert.throws(() => retryCaption(request), /changed/);
  flow.setParam(reader.id, 'file', ['a.png', 'b.png']);
  useNodesStore.setState({ instance: 'different' });
  assert.throws(() => applyCaption(request, proposal), /changed/);
  useNodesStore.setState({ instance: 'worker' });
  flow.setParam(owner.id, 'prompt', 'another prompt');
  assert.throws(() => applyCaption(request, proposal), /changed/);
  flow.setParam(owner.id, 'prompt', request.prompt);
  applyCaption(request, proposal);
  assert.equal(prompt().value, proposal);
  assert.equal(prepare().prompt, request.prompt);
  assert.equal(prepare().seed, 174);
  assert.equal(useFlowStore.getState().historyPast.length, 1);
  flow.undo();
  assert.equal(prompt().value, request.prompt);
  assert.equal(prompt().promptBeforeEnhancement, undefined);
  flow.redo();
  assert.equal(prompt().value, proposal);
  flow.setParamWithHistory(owner.id, 'prompt', proposal);
  assert.equal(prompt().promptBeforeEnhancement.original, request.prompt);
  flow.setParamWithHistory(owner.id, 'prompt', 'A different scene');
  assert.equal(prompt().promptBeforeEnhancement, undefined);
  assert.equal(JSON.stringify(flow.toObject()).includes('promptBeforeEnhancement'), false);
  flow.undo();
  assert.equal(prompt().value, proposal);
  assert.equal(prompt().promptBeforeEnhancement.original, request.prompt);
  const { buildWorkflowPackage, parseWorkflowPackage } = await server.ssrLoadModule('/src/studio/workflowPackage.ts');
  const reopened = parseWorkflowPackage(
    JSON.parse(JSON.stringify(buildWorkflowPackage({ graph: flow.toObject(), form: useStudioStore.getState().form }))),
  );
  assert.ok(reopened);
  flow.replaceGraph(reopened.snapshot);
  const api = flow.exportGraph('session', owner.id, { randomizeSeeds: false });
  assert.equal(api.nodes[owner.id].params.prompt.value, proposal);
  assert.equal(JSON.stringify(api).includes('promptBeforeEnhancement'), false);
  assert.equal(
    Object.values(api.nodes).some((n) => n.module.startsWith('custom.')),
    false,
  );
  useNodesStore.setState({ nodesRegistry: {} });
  restoreCaption(owner.id);
  assert.equal(prompt().value, request.prompt);
  assert.equal(prompt().promptBeforeEnhancement, undefined);
});
