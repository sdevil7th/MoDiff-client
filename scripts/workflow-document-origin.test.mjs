import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, test } from 'node:test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let server, origin, sync, studio, flow, drops, packages, notifications, defaultForm, originalFetch;
const values = new Map();
const storage = {
  getItem: (key) => values.get(key) ?? null,
  setItem: (key, value) => values.set(key, String(value)),
  removeItem: (key) => values.delete(key),
};
before(async () => {
  globalThis.localStorage = globalThis.sessionStorage = storage;
  globalThis.window = {
    localStorage: storage,
    sessionStorage: storage,
    location: { origin: 'http://127.0.0.1:5191' },
    dispatchEvent: () => true,
  };
  server = await createServer({
    root: ROOT,
    configFile: false,
    logLevel: 'silent',
    optimizeDeps: { entries: [], noDiscovery: true },
    server: { middlewareMode: true, hmr: false, watch: null },
    appType: 'custom',
  });
  origin = await server.ssrLoadModule('/src/studio/workflowDocumentOrigin.ts');
  studio = (await server.ssrLoadModule('/src/stores/useStudioStore.ts')).useStudioStore;
  sync = await server.ssrLoadModule('/src/studio/useWorkflowBackendSync.ts');
  flow = (await server.ssrLoadModule('/src/stores/useFlowStore.ts')).useFlowStore;
  drops = await server.ssrLoadModule('/src/workflow/useWorkflowDrop.ts');
  packages = await server.ssrLoadModule('/src/studio/workflowPackage.ts');
  notifications = await server.ssrLoadModule('/src/ui/snackbar.ts');
  defaultForm = (await server.ssrLoadModule('/src/studio/modelProfiles.ts')).DEFAULT_STUDIO_FORM;
  originalFetch = globalThis.fetch;
});
beforeEach(() => {
  for (const tab of studio.getState().workflowTabs) origin.forgetFreshWorkflowId(tab.id);
  studio.setState({ workflowTabs: [], activeWorkflowTabId: null });
});
after(async () => {
  globalThis.fetch = originalFetch;
  await server?.close();
  delete globalThis.localStorage;
  delete globalThis.sessionStorage;
  delete globalThis.window;
});
test('example filename fallback names the workflow and preserves authored labels', async () => {
  const { workflowExampleDisplayName } = await server.ssrLoadModule('/src/workflow/readWorkflowJson.ts');
  assert.equal(workflowExampleDisplayName('examples/image-filter.json', 'image-filter'), 'Image filter');
  assert.equal(workflowExampleDisplayName('examples/image-filter.json', 'Image filter · 調色'), 'Image filter · 調色');
  assert.equal(workflowExampleDisplayName('examples/video_outpaint.json'), 'Video outpaint');
  assert.equal(workflowExampleDisplayName('examples/image-filter.json', 'Studio Premiere'), 'Studio Premiere');
});

test('portable imports reflow only untouched generated geometry, including a renamed example', async () => {
  const { importedWorkflow } = await server.ssrLoadModule('/src/workflow/readWorkflowJson.ts');
  const backend = process.env.MODIFF_BACKEND_DIR || path.join(ROOT, '..', 'MoDiff');
  const graph = JSON.parse(
    readFileSync(path.join(backend, 'data/graphs/studio/builtin-audio-operation/audio-join.json'), 'utf8'),
  );
  const read = (value) => importedWorkflow(value, 'My copy', 'default', defaultForm);
  const pristine = await read(graph);
  assert.equal(pristine.title, 'My copy');
  assert.equal(pristine.measureLayout, true);
  const { arrangeGraphNodes } = await server.ssrLoadModule('/src/workflow/graphLayout.ts');
  const measured = pristine.snapshot.nodes.map((node) => ({ ...node, measured: { width: 380, height: 440 } }));
  const arranged = arrangeGraphNodes(measured, pristine.snapshot.edges);
  assert.notDeepEqual(
    arranged.map((n) => n.position),
    pristine.snapshot.nodes.map((n) => n.position),
  );
  const execution = (nodes) =>
    flow.getState().exportGraph('layout-regression', undefined, {
      sourceGraph: { nodes, edges: pristine.snapshot.edges },
      randomizeSeeds: false,
    });
  assert.deepEqual(execution(arranged), execution(pristine.snapshot.nodes));
  const original = structuredClone(graph);
  for (const edit of [
    (g) => (g.nodes[0].position.y += 12),
    (g) => (g.nodes[0].width = 410),
    (g) => (g.nodes[0].style = { height: 712 }),
    (g) => (g.nodes[0].origin = [0.5, 0.5]),
    (g) =>
      (g.nodes[0].extent = [
        [0, 0],
        [520, 720],
      ]),
    (g) => (g.nodes[0].parentNode = g.nodes[1].id),
    (g) => delete g.layout,
    (g) => (g.studioForm = defaultForm),
    (g) => (g.layout.algorithm = 'future-layout'),
  ]) {
    const authored = structuredClone(graph);
    edit(authored);
    const result = await read(authored);
    assert.equal(result.measureLayout, false);
    assert.deepEqual(
      result.snapshot.nodes.map((n) => n.position),
      authored.nodes.map((n) => n.position),
    );
  }
  const packaged = await read({ graph, restore: { formSnapshot: defaultForm } });
  assert.equal(packaged.measureLayout, false);
  assert.deepEqual(graph, original);
});

