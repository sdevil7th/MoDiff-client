import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { createServer } from 'vite';

const read = (path) => JSON.parse(readFileSync(new URL('../../MoDiff/' + path, import.meta.url), 'utf8'));
let server, guide, registry;
before(async () => {
  const local = new Map();
  globalThis.localStorage = {
    getItem: (key) => local.get(key) ?? null,
    setItem: (key, value) => local.set(key, value),
    removeItem: (key) => local.delete(key),
  };
  globalThis.window = { localStorage, location: { origin: 'http://127.0.0.1:8088' }, dispatchEvent: () => true };
  server = await createServer({
    configFile: false,
    logLevel: 'silent',
    server: { middlewareMode: true, watch: null },
    appType: 'custom',
  });
  guide = await server.ssrLoadModule('/src/studio/guideExamples.ts');
  const { parseVisualCatalog } = await server.ssrLoadModule('/src/studio/visualNodeCatalog.ts');
  const visualNodeCatalog = parseVisualCatalog(read('modiff/visual_node_catalog.v1.json'));
  const nodesRegistry = {};
  for (const name of ['image-upscale', 'audio-trim', 'video-trim', 'text-select']) {
    const family = name === 'text-select' ? 'data' : name.split('-')[0];
    const graph = read('data/graphs/studio/builtin-' + family + '-operation/' + name + '.json');
    for (const { data } of graph.nodes) {
      for (const param of Object.values(data.params)) {
        delete param.isConnected;
        delete param.value;
      }
      delete data.studioOwned;
      delete data.studioRole;
      nodesRegistry[data.module + '.' + data.action] = data;
    }
  }
  // The shipped video example predates the typed source input. The audio
  // and video examples end in Export. Supply the current Preview contracts.
  nodesRegistry['modules.Video.ProcessVideo'].params.source = { display: 'input', type: ['video', 'video_asset'] };
  for (const [module, action, handle, display] of [
    ['Image', 'Save', 'image', 'input'],
    ['Audio', 'Preview', 'audio', 'input'],
    ['Video', 'Load', 'video', 'output'],
    ['Video', 'Preview', 'video', 'input'],
  ]) {
    const key = 'modules.' + module;
    nodesRegistry[key + '.' + action] = {
      module: key,
      action,
      type: 'custom',
      params: { [handle]: { display, type: handle } },
    };
  }
  nodesRegistry['modules.Video.Load'].params.file = { display: 'filebrowser', type: 'str' };
  nodesRegistry['modules.Video.Load'].params.fps = { display: 'output', type: 'float' };
  nodesRegistry['modules.Video.Preview'].params.fps = { type: 'float', default: 24 };
  registry = { nodesRegistry, visualNodeCatalog, operationContracts: [] };
});
after(async () => {
  await server?.close();
  delete globalThis.localStorage;
  delete globalThis.window;
});

test('the first exercise uses the shipped Resize wires and fresh independent node data', async () => {
  const example = guide.guideExample({ id: 'first' }, registry);
  assert.equal(example.title, 'Load Image → Resize → Preview Image');
  const { graph } = await guide.prepareGuideExample(example, registry, 'auto', new AbortController().signal);
  const canonical = read('data/graphs/studio/builtin-image-operation/image-upscale.json');
  function wiring({ nodes, edges }) {
    const key = (id) => nodes.find((node) => node.id === id).data.action;
    return edges.map((e) => [key(e.source), e.sourceHandle, key(e.target), e.targetHandle]).sort();
  }
  assert.deepEqual(wiring(graph), wiring(canonical));
  assert.equal(graph.nodes.length, 3);
  const process = graph.nodes[1];
  assert.equal(process.data.params.operation.value, 'image_upscale');
  process.data.params.operation.value = 'image_crop';
  const next = example.build();
  assert.equal(next.nodes[1].data.params.operation.value, 'image_upscale');
  assert.notEqual(next.nodes[1].id, process.id);
  assert.equal(registry.nodesRegistry['modules.ImageOperations.ProcessImage'].params.operation.value, undefined);
});