test('a generated import measures behind Preparing workflow and cannot clear another tab’s transition', async () => {
  const { openImportedWorkflow } = await server.ssrLoadModule('/src/workflow/readWorkflowJson.ts');
  const backend = process.env.MODIFF_BACKEND_DIR || path.join(ROOT, '..', 'MoDiff');
  const graph = JSON.parse(
    readFileSync(path.join(backend, 'data/graphs/studio/ace-step-audio-pipeline/audio-repaint.json'), 'utf8'),
  );
  const previousFrame = window.requestAnimationFrame;
  try {
    const frame = new Promise((resolve) => {
      window.requestAnimationFrame = (callback) => {
        resolve(callback);
        return 1;
      };
    });
    const open = openImportedWorkflow(
      () => graph,
      'ACE repaint',
      'audio-repaint.json',
      'default',
      studio.getState().createWorkflowTab,
    );
    const checkGeometry = await frame;
    assert.equal(studio.getState().canvasTransition.workflowTabId, studio.getState().activeWorkflowTabId);
    assert.equal(studio.getState().canvasTransition.type, 'task_graph_building');
    const other = studio.getState().createWorkflowTab('Another document');
    const preparing = { type: 'task_graph_building', workflowTabId: other, startedAt: Date.now(), keepLauncher: false };
    studio.getState().setCanvasTransition(preparing);
    checkGeometry();
    assert.equal(await open, false);
    assert.equal(studio.getState().canvasTransition, preparing);
  } finally {
    studio.getState().setCanvasTransition(null);
    window.requestAnimationFrame = previousFrame;
  }
});

test('rapid file imports open in gesture order and a bad file does not block the next one', async () => {
  const { openWorkflowFile } = await server.ssrLoadModule('/src/workflow/readWorkflowJson.ts');
  const content = JSON.stringify({ nodes: [], edges: [], studioForm: defaultForm });
  let releaseRead;
  const firstRead = new Promise((resolve) => {
    releaseRead = resolve;
  });
  const opened = [];
  const create = (title, ...args) => {
    opened.push(title);
    return studio.getState().createWorkflowTab(title, ...args);
  };
  const first = openWorkflowFile({ name: 'Slow.json', text: () => firstRead }, 'default', create);
  const bad = openWorkflowFile({ name: 'Bad.json', text: async () => 'wrong' }, 'default', create);
  const rejected = assert.rejects(bad, /Bad\.json.*invalid JSON.*workflow file/u);
  const last = openWorkflowFile({ name: 'Fast.json', text: async () => content }, 'default', create);
  await new Promise((resolve) => setImmediate(resolve));
  releaseRead(content);
  assert.deepEqual(await Promise.all([first, rejected, last]), [true, undefined, true]);
  assert.deepEqual(opened, ['Slow', 'Fast']);
});

test('an unfinished file read cannot replace the document selected in the meantime', async () => {
  const { openWorkflowFile } = await server.ssrLoadModule('/src/workflow/readWorkflowJson.ts');
  const started = Promise.withResolvers();
  const contents = Promise.withResolvers();
  const opened = openWorkflowFile(
    {
      name: 'Slow.json',
      text: () => {
        started.resolve();
        return contents.promise;
      },
    },
    'default',
    studio.getState().createWorkflowTab,
  );
  const queued = openWorkflowFile(
    { name: 'Queued.json', text: async () => '{"nodes":[],"edges":[]}' },
    'default',
    studio.getState().createWorkflowTab,
  );
  await started.promise;
  const other = studio.getState().createWorkflowTab('User selection');
  contents.resolve('{"nodes":[],"edges":[]}');
  assert.equal(await opened, false);
  assert.equal(await queued, false);
  assert.equal(studio.getState().activeWorkflowTabId, other);
});

function tab(id) {
  return studio.getState().workflowTabs.find((x) => x.id === id);
}
function response(value) {
  return new Response(JSON.stringify(value), { headers: { 'Content-Type': 'application/json' } });
}
function record(t) {
  return { ...t, revision: 1 };
}

for (const mode of [
  'text_to_video_with_audio',
  'first_last_frame_to_video_with_audio',
  'reference_to_video_with_audio',
])
  test(`Pika saved forms retain model and authored values through ${mode} restore`, () => {
    const form = {
      ...defaultForm,
      modelType: 'PikaH3FlexModularPipeline',
      mode,
      prompt: 'Keep this authored reference and sound description.',
      seed: 713,
      width: 832,
      height: 480,
      numFrames: 124,
      fps: 24,
      resourceMode: 'expert',
      autoOffload: true,
      offloadMode: 'group_disk',
    };
    const id = studio.getState().createWorkflowTab(
      'Saved Pika candidate',
      {
        nodes: [],
        edges: [],
        viewport: { x: 0, y: 0, zoom: 1 },
        studioForm: form,
        selectedMode: mode,
        activeTemplateId: null,
        studioGraphBinding: null,
      },
      'manual',
      undefined,
      'restore',
    );
    const saved = structuredClone(tab(id));
    assert.equal(saved.snapshot.studioForm.modelType, form.modelType);
    studio.setState({ workflowTabs: [], activeWorkflowTabId: id });
    studio.getState().mergeBackendWorkflow(record(saved));
    studio.getState().hydrateActiveWorkflowCanvas();
    for (const field of ['modelType', 'mode', 'prompt', 'seed', 'width', 'height', 'numFrames', 'fps', 'offloadMode'])
      assert.deepEqual(studio.getState().form[field], form[field], field);
  });

test('a restored media tab cannot replay the old player URL on its way off the canvas', () => {
  for (const kind of ['image', 'audio', 'video']) {
    const graph = ordinaryImageSnapshot('modules.ImageOperations', 'ProcessImage', 'expert');
    const operation = graph.nodes.find((node) => node.id === 'operation');
    operation.data.params.preview = {
      type: 'url',
      display: 'ui_' + kind,
      value: ['/cache/expired/previous'],
      artifacts: [{ url: '/cache/expired/previous' }],
    };
    const original = structuredClone(graph);
    studio.getState().restoreWorkflowFromOutput({
      id: 'retained-' + kind,
      prompt: 'Retained preview',
      displayType: kind,
      nodeId: 'operation',
      fieldKey: 'preview',
      backendMediaPath: '@data/studio/outputs/retained-' + kind + '_item_00.bin',
      graphSnapshot: graph,
      formSnapshot: graph.studioForm,
    });
    const restored = tab(studio.getState().activeWorkflowTabId).snapshot;
    const params = restored.nodes.find((node) => node.id === 'operation').data.params;
    assert.equal(params.preview.value, null);
    assert.equal(params.preview.artifacts, undefined);
    assert.deepEqual(params.images, operation.data.params.images);
    assert.deepEqual(graph, original);
  }
});