test('media and text examples use the selected action and the correct typed destination', () => {
  for (const [id, matchedAction, operation, input, output, destination] of [
    ['audio', undefined, 'audio_trim', 'source', 'output', 'audio'],
    ['video', undefined, 'video_trim', 'source', 'video', 'video'],
    ['stage-media-input', 'Load Audio', 'audio_trim', 'source', 'output', 'audio'],
    ['stage-preview', 'Preview Video', 'video_trim', 'source', 'video', 'video'],
    ['stage-process-image', 'Crop', 'image_crop', 'image', 'output', 'image'],
    ['stage-process-image', 'Gaussian blur', 'image_filter', 'image', 'output', 'image'],
    ['stage-process-video', 'Reverse clip', 'video_reverse', 'source', 'video', 'video'],
    ['stage-export', 'Export Audio', 'audio_trim', 'source', 'output', 'audio'],
    ['stage-export', 'Export Video', 'video_trim', 'source', 'video', 'video'],
    ['files', undefined, 'image_upscale', 'image', 'output', 'image'],
  ]) {
    const example = guide.guideExample({ id, matchedAction }, registry);
    assert.ok(example, matchedAction ?? id);
    if (matchedAction) assert.ok(example.title.includes(matchedAction));
    const { nodes, edges } = example.build();
    assert.equal(nodes[1].data.params.operation.value, operation);
    assert.deepEqual(
      edges.filter((edge) => edge.sourceHandle !== 'fps').map((edge) => [edge.sourceHandle, edge.targetHandle]),
      [
        [destination, input],
        [output, destination],
      ],
    );
    assert.equal(nodes[2].data.action, id === 'files' ? 'Save' : id === 'stage-export' ? 'Export' : 'Preview');
  }
  const text = guide.guideExample({ id: 'text' }, registry).build();
  assert.equal(text.nodes[0].data.params.source.value.split('\n')[1], 'Noon');
  assert.equal(text.edges[0].targetHandle, 'value');
  assert.equal(text.nodes[1].data.action, 'DataViewer');
});

test('video exercises use the source rate when processing frames and exporting a file', async () => {
  const { buildApiGraphExport } = await server.ssrLoadModule('/src/stores/flowGraphExport.ts');
  const original = structuredClone(registry.nodesRegistry);
  for (const [id, matchedAction, save] of [
    ['video', undefined, false],
    ['stage-process-video', 'Reverse clip', false],
    ['stage-export', 'Export Video', true],
  ]) {
    const graph = guide.guideExample({ id, matchedAction }, registry).build();
    const [load, process, target] = graph.nodes;
    const exportGraph = (edges) => buildApiGraphExport({ ...graph, edges, sid: 'rate', randomizeSeeds: false }).nodes;
    const wired = exportGraph(graph.edges);
    const unwired = exportGraph(graph.edges.filter((edge) => edge.sourceHandle !== 'fps'));
    const targets = save ? [process, target] : [process];
    assert.equal(graph.edges.length, 2 + targets.length);
    for (const node of targets) {
      assert.equal(node.data.params.fps.isInput, true);
      assert.equal(wired[node.id].params.fps.sourceId, load.id);
      assert.equal(wired[node.id].params.fps.sourceKey, 'fps');
      assert.equal(unwired[node.id].params.fps.value, 24);
      assert.equal(unwired[node.id].params.fps.sourceId, undefined);
    }
    if (!save) assert.equal(wired[target.id].params.fps.sourceId, undefined, 'Preview plays the encoded file');
  }
  assert.deepEqual(registry.nodesRegistry, original);
  for (const [name, patch] of [
    ['Load', { display: 'input' }],
    ['ProcessVideo', { type: 'string' }],
    ['ProcessVideo', { hidden: true }],
    ['Export', { disabled: true }],
    ['Export', { display: 'output' }],
    ['Export', undefined],
  ]) {
    const state = structuredClone(registry);
    const params = state.nodesRegistry['modules.Video.' + name].params;
    if (patch) Object.assign(params.fps, patch);
    else delete params.fps;
    assert.equal(guide.guideExample({ id: 'stage-export', matchedAction: 'Export Video' }, state), undefined);
  }
});