function ordinaryImageSnapshot(module, action, resourceMode) {
  const node = (id, module, action, params) => ({
    id,
    type: 'custom',
    position: { x: 40, y: 80 },
    data: { type: 'custom', module, action, label: action, params },
  });
  const studioForm = { ...defaultForm, resourceMode, prompt: 'Saved form summary' };
  if (resourceMode === undefined) delete studioForm.resourceMode;
  return {
    nodes: [
      node('source', 'modules.Image', 'Load', { image: { type: 'image', display: 'output', isConnected: true } }),
      node('operation', module, action, {
        operation: { type: 'string', value: 'image_upscale' },
        images: { type: 'image', display: 'input', isConnected: true },
        output: { type: 'image', display: 'output', isConnected: false },
      }),
      node('model', 'modules.ModularDiffusers', 'ModelsLoader', {
        model_type: { type: 'string', value: 'SyntheticPipeline' },
        dtype: { type: 'string', value: 'bfloat16' },
        device: { type: 'string', value: 'cpu' },
        offload_mode: { type: 'string', value: 'none' },
        auto_offload: { type: 'boolean', value: false },
      }),
      node('prompt', 'modules.ModularDiffusers', 'EncodePrompt', {
        prompt: { type: 'string', value: 'Current graph caption' },
      }),
    ],
    edges: [
      { id: 'source-wire', source: 'source', sourceHandle: 'image', target: 'operation', targetHandle: 'images' },
    ],
    viewport: { x: -20, y: 30, zoom: 0.75 },
    studioForm,
    selectedMode: studioForm.mode,
    studioGraphBinding: null,
    activeTemplateId: null,
    sourceOutputId: null,
  };
}

test('saved and imported Automatic forms retain authored precision and offload through restore', async (t) => {
  const previousFlow = flow.getState();
  const previousStudio = studio.getState();
  const previousFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => assert.fail('Document restore cannot execute or replan a model.');
    for (const [modelType, mode, offloadMode, dtype] of [
      ['Flux2KleinPipeline', 'multi_image_reference_edit', 'group_cpu', 'float16'],
      ['Flux2KleinPipeline', 'multi_image_reference_edit', 'group_disk', 'bfloat16'],
      ['LTXVideoPipeline', 'video_to_video', 'group_cpu', 'float32'],
      ['WanTI2VPipeline', 'text_to_video', 'none', 'bfloat16'],
    ]) {
      await t.test(`${modelType}: ${offloadMode}/${dtype}`, async () => {
        studio.setState({ workflowTabs: [], activeWorkflowTabId: null });
        const form = {
          ...defaultForm,
          modelType,
          mode,
          prompt: 'Keep this authored Automatic recipe.',
          resourceMode: 'auto',
          dtype,
          quantizationMode: 'none',
          device: 'cuda:0',
          autoOffload: offloadMode !== 'none',
          offloadMode,
        };
        const snapshot = {
          nodes: [],
          edges: [],
          studioForm: form,
          selectedMode: mode,
          studioGraphBinding: null,
          activeTemplateId: null,
          sourceOutputId: null,
        };
        const original = structuredClone(snapshot);
        const parsed = packages.parseWorkflowPackage(packages.buildWorkflowPackage({ form, graph: snapshot }));
        assert(parsed);
        const id = studio.getState().createWorkflowTab('Authored Automatic document', parsed.snapshot, 'import');
        const assertForm = () => {
          assert.deepEqual(tab(id).snapshot.studioForm, form);
          assert.deepEqual(studio.getState().form, form);
        };
        assertForm();
        studio.getState().createWorkflowTab('Unrelated draft');
        studio.getState().switchWorkflowTab(id);
        assertForm();
        const saved = structuredClone({ ...tab(id), dirty: false, intent: 'saved', backendRevision: 1 });
        studio.setState({ workflowTabs: [], activeWorkflowTabId: id });
        studio.getState().mergeBackendWorkflow({ ...saved, revision: 1 });
        studio.getState().hydrateActiveWorkflowCanvas();
        assertForm();
        const persisted = studio.persist.getOptions().partialize(studio.getState());
        storage.setItem('modiff.studio', JSON.stringify({ state: persisted, version: 0 }));
        await studio.persist.rehydrate();
        assertForm();
        assert.deepEqual(snapshot, original);
      });
    }
  } finally {
    globalThis.fetch = previousFetch;
    flow.setState(previousFlow);
    studio.setState(previousStudio);
  }
});