test('unrelated searches, missing definitions and incompatible or hidden ports offer no draft', () => {
  for (const [id, matchedAction] of [
    ['stage-media-input', 'Web Media'],
    ['stage-process-image', 'Stitch Images'],
    ['stage-export', 'Export Video with Audio'],
    ['stage-generate-image', 'Sample image latents'],
    ['custom'],
  ]) {
    assert.equal(guide.guideExample({ id, matchedAction }, registry), undefined);
  }
  assert.equal(guide.guideExample({ id: 'first' }, { ...registry, visualNodeCatalog: null }), undefined);
  for (const patch of [
    { hidden: true },
    { disabled: true },
    { display: 'output' },
    { type: 'audio' },
    { type: 'any' },
  ]) {
    const bad = structuredClone(registry);
    Object.assign(bad.nodesRegistry['modules.Image.Preview'].params.image, patch);
    assert.equal(guide.guideExample({ id: 'first' }, bad), undefined);
  }
  const missing = structuredClone(registry);
  delete missing.nodesRegistry['modules.Video.ProcessVideo'].params.source;
  assert.equal(guide.guideExample({ id: 'video' }, missing), undefined);
});

test('Process Video needs a file or an actual enabled source wire, never both', async () => {
  const { inspectRequiredGraphInputs } = await server.ssrLoadModule('/src/studio/requiredGraphInputs.ts');
  const { buildApiGraphExport } = await server.ssrLoadModule('/src/stores/flowGraphExport.ts');
  const missing = (graph) =>
    inspectRequiredGraphInputs(graph.nodes, graph, registry.nodesRegistry).map((issue) => issue.fieldId);
  const graph = guide.guideExample({ id: 'video' }, registry).build();
  const [load, process] = graph.nodes;
  const baseline = structuredClone(graph);
  assert.deepEqual(missing(graph), ['file']);
  assert.deepEqual(graph, baseline, 'inspection preserves the saved graph');
  load.data.params.file.value = 'source.mp4';
  assert.deepEqual(missing(graph), []);
  const exported = buildApiGraphExport({
    ...graph,
    sid: 'guide',
    randomizeSeeds: false,
    setParam: () => assert.fail('mutated graph'),
  });
  assert.equal(exported.nodes[process.id].params.source.sourceId, load.id);
  assert.equal(exported.nodes[process.id].params.source.sourceKey, 'video');
  for (const [mutate, expected] of [
    [(r) => delete r['modules.Video.Load'].params.video, ['videos']],
    [(r) => (r['modules.Video.ProcessVideo'].params.source.hidden = true), ['videos']],
    [(r) => (r['modules.Video.Load'].params.video.type = 'audio'), ['videos']],
    // The source editor can expose an initially hidden auxiliary video port.
    [(r) => (r['modules.Video.Load'].params.video.hidden = true), []],
  ]) {
    const live = structuredClone(registry.nodesRegistry);
    mutate(live);
    assert.deepEqual(
      inspectRequiredGraphInputs(graph.nodes, graph, live).map((issue) => issue.fieldId),
      expected,
      String(mutate),
    );
  }
  for (const change of [
    (g) => {
      g.edges.shift();
      g.nodes[1].data.params.source.isConnected = true;
    },
    (g) => {
      g.edges.push({ ...g.edges[0], id: 'duplicate' });
    },
    (g) => {
      g.nodes[0].data.uiState = { disabled: true };
    },
    (g) => {
      g.nodes[0].data.params.video.type = 'audio';
    },
    (g) => {
      g.nodes[0].data.params.video.type = 'any';
    },
    (g) => {
      g.nodes[0].data.params.video.type = 'video_asset';
    },
    (g) => {
      g.nodes[0].data.params.video.hidden = true;
    },
    (g) => {
      g.nodes[0].data.params.video.disabled = true;
    },
    (g) => {
      g.nodes[0].data.params.video.display = 'input';
    },
    (g) => {
      g.edges[0].sourceHandle = 'missing';
    },
    (g) => {
      g.nodes[1].data.params.source.type = 'image';
    },
    (g) => {
      g.nodes[1].data.params.source.disabled = true;
    },
    (g) => {
      g.nodes[1].data.params.source.hidden = true;
    },
    (g) => {
      delete g.nodes[1].data.params.source;
    },
  ]) {
    const bad = structuredClone(graph);
    change(bad);
    assert.deepEqual(missing(bad), ['videos'], String(change));
  }
  graph.edges.shift();
  process.data.params.videos.value = ['saved.mp4'];
  assert.deepEqual(missing(graph), [], 'a legacy picker remains usable without a source');
});