test('ordinary image document normalization preserves memory policy through import, switching and hydration', async (t) => {
  const previousFlow = flow.getState();
  const previousStudio = studio.getState();
  const previousFetch = globalThis.fetch;
  const wire = (edge) => [edge.id, edge.source, edge.sourceHandle, edge.target, edge.targetHandle];
  try {
    globalThis.fetch = async () => assert.fail('Document normalization must not dispatch a request.');
    for (const [module, action] of [
      ['modules.ImageOperations', 'ProcessImage'],
      ['modules.DiffusersImage', 'LoadPipeline'],
      ['modules.Spandrel', 'Upscaler'],
    ]) {
      for (const [label, value, expected] of [
        ['Custom', 'expert', 'expert'],
        ['Automatic', 'auto', 'auto'],
        ['legacy manual', 'manual', 'expert'],
        ['absent', undefined, 'auto'],
        ['invalid', 'unrecognized-policy', 'auto'],
      ]) {
        await t.test(`${action}: ${label}`, () => {
          studio.setState({ workflowTabs: [], activeWorkflowTabId: null });
          const snapshot = ordinaryImageSnapshot(module, action, value);
          const original = structuredClone(snapshot);
          const id = studio.getState().createWorkflowTab('Saved image graph', snapshot, 'import');
          const assertDocument = (expectedPrompt = 'Current graph caption') => {
            const saved = tab(id).snapshot;
            assert.equal(saved.studioForm.resourceMode, expected);
            assert.equal(studio.getState().form.resourceMode, expected);
            assert.equal(
              saved.studioForm.prompt,
              expectedPrompt,
              'Explicit import infers a summary; passive hydration retains the saved form.',
            );
            assert.equal(saved.studioGraphBinding, null);
            assert.deepEqual(
              saved.nodes.map(({ id, data }) => [id, data.params]),
              snapshot.nodes.map(({ id, data }) => [id, data.params]),
            );
            assert.deepEqual(saved.edges.map(wire), snapshot.edges.map(wire));
            assert.deepEqual(saved.viewport, snapshot.viewport);
          };
          assertDocument();
          studio.getState().createWorkflowTab('Another document');
          studio.getState().switchWorkflowTab(id);
          assertDocument();
          studio.setState({ workflowTabs: [], activeWorkflowTabId: id });
          studio.getState().mergeBackendWorkflow({
            id,
            title: 'Saved image graph',
            source: 'import',
            createdAt: 1,
            updatedAt: 2,
            revision: 1,
            snapshot,
          });
          assertDocument('Saved form summary');
          assert.deepEqual(snapshot, original, 'Normalization cannot mutate the input document.');
        });
      }
    }
  } finally {
    globalThis.fetch = previousFetch;
    flow.setState(previousFlow);
    studio.setState(previousStudio);
  }
});

test('fresh ordinary graph inference still defaults to Automatic without a saved memory choice', async () => {
  const inference = await server.ssrLoadModule('/src/studio/workflowInference.ts');
  const snapshot = ordinaryImageSnapshot('modules.ImageOperations', 'ProcessImage', 'expert');
  assert.equal(inference.inferStudioFormFromWorkflow(snapshot.nodes, snapshot.studioForm).resourceMode, 'auto');
});

test('an exact SDXL direct task keeps its own model identity despite a same-checkpoint modular form', async () => {
  const { workflowSnapshotFromGraph, restoreReviewedDirectImageModelType } = await server.ssrLoadModule(
    '/src/studio/workflowInference.ts',
  );
  const { useNodesStore } = await server.ssrLoadModule('/src/stores/useNodeStore.ts');
  const originalRegistry = useNodesStore.getState();
  const selection = { source: 'hub', value: 'stabilityai/stable-diffusion-xl-base-1.0' };
  const routes = [
    ['edit_image', 'Edit', 'diffusersImageEdit', 'StableDiffusionXLImg2ImgPipeline'],
    ['inpaint', 'Inpaint', 'diffusersImageInpaint', 'StableDiffusionXLInpaintPipeline'],
  ];
  useNodesStore.setState({
    studioModelCapabilitiesAuthoritative: true,
    studioExecutionSpecInvalid: false,
    studioModelCapabilities: [
      {
        modelType: 'StableDiffusionXLPipeline',
        studioExecutionSpecs: routes.map(([mode, action, role, pipelineClass]) => ({
          modelType: 'StableDiffusionXLPipeline',
          mode,
          pipelineClass,
          defaultRepo: selection.value,
          loaderModule: 'modules.DiffusersImage',
          loaderAction: 'LoadPipeline',
          executionPath: 'direct-diffusers-image',
          roles: [[role, `modules.DiffusersImage.${action}`]],
          edges: [['diffusersImagePipeline', 'pipeline', role, 'pipeline']],
        })),
      },
    ],
  });
  try {
    for (const [mode, action, role, pipelineClass] of routes) {
      const form = { ...defaultForm, mode, modelType: 'StableDiffusionXLModularPipeline' };
      const graph = ordinaryImageSnapshot('modules.DiffusersImage', action, 'expert');
      const loader = graph.nodes.find((node) => node.id === 'model');
      const consumer = graph.nodes.find((node) => node.id === 'operation');
      Object.assign(loader.data, {
        module: 'modules.DiffusersImage',
        action: 'LoadPipeline',
        studioOwned: true,
        studioRole: 'diffusersImagePipeline',
        params: {
          model_id: { value: selection },
          pipeline_class: { value: pipelineClass },
          mode: { value: mode },
        },
      });
      Object.assign(consumer.data, {
        studioOwned: true,
        studioRole: role,
        params: { image_contract: { value: { pipelineClass, mode } } },
      });
      graph.edges.push({
        id: 'model-wire',
        source: 'model',
        sourceHandle: 'pipeline',
        target: 'operation',
        targetHandle: 'pipeline',
      });
      const original = structuredClone(graph);
      const reopened = workflowSnapshotFromGraph(graph, 'default', form);
      assert.equal(reopened.studioForm.modelType, 'StableDiffusionXLPipeline');
      assert.equal(reopened.studioForm.mode, mode);
      assert.deepEqual(restoreReviewedDirectImageModelType(graph.nodes, graph.edges, form), {
        ...form,
        modelType: 'StableDiffusionXLPipeline',
      });
      assert.deepEqual(graph, original);
      assert.equal(restoreReviewedDirectImageModelType(graph.nodes, [], form), form);
      const authored = { ...form, modelType: 'StableDiffusionXLInstructPix2PixPipeline' };
      assert.equal(restoreReviewedDirectImageModelType(graph.nodes, graph.edges, authored), authored);
      loader.data.module = 'modules.ModularDiffusers';
      loader.data.action = 'ModelsLoader';
      assert.equal(restoreReviewedDirectImageModelType(graph.nodes, graph.edges, form), form);
    }
  } finally {
    useNodesStore.setState(originalRegistry);
  }
});