test('starter offers need a matching model owner and browsing or cancelling never requests one', async (t) => {
  const request = t.mock.method(globalThis, 'fetch', () => {
    throw new Error('unexpected request');
  });
  const topic = { id: 'images' };
  const ops = [{ task: 'text_to_image', decomposition: 'pipeline' }];
  const state = { ...registry, operationContracts: ops };
  assert.equal(guide.guideExample(topic, state), undefined);
  ops.push({ task: 'text_to_image', decomposition: 'loader' });
  const example = guide.guideExample(topic, state);
  assert.equal(example.task, 'text_to_image');
  assert.equal(
    guide.guideExample({ id: 'stage-generate-image', matchedAction: 'Generate with a control guide' }, state),
    undefined,
  );
  await assert.rejects(guide.prepareGuideExample(example, state, 'auto', AbortSignal.abort()), { name: 'AbortError' });
  assert.equal(request.mock.callCount(), 0);
});

test('model examples request the exact task advertised and ignore other operations on the same card', () => {
  const routes = [
    ['generate-image', 'Text to image', 'text_to_image'],
    ['generate-image', 'Generate with a control guide', 'control_image'],
    ['generate-image', 'Sample without a prompt', 'unconditional_image'],
    ['edit-image', 'Edit source image', 'edit_image'],
    ['edit-image', 'Edit with a control guide', 'control_edit_image'],
    ['inpaint-image', 'Edit masked area', 'inpaint'],
    ['inpaint-image', 'Inpaint with a control guide', 'control_inpaint'],
    ['generate-video', 'Generate video frames', 'text_to_video'],
    ['generate-video', 'Generate video with synchronized sound', 'text_to_video_with_audio'],
    ['generate-audio', 'Generate a soundtrack', 'text_to_audio'],
    ['render-3d', 'Diffusers 3D Rendered Generate', 'text_to_3d'],
  ];
  const operations = routes.map(([, , task]) => ({ task, decomposition: 'loader' }));
  const state = { ...registry, operationContracts: operations };
  for (const [id, matchedAction, task] of routes) {
    assert.ok(
      registry.visualNodeCatalog.stages.find((s) => s.id === id).modes.some((m) => m.label === matchedAction),
      matchedAction,
    );
    assert.equal(guide.guideExample({ id: 'stage-' + id, matchedAction }, state)?.task, task);
  }
  for (const [id, task] of [
    ['memory', 'unconditional_image'],
    ['images', 'text_to_image'],
    ['mask', 'inpaint'],
    ['source-guides', 'control_image'],
    ['references', 'control_image'],
  ])
    assert.equal(guide.guideExample({ id }, state)?.task, task);
  assert.equal(
    guide.guideExample({ id: 'stage-generate-video', matchedAction: 'Decode Video Latents' }, state),
    undefined,
  );
  assert.equal(guide.guideExample({ id: 'magic-prompt' }, state), undefined);
});