test('passive ordinary image restore preserves the complete saved form and does not autosave an inferred summary', async (t) => {
  const previousFlow = flow.getState();
  const previousStudio = studio.getState();
  const previousFetch = globalThis.fetch;
  try {
    for (const [module, action] of [
      ['modules.ImageOperations', 'ProcessImage'],
      ['modules.DiffusersImage', 'LoadPipeline'],
      ['modules.Spandrel', 'Upscaler'],
      ['modules.HuggingFaceTransformers', 'LoadDepthEstimationModel'],
      ['modules.HuggingFaceTransformers', 'LoadImageTextToTextModel'],
    ]) {
      for (const transition of ['switch', 'close', 'backend hydration', 'reload']) {
        await t.test(`${action}: ${transition}`, async () => {
          studio.setState({ workflowTabs: [], activeWorkflowTabId: null });
          const snapshot = ordinaryImageSnapshot(module, action, 'expert');
          snapshot.nodes[1].data.params.operation.value = 'image_stitch';
          snapshot.nodes[1].data.retainedAuthoring = { version: 3, labels: ['keep', 'unchanged'] };
          const id = studio.getState().createWorkflowTab('Retained ordinary document', snapshot, 'import');
          // Author after explicit import so the retained form deliberately differs
          // from the existing graph-derived summary, as in the Linux reproduction.
          studio.getState().updateForm({
            ...defaultForm,
            resourceMode: 'expert',
            prompt: 'Keep this authored form summary',
            negativePrompt: 'Retained negative caption',
            dtype: 'float16',
            device: 'cuda:0',
            autoOffload: true,
            offloadMode: 'group_disk',
            steps: 17,
            guidanceScale: 6.25,
            seed: 123,
            randomSeed: false,
            width: 768,
            height: 512,
            aspectRatio: 'custom',
            referenceImages: ['images/retained-reference.png'],
          });
          studio.getState().saveActiveWorkflowTab(true);
          const original = structuredClone({ ...tab(id), dirty: false, intent: 'saved', backendRevision: 2 });
          studio.setState({ workflowTabs: [structuredClone(original)] });
          sync.markBackendWorkflow(original);
          const requests = [];
          globalThis.fetch = async (url, options) => {
            requests.push([String(url), options?.method ?? 'GET']);
            return response(record(tab(id)));
          };

          if (transition === 'switch' || transition === 'close') {
            const otherId = studio.getState().createWorkflowTab('Another document');
            const other = structuredClone(tab(otherId));
            if (transition === 'switch') studio.getState().switchWorkflowTab(id);
            else studio.getState().closeWorkflowTab(otherId);
            if (transition === 'switch') assert.deepEqual(tab(otherId), other, 'Unrelated tab remains exact.');
          } else if (transition === 'backend hydration') {
            studio.setState({ workflowTabs: [], activeWorkflowTabId: id });
            studio.getState().mergeBackendWorkflow({ ...original, revision: 2 });
          } else {
            const persisted = studio.persist.getOptions().partialize(studio.getState());
            storage.setItem('modiff.studio', JSON.stringify({ state: persisted, version: 0 }));
            await studio.persist.rehydrate();
          }

          assert.deepEqual(studio.getState().form, original.snapshot.studioForm);
          assert.equal(studio.getState().selectedMode, original.snapshot.selectedMode);
          studio.getState().saveActiveWorkflowTab(true);
          assert.deepEqual(tab(id).snapshot, original.snapshot, 'Passive checkpoint retains the complete snapshot.');
          assert.equal(tab(id).dirty, false, 'Passive restore is not an authored edit.');
          sync.queueWorkflowPut(tab(id), (error) => assert.fail(String(error)));
          await new Promise(setImmediate);
          assert.deepEqual(requests, [], 'The autosave chain must not PUT a replacement summary.');
        });
      }
    }
  } finally {
    globalThis.fetch = previousFetch;
    flow.setState(previousFlow);
    studio.setState(previousStudio);
  }
});

test('saved ordinary image copies and output restores preserve their authored form', async (t) => {
  const previousFlow = flow.getState();
  const previousStudio = studio.getState();
  try {
    for (const [module, action] of [
      ['modules.ImageOperations', 'ProcessImage'],
      ['modules.DiffusersImage', 'LoadPipeline'],
      ['modules.Spandrel', 'Upscaler'],
    ]) {
      for (const source of ['manual', 'gallery']) {
        await t.test(`${action}: ${source}`, () => {
          studio.setState({ workflowTabs: [], activeWorkflowTabId: null });
          const snapshot = ordinaryImageSnapshot(module, action, 'expert');
          snapshot.studioForm = {
            ...snapshot.studioForm,
            prompt: 'Keep the saved copy caption',
            seed: 123,
            randomSeed: false,
            width: 768,
            height: 512,
            aspectRatio: 'custom',
          };
          const original = structuredClone(snapshot);
          if (source === 'manual') {
            // Both Save As and My workflows Duplicate pass this explicit source.
            studio.getState().createWorkflowTab('Saved workflow copy', snapshot, 'manual');
          } else {
            studio.getState().restoreWorkflowFromOutput({
              id: 'retained-output',
              prompt: snapshot.studioForm.prompt,
              formSnapshot: snapshot.studioForm,
              graphSnapshot: snapshot,
            });
          }
          const restored = tab(studio.getState().activeWorkflowTabId).snapshot;
          assert.deepEqual(restored.studioForm, original.studioForm);
          assert.equal(restored.selectedMode, original.studioForm.mode);
          assert.deepEqual(restored.nodes, original.nodes);
          assert.deepEqual(restored.edges, original.edges);
          assert.deepEqual(snapshot, original, 'Copy and restore cannot mutate their source snapshot.');
        });
      }
    }
  } finally {
    flow.setState(previousFlow);
    studio.setState(previousStudio);
  }
});

test('legacy ordinary output restores still infer a missing or unrecognized original form', async (t) => {
  const previousFlow = flow.getState();
  const previousStudio = studio.getState();
  try {
    for (const [module, action] of [
      ['modules.ImageOperations', 'ProcessImage'],
      ['modules.DiffusersImage', 'LoadPipeline'],
      ['modules.Spandrel', 'Upscaler'],
    ]) {
      for (const formSnapshot of [undefined, { mode: 'unknown-mode', modelType: 'unknown-model' }]) {
        await t.test(`${action}: ${formSnapshot ? 'unrecognized' : 'missing'}`, () => {
          studio.setState({ workflowTabs: [], activeWorkflowTabId: null });
          const graphSnapshot = ordinaryImageSnapshot(module, action, 'expert');
          studio.getState().restoreWorkflowFromOutput({
            id: 'legacy-output',
            prompt: '',
            formSnapshot,
            graphSnapshot,
          });
          const form = studio.getState().form;
          assert.equal(form.prompt, 'Current graph caption');
          assert.equal(tab(studio.getState().activeWorkflowTabId).source, 'gallery');
        });
      }
    }
  } finally {
    flow.setState(previousFlow);
    studio.setState(previousStudio);
  }
});

test('legacy ordinary snapshots without a recognized form still infer their graph summary', async (t) => {
  const previousFlow = flow.getState();
  const previousStudio = studio.getState();
  try {
    for (const supplied of [undefined, { mode: 'unknown-mode', modelType: 'unknown-model' }]) {
      await t.test(supplied ? 'unrecognized legacy form' : 'bare graph', () => {
        const snapshot = ordinaryImageSnapshot('modules.ImageOperations', 'ProcessImage', 'expert');
        if (supplied) snapshot.studioForm = supplied;
        else delete snapshot.studioForm;
        delete snapshot.selectedMode;
        studio.setState({ workflowTabs: [], activeWorkflowTabId: 'legacy-image' });
        studio.getState().mergeBackendWorkflow({
          id: 'legacy-image',
          title: 'Legacy image graph',
          source: 'import',
          createdAt: 1,
          updatedAt: 2,
          revision: 1,
          snapshot,
        });
        assert.equal(studio.getState().form.modelType, 'BuiltinImageOperation');
        assert.equal(studio.getState().form.mode, 'image_upscale');
        assert.equal(studio.getState().form.prompt, 'Current graph caption');
        assert.equal(studio.getState().graphBinding, null);
      });
    }
  } finally {
    flow.setState(previousFlow);
    studio.setState(previousStudio);
  }
});

test('restored selectedMode remains the existing mirror of its saved form mode', () => {
  const previousFlow = flow.getState();
  const previousStudio = studio.getState();
  try {
    const id = studio
      .getState()
      .createWorkflowTab(
        'Legacy mode mirror',
        ordinaryImageSnapshot('modules.ImageOperations', 'ProcessImage', 'expert'),
        'import',
      );
    const original = structuredClone(tab(id));
    original.snapshot.selectedMode = 'text_to_image';
    assert.notEqual(original.snapshot.selectedMode, original.snapshot.studioForm.mode);
    studio.setState({ workflowTabs: [], activeWorkflowTabId: id });
    studio.getState().mergeBackendWorkflow({ ...original, revision: 2 });
    assert.deepEqual(tab(id).snapshot.studioForm, original.snapshot.studioForm);
    assert.equal(studio.getState().selectedMode, original.snapshot.studioForm.mode);
    assert.equal(tab(id).snapshot.selectedMode, original.snapshot.studioForm.mode);
  } finally {
    flow.setState(previousFlow);
    studio.setState(previousStudio);
  }
});

test('explicit ordinary model, task and form edits still persist through the autosave chain', async () => {
  const previousFlow = flow.getState();
  const previousStudio = studio.getState();
  const previousFetch = globalThis.fetch;
  try {
    const id = studio
      .getState()
      .createWorkflowTab(
        'Editable ordinary document',
        ordinaryImageSnapshot('modules.ImageOperations', 'ProcessImage', 'expert'),
        'import',
      );
    studio.getState().saveActiveWorkflowTab(false);
    sync.markBackendWorkflow(tab(id));
    const originalGraph = structuredClone({ nodes: tab(id).snapshot.nodes, edges: tab(id).snapshot.edges });
    const requests = [];
    globalThis.fetch = async (_url, options) => {
      requests.push(JSON.parse(options.body));
      return response({ ...record(tab(id)), revision: 2 });
    };
    studio.getState().updateForm({
      modelType: 'BuiltinImageOperation',
      mode: 'image_stitch',
      prompt: 'An intentional new caption',
      seed: 987,
      steps: 23,
    });
    studio.getState().saveActiveWorkflowTab(true);
    const authoredForm = structuredClone(studio.getState().form);
    sync.queueWorkflowPut(tab(id), (error) => assert.fail(String(error)));
    await new Promise(setImmediate);
    assert.equal(requests.length, 1);
    assert.deepEqual(requests[0].snapshot.studioForm, authoredForm);
    assert.equal(requests[0].snapshot.studioForm.mode, 'image_stitch');
    assert.equal(requests[0].snapshot.selectedMode, 'image_stitch');
    assert.deepEqual({ nodes: tab(id).snapshot.nodes, edges: tab(id).snapshot.edges }, originalGraph);
    assert.equal(tab(id).dirty, false);
  } finally {
    globalThis.fetch = previousFetch;
    flow.setState(previousFlow);
    studio.setState(previousStudio);
  }
});

test('a genuinely new tab skips its first GET and consumes its marker before the ordinary PUT', async () => {
  const id = studio.getState().createWorkflowTab();
  const t = tab(id);
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push([String(url), options?.method ?? 'GET']);
    assert.equal(origin.isFreshWorkflowId(id), false);
    return response(record(t));
  };
  assert.equal(origin.isFreshWorkflowId(id), true);
  assert.equal(await sync.readWorkflowForHydration(t), null);
  assert.deepEqual(calls, []);
  await sync.saveDetachedWorkflowNow(t);
  assert.deepEqual(
    calls.map((x) => x[1]),
    ['PUT'],
  );
  assert.equal(origin.isFreshWorkflowId(id), false);
});

test('restored legacy revision-zero/source-new documents still read remote authority', async () => {
  studio.getState().ensureWorkflowTabs();
  const fresh = tab(studio.getState().activeWorkflowTabId);
  const restored = { ...fresh, id: 'restored-document', backendRevision: 0, source: 'new' };
  studio.setState({ workflowTabs: [restored], activeWorkflowTabId: restored.id });
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push(options?.method ?? 'GET');
    return response({ ...record(restored), title: 'Actual remote title' });
  };
  assert.equal(origin.isFreshWorkflowId(restored.id), false);
  assert.equal((await sync.readWorkflowForHydration(restored)).title, 'Actual remote title');
  assert.deepEqual(calls, ['GET']);
});

test('lost PUT response consumes fresh authority so retry reads the document the server may have saved', async () => {
  const id = studio.getState().createWorkflowTab();
  const t = tab(id);
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push(options?.method ?? 'GET');
    if (options?.method === 'PUT') throw new TypeError('PUT response lost after server save');
    return response({ ...record(t), title: 'Saved by first PUT' });
  };
  assert.equal(await sync.readWorkflowForHydration(t), null);
  await assert.rejects(sync.saveDetachedWorkflowNow(t), /PUT response lost/);
  assert.equal(origin.isFreshWorkflowId(id), false);
  assert.equal((await sync.readWorkflowForHydration(t)).title, 'Saved by first PUT');
  assert.deepEqual(calls, ['PUT', 'GET']);
});

test('cancel before first PUT retains fresh authority; aborted dispatch makes StrictMode retry read', async () => {
  const id = studio.getState().createWorkflowTab();
  const t = tab(id);
  const abort = new AbortController();
  abort.abort();
  assert.equal(await sync.readWorkflowForHydration(t, abort.signal), null);
  assert.equal(origin.isFreshWorkflowId(id), true);
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push(options?.method ?? 'GET');
    if (options?.method === 'PUT') throw new DOMException('Page lifecycle ended', 'AbortError');
    return response(record(t));
  };
  await assert.rejects(sync.saveDetachedWorkflowNow(t));
  await sync.readWorkflowForHydration(t);
  assert.deepEqual(calls, ['PUT', 'GET']);
});

test('all three fresh creation paths mark IDs, while closing, deletion and acknowledgement clear them', () => {
  studio.getState().ensureWorkflowTabs();
  const first = studio.getState().activeWorkflowTabId;
  assert.equal(origin.isFreshWorkflowId(first), true);
  studio.getState().closeWorkflowTab(first);
  const replacement = studio.getState().activeWorkflowTabId;
  assert.notEqual(replacement, first);
  assert.equal(origin.isFreshWorkflowId(first), false);
  assert.equal(origin.isFreshWorkflowId(replacement), true);
  const created = studio.getState().createWorkflowTab();
  assert.equal(origin.isFreshWorkflowId(created), true);
  sync.markBackendWorkflow(tab(created));
  assert.equal(origin.isFreshWorkflowId(created), false);
  sync.forgetBackendWorkflow(replacement);
  assert.equal(origin.isFreshWorkflowId(replacement), false);
});

test('a restored current-document ID never acquires freshness from backendRevision or local serialization', () => {
  const id = studio.getState().createWorkflowTab();
  const serialized = JSON.stringify(tab(id));
  origin.forgetFreshWorkflowId(id);
  const restored = JSON.parse(serialized);
  studio.setState({ workflowTabs: [restored], activeWorkflowTabId: id });
  assert.equal(origin.isFreshWorkflowId(id), false);
  assert.equal(serialized.includes('FreshWorkflow'), false);
});

for (const scenario of [
  { name: 'bare graph without viewport', format: 'graph', expected: { x: 0, y: 0, zoom: 1 } },
  { name: 'saved snapshot without viewport', format: 'snapshot' },
  { name: 'normal export package without viewport', format: 'package' },
  { name: 'saved snapshot with a valid viewport', format: 'snapshot', viewport: { x: -50, y: 80, zoom: 0.6 } },
  { name: 'saved snapshot with null viewport', format: 'snapshot', viewport: null },
  { name: 'saved snapshot with invalid zoom', format: 'snapshot', viewport: { x: 10, y: 20, zoom: 0 } },
]) {
  test(`workflow import viewport: ${scenario.name} retains the graph and reports success`, async () => {
    const previousFlow = flow.getState();
    const previousStudio = studio.getState();
    const previousFetch = globalThis.fetch;
    const currentViewport = { x: 25, y: -30, zoom: 0.75 };
    const operationAuthoring = {
      schemaVersion: 1,
      operation: { pipelineClass: 'TestPipeline', task: 'edit_image', operationId: 'image.load' },
      authored: ['file'],
    };
    // Import preserves opaque operation provenance; it grants no execution.
    const graph = {
      nodes: [
        {
          id: 'retained-source',
          type: 'custom',
          position: { x: 10, y: 20 },
          data: {
            type: 'custom',
            module: 'modules.Image',
            action: 'Load',
            label: 'Retained source',
            params: {
              file: { type: 'str', display: 'filebrowser', value: ['images/retained.png'] },
              device: { type: 'string', value: 'cpu:0', default: 'cpu' },
              image: { type: 'image', display: 'output' },
            },
            operationAuthoring,
          },
        },
        {
          id: 'retained-preview',
          type: 'custom',
          position: { x: 300, y: 20 },
          data: {
            type: 'custom',
            module: 'modules.Image',
            action: 'Preview',
            label: 'Retained preview',
            params: {
              image: { type: 'image', display: 'input' },
              device: { type: 'string', value: 'cpu:0', default: 'cpu' },
            },
          },
        },
      ],
      edges: [
        {
          id: 'retained-wire',
          source: 'retained-source',
          sourceHandle: 'image',
          target: 'retained-preview',
          targetHandle: 'image',
        },
      ],
      ...(Object.hasOwn(scenario, 'viewport') ? { viewport: scenario.viewport } : {}),
    };
    const originalGraph = structuredClone(graph);
    const form = { ...defaultForm, resourceMode: 'expert' };
    const value =
      scenario.format === 'snapshot'
        ? {
            ...graph,
            studioForm: form,
            studioGraphBinding: null,
            selectedMode: form.mode,
            activeTemplateId: null,
            sourceOutputId: null,
          }
        : scenario.format === 'package'
          ? packages.buildWorkflowPackage({ graph, form })
          : graph;
    const requests = [];
    try {
      globalThis.fetch = async (...args) => {
        requests.push(args);
        throw new Error('Import must not dispatch.');
      };
      flow.setState({ nodes: [], edges: [], viewport: { ...currentViewport } });
      studio.setState({ form: { ...studio.getState().form, device: 'cuda:0' } });
      const previousViewport = flow.getState().viewport;
      for (const toast of notifications.getToastItems()) notifications.closeSnackbar(toast.id);
      let handleDrop;
      function ImportProbe() {
        ({ handleDrop } = drops.useWorkflowDrop({
          addNode: () => assert.fail('A workflow import must not insert an unrelated node.'),
          createWorkflowTab: studio.getState().createWorkflowTab,
          edgeType: 'default',
          nodesRegistry: {},
          screenToFlowPosition: (position) => position,
        }));
        return null;
      }
      renderToStaticMarkup(React.createElement(ImportProbe));
      const before = studio.getState().workflowTabs.length;
      await handleDrop({
        preventDefault() {},
        dataTransfer: {
          files: {
            length: 1,
            item: () => new File([JSON.stringify(value)], 'Imported.json', { type: 'application/json' }),
          },
        },
      });
      assert.equal(studio.getState().workflowTabs.length, before + 1);
      assert.deepEqual(
        notifications.getToastItems().map(({ message, variant }) => ({ message, variant })),
        [{ message: 'Workflow opened as a new tab', variant: 'success' }],
      );
      assert.deepEqual(
        flow.getState().nodes.map((node) => node.id),
        graph.nodes.map((node) => node.id),
      );
      assert.deepEqual(flow.getState().nodes[0].data.operationAuthoring, operationAuthoring);
      assert.deepEqual(flow.getState().nodes[0].data.params.file.value, ['images/retained.png']);
      for (const node of flow.getState().nodes) {
        assert.deepEqual(node.data.params.device, graph.nodes.find(({ id }) => id === node.id).data.params.device);
      }
      assert.deepEqual(
        flow.getState().edges.map(({ id, source, sourceHandle, target, targetHandle }) => ({
          id,
          source,
          sourceHandle,
          target,
          targetHandle,
        })),
        graph.edges,
      );
      assert.deepEqual(
        flow.getState().viewport,
        scenario.expected ?? (scenario.viewport?.zoom > 0 ? scenario.viewport : currentViewport),
      );
      assert.notEqual(flow.getState().viewport, previousViewport);
      assert.deepEqual(graph, originalGraph);
      assert.deepEqual(requests, []);
    } finally {
      flow.setState(previousFlow);
      studio.setState(previousStudio);
      globalThis.fetch = previousFetch;
    }
  });
}

test('saved fixed-size image graphs recover the connected checkpoint size and survive a second save', async () => {
  const { fixedImageWorkflowForm } = await server.ssrLoadModule('/src/studio/workflowInference.ts');
  const backend = process.env.MODIFF_BACKEND_DIR || path.join(ROOT, '..', 'MoDiff');
  const read = (route) => JSON.parse(readFileSync(path.join(backend, 'data/graphs/studio', route + '.json'), 'utf8'));
  for (const [route, modelType, size] of [
    ['ddpm-pipeline/unconditional-image', 'DDPMPipeline', 32],
    ['ddim-pipeline/unconditional-image', 'DDIMPipeline', 32],
    ['consistency-model-pipeline/unconditional-image', 'ConsistencyModelPipeline', 64],
    ['hugging-face-any-to-any-model/text-to-image', 'HuggingFaceAnyToAnyModel', 384],
  ]) {
    const graph = read(route);
    const staleForm = { ...defaultForm, width: 1024, height: 1024 };
    const form = fixedImageWorkflowForm(graph.nodes, graph.edges, staleForm);
    assert.equal(form?.modelType, modelType, route);
    assert.deepEqual([form.width, form.height], [size, size]);
    assert.equal(fixedImageWorkflowForm(graph.nodes, [], staleForm), undefined);
    const id = studio.getState().createWorkflowTab(route, { ...graph, studioForm: staleForm }, 'manual');
    studio.getState().saveActiveWorkflowTab(false);
    const saved = studio.getState().workflowTabs.find((t) => t.id === id).snapshot;
    const reopened = studio.getState().createWorkflowTab(route, structuredClone(saved), 'manual');
    const second = studio.getState().workflowTabs.find((t) => t.id === reopened).snapshot;
    assert.deepEqual(
      [second.studioForm.modelType, second.studioForm.width, second.studioForm.height],
      [modelType, size, size],
    );
    assert.deepEqual(second.edges, saved.edges);
    assert.deepEqual(second.nodes, saved.nodes);
    const manualId = 'library-' + modelType;
    studio.getState().mergeBackendWorkflow({
      id: manualId,
      title: route,
      source: 'manual',
      createdAt: 1,
      updatedAt: 2,
      revision: 1,
      snapshot: structuredClone(saved),
    });
    const library = studio.getState().workflowTabs.find((tab) => tab.id === manualId).snapshot;
    assert.deepEqual(library.nodes, saved.nodes, 'Keep each node’s device when reopening My workflows');
    const exported = packages.buildWorkflowPackage({ graph, form: staleForm });
    assert.deepEqual(
      [exported.metadata.studio.modelType, exported.metadata.studio.width, exported.metadata.studio.height],
      [modelType, size, size],
    );

    const loader = graph.nodes.find((n) => n.data.params.model_id);
    loader.data.params.revision.value = '0'.repeat(40);
    assert.equal(fixedImageWorkflowForm(graph.nodes, graph.edges, staleForm), undefined);
  }
  for (const route of ['stable-diffusion-pipeline/text-to-image', 'hugging-face-any-to-any-model/text-generation']) {
    const graph = read(route);
    assert.equal(fixedImageWorkflowForm(graph.nodes, graph.edges, defaultForm), undefined);
  }
});
