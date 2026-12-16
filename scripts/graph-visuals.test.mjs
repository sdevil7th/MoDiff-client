import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Position, ReactFlowProvider } from '@xyflow/react';
import { createServer } from 'vite';
import {
  closeWorkflowBrowser,
  createWorkflowBrowserSessionGuard,
  launchWorkflowBrowser,
  parseWorkflowBrowserBatchSize,
  shouldRecycleWorkflowBrowser,
} from './workflow-library-browser-session.mjs';
import {
  createEphemeralWorkflowRouteHandler,
  installEphemeralWorkflowStorage,
} from './workflow-library-ephemeral-storage.mjs';
import { verifyNoDeadWorkflowNodes } from './workflow-library-dead-nodes.mjs';
import {
  normalizePortableWorkflowDataReference,
  normalizePortableWorkflowFieldState,
} from './workflow-library-contract.mjs';
import {
  compareCanonicalWorkflowRecordIds,
  retainUnselectedCurrentWorkflowRecords,
} from './workflow-library-manifest-state.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

let connectionTypes;
let graphConnectionSurface;
let graphBridge;
let graphFinalization;
let graphFixerModule;
let graphControls;
let graphLayout;
let graphTypedHandle;
let managedControlSync;
let modelSelection;
let modelFieldInstall;
let nodeFactory;
let flowStoreModule;
let nodesStoreModule;
let runReadinessModule;
let runPreparationModule;
let studioStoreModule;
let websocketMessageHandler;
let userBlocksModule;
let server;

before(async () => {
  const storage = new Map();
  globalThis.localStorage = {
    clear: () => storage.clear(),
    getItem: (key) => storage.get(key) ?? null,
    key: (index) => Array.from(storage.keys())[index] ?? null,
    get length() {
      return storage.size;
    },
    removeItem: (key) => storage.delete(key),
    setItem: (key, value) => storage.set(key, String(value)),
  };
  globalThis.window = {
    cancelAnimationFrame: () => {},
    dispatchEvent: () => true,
    localStorage: globalThis.localStorage,
    location: { origin: 'http://127.0.0.1:5191' },
    requestAnimationFrame: (callback) => setTimeout(() => callback(Date.now()), 0),
    setTimeout: globalThis.setTimeout,
  };
  server = await createServer({
    root: ROOT,
    configFile: false,
    logLevel: 'silent',
    optimizeDeps: { entries: [], noDiscovery: true },
    server: { middlewareMode: true, watch: null },
    appType: 'custom',
  });
  connectionTypes = await server.ssrLoadModule('/src/theme/connectionTypes.ts');
  graphConnectionSurface = await server.ssrLoadModule('/src/ui/GraphConnectionSurface.tsx');
  graphBridge = await server.ssrLoadModule('/src/studio/graphBridge.ts');
  graphFinalization = await server.ssrLoadModule('/src/studio/graphFinalization.ts');
  graphFixerModule = {
    ...(await server.ssrLoadModule('/src/studio/graphFixer.ts')),
    ...(await server.ssrLoadModule('/src/studio/graphFixMaterialization.ts')),
  };
  graphControls = await server.ssrLoadModule('/src/ui/GraphControls.tsx');
  graphLayout = await server.ssrLoadModule('/src/workflow/graphLayout.ts');
  graphTypedHandle = await server.ssrLoadModule('/src/ui/GraphTypedHandle.tsx');
  managedControlSync = await server.ssrLoadModule('/src/studio/managedControlSync.ts');
  modelSelection = await server.ssrLoadModule('/src/studio/modelSelection.ts');
  modelFieldInstall = await server.ssrLoadModule('/src/utils/modelFieldInstall.ts');
  nodeFactory = await server.ssrLoadModule('/src/workflow/nodeFactory.ts');
  flowStoreModule = await server.ssrLoadModule('/src/stores/useFlowStore.ts');
  nodesStoreModule = await server.ssrLoadModule('/src/stores/useNodeStore.ts');
  runReadinessModule = await server.ssrLoadModule('/src/studio/runReadiness.ts');
  runPreparationModule = await server.ssrLoadModule('/src/studio/runPreparation.ts');
  studioStoreModule = await server.ssrLoadModule('/src/stores/useStudioStore.ts');
  websocketMessageHandler = await server.ssrLoadModule('/src/stores/websocketMessageHandler.ts');
  userBlocksModule = await server.ssrLoadModule('/src/studio/userBlocks.ts');
});

beforeEach(() => {
  flowStoreModule.useFlowStore.setState({
    nodes: [],
    edges: [],
    viewport: { x: 0, y: 0, zoom: 1 },
    historyPast: [],
    historyFuture: [],
    historyTransaction: null,
    layoutRevision: 0,
  });
  studioStoreModule.useStudioStore.setState({
    blueprints: [],
    workflowTabs: [],
    activeWorkflowTabId: null,
    graphBinding: null,
    graphFinalization: null,
  });
});

after(async () => {
  await server?.close();
});

function node(id, x = 0, y = 0, extras = {}) {
  return {
    id,
    type: extras.type ?? 'custom',
    position: { x, y },
    width: extras.width ?? 240,
    height: extras.height ?? 120,
    parentId: extras.parentId,
    data: {
      type: extras.type ?? 'custom',
      module: 'modules.Test',
      action: id,
      label: id,
      category: 'Test',
      params: extras.params ?? {},
    },
  };
}

function edge(id, source, target, sourceHandle = 'output', targetHandle = 'input') {
  return { id, source, target, sourceHandle, targetHandle, type: 'default' };
}

async function importedCanonicalRecipe(graphPath) {
  const inference = await server.ssrLoadModule('/src/studio/workflowInference.ts');
  const canonical = JSON.parse(fs.readFileSync(path.resolve(ROOT, '../MoDiff/data/graphs', graphPath), 'utf8'));
  const studio = studioStoreModule.useStudioStore;
  const flow = flowStoreModule.useFlowStore;
  const previousStudio = studio.getState();
  const previousFlow = flow.getState();
  const snapshot = inference.workflowSnapshotFromGraph(canonical, 'default', {
    ...previousStudio.form,
    device: 'cuda:0',
  });
  flow.getState().replaceGraph(snapshot);
  studio.setState({
    form: snapshot.studioForm,
    selectedMode: snapshot.selectedMode,
    graphBinding: snapshot.studioGraphBinding,
    autoResourcePlan: null,
  });
  return {
    studio,
    flow,
    recipe: flow.getState().nodes.find((node) => node.data.studioRole === 'diffusersRecipe'),
    restore() {
      studio.setState(previousStudio);
      flow.setState(previousFlow);
    },
  };
}

function graphOwnedRecipeValues(recipe) {
  return Object.fromEntries(
    Object.entries(recipe.data.params)
      .filter(
        ([key, field]) =>
          !['device', 'offload_mode'].includes(key) &&
          (Object.hasOwn(field, 'value') || Object.hasOwn(field, 'default')),
      )
      .map(([key, field]) => [key, field.value ?? field.default]),
  );
}

test('switching only memory to Custom preserves authored Diffusers recipe controls', async () => {
  const fixture = await importedCanonicalRecipe('studio/ddim-pipeline/unconditional-image.json');
  try {
    const authored = graphOwnedRecipeValues(fixture.recipe);
    assert.equal(authored.attention_backend, '_native_math');
    assert.equal(authored.vae_slicing, false);
    assert.equal(authored.vae_tiling, false);
    // The top-bar memory handler changes the form, then calls this same synchronization.
    fixture.studio.getState().updateForm({ resourceMode: 'expert' });
    assert.equal(graphBridge.syncStudioGraphValues(fixture.studio.getState().form), true);
    assert.deepEqual(
      graphOwnedRecipeValues(fixture.flow.getState().nodes.find((node) => node.id === fixture.recipe.id)),
      authored,
      'choosing Custom must retain authored recipe controls which have no corresponding form edit',
    );
  } finally {
    fixture.restore();
  }
});

for (const [kind, graphPath] of [
  ['image', 'studio/ddim-pipeline/unconditional-image.json'],
  ['audio', 'studio/stable-audio-pipeline/text-to-audio.json'],
  ['video', 'studio/cog-video-x-pipeline/text-to-video.json'],
]) {
  test(`Custom reconciliation preserves ${kind} recipe controls and synchronizes explicit form values`, async () => {
    const fixture = await importedCanonicalRecipe(graphPath);
    try {
      for (const [key, value] of Object.entries({
        device_map: 'manual',
        attention_backend: '_native_math',
        attention_components: 'unet',
        vae_slicing: false,
        vae_tiling: false,
        regional_compile: true,
        compile_components: 'unet',
        compile_backend: 'eager',
        compile_mode: 'reduce-overhead',
        compile_fullgraph: true,
        compile_dynamic: true,
        denoiser_cache: 'first_block',
        cache_threshold: 0.2,
        layerwise_casting: true,
        layerwise_casting_components: 'unet',
        layerwise_storage_dtype: 'float8_e5m2',
        layerwise_compute_dtype: 'float32',
        channels_last: true,
        channels_last_components: 'unet',
      })) {
        assert.ok(fixture.recipe.data.params[key], `${kind}: real recipe field ${key}`);
        fixture.flow.getState().setParam(fixture.recipe.id, key, value);
      }
      const authored = graphOwnedRecipeValues(
        fixture.flow.getState().nodes.find((node) => node.id === fixture.recipe.id),
      );
      fixture.studio.getState().updateForm({ resourceMode: 'expert', device: 'cpu:0', offloadMode: 'none' });
      assert.equal(graphBridge.syncStudioGraphValues(fixture.studio.getState().form), true);
      const current = fixture.flow.getState().nodes.find((node) => node.id === fixture.recipe.id);
      assert.deepEqual(graphOwnedRecipeValues(current), authored);
      assert.equal(current.data.params.device.value, 'cpu:0');
      assert.equal(current.data.params.offload_mode.value, 'none');

      fixture.studio.getState().updateForm({ device: 'cuda:0', autoOffload: true, offloadMode: 'model_cpu' });
      assert.equal(graphBridge.syncStudioGraphValues(fixture.studio.getState().form), true);
      const offloaded = fixture.flow.getState().nodes.find((node) => node.id === fixture.recipe.id);
      assert.deepEqual(graphOwnedRecipeValues(offloaded), authored);
      assert.equal(offloaded.data.params.device.value, 'cuda:0');
      assert.equal(offloaded.data.params.offload_mode.value, 'model_cpu');

      fixture.studio.getState().updateForm({ attentionBackend: 'auto' });
      assert.equal(graphBridge.syncStudioGraphValues(fixture.studio.getState().form), true);
      assert.deepEqual(
        graphOwnedRecipeValues(fixture.flow.getState().nodes.find((node) => node.id === fixture.recipe.id)),
        { ...authored, attention_backend: 'auto' },
      );
    } finally {
      fixture.restore();
    }
  });
}

for (const [kind, graphPath] of [
  ['image', 'studio/stable-diffusion-pipeline/text-to-image.json'],
  ['audio', 'studio/stable-audio-pipeline/text-to-audio.json'],
  ['video', 'studio/cog-video-x-pipeline/text-to-video.json'],
]) {
  for (const resourceMode of ['auto', 'expert']) {
    test(`new ${resourceMode} ${kind} graph initializes recipe defaults before later Custom edits`, async () => {
      const fixture = await importedCanonicalRecipe(graphPath);
      const nodeStore = nodesStoreModule.useNodesStore;
      const previousNodes = nodeStore.getState();
      const previousFetch = globalThis.fetch;
      const previousWebSocket = globalThis.WebSocket;
      try {
        const registry = Object.fromEntries(
          fixture.flow
            .getState()
            .nodes.map((node) => [`${node.data.module}.${node.data.action}`, structuredClone(node.data)]),
        );
        const loader = Object.values(registry).find((item) => item.action === 'LoadPipeline');
        const generator = Object.values(registry).find((item) =>
          ['Generate', 'UnconditionalGenerate'].includes(item.action),
        );
        const contractAction = `update_${kind}_contract`;
        // Portable graphs omit executable field actions. Supply the same small
        // declarative contract fixture used by the graph materialization tests.
        loader.params.pipeline_class.onChange = contractAction;
        generator.params.pipeline.onSignal = contractAction;
        if (kind === 'video') generator.params.mode.onChange = contractAction;
        if (kind === 'image') generator.params.prompt = { type: 'string', value: '' };
        nodeStore.setState({
          nodesRegistry: registry,
          studioModelCapabilities: [
            {
              modelType: fixture.studio.getState().form.modelType,
              executionProfiles: [
                {
                  modes: [fixture.studio.getState().form.mode],
                  execution_path: `direct-diffusers-${kind}`,
                },
              ],
            },
          ],
          studioExecutionSpecInvalid: false,
        });
        fixture.flow.setState({ nodes: [], edges: [] });
        const form = { ...fixture.studio.getState().form, resourceMode, attentionBackend: undefined };
        fixture.studio.setState({ form, graphBinding: null, graphFinalization: null, autoResourcePlan: null });
        globalThis.fetch = async (_input, init) => {
          const payload = JSON.parse(String(init?.body));
          assert.equal(payload.fn, contractAction, 'only the isolated fixture contract may be called');
          const flow = fixture.flow.getState();
          const current = flow.nodes.find((item) => item.id === payload.node);
          if (current.data.action === 'LoadPipeline') {
            flow.setParam(
              payload.node,
              'pipeline',
              {
                direction: 'output',
                value: {
                  pipelineClass: current.data.params.pipeline_class.value,
                  mode: form.mode,
                  modes: [form.mode],
                  taskType: generator.params.task_type?.value,
                },
              },
              'signal',
            );
          } else {
            const contract = flow.getParam(payload.node, 'pipeline', 'signal')?.value;
            flow.setParam(payload.node, `${kind}_contract`, contract);
            if (kind === 'audio') flow.setParam(payload.node, 'task_type', contract.taskType);
          }
          return new Response(JSON.stringify({ error: false, nodes: [] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        };
        globalThis.WebSocket = undefined;
        await graphBridge.createOrUpdateStudioGraph(form);
        const recipe = fixture.flow.getState().nodes.find((node) => node.data.studioRole === 'diffusersRecipe');
        assert.ok(recipe);
        assert.notEqual(recipe.id, fixture.recipe.id, 'the initialization path must create a new owner');
        const initialized = graphOwnedRecipeValues(recipe);
        assert.equal(initialized.device_map, 'none');
        assert.equal(initialized.attention_backend, 'auto');
        assert.equal(initialized.attention_components, '');
        assert.equal(initialized.vae_slicing, true);
        const needsVideoTiling =
          resourceMode !== 'expert' ||
          form.offloadMode !== 'none' ||
          form.width * form.height * form.numFrames > 40_000_000;
        assert.equal(initialized.vae_tiling, kind === 'video' ? needsVideoTiling : true);
        assert.equal(initialized.regional_compile, false);
        assert.equal(initialized.denoiser_cache, 'none');
        assert.equal(initialized.layerwise_casting, false);
        assert.equal(initialized.channels_last, false);

        fixture.flow.getState().setParam(recipe.id, 'vae_slicing', false);
        fixture.studio.getState().updateForm({ resourceMode: 'expert' });
        assert.equal(graphBridge.syncStudioGraphValues(fixture.studio.getState().form), true);
        assert.equal(
          fixture.flow.getState().nodes.find((node) => node.id === recipe.id).data.params.vae_slicing.value,
          false,
          'subsequent Custom reconciliation must retain the newly authored value',
        );
      } finally {
        globalThis.fetch = previousFetch;
        globalThis.WebSocket = previousWebSocket;
        nodeStore.setState(previousNodes);
        fixture.restore();
      }
    });
  }
}

test('Auto recipe candidate retains precedence over a stale Custom attention form value', async () => {
  const fixture = await importedCanonicalRecipe('studio/ddim-pipeline/unconditional-image.json');
  try {
    const form = { ...fixture.studio.getState().form, resourceMode: 'auto', attentionBackend: 'auto' };
    const binding = fixture.studio.getState().graphBinding;
    const loader = fixture.flow.getState().nodes.find((item) => item.id === binding.nodes.diffusersImagePipeline);
    const candidate = {
      id: 'recipe-attention-regression',
      executionProfileId: 'ddim:direct',
      modelType: form.modelType,
      mode: form.mode,
      loaderModule: loader.data.module,
      loaderAction: loader.data.action,
      executionPath: 'direct-diffusers-image',
      pipelineClass: loader.data.params.pipeline_class.value,
      modelRepo: 'google/ddpm-cifar10-32',
      modelDependencies: [],
      attentionBackend: '_native_flash',
      regionalCompile: true,
      denoiserCache: 'first_block',
      layerwiseCasting: true,
      channelsLast: true,
    };
    const plan = { schemaVersion: 2, selectedCandidate: candidate, candidates: [structuredClone(candidate)] };
    fixture.studio.setState({ form, autoResourcePlan: plan, autoFieldOverrides: {} });
    assert.equal(studioStoreModule.currentAutoResourcePlanTarget(plan, form, binding), false);
    assert.equal(graphBridge.syncStudioGraphValues(form), true);
    const recipe = fixture.flow.getState().nodes.find((item) => item.id === fixture.recipe.id);
    assert.equal(recipe.data.params.attention_backend.value, candidate.attentionBackend);
    assert.equal(recipe.data.params.regional_compile.value, true);
    assert.equal(recipe.data.params.denoiser_cache.value, 'first_block');
    assert.equal(recipe.data.params.layerwise_casting.value, true);
    assert.equal(recipe.data.params.channels_last.value, true);
  } finally {
    fixture.restore();
  }
});

function managedNode(id, role, extras = {}) {
  const base = node(id, extras.x ?? 0, extras.y ?? 0, { params: extras.params ?? {} });
  return {
    ...base,
    data: {
      ...base.data,
      studioOwned: true,
      studioRole: role,
      executionStatus: extras.executionStatus,
      uiState: extras.uiState,
    },
  };
}

function managedContractNode(id, role, module, action, params) {
  const item = managedNode(id, role, { params });
  item.data.module = module;
  item.data.action = action;
  return item;
}

const FINALIZATION_PROOF_PARAM_KEYS = [
  'type',
  'display',
  'hidden',
  'required',
  'isInput',
  'spawn',
  'optionsSource',
  'min',
  'max',
  'step',
  'dataSource',
  'fieldOptions',
];

function orderedFinalizationProofValue(value) {
  if (Array.isArray(value)) return value.map(orderedFinalizationProofValue);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, entryValue]) => entryValue !== undefined)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, entryValue]) => [key, orderedFinalizationProofValue(entryValue)]),
  );
}

function finalizationProofHash(value) {
  const serialized = JSON.stringify(orderedFinalizationProofValue(value));
  let hash = 0x811c9dc5;
  for (let index = 0; index < serialized.length; index += 1) {
    hash ^= serialized.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return `graph-v1-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

function craftedFinalizationProof(binding, roles) {
  const nodes = flowStoreModule.useFlowStore.getState().nodes;
  const nodeById = new Map(nodes.map((item) => [item.id, item]));
  const fieldSchemaHash = finalizationProofHash({
    nodes: roles.map((role) => {
      const nodeId = binding.nodes[role];
      const item = nodeById.get(nodeId);
      return {
        role,
        id: nodeId,
        module: item?.data.module,
        action: item?.data.action,
        params: Object.fromEntries(
          Object.entries(item?.data.params ?? {})
            .sort(([left], [right]) => left.localeCompare(right))
            .map(([key, param]) => [
              key,
              Object.fromEntries(
                FINALIZATION_PROOF_PARAM_KEYS.map((paramKey) => [paramKey, param[paramKey]]).filter(
                  ([, paramValue]) => paramValue !== undefined,
                ),
              ),
            ]),
        ),
      };
    }),
  });
  const managedNodes = new Set(binding.managedNodeIds);
  const edgeSpecHash = finalizationProofHash(
    flowStoreModule.useFlowStore
      .getState()
      .edges.filter((item) => managedNodes.has(item.source) && managedNodes.has(item.target))
      .map((item) => `${item.source}:${item.sourceHandle ?? ''}->${item.target}:${item.targetHandle ?? ''}`)
      .sort(),
  );
  return { schemaVersion: 2, shapeKey: `${binding.fingerprint}:${roles.join('|')}`, fieldSchemaHash, edgeSpecHash };
}

function controlledFieldSchemaHash(binding) {
  const nodeById = new Map(flowStoreModule.useFlowStore.getState().nodes.map((item) => [item.id, item]));
  return finalizationProofHash(
    binding.managedNodeIds
      .map((nodeId) => {
        const item = nodeById.get(nodeId);
        return [
          nodeId,
          item?.data.studioRole,
          item?.data.module,
          item?.data.action,
          Object.fromEntries(
            Object.entries(item?.data.params ?? {})
              .sort(([left], [right]) => left.localeCompare(right))
              .map(([key, param]) => [
                key,
                Object.fromEntries(
                  FINALIZATION_PROOF_PARAM_KEYS.map((paramKey) => [paramKey, param[paramKey]]).filter(
                    ([, paramValue]) => paramValue !== undefined,
                  ),
                ),
              ]),
          ),
        ];
      })
      .sort(([left], [right]) => String(left).localeCompare(String(right))),
  );
}

function graphContentSnapshot(state) {
  return {
    nodes: state.nodes.map((item) => ({
      id: item.id,
      type: item.type,
      parentId: item.parentId ?? null,
      width: item.width ?? null,
      height: item.height ?? null,
      data: {
        ...item.data,
        params: Object.fromEntries(
          Object.entries(item.data.params ?? {}).map(([key, param]) => {
            const { isConnected: _isConnected, ...authoredParam } = param;
            return [key, authoredParam];
          }),
        ),
      },
    })),
    edges: state.edges.map((item) => {
      const { connectionType: _connectionType, ...authoredData } = item.data ?? {};
      return {
        id: item.id,
        source: item.source,
        sourceHandle: item.sourceHandle ?? null,
        target: item.target,
        targetHandle: item.targetHandle ?? null,
        type: item.type,
        data: authoredData,
      };
    }),
  };
}

function intersects(left, right) {
  const leftSize = graphLayout.graphNodeSize(left);
  const rightSize = graphLayout.graphNodeSize(right);
  return !(
    left.position.x + leftSize.width <= right.position.x ||
    right.position.x + rightSize.width <= left.position.x ||
    left.position.y + leftSize.height <= right.position.y ||
    right.position.y + rightSize.height <= left.position.y
  );
}

function assertSiblingClearance(nodes, fixtureName) {
  const byParent = new Map();
  nodes.forEach((item) => {
    const parentId = item.parentId ?? '__root__';
    byParent.set(parentId, [...(byParent.get(parentId) ?? []), item]);
  });
  byParent.forEach((siblings) => {
    for (let leftIndex = 0; leftIndex < siblings.length; leftIndex += 1) {
      for (let rightIndex = leftIndex + 1; rightIndex < siblings.length; rightIndex += 1) {
        const left = siblings[leftIndex];
        const right = siblings[rightIndex];
        const leftSize = graphLayout.graphNodeSize(left);
        const rightSize = graphLayout.graphNodeSize(right);
        const horizontalClearance = Math.max(
          right.position.x - (left.position.x + leftSize.width),
          left.position.x - (right.position.x + rightSize.width),
        );
        const verticalClearance = Math.max(
          right.position.y - (left.position.y + leftSize.height),
          left.position.y - (right.position.y + rightSize.height),
        );
        assert.ok(
          horizontalClearance >= graphLayout.GRAPH_LAYOUT_HORIZONTAL_GAP ||
            verticalClearance >= graphLayout.GRAPH_LAYOUT_VERTICAL_GAP,
          `${fixtureName}: ${left.id}/${right.id} must retain 140px horizontal or 72px vertical clearance`,
        );
      }
    }
  });
}

function backwardEdgeCount(nodes, edges) {
  const byId = new Map(nodes.map((item) => [item.id, item]));
  return edges.filter((item) => {
    const source = byId.get(item.source);
    const target = byId.get(item.target);
    if (!source || !target || source.parentId !== target.parentId) return false;
    return source.position.x >= target.position.x;
  }).length;
}

function crossingCount(nodes, edges) {
  const byId = new Map(nodes.map((item) => [item.id, item]));
  const endpoints = edges.flatMap((item) => {
    const source = byId.get(item.source);
    const target = byId.get(item.target);
    if (!source || !target || source.parentId !== target.parentId || source.position.x >= target.position.x) return [];
    return [
      {
        sourceX: source.position.x,
        sourceY: source.position.y + graphLayout.graphNodeSize(source).height / 2,
        targetX: target.position.x,
        targetY: target.position.y + graphLayout.graphNodeSize(target).height / 2,
      },
    ];
  });
  let crossings = 0;
  for (let left = 0; left < endpoints.length; left += 1) {
    for (let right = left + 1; right < endpoints.length; right += 1) {
      const a = endpoints[left];
      const b = endpoints[right];
      if (a.sourceX !== b.sourceX || a.targetX !== b.targetX) continue;
      if ((a.sourceY - b.sourceY) * (a.targetY - b.targetY) < 0) crossings += 1;
    }
  }
  return crossings;
}

function relativeLuminance(hex) {
  const channels = [1, 3, 5]
    .map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16) / 255)
    .map((channel) => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4));
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}

function contrastRatio(left, right) {
  const leftLuminance = relativeLuminance(left);
  const rightLuminance = relativeLuminance(right);
  return (Math.max(leftLuminance, rightLuminance) + 0.05) / (Math.min(leftLuminance, rightLuminance) + 0.05);
}

test('closing a background workflow leaves the active canvas, volatile graph state, epochs, and history untouched', () => {
  const studio = studioStoreModule.useStudioStore.getState();
  studio.ensureWorkflowTabs();
  const activeId = studioStoreModule.useStudioStore.getState().activeWorkflowTabId;
  flowStoreModule.useFlowStore.getState().replaceGraph({ nodes: [node('active-node')], edges: [] });
  studioStoreModule.useStudioStore.getState().saveActiveWorkflowTab(true);
  const backgroundId = studioStoreModule.useStudioStore.getState().createWorkflowTab('Background');
  studioStoreModule.useStudioStore.getState().switchWorkflowTab(activeId);

  const historyEntry = { nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } };
  flowStoreModule.useFlowStore.setState({ historyPast: [historyEntry] });
  studioStoreModule.useStudioStore.setState({ graphBinding: { fingerprint: 'active-binding' } });
  const before = studioStoreModule.captureWorkflowOperationContext();
  studioStoreModule.useStudioStore.getState().closeWorkflowTab(backgroundId);

  assert.deepEqual(
    flowStoreModule.useFlowStore.getState().nodes.map((item) => item.id),
    ['active-node'],
  );
  assert.equal(flowStoreModule.useFlowStore.getState().historyPast.length, 1);
  assert.equal(studioStoreModule.useStudioStore.getState().graphBinding.fingerprint, 'active-binding');
  assert.deepEqual(studioStoreModule.captureWorkflowOperationContext(), before);
});

test('workflow switching resets undo history and an A-to-B-to-A cycle cannot revive an old async owner', () => {
  const studio = studioStoreModule.useStudioStore.getState();
  studio.ensureWorkflowTabs();
  const firstId = studioStoreModule.useStudioStore.getState().activeWorkflowTabId;
  flowStoreModule.useFlowStore.getState().replaceGraph({ nodes: [node('first-node')], edges: [] });
  studioStoreModule.useStudioStore.getState().saveActiveWorkflowTab(true);
  const secondId = studioStoreModule.useStudioStore.getState().createWorkflowTab('Second');
  flowStoreModule.useFlowStore.getState().replaceGraph({ nodes: [node('second-node')], edges: [] });
  studioStoreModule.useStudioStore.getState().saveActiveWorkflowTab(true);
  studioStoreModule.useStudioStore.getState().switchWorkflowTab(firstId);
  flowStoreModule.useFlowStore.setState({
    historyPast: [{ nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } }],
  });
  const staleOwner = studioStoreModule.captureWorkflowOperationContext();

  studioStoreModule.useStudioStore.getState().switchWorkflowTab(secondId);
  studioStoreModule.useStudioStore.getState().switchWorkflowTab(firstId);

  assert.deepEqual(
    flowStoreModule.useFlowStore.getState().nodes.map((item) => item.id),
    ['first-node'],
  );
  assert.equal(flowStoreModule.useFlowStore.getState().historyPast.length, 0);
  assert.throws(() => studioStoreModule.assertWorkflowOperationContext(staleOwner), /workflow changed/i);
});

test('every declared concrete backend connection type has a non-neutral stable color', () => {
  const requiredConcreteTypes = [
    'audio',
    'audio_diffusion_pipeline',
    'bool',
    'collection',
    'custom_controlnet',
    'custom_guider',
    'custom_ip_adapter',
    'custom_lora',
    'diffusers_auto_model',
    'diffusers_auto_models',
    'diffusers_execution_recipe',
    'embeddings',
    'float',
    'image',
    'image_diffusion_pipeline',
    'image_embeds',
    'int',
    'latent',
    'latents',
    'layers_config',
    'modular_pipeline',
    'multimodal_text_model',
    'pipeline',
    'quant_config',
    'quantization_config',
    'str',
    'string',
    'tensor',
    'text',
    'video',
    'video_asset',
    'video_asset_collection',
    'video_collection',
    'video_diffusion_pipeline',
    'wan_vace_pipeline',
  ];
  const concreteTypes = Object.keys(connectionTypes.connectionTypeColors).filter(
    (type) => !['any', 'default', 'missing'].includes(type),
  );
  requiredConcreteTypes.forEach((type) => {
    assert.ok(concreteTypes.includes(type), `${type} must remain in the registered connection palette`);
  });
  const colors = concreteTypes.map((type) => {
    const color = connectionTypes.connectionColor(type);
    assert.notEqual(color, connectionTypes.NEUTRAL_CONNECTION_COLOR, type);
    assert.equal(color, connectionTypes.connectionColor(type), `${type} must be stable`);
    assert.ok(contrastRatio(color, '#0B0F19') >= 3, `${type} must remain legible on the graph canvas`);
    return color;
  });
  assert.equal(
    new Set(colors).size,
    new Set(concreteTypes.flatMap((type) => connectionTypes.connectionTypes(type))).size,
    'distinct normalized connection types must have pairwise-distinct colors',
  );
  for (const alias of ['str', 'text'])
    assert.equal(connectionTypes.connectionColor(alias), connectionTypes.connectionColor('string'));
  const primitiveColor = connectionTypes.connectionColor('primitive');
  assert.notEqual(primitiveColor, connectionTypes.NEUTRAL_CONNECTION_COLOR);
  assert.equal(colors.includes(primitiveColor), false);
  assert.equal(connectionTypes.connectionColor('IMAGE'), connectionTypes.connectionColor('image'));
  assert.equal(connectionTypes.connectionColor('any'), connectionTypes.NEUTRAL_CONNECTION_COLOR);
  assert.equal(connectionTypes.connectionColor('missing'), connectionTypes.NEUTRAL_CONNECTION_COLOR);
});

test('every concrete type exposed by the mocked backend registry receives a distinct stable color', () => {
  const mockedStudioSource = fs.readFileSync(
    path.join(ROOT, 'tests', 'e2e', 'studio-mocked', 'studio-mocked.spec.ts'),
    'utf8',
  );
  const registryStart = mockedStudioSource.indexOf('const mockRegistry = {');
  const registryEnd = mockedStudioSource.indexOf('\n};', registryStart);
  assert.ok(registryStart >= 0 && registryEnd > registryStart, 'mocked backend registry must remain inspectable');
  const registrySource = mockedStudioSource.slice(registryStart, registryEnd);
  const registeredTypes = Array.from(
    new Set(
      [...registrySource.matchAll(/\btype:\s*'([^']+)'/g)]
        .flatMap((match) => connectionTypes.connectionTypes(match[1]))
        .filter((type) => !['any', 'default', 'missing'].includes(type)),
    ),
  ).sort();
  assert.ok(registeredTypes.length >= 20, 'the backend fixture must exercise a representative type inventory');

  const colors = registeredTypes.map((type) => {
    const color = connectionTypes.connectionColor(type);
    assert.notEqual(color, connectionTypes.NEUTRAL_CONNECTION_COLOR, type);
    assert.equal(color, connectionTypes.connectionColor(type), `${type} must remain stable`);
    return color;
  });
  assert.equal(
    new Set(colors).size,
    colors.length,
    'every concrete type currently exposed by the backend fixture must remain visually distinct',
  );
});

test('union connections resolve their exact payload and decorate stroke plus arrow consistently', () => {
  const nodes = [
    node('source', 0, 0, {
      params: { output: { display: 'output', type: ['image', 'video'] } },
    }),
    node('target', 0, 0, {
      params: { input: { display: 'input', type: 'video' } },
    }),
  ];
  const decorated = connectionTypes.decorateConnectionEdge(edge('edge', 'source', 'target'), nodes);
  assert.equal(decorated.data.connectionType, 'video');
  assert.equal(decorated.style.stroke, connectionTypes.connectionColor('video'));
  assert.equal(decorated.markerEnd.color, connectionTypes.connectionColor('video'));
  assert.match(connectionTypes.connectionTypeGradient(['image', 'video']), /linear-gradient/);
  assert.equal(connectionTypes.connectionTypesAreCompatible(['image', 'video'], 'video'), true);
  assert.equal(connectionTypes.connectionTypesAreCompatible('image', 'audio'), false);
  assert.equal(connectionTypes.connectionTypesAreCompatible('Text', 'text'), true);
  assert.equal(connectionTypes.connectionTypesAreCompatible('str', 'string'), true);
  assert.equal(connectionTypes.resolveConnectionType('any', 'audio'), 'audio');
  assert.deepEqual(connectionTypes.connectionTypes([' IMAGE ', 'image', 'DEFAULT', 'missing', 'Any', 'ANY']), [
    'any',
    'image',
  ]);
  assert.equal(
    connectionTypes.resolveConnectionType(['Any', 'IMAGE', 'default'], [' VIDEO ', 'image', 'missing']),
    'image',
  );
  const ambiguous = connectionTypes.resolveConnectionType(['video', 'image', 'any'], ['image', 'audio', 'video']);
  assert.deepEqual(ambiguous, ['image', 'video']);
  const ambiguousNodes = [
    node('ambiguous-source', 0, 0, {
      params: { output: { display: 'output', type: ['video', 'image', 'any'] } },
    }),
    node('ambiguous-target', 0, 0, {
      params: { input: { display: 'input', type: ['image', 'audio', 'video'] } },
    }),
  ];
  const ambiguousEdge = connectionTypes.decorateConnectionEdge(
    edge('ambiguous-edge', 'ambiguous-source', 'ambiguous-target'),
    ambiguousNodes,
  );
  assert.deepEqual(ambiguousEdge.data.connectionType, ['image', 'video']);
  assert.equal(ambiguousEdge.style.stroke, connectionTypes.connectionColor(['video', 'image']));
  assert.equal(ambiguousEdge.markerEnd.color, connectionTypes.connectionColor(['image', 'video']));
  assert.notEqual(ambiguousEdge.style.stroke, connectionTypes.connectionColor('image'));
  assert.notEqual(ambiguousEdge.style.stroke, connectionTypes.connectionColor('video'));
  assert.deepEqual(connectionTypes.resolveConnectionType('any', ['video', 'image']), ['image', 'video']);
  assert.deepEqual(connectionTypes.resolveConnectionType(['video', 'image'], 'any'), ['image', 'video']);
  assert.deepEqual(connectionTypes.resolveConnectionType(['video', 'image'], undefined), ['image', 'video']);
  assert.match(connectionTypes.connectionTypeGradient(ambiguous), /linear-gradient/);
  const normalizedGradient = connectionTypes.connectionTypeGradient(['IMAGE', ' image ', 'Any', 'DEFAULT', 'VIDEO']);
  assert.match(normalizedGradient, new RegExp(connectionTypes.connectionColor('image'), 'i'));
  assert.match(normalizedGradient, new RegExp(connectionTypes.connectionColor('video'), 'i'));
});

test('custom node help uses authored purpose and port descriptions, and describes older bare interfaces', async () => {
  const { default: Help } = await server.ssrLoadModule('/src/components/NodeHelpContent.tsx');
  const authorNode = node('Mix', 0, 0, {
    params: {
      before: {
        type: 'image',
        display: 'input',
        label: 'Foreground',
        required: true,
        description: 'The image to place over the background.',
      },
      result: { type: 'image', display: 'output', label: 'Composite' },
      inactive: { type: 'image', display: 'input', label: 'Unused mask', hidden: true },
    },
  });
  authorNode.data.module = 'custom.Example';
  authorNode.data.description = 'Combine two <layers> with transparency.';
  const render = () => renderToStaticMarkup(createElement(Help, { node: authorNode }));
  const authored = render();
  assert.match(authored, /Combine two &lt;layers&gt; with transparency/);
  assert.match(authored, /Foreground · Required/);
  assert.match(authored, /The image to place over the background/);
  assert.match(authored, /Provides image/);
  assert.doesNotMatch(authored, /Unused mask/);
  delete authorNode.data.description;
  assert.match(render(), /Takes Foreground and produces Composite/);
});

test('saved ACE audio edit starters put the prompt ahead of lyrics and sampler controls', async () => {
  const { savedStockControlOrder } = await server.ssrLoadModule('/src/workflow/gatedNodeControls.ts');
  const keys = ['prompt', 'negative_prompt', 'lyrics', 'num_inference_steps'];
  for (const kind of ['repaint', 'continuation', 'variation']) {
    const graph = JSON.parse(
      fs.readFileSync(
        path.resolve(ROOT, '../MoDiff/data/graphs/studio/ace-step-audio-pipeline/audio-' + kind + '.json'),
        'utf8',
      ),
    );
    const { data } = graph.nodes.find((node) => node.data.action === 'Generate');
    const old = structuredClone(graph);
    const registry = Object.fromEntries(keys.filter((key) => data.params[key]).map((key) => [key, data.params[key]]));
    const ordered = Object.keys(savedStockControlOrder(data, data.params, registry));
    assert.ok(ordered.indexOf('prompt') < ordered.indexOf('lyrics'), kind);
    assert.deepEqual(graph, old);
  }
});

test('saved CogVideoX and Klein foreground the prompt and AudioLDM2 keeps both 16 kHz controls selectable', async () => {
  const { savedStockControlOrder } = await server.ssrLoadModule('/src/workflow/gatedNodeControls.ts');
  const { graphNodeControlParams } = await server.ssrLoadModule('/src/studio/graphNodeControls.ts');
  const { nodeFieldDisplayLabel } = await server.ssrLoadModule('/src/workflow/nodePresentation.ts');
  const { runtimeOptionEntries, registeredRuntimeOptionPresentation } = await server.ssrLoadModule(
    '/src/studio/runtimeOptions.ts',
  );
  const saved = (name) =>
    JSON.parse(fs.readFileSync(path.resolve(ROOT, '../MoDiff/data/graphs/studio', name + '.json'), 'utf8'));
  for (const [file, action, declared] of [
    [
      'cog-video-x-pipeline/text-to-video',
      'Generate',
      [
        'prompt',
        'negative_prompt',
        'width',
        'height',
        'num_frames',
        'num_inference_steps',
        'guidance_scale',
        'output_type',
        'attention_kwargs_json',
        'callback_on_step_end_tensor_inputs',
      ],
    ],
    [
      'flux2-klein-inpaint-pipeline/inpaint',
      'Inpaint',
      [
        'prompt',
        'negative_prompt',
        'width',
        'height',
        'num_inference_steps',
        'guidance_scale',
        'output_type',
        'image',
        'mask_image',
      ],
    ],
  ]) {
    const graph = saved(file);
    const node = graph.nodes.find((n) => n.data.action === action);
    const original = JSON.stringify(graph);
    const subset = Object.fromEntries(Object.entries(node.data.params).filter(([key]) => declared.includes(key)));
    const registry = Object.fromEntries(declared.map((key) => [key, { ...subset[key] }]));
    assert.notDeepEqual(Object.keys(subset), declared);
    assert.deepEqual(Object.keys(savedStockControlOrder(node.data, subset, registry)), declared);
    const inspector = graphNodeControlParams(node, graph.edges, undefined, graph.nodes);
    const inspectorKeys = Object.keys(savedStockControlOrder(node.data, inspector, registry));
    const exposed = declared.filter((key) => Object.prototype.hasOwnProperty.call(inspector, key));
    assert.equal(exposed[0], 'prompt');
    assert.deepEqual(
      inspectorKeys.filter((key) => declared.includes(key)),
      exposed,
    );
    for (const excluded of [
      { studioOwned: false },
      { module: 'custom.Example' },
      { blockProjectionOwnerId: 'parent' },
      { blockInstanceV2: {} },
    ]) {
      assert.equal(savedStockControlOrder({ ...node.data, ...excluded }, subset, registry), subset);
    }
    const handwritten = { height: subset.height, prompt: subset.prompt, guidance_scale: subset.guidance_scale };
    assert.equal(savedStockControlOrder({ ...node.data, params: handwritten }, handwritten, registry), handwritten);
    assert.equal(JSON.stringify(graph), original);
  }
  const graph = saved('audio-ldm2-pipeline/text-to-audio');
  const original = JSON.stringify(graph);
  const audio = graph.nodes.filter((n) =>
    ['modules.Audio.Export', 'modules.DiffusersAudio.Generate'].includes(n.data.module + '.' + n.data.action),
  );
  assert.equal(audio.length, 2);
  for (const { data } of audio) {
    const rate = data.params.sample_rate;
    assert.equal(rate.value, 16000);
    const entries = runtimeOptionEntries(registeredRuntimeOptionPresentation(rate.options, 'sample_rate', data.params));
    assert.equal(entries.find((e) => e.value === String(rate.value))?.label, '16 kHz');
    assert.equal(entries.find((e) => e.value === String(rate.value))?.disabled, false);
    assert.equal(
      entries.some((e) => e.value === '12345'),
      false,
    );
    if (data.action === 'Generate') {
      for (const [key, title] of [
        ['stable_audio_steps', 'Steps'],
        ['stable_audio_guidance', 'Guidance'],
      ]) {
        assert.equal(nodeFieldDisplayLabel('modules.DiffusersAudio.Generate', key, data.params[key].label), title);
        assert.equal(nodeFieldDisplayLabel('modules.DiffusersAudio.Generate', key, 'My setting'), 'My setting');
      }
    }
  }
  assert.equal(JSON.stringify(graph), original);
});

test('new fields added on import preserve the declared order of saved Video Trim and Whisper controls', async () => {
  const { savedStockControlOrder } = await server.ssrLoadModule('/src/workflow/gatedNodeControls.ts');
  const { useFlowStore } = flowStoreModule;
  const { useNodesStore } = nodesStoreModule;
  const prior = useNodesStore.getState().nodesRegistry;
  const graphState = useFlowStore.getState();
  try {
    for (const [name, id, added, contract, ordered] of [
      [
        'builtin-video-operation/video-trim',
        'node-02',
        'source',
        { display: 'input', type: ['video', 'video_asset'], fieldOptions: { omitInactiveDefault: true } },
        ['operation', 'start_seconds', 'end_seconds'],
      ],
      [
        'hugging-face-speech-recognition-model/speech-to-text',
        'node-03',
        'ctc_timestamps',
        { type: 'string', default: 'word', hidden: true, fieldOptions: { omitInactiveDefault: true } },
        ['task', 'language', 'timestamps', 'chunk_length_seconds', 'stride_length_seconds'],
      ],
    ]) {
      const filename = path.resolve(ROOT, '../MoDiff/data/graphs/studio', name + '.json');
      const graph = JSON.parse(fs.readFileSync(filename, 'utf8'));
      const original = graph.nodes.find((n) => n.id === id);
      assert.equal(original.data.params[added], undefined);
      const registry = Object.fromEntries([
        ...ordered.map((key) => [key, original.data.params[key]]),
        ...Object.entries(original.data.params).filter(([k]) => !ordered.includes(k)),
        [added, contract],
      ]);
      const identity = original.data.module + '.' + original.data.action;
      useNodesStore.setState({ nodesRegistry: { ...prior, [identity]: { ...original.data, params: registry } } });
      useFlowStore.getState().replaceGraph(graph);
      const imported = useFlowStore.getState().nodes.find((n) => n.id === id);
      assert.ok(imported.data.params[added]);
      assert.equal(Object.keys(imported.data.params).at(-1), added);
      const projected = savedStockControlOrder(imported.data, imported.data.params, registry);
      assert.deepEqual(
        Object.keys(projected).filter((k) => ordered.includes(k)),
        ordered,
      );
      assert.equal(projected[added], imported.data.params[added]);
      const authored = {
        ...Object.fromEntries([...ordered].reverse().map((k) => [k, projected[k]])),
        [added]: contract,
      };
      assert.equal(savedStockControlOrder({ ...imported.data, params: authored }, authored, registry), authored);
    }
  } finally {
    useNodesStore.setState({ nodesRegistry: prior });
    useFlowStore.setState(graphState);
  }
});
test('restored FLUX edit keeps the prompt first after model switches, file export, Undo and cloning', async () => {
  const { savedStockControlOrder } = await server.ssrLoadModule('/src/workflow/gatedNodeControls.ts');
  const { workflowSnapshotFromGraph } = await server.ssrLoadModule('/src/studio/workflowInference.ts');
  const { useFlowStore } = flowStoreModule;
  const { useNodesStore } = nodesStoreModule;
  const previousRegistry = useNodesStore.getState().nodesRegistry;
  const previousFlow = useFlowStore.getState();
  const saved = JSON.parse(
    fs.readFileSync(path.resolve(ROOT, '../MoDiff/data/graphs/studio/flux-dev-pipeline/edit-image.json'), 'utf8'),
  );
  const old = saved.nodes.find((n) => n.data.action === 'Edit');
  const id = old.id;
  const parent = 'use_guidance_scale_2',
    child = 'guidance_scale_2';
  const controls = ['prompt', 'negative_prompt', 'guidance_scale', parent, child];
  const params = old.data.params;
  const registry = Object.fromEntries([
    ...controls.slice(0, 3).map((k) => [k, params[k]]),
    [parent, { type: 'bool', default: false, hidden: true }],
    [child, { type: 'float', default: 3.5, display: 'slider', hidden: true }],
    ...Object.entries(params).filter(([key]) => !controls.includes(key)),
  ]);
  const state = () => useFlowStore.getState();
  function check(data) {
    const snapshot = JSON.stringify(data.params);
    const projected = savedStockControlOrder(data, data.params, registry);
    assert.deepEqual(
      Object.keys(projected).filter((k) => controls.includes(k)),
      controls,
    );
    for (const key of controls) assert.equal(projected[key], data.params[key]);
    assert.equal(JSON.stringify(data.params), snapshot);
  }
  const data = () => state().nodes.find((n) => n.id === id).data;
  try {
    useNodesStore.setState({
      nodesRegistry: { ...previousRegistry, 'modules.DiffusersImage.Edit': { ...old.data, params: registry } },
    });
    state().replaceGraph(saved);
    assert.equal(data().params[parent], undefined);
    for (const key of [parent, child]) {
      state().setParam(id, key, false, 'hidden');
      state().setParam(id, key, registry[key].default, 'default');
    }
    check(data());
    check(structuredClone(data()));
    state().withHistory('Change secondary guidance', () => state().setParam(id, child, 5, 'value'));
    assert.equal(data().params[child].value, 5);
    state().undo();
    assert.equal(data().params[child].value ?? data().params[child].default, 3.5);
    check(data());
    const portable = workflowSnapshotFromGraph(state().toObject(), 'default');
    state().replaceGraph(JSON.parse(JSON.stringify(portable)));
    check(data());
    for (const authored of [
      [
        ['prompt', params.prompt],
        ['guidance_scale', params.guidance_scale],
        ['negative_prompt', params.negative_prompt],
      ],
      [...Object.entries(params), [child, data().params[child]], [parent, data().params[parent]]],
      [...Object.entries(params), ['my_custom_dial', { type: 'float' }], [parent, data().params[parent]]],
    ]) {
      const ordered = Object.fromEntries(authored);
      assert.equal(savedStockControlOrder({ ...data(), params: ordered }, ordered, registry), ordered);
    }
  } finally {
    useNodesStore.setState({ nodesRegistry: previousRegistry });
    useFlowStore.setState(previousFlow);
  }
});

test('saved image-only wires hide only unused Preview decoding controls on ordinary and grouped stages', async () => {
  const { imagePreviewDecoderVisibility } = await server.ssrLoadModule('/src/workflow/imagePreviewControls.ts');
  const { groupNewOperationGraph, visualOperationGroup } = await server.ssrLoadModule(
    '/src/workflow/visualOperationGroups.ts',
  );
  const filename = path.resolve(ROOT, '../MoDiff/data/graphs/studio/flux-dev-pipeline/text-to-image.json');
  const saved = JSON.parse(fs.readFileSync(filename, 'utf8'));
  for (const graph of [saved, groupNewOperationGraph(saved)]) {
    const preview = graph.nodes.find((n) => n.data.action === 'Preview' || visualOperationGroup(n) === 'output');
    assert.ok(preview);
    const instance = preview.data.blockInstanceV2;
    const field = (key) =>
      instance
        ? (instance.effectiveInterface.boundary.inputs.find((p) => p.binding.fieldOrPortId === key)?.portId ??
          instance.effectiveInterface.controls.find((c) => c.binding.fieldId === key)?.controlId)
        : key;
    const image = field('image'),
      vae = field('vae'),
      device = field('device');
    const driver = graph.edges.find((e) => e.target === preview.id && e.targetHandle === image);
    assert.ok(driver);
    const prior = JSON.stringify(graph);
    const visibility = (nodes, edges) => imagePreviewDecoderVisibility(preview, nodes, edges);
    const hidden = (nodes, edges) =>
      [...visibility(nodes, edges)]
        .filter(([, visible]) => !visible)
        .map(([key]) => key)
        .sort();
    assert.deepEqual(hidden(graph.nodes, graph.edges), [device, vae].sort());
    const others = graph.edges.filter((e) => e !== driver);
    assert.deepEqual(hidden(graph.nodes, others), []);
    assert.equal(visibility(graph.nodes, others).get(device), true);
    assert.deepEqual(hidden(graph.nodes, [...graph.edges, { ...driver, id: 'ambiguous' }]), []);
    for (const type of ['latent', ['image', 'latent'], 'any']) {
      const supplier = node('different-source', 0, 0, { params: { value: { type, display: 'output' } } });
      assert.deepEqual(
        hidden([...graph.nodes, supplier], [...others, { ...driver, source: supplier.id, sourceHandle: 'value' }]),
        [],
      );
    }
    const override = node('decoder', 0, 0, { params: { value: { type: 'pipeline', display: 'output' } } });
    const wired = { ...driver, source: override.id, sourceHandle: 'value', targetHandle: vae };
    const { blockCrossingHandleV2 } = await server.ssrLoadModule('/src/studio/blockCrossingConnectionsV2.ts');
    const deviceBinding = instance?.effectiveInterface.controls.find((c) => c.controlId === device)?.binding;
    const connectedDevice = deviceBinding
      ? blockCrossingHandleV2({
          nodeId: deviceBinding.nodeId,
          fieldOrPortId: deviceBinding.fieldId,
          direction: 'input',
        })
      : device;
    assert.deepEqual(hidden([...graph.nodes, override], [...graph.edges, wired]), [device]);
    assert.deepEqual(
      hidden(
        [...graph.nodes, override],
        [...graph.edges, wired, { ...wired, id: 'device-driver', targetHandle: connectedDevice }],
      ),
      [],
    );
    if (!instance) {
      const stale = structuredClone(preview);
      stale.data.params.device.hidden = true;
      const modified = graph.nodes.map((n) => (n.id === preview.id ? stale : n));
      assert.equal(imagePreviewDecoderVisibility(stale, modified, others).get(device), true);
      const customCopy = { ...stale, data: { ...stale.data, module: 'custom.User' } };
      assert.equal(imagePreviewDecoderVisibility(customCopy, modified, graph.edges).size, 0);
    }
    assert.equal(JSON.stringify(graph), prior);
  }
  const { nodeFieldDisplayLabel, visualStageModeCaption, nodeHelpDescription } = await server.ssrLoadModule(
    '/src/workflow/nodePresentation.ts',
  );
  for (const family of ['Image', 'Video']) {
    for (const [field, caption] of [
      ['width', 'Width'],
      ['height', 'Height'],
    ]) {
      assert.equal(nodeFieldDisplayLabel('modules.' + family + '.Load', field, field), caption);
    }
  }
  assert.equal(nodeFieldDisplayLabel('modules.Video.Load', 'frames', 'frames'), 'Frames');
  assert.equal(nodeFieldDisplayLabel('modules.Video.Load', 'frames', 'Source length'), 'Source length');
  assert.equal(nodeFieldDisplayLabel('custom.Video.Load', 'frames', 'frames'), 'frames');
  const original = { label: { display: 'ui_label', value: 'Load Image' } };
  assert.equal(visualStageModeCaption('Load Image', 'Media Input', original), undefined);
  assert.equal(
    visualStageModeCaption('Load Image', 'Media Input', { label: { ...original.label, hidden: true } }),
    'Load Image',
  );
  assert.equal(nodeFieldDisplayLabel('modules.Image.Preview', 'export', 'export'), 'Image indices');
  assert.equal(nodeFieldDisplayLabel('modules.Image.Preview', 'export', 'My selection'), 'My selection');
  assert.equal(nodeFieldDisplayLabel('custom.Preview', 'export', 'export'), 'export');
  const oldDescription = saved.nodes.find((n) => n.data.action === 'Preview').data.params.export.description;
  const current = 'Choose the images by zero-based index.';
  assert.equal(nodeHelpDescription('modules.Image.Preview', 'export', oldDescription, current), current);
  assert.equal(
    nodeHelpDescription('modules.Image.Preview', 'export', 'Second sheet only', current),
    'Second sheet only',
  );
  assert.equal(nodeHelpDescription('custom.Preview', 'export', oldDescription, current), oldDescription);
  assert.match(
    nodeHelpDescription('modules.Image.Preview', 'export', oldDescription, oldDescription),
    /separate positions with commas/,
  );
  assert.match(nodeHelpDescription('modules.Image.Preview', 'vae'), /latent input/);
  assert.match(
    nodeHelpDescription('modules.Image.Preview', null, 'Preview an image', 'Preview an image'),
    /full batch/,
  );
  assert.equal(nodeHelpDescription('custom.Preview', 'vae'), undefined);
  assert.equal(
    nodeHelpDescription('modules.Image.Preview', 'vae', 'Use the archive decoder.'),
    'Use the archive decoder.',
  );
});

test('stock port help uses exact media and quantity meanings while custom roles remain author-defined', async () => {
  const { nodeFieldDisplayLabel, nodeHelpDescription } = await server.ssrLoadModule(
    '/src/workflow/nodePresentation.ts',
  );
  assert.match(nodeHelpDescription('modules.ModularDiffusers.DynamicBlockNode', null), /Preview Custom Block Contract/);
  for (const action of ['modules.Audio.Export', 'modules.Primitive.ExportData']) {
    assert.equal(nodeFieldDisplayLabel(action, 'filename', 'File'), 'Output filename');
    assert.equal(nodeFieldDisplayLabel(action, 'file', 'File'), 'Saved file');
    assert.equal(nodeFieldDisplayLabel(action, 'file', 'Master recording'), 'Master recording');
  }
  for (const action of [
    'modules.HuggingFaceSpeech.LoadCTCSpeechRecognitionModel',
    'modules.HuggingFaceTransformers.LoadImageTextToTextModel',
    'modules.HuggingFaceTransformers.LoadDepthEstimationModel',
  ]) {
    assert.equal(nodeFieldDisplayLabel(action, 'model_id', 'Model'), 'Model checkpoint');
    assert.equal(
      nodeFieldDisplayLabel(action, action.endsWith('LoadDepthEstimationModel') ? 'pipeline' : 'model', 'Model'),
      'Loaded model',
    );
  }
  const { builtinPortPurpose: purpose } = await server.ssrLoadModule('/src/workflow/nodePortHelp.ts');
  const id = 'modules.VideoConditioning.Normalize';
  assert.match(purpose('modules.Audio.Export', 'file', 'audio', 'output'), /path.*exported WAV/i);
  assert.match(purpose('modules.Audio.Preview', 'file', 'audio', 'output'), /path.*playback/i);
  assert.match(purpose('modules.Video.Export', 'file', 'video', 'output'), /path.*encoded video/i);
  assert.match(purpose('modules.Video.MuxAudioAsset', 'asset', 'video_asset', 'output'), /metadata/i);
  assert.match(purpose('modules.Image.Save', 'output', 'str', 'output'), /saved image files/i);
  assert.match(
    purpose('modules.Image.Load', 'source_hash', 'str', 'output'),
    /SHA-256 fingerprint.*contents have changed/,
  );
  assert.equal(purpose('custom.Image.Load', 'source_hash', 'str', 'output'), undefined);
  assert.match(purpose('modules.Audio.Load', 'audio', 'audio', 'output'), /samples/i);
  assert.equal(purpose('custom.Audio.Export', 'file', 'audio', 'output'), undefined);
  assert.match(purpose(id, 'mask', 'image', 'input'), /regions/);
  assert.match(purpose(id, 'control_video', ['video', 'str'], 'input'), /motion/);
  assert.match(purpose(id, 'height_out', 'int', 'output'), /height in pixels/);
  assert.match(purpose(id, 'sample_rate', 'int', 'output'), /hertz/);
  assert.match(purpose(id, 'state_out', 'modular_workflow_state', 'output'), /next operation/);
  assert.match(purpose(id, 'prompt_embeds', 'tensor', 'input'), /Encoded text/);
  assert.match(
    purpose('modules.DiffusersImage.LoadPipeline', 'pipeline', 'image_diffusion_pipeline', 'output'),
    /loaded model/i,
  );
  assert.match(purpose('modules.DiffusersVideo.Generate', 'encoded_inputs', 'video_conditioning', 'input'), /encoded/i);
  assert.match(purpose('modules.ModularDiffusers.Layers', 'layers_config', 'layers_config', 'output'), /guidance/i);
  assert.match(purpose('modules.Video.Compose', 'clips', ['video_collection', 'collection'], 'input'), /order/);
  assert.equal(purpose('custom.Video.Compose', 'clips', ['video_collection', 'collection'], 'input'), undefined);
  assert.equal(purpose(id, 'width', 'object', 'input'), undefined);
  assert.equal(purpose('custom.Draw', 'mask', 'image', 'input'), undefined);
});

test('model component roles color wires without changing payload identity', () => {
  const model = 'diffusers_auto_model';
  const params = {
    unet_out: { type: model },
    vae_out: { type: model },
    scheduler: { type: model },
    text_encoders: { type: 'diffusers_auto_models', connectionRole: 'text_encoders' },
    renamed: { type: model, fieldOptions: { blockBindingV2: { fieldOrPortId: 'vae_out' } } },
    component: {
      type: model,
      connectionRoleSelector: { field: 'kind', values: { encode: 'image_encoder', denoise: 'denoiser' } },
    },
    kind: { value: 'encode' },
    vae: { type: 'audio' },
    anyRole: { type: model, signalCompatibility: { role: ['vae', 'denoiser'] } },
  };
  const source = node('source', 0, 0, { params });
  const target = node('target', 0, 0, { params: { input: { type: 'any' } } });
  const roles = ['unet_out', 'vae_out', 'scheduler', 'text_encoders'].map((id) =>
    connectionTypes.handleComponentRole(source, id),
  );
  assert.deepEqual(roles, ['denoiser', 'vae', 'scheduler', 'text_encoders']);
  assert.equal(new Set(roles.map((r) => connectionTypes.portColor(model, r))).size, 4);
  assert.equal(connectionTypes.handleComponentRole(source, 'renamed'), 'vae');
  assert.equal(connectionTypes.handleComponentRole(source, 'component'), 'image_encoder');
  assert.equal(connectionTypes.handleComponentRole(source, 'vae'), undefined);
  assert.equal(connectionTypes.handleComponentRole(source, 'anyRole'), undefined);
  const link = edge('model-link', 'source', 'target', 'component', 'input');
  const first = connectionTypes.decorateConnectionEdge(link, [source, target]);
  assert.equal(first.data.connectionType, model);
  assert.equal(first.style.stroke, connectionTypes.portColor(model, 'image_encoder'));
  assert.equal(first.markerEnd.color, first.style.stroke);
  assert.equal(connectionTypes.decorateConnectionEdge(first, [source, target]), first);
  const changed = node('source', 0, 0, { params: { ...params, kind: { value: 'denoise' } } });
  const next = connectionTypes.decorateConnectionEdge(first, [changed, target]);
  assert.equal(next.id, first.id);
  assert.equal(next.data.connectionType, model);
  assert.equal(next.style.stroke, connectionTypes.portColor(model, 'denoiser'));
  assert.equal(
    connectionTypes.handleComponentRole(
      node('unknown', 0, 0, { params: { ...params, kind: { isConnected: true } } }),
      'component',
    ),
    undefined,
  );
});

test('the resolved payload color reaches the rendered target socket, drag surface, edge, and arrow', () => {
  const nodes = [
    node('source', 0, 0, {
      params: { output: { display: 'output', type: ['image', 'video'] } },
    }),
    node('target', 400, 0, {
      params: { input: { display: 'input', type: 'video' } },
    }),
  ];
  const decorated = connectionTypes.decorateConnectionEdge(edge('edge', 'source', 'target'), nodes);
  const resolvedType = decorated.data.connectionType;
  const resolvedColor = connectionTypes.connectionColor(resolvedType);

  assert.equal(resolvedType, 'video');
  assert.equal(decorated.style.stroke, resolvedColor);
  assert.equal(decorated.markerEnd.color, resolvedColor);

  const dragSurfaceMarkup = renderToStaticMarkup(
    createElement(
      graphConnectionSurface.GraphConnectionSurface,
      { connectionColor: resolvedColor, 'data-testid': 'connection-drag-surface' },
      'drag surface',
    ),
  );
  assert.match(dragSurfaceMarkup, /data-testid="connection-drag-surface"/);
  assert.match(dragSurfaceMarkup, new RegExp(`--modiff-flow-connection-color:${resolvedColor}`, 'i'));

  const originalConsoleError = console.error;
  const originalConsoleWarn = console.warn;
  let targetSocketMarkup;
  try {
    // React Flow reports the intentionally synthetic node id used by this
    // server-rendered fixture. The handle itself still renders its real style.
    console.error = () => {};
    console.warn = () => {};
    targetSocketMarkup = renderToStaticMarkup(
      createElement(
        ReactFlowProvider,
        null,
        createElement(graphTypedHandle.GraphTypedHandle, {
          connectionColor: resolvedColor,
          id: 'input',
          position: Position.Left,
          type: 'target',
        }),
      ),
    );
  } finally {
    console.error = originalConsoleError;
    console.warn = originalConsoleWarn;
  }
  assert.match(targetSocketMarkup, /data-handleid="input"/);
  assert.match(targetSocketMarkup, /target/);
  assert.match(targetSocketMarkup, new RegExp(`--modiff-flow-handle-color:${resolvedColor}`, 'i'));
});

test('unknown concrete types get deterministic contrast colors instead of neutral gray', () => {
  const first = connectionTypes.connectionColor('future_backend_payload');
  const second = connectionTypes.connectionColor('future_backend_payload');
  assert.equal(first, second);
  assert.match(first, /^hsl\(/);
  assert.notEqual(first, connectionTypes.NEUTRAL_CONNECTION_COLOR);
});

test('graph-safe controls preserve native semantics and centralize interaction states', () => {
  const buttonMarkup = renderToStaticMarkup(
    createElement(
      graphControls.GraphControlButton,
      {
        'aria-label': 'Remove node',
        'data-testid': 'remove-node',
        disabled: true,
      },
      'Remove',
    ),
  );
  assert.match(buttonMarkup, /type="button"/);
  assert.match(buttonMarkup, /aria-label="Remove node"/);
  assert.match(buttonMarkup, /data-testid="remove-node"/);
  assert.match(buttonMarkup, /disabled/);
  assert.match(buttonMarkup, /focus-visible:outline-modiff-focus/);
  assert.match(buttonMarkup, /disabled:pointer-events-none/);
  const titledButtonMarkup = renderToStaticMarkup(
    createElement(graphControls.GraphControlButton, { title: 'Open assets' }, 'icon'),
  );
  assert.match(titledButtonMarkup, /aria-label="Open assets"/);

  const inputMarkup = renderToStaticMarkup(
    createElement(graphControls.GraphControlInput, {
      'aria-invalid': true,
      max: 8,
      min: 1,
      name: 'steps',
      readOnly: true,
      step: 1,
      type: 'number',
      value: 4,
    }),
  );
  assert.match(inputMarkup, /type="number"/);
  assert.match(inputMarkup, /name="steps"/);
  assert.match(inputMarkup, /min="1"/);
  assert.match(inputMarkup, /max="8"/);
  assert.match(inputMarkup, /step="1"/);
  assert.match(inputMarkup, /readOnly/);
  assert.match(inputMarkup, /aria-invalid="true"/);
  assert.match(inputMarkup, /read-only:bg-modiff-disabled/);
  assert.match(inputMarkup, /aria-invalid:border-modiff-invalid/);

  const rangeMarkup = renderToStaticMarkup(
    createElement(graphControls.GraphControlInput, {
      'aria-label': 'Strength',
      max: 1,
      min: 0,
      step: 0.1,
      type: 'range',
      defaultValue: 0.5,
    }),
  );
  assert.match(rangeMarkup, /type="range"/);
  assert.match(rangeMarkup, /accent-hf-yellow/);
});

test('graph fields and overlays use graph-safe controls without losing specialized interaction contracts', () => {
  const scopedFiles = [
    ...fs
      .readdirSync(path.join(ROOT, 'src', 'fields'))
      .filter((entry) => entry.endsWith('.tsx'))
      .map((entry) => path.join('src', 'fields', entry)),
    'src/components/AnyNode.tsx',
    'src/components/CustomNode.tsx',
    'src/components/GraphFixDialog.tsx',
    'src/components/GraphList.tsx',
    'src/components/NodeContent.tsx',
    'src/components/NodeList.tsx',
    'src/components/NodeSearchDialog.tsx',
    'src/components/SelectionToolbar.tsx',
    'src/components/Workflow.tsx',
    'src/components/WorkflowTabsBar.tsx',
  ];
  const rawControlPattern = /<(?:button|input|textarea|select)\b/;
  const rawControls = scopedFiles.flatMap((relativePath) => {
    const source = fs.readFileSync(path.join(ROOT, relativePath), 'utf8');
    return rawControlPattern.test(source) ? [relativePath] : [];
  });
  assert.deepEqual(rawControls, [], 'feature code must use shared controls rather than raw form elements');
  const customButtonRoles = scopedFiles.filter((relativePath) =>
    /role="button"/.test(fs.readFileSync(path.join(ROOT, relativePath), 'utf8')),
  );
  assert.deepEqual(customButtonRoles, [], 'feature code must keep interactive semantics inside shared controls');

  const numberField = fs.readFileSync(path.join(ROOT, 'src', 'fields', 'NumberField.tsx'), 'utf8');
  assert.match(numberField, /GraphControlInput/);
  assert.match(numberField, /className=.*nodrag/s);
  assert.match(numberField, /onBlur=\{handleBlur\}/);
  assert.match(numberField, /onKeyDown=\{handleKeyDown\}/);
  assert.match(numberField, /document\.addEventListener\('mousemove', handleMouseMove\)/);
  assert.match(numberField, /document\.removeEventListener\('mouseup', handleMouseUp\)/);
  assert.match(numberField, /updateStore\(fieldKey, Number\(nextValue\)\)/);

  const fileField = fs.readFileSync(path.join(ROOT, 'src', 'fields', 'FileBrowserField.tsx'), 'utf8');
  assert.match(fileField, /<GraphControlInput[\s\S]*type="file"/);
  assert.match(fileField, /ref=\{fileInputRef\}/);
  assert.match(fileField, /fileInputRef\.current\?\.click\(\)/);
  assert.match(fileField, /onDrop=\{handleFileDrop\}/);

  const selectionToolbar = fs.readFileSync(path.join(ROOT, 'src', 'components', 'SelectionToolbar.tsx'), 'utf8');
  assert.match(selectionToolbar, /nodrag nowheel/);
  assert.match(selectionToolbar, /onPointerDown=\{\(event\) => event\.stopPropagation\(\)\}/);
  assert.match(selectionToolbar, /onWheel=\{\(event\) => event\.stopPropagation\(\)\}/);

  const nodeList = fs.readFileSync(path.join(ROOT, 'src', 'components', 'NodeList.tsx'), 'utf8');
  assert.match(nodeList, /<TreeButtonRow[\s\S]*data-testid=\{`user-block-row-[\s\S]*draggable[\s\S]*onDragStart=/);

  const selectField = fs.readFileSync(path.join(ROOT, 'src', 'fields', 'SelectField.tsx'), 'utf8');
  assert.doesNotMatch(selectField, /<(?:details|summary)\b/);
  assert.match(selectField, /<ModiffMultiSelect/);
  assert.doesNotMatch(selectField, /@headlessui\/react/);
  assert.match(selectField, /disabled=\{props\.disabled\}/);

  const selectDialogField = fs.readFileSync(path.join(ROOT, 'src', 'fields', 'SelectDialogField.tsx'), 'utf8');
  assert.match(selectDialogField, /<ModiffDialog/);
  assert.match(selectDialogField, /<ModiffCheckbox/);

  const handleField = fs.readFileSync(path.join(ROOT, 'src', 'fields', 'HandleField.tsx'), 'utf8');
  assert.match(handleField, /connectionTypeGradient\(visualType\)/);
  assert.match(handleField, /useShallow/);
  const nodeContent = fs.readFileSync(path.join(ROOT, 'src', 'components', 'NodeContent.tsx'), 'utf8');
  assert.match(nodeContent, /runtimeOptionValues\(options, \{ includeDisabled: true \}\)\.length > 0/);
  const workflow = fs.readFileSync(path.join(ROOT, 'src', 'components', 'Workflow.tsx'), 'utf8');
  assert.match(workflow, /connectionColor=\{connectionLineColor\}/);
});

test('workflow dirty state uses an overlaid marker that never changes tab title width', () => {
  const source = fs.readFileSync(path.join(ROOT, 'src', 'components', 'WorkflowTabsBar.tsx'), 'utf8');
  assert.match(source, /aria-label=\{`\$\{tab\.title\}\$\{tab\.dirty \? ' \(unsaved changes\)' : ''\}`\}/);
  assert.match(source, /absolute left-0 top-1\/2/);
  assert.match(source, /tab\.dirty \? 'opacity-100' : 'opacity-0'/);
  assert.doesNotMatch(source, /\{tab\.dirty \? '\* ' : ''\}/);
});

test('opening preview history is read-only and cannot replace the latest node image', () => {
  const imageField = fs.readFileSync(path.join(ROOT, 'src', 'fields', 'UIImageField.tsx'), 'utf8');
  const historyStrip = fs.readFileSync(path.join(ROOT, 'src', 'fields', 'PreviewHistoryStripContent.tsx'), 'utf8');
  assert.doesNotMatch(imageField, /selectedAfterUrl|onSelectImage/);
  assert.match(imageField, /const displayImages = images/);
  assert.doesNotMatch(historyStrip, /onSelectImage|selectedUrl/);
  assert.match(historyStrip, /onClick=\{\(\) => openOutput\(output\)\}/);
});

test('layered layout is deterministic, separates ranks, and avoids sibling overlap', () => {
  const nodes = [node('a'), node('b'), node('c'), node('side')];
  const edges = [edge('ab', 'a', 'b'), edge('bc', 'b', 'c'), edge('aside', 'a', 'side')];
  const first = graphLayout.arrangeGraphNodes(nodes, edges);
  const second = graphLayout.arrangeGraphNodes(nodes, edges);
  assert.deepEqual(
    first.map(({ id, position }) => ({ id, position })),
    second.map(({ id, position }) => ({ id, position })),
  );
  const byId = new Map(first.map((item) => [item.id, item]));
  assert.ok(byId.get('b').position.x >= byId.get('a').position.x + 240 + 140);
  assert.ok(byId.get('c').position.x >= byId.get('b').position.x + 240 + 140);
  for (let left = 0; left < first.length; left += 1) {
    for (let right = left + 1; right < first.length; right += 1) {
      assert.equal(intersects(first[left], first[right]), false, `${first[left].id}/${first[right].id}`);
    }
  }
});

test('fan-in, Qwen outpaint, LoRA, and video-inpaint fixtures remain deterministic and readable', () => {
  const fixtures = [
    {
      name: 'fan-in',
      nodes: [
        node('source-a', 900, 0, { width: 260, height: 160 }),
        node('source-b', 900, 20, { width: 300, height: 220 }),
        node('merge', 420, 0, { width: 320, height: 260 }),
        node('output', 0, 0, { width: 240, height: 140 }),
      ],
      edges: [
        edge('a-merge', 'source-a', 'merge'),
        edge('b-merge', 'source-b', 'merge'),
        edge('merge-output', 'merge', 'output'),
      ],
    },
    {
      name: 'Qwen outpaint',
      nodes: [
        node('qwen-source', 1_000, 0, { width: 320, height: 260 }),
        node('qwen-mask', 1_000, 30, { width: 280, height: 190 }),
        node('qwen-runtime', 1_000, 60, { width: 360, height: 300 }),
        node('qwen-pipeline', 600, 0, { width: 340, height: 410 }),
        node('qwen-outpaint', 200, 0, { width: 420, height: 520 }),
        node('qwen-preview', -200, 0, { width: 260, height: 170 }),
      ],
      edges: [
        edge('qwen-runtime-pipeline', 'qwen-runtime', 'qwen-pipeline'),
        edge('qwen-pipeline-generate', 'qwen-pipeline', 'qwen-outpaint'),
        edge('qwen-source-generate', 'qwen-source', 'qwen-outpaint'),
        edge('qwen-mask-generate', 'qwen-mask', 'qwen-outpaint'),
        edge('qwen-generate-preview', 'qwen-outpaint', 'qwen-preview'),
      ],
    },
    {
      name: 'LoRA',
      nodes: [
        node('lora-quant', 1_200, 0, { width: 260, height: 210 }),
        node('lora-runtime', 900, 0, { width: 340, height: 320 }),
        node('lora-loader', 600, 0, { width: 360, height: 420 }),
        node('lora-adapter', 600, 40, { width: 300, height: 260 }),
        node('lora-generate', 200, 0, { width: 420, height: 500 }),
        node('lora-preview', -200, 0, { width: 260, height: 160 }),
      ],
      edges: [
        edge('lora-quant-runtime', 'lora-quant', 'lora-runtime'),
        edge('lora-runtime-loader', 'lora-runtime', 'lora-loader'),
        edge('lora-loader-generate', 'lora-loader', 'lora-generate'),
        edge('lora-adapter-generate', 'lora-adapter', 'lora-generate'),
        edge('lora-generate-preview', 'lora-generate', 'lora-preview'),
      ],
    },
    {
      name: 'video inpaint',
      nodes: [
        node('video-source', 900, 0, { width: 300, height: 230 }),
        node('video-mask', 900, 20, { width: 300, height: 230 }),
        node('video-pipeline', 900, 40, { width: 380, height: 440 }),
        node('video-inpaint', 350, 0, { width: 440, height: 540 }),
        node('video-export', -200, 0, { width: 280, height: 190 }),
      ],
      edges: [
        edge('video-source-inpaint', 'video-source', 'video-inpaint'),
        edge('video-mask-inpaint', 'video-mask', 'video-inpaint'),
        edge('video-pipeline-inpaint', 'video-pipeline', 'video-inpaint'),
        edge('video-inpaint-export', 'video-inpaint', 'video-export'),
      ],
    },
  ];

  fixtures.forEach((fixture) => {
    const beforeBackward = backwardEdgeCount(fixture.nodes, fixture.edges);
    const arranged = graphLayout.arrangeGraphNodes(fixture.nodes, fixture.edges);
    const repeated = graphLayout.arrangeGraphNodes(arranged, fixture.edges);
    assert.deepEqual(
      arranged.map(({ id, position, width, height }) => ({ id, position, width, height })),
      repeated.map(({ id, position, width, height }) => ({ id, position, width, height })),
      `${fixture.name} must reach a deterministic fixed point`,
    );
    assertSiblingClearance(arranged, fixture.name);
    assert.ok(
      backwardEdgeCount(arranged, fixture.edges) < beforeBackward,
      `${fixture.name} must reduce backward edges`,
    );
  });
});

test('barycentric sweeps reduce crossings without introducing backward edges', () => {
  const nodes = [
    node('source-1', 0, 0),
    node('source-2', 0, 220),
    node('source-3', 0, 440),
    node('target-1', 600, 0),
    node('target-2', 600, 220),
    node('target-3', 600, 440),
  ];
  const edges = [
    edge('cross-1', 'source-1', 'target-3'),
    edge('cross-2', 'source-2', 'target-2'),
    edge('cross-3', 'source-3', 'target-1'),
  ];
  const arranged = graphLayout.arrangeGraphNodes(nodes, edges);
  assert.ok(backwardEdgeCount(arranged, edges) <= backwardEdgeCount(nodes, edges));
  assert.ok(crossingCount(arranged, edges) < crossingCount(nodes, edges));
  assertSiblingClearance(arranged, 'crossing reduction');
});

test('cycles are collapsed into one rank and a loop is resized around locally arranged children', () => {
  const loop = node('loop', 0, 0, { type: 'loop', width: 360, height: 240 });
  loop.measured = { width: 360, height: 240 };
  const a = node('a', 0, 0, { parentId: 'loop' });
  const b = node('b', 0, 0, { parentId: 'loop' });
  const output = node('output');
  const nodes = [loop, a, b, output];
  const edges = [edge('ab', 'a', 'b'), edge('ba', 'b', 'a'), edge('out', 'b', 'output')];
  const arranged = graphLayout.arrangeGraphNodes(nodes, edges);
  const byId = new Map(arranged.map((item) => [item.id, item]));
  assert.equal(byId.get('a').position.x, byId.get('b').position.x);
  assert.ok(byId.get('b').position.y >= byId.get('a').position.y + 120 + graphLayout.GRAPH_LAYOUT_VERTICAL_GAP);
  assert.ok(byId.get('loop').width >= byId.get('a').position.x + 240 + 28);
  assert.ok(byId.get('loop').height >= byId.get('b').position.y + 120 + 64);
  assert.ok(byId.get('output').position.x >= byId.get('loop').position.x + byId.get('loop').width + 140);
});

test('measurement waiting requires two consecutive frames with identical dimensions', async () => {
  let reads = 0;
  const measuredNode = (width) =>
    node('measured', 0, 0, {
      width,
      height: 120,
    });
  await graphLayout.waitForGraphNodeMeasurements(() => {
    reads += 1;
    const current = measuredNode(reads === 1 ? 200 : 240);
    current.measured = { width: current.width, height: current.height };
    return [current];
  });
  assert.ok(reads >= 3, `expected a changed signature plus two stable frames, received ${reads} reads`);
});

test('text and nested file-path controls associate their labels with distinct inputs', async () => {
  const { default: InputField } = await server.ssrLoadModule('/src/fields/InputField.tsx');
  const { default: FileBrowserField } = await server.ssrLoadModule('/src/fields/FileBrowserField.tsx');
  for (const Component of [InputField, FileBrowserField]) {
    const markup = renderToStaticMarkup(
      createElement(
        ReactFlowProvider,
        null,
        createElement(Component, {
          nodeId: 'source',
          fieldKey: 'file',
          label: 'Source video',
          dataType: 'string',
          value: '@data/videos/owned.mp4',
          fieldOptions: { fileTypes: ['video'] },
          updateStore: () => {},
        }),
      ),
    );
    const labels = [...markup.matchAll(/<label[^>]*for="([^"]+)"/gu)].map((m) => m[1]);
    const inputs = markup.match(/<input\b[^>]*>/gu) ?? [];
    for (const input of inputs.filter((input) => !input.includes('type="file"'))) {
      const id = input.match(/\bid="([^"]+)"/u)?.[1];
      assert.ok(id && labels.includes(id), Component.name + ': the visible input must have its own label.');
    }
    const ids = inputs.map((input) => input.match(/\bid="([^"]+)"/u)?.[1]).filter(Boolean);
    assert.equal(new Set(ids).size, ids.length, Component.name + ': hidden pickers cannot share visible input IDs.');
  }
});

test('a standalone file editor keeps its own source player when the canvas has no matching dedicated preview', async () => {
  const { default: FileBrowserField } = await server.ssrLoadModule('/src/fields/FileBrowserField.tsx');
  for (const [kind, file] of [
    ['audio', 'selected.wav'],
    ['video', 'selected.mp4'],
  ]) {
    const render = (sourcePreview) =>
      renderToStaticMarkup(
        createElement(
          ReactFlowProvider,
          null,
          createElement(FileBrowserField, {
            nodeId: 'source',
            module: 'custom.User',
            action: 'Load',
            fieldKey: 'file',
            dataType: 'string',
            value: file,
            fieldOptions: { fileTypes: [kind] },
            sourcePreview,
            updateStore: () => {},
          }),
        ),
      );
    assert.match(render(undefined), new RegExp('<' + kind + '\\b'));
    assert.match(render(kind), /Drop to replace/);
    assert.doesNotMatch(render(kind), new RegExp('<' + kind + '\\b'));
    // A different completed result must remain playable alongside the current selection.
    const initial = studioStoreModule.useStudioStore.getInitialState();
    const slot = studioStoreModule.studioPreviewSlotKey('source', 'preview', initial.activeWorkflowTabId);
    const previousSlots = initial.previewSlots,
      previousOutputs = initial.outputs;
    try {
      initial.previewSlots = { ...previousSlots, [slot]: { status: 'ready', currentOutputId: 'old-result' } };
      initial.outputs = [{ id: 'old-result', displayType: kind, value: ['https://example.test/previous-' + file] }];
      assert.match(render(kind), new RegExp('<' + kind + '\\b'), 'different retained result');
      initial.previewSlots[slot] = { status: 'pending' };
      assert.match(render(kind), new RegExp('<' + kind + '\\b'), 'no playable result yet');
    } finally {
      initial.previewSlots = previousSlots;
      initial.outputs = previousOutputs;
    }
  }
});

test('measurement waiting distinguishes real late bounds from an incomplete timeout', async () => {
  const pending = node('late-controls', 0, 0);
  let reads = 0;
  assert.equal(
    await graphLayout.waitForGraphNodeMeasurements(() => {
      reads++;
      return [{ ...pending, ...(reads >= 4 ? { measured: { width: 337, height: 541 } } : {}) }];
    }, 100),
    true,
  );
  assert.ok(reads >= 5, 'Read the actual bounds on two consecutive frames.');
  assert.equal(
    await graphLayout.waitForGraphNodeMeasurements(() => [pending], 1),
    false,
    'A timeout must not be treated as a successful measurement.',
  );
});

for (const label of ['', false, null, undefined]) {
  test(`an intentionally blank visual label ${String(label)} still names the file-path input accessibly`, async () => {
    const { default: InputField } = await server.ssrLoadModule('/src/fields/InputField.tsx');
    const markup = renderToStaticMarkup(
      createElement(InputField, {
        nodeId: 'source',
        fieldKey: 'stage-node-source:file',
        label,
        dataType: 'string',
        value: '@data/videos/owned.mp4',
        updateStore: () => {},
      }),
    );
    assert.ok(
      markup.match(/<input\b[^>]*aria-label="File"/u),
      'A blank caption must retain a readable accessible name.',
    );
  });
}

test('measurement waiting starts its deadline on the first available browser frame', async () => {
  const previousNow = Date.now;
  const previousFrame = window.requestAnimationFrame;
  let clock = 0;
  let frames = 0;
  let reads = 0;
  Date.now = () => clock;
  window.requestAnimationFrame = (callback) =>
    setTimeout(() => {
      clock = frames++ === 0 ? 6_000 : clock + 1;
      callback(clock);
    }, 0);
  try {
    const pending = node('late-first-render', 0, 0);
    const ready = await graphLayout.waitForGraphNodeMeasurements(() => {
      reads++;
      return [{ ...pending, ...(reads > 1 ? { measured: { width: 337, height: 541 } } : {}) }];
    }, 5_000);
    assert.equal(ready, true, 'A busy initial render must allow ResizeObserver and two measured frames.');
    assert.equal(reads, 3);
  } finally {
    Date.now = previousNow;
    window.requestAnimationFrame = previousFrame;
  }
});

test('fresh layout waits for downloaded controls, stops on failure or a changed document, and bounds a stalled download', async () => {
  const previousDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const previousFrame = window.requestAnimationFrame;
  const previousNow = Date.now;
  let frame = 0;
  let releaseFrame = 6;
  let failed = false;
  const target = node('downloaded-controls', 0, 0);
  target.measured = { width: 320, height: 240 };
  try {
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      value: {
        getElementById: () => ({
          querySelector: (selector) => (selector === '[data-node-load-error]' ? failed : frame < releaseFrame),
        }),
      },
    });
    Date.now = () => frame * 1000;
    window.requestAnimationFrame = (callback) => {
      frame++;
      queueMicrotask(() => callback(Date.now()));
      return frame;
    };
    const wait = (isCurrent = () => true) =>
      graphLayout.waitForGraphNodeMeasurements(() => [target], 2000, { controlLoadTimeoutMs: 8000, isCurrent });
    assert.equal(await wait(), true);
    assert.equal(frame, 7, 'Only real controls with two stable frames can complete fresh layout.');
    frame = 0;
    releaseFrame = Infinity;
    assert.equal(await wait(), false);
    assert.equal(frame, 11);
    frame = 0;
    assert.equal(await wait(() => frame < 3), false);
    assert.equal(frame, 3, 'A tab switch or authored edit cancels before application.');
    frame = 0;
    failed = true;
    assert.equal(await wait(), false);
    assert.equal(frame, 1);
  } finally {
    window.requestAnimationFrame = previousFrame;
    Date.now = previousNow;
    if (previousDocument) Object.defineProperty(globalThis, 'document', previousDocument);
    else delete globalThis.document;
  }
});

test('fresh layout waits for the flow measurement to catch up with a mounted field', async () => {
  const target = node('prompt-with-layout-editor', 0, 0);
  target.measured = { width: 453, height: 479 };
  const previousDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const previousFrame = window.requestAnimationFrame;
  let frame = 0;
  try {
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      value: {
        getElementById: () => ({
          querySelector: () => null,
          closest: () => ({ offsetWidth: 656, offsetHeight: 789 }),
        }),
      },
    });
    window.requestAnimationFrame = (callback) => {
      if (++frame === 5) target.measured = { width: 656, height: 789 };
      queueMicrotask(() => callback(Date.now()));
      return frame;
    };
    assert.equal(await graphLayout.waitForGraphNodeMeasurements(() => [target]), true);
    assert.ok(frame >= 6, 'the older size can look stable on several frames after the editor mounts');
  } finally {
    window.requestAnimationFrame = previousFrame;
    if (previousDocument) Object.defineProperty(globalThis, 'document', previousDocument);
    else delete globalThis.document;
  }
});

test('an imported generated layout still separates real cards when one editor misses its measurement deadline', async () => {
  const { settleExampleWorkflowCanvas } = await server.ssrLoadModule('/src/studio/exampleWorkflow.ts');
  const flow = flowStoreModule.useFlowStore;
  const oldFlow = flow.getState();
  const oldDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const nodes = ['sampler', 'decoder'].map((id) => ({
    ...node(id, 0, 0),
    measured: { width: 420, height: 680 },
  }));
  try {
    flow.setState({ nodes, edges: [], historyTransaction: null });
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      value: { getElementById: () => ({ querySelector: (selector) => selector === '[data-node-load-error]' }) },
    });
    assert.equal(await settleExampleWorkflowCanvas({ fitNewNodeContents: false }), true);
    const [a, b] = flow.getState().nodes;
    assert.ok(Math.abs(a.position.x - b.position.x) >= 420 || Math.abs(a.position.y - b.position.y) >= 680);
    assert.deepEqual(a.measured, nodes[0].measured);
    assert.deepEqual(b.measured, nodes[1].measured);
  } finally {
    flow.setState(oldFlow);
    if (oldDocument) Object.defineProperty(globalThis, 'document', oldDocument);
    else delete globalThis.document;
  }
});

test('late fresh-workflow measurements preserve an intervening layout edit and leave a replacement tab alone', async () => {
  const { settleExampleWorkflowCanvas } = await server.ssrLoadModule('/src/studio/exampleWorkflow.ts');
  const studio = studioStoreModule.useStudioStore;
  const flow = flowStoreModule.useFlowStore;
  studio.getState().ensureWorkflowTabs();
  flow.getState().replaceGraph({ nodes: [node('first', 130, 260), node('second', 600, 260)], edges: [] });
  const previousFrame = window.requestAnimationFrame;
  try {
    let nextFrame;
    window.requestAnimationFrame = (callback) => {
      nextFrame = callback;
      return 1;
    };
    const editing = settleExampleWorkflowCanvas();
    const finishEditing = nextFrame;
    flow.getState().withHistory('Move second node', () =>
      flow.getState().replaceGraph({
        nodes: [node('first', 130, 260), node('second', 831, 733)],
        edges: [],
      }),
    );
    finishEditing();
    assert.equal(await editing, true);
    assert.deepEqual(flow.getState().nodes[1].position, { x: 831, y: 733 });
    const dragging = settleExampleWorkflowCanvas();
    const finishDragging = nextFrame;
    nextFrame = null;
    flow.getState().beginHistoryTransaction('Move node');
    try {
      finishDragging();
      // An in-progress gesture must stop the measurement loop before it schedules another frame.
      assert.equal(nextFrame, null);
      assert.equal(await dragging, true);
      assert.deepEqual(flow.getState().nodes[1].position, { x: 831, y: 733 });
    } finally {
      flow.getState().commitHistoryTransaction();
    }
    const switching = settleExampleWorkflowCanvas();
    const finishSwitching = nextFrame;
    studio.getState().createWorkflowTab('Another document');
    flow.getState().replaceGraph({ nodes: [node('other', 345, 543)], edges: [] });
    finishSwitching();
    assert.equal(await switching, false);
    assert.deepEqual(
      flow.getState().nodes.map(({ id, position }) => ({ id, position })),
      [{ id: 'other', position: { x: 345, y: 543 } }],
    );
  } finally {
    window.requestAnimationFrame = previousFrame;
  }
});

test('measurement readiness excludes hidden and folded Block projection leaves', async () => {
  const root = node('measured-root', 0, 0);
  root.data.blockInstanceV2 = {};
  root.measured = { width: 400, height: 420 };
  const internal = node('folded-leaf', 0, 0);
  internal.data.blockProjectionOwnerId = root.id;
  const hidden = node('hidden-node', 0, 0);
  hidden.hidden = true;
  assert.equal(
    await graphLayout.waitForGraphNodeMeasurements(() => [root, internal, hidden], 100),
    true,
    'Only nodes owned by the ordinary layout need a live canvas measurement.',
  );
});

test('fresh canonical utility examples do not acquire inferred managed-template authority', async () => {
  const { exampleWorkflowSnapshotFromGraph } = await server.ssrLoadModule('/src/studio/exampleWorkflow.ts');
  const { workflowSnapshotFromGraph } = await server.ssrLoadModule('/src/studio/workflowInference.ts');
  const graph = JSON.parse(
    fs.readFileSync(
      path.resolve(ROOT, '../MoDiff/data/graphs/studio/builtin-data-operation/data-conversion.json'),
      'utf8',
    ),
  );
  const original = structuredClone(graph);
  const fallback = studioStoreModule.useStudioStore.getState().form;
  assert.ok(
    workflowSnapshotFromGraph(graph, 'default', fallback).studioGraphBinding,
    'The old inference path recognizes managed role labels without a current receipt.',
  );
  const opened = exampleWorkflowSnapshotFromGraph(graph, 'default', fallback);
  assert.equal(
    opened.studioGraphBinding,
    null,
    'A fresh canonical Example is a graph, not an accepted managed-template receipt.',
  );
  const tabId = studioStoreModule.useStudioStore
    .getState()
    .createWorkflowTab('Native utility Example', opened, 'import', 'canonical-example');
  assert.equal(
    studioStoreModule.useStudioStore.getState().graphBinding,
    null,
    'Opening normalization must not recreate the inferred authority.',
  );
  assert.equal(
    studioStoreModule.useStudioStore.getState().workflowTabs.find((tab) => tab.id === tabId).snapshot
      .studioGraphBinding,
    null,
  );
  assert.deepEqual(opened.nodes, workflowSnapshotFromGraph(graph, 'default', fallback).nodes);
  assert.deepEqual(graph, original);
});

test('automatic form normalization reports a stale managed receipt without crashing or modifying its graph', async () => {
  const { useStudioRunActions } = await server.ssrLoadModule('/src/studio/useStudioRunActions.ts');
  const { workflowSnapshotFromGraph } = await server.ssrLoadModule('/src/studio/workflowInference.ts');
  const studio = studioStoreModule.useStudioStore,
    flow = flowStoreModule.useFlowStore,
    metadata = nodesStoreModule.useNodesStore;
  const oldStudio = studio.getState(),
    oldFlow = flow.getState(),
    oldMetadata = metadata.getState();
  try {
    const graph = JSON.parse(
      fs.readFileSync(
        path.resolve(ROOT, '../MoDiff/data/graphs/studio/builtin-data-operation/data-conversion.json'),
        'utf8',
      ),
    );
    const opened = workflowSnapshotFromGraph(graph, 'default', { ...oldStudio.form, resourceMode: 'expert' });
    const spec = {
      schemaVersion: 1,
      canonicalizationVersion: 1,
      id: 'test-data-spec',
      modelType: 'BuiltinDataOperation',
      mode: 'data_conversion',
      executionProfileId: 'test-data-profile',
      loaderModule: 'modules.Text',
      loaderAction: 'ProcessText',
      executionPath: 'builtin-data-operation',
      pipelineClass: 'BuiltinDataOperationV1',
      defaultRepo: 'builtin://modiff/data-operations/v1',
      roles: [],
      edges: [],
      bindings: [],
      autoFields: [],
      actions: [],
      contentHash: 'studio-spec-v1-12345678',
    };
    metadata.setState({
      studioExecutionSpecInvalid: false,
      studioModelCapabilities: [
        {
          modelType: 'BuiltinDataOperation',
          studioExecutionSpecSchemaVersion: 1,
          studioExecutionSpecModes: ['data_conversion'],
          studioExecutionSpecs: [spec],
        },
      ],
    });
    flow.setState({ nodes: opened.nodes, edges: opened.edges });
    studio.setState({
      form: opened.studioForm,
      graphBinding: opened.studioGraphBinding,
      graphFinalization: null,
      lastError: null,
    });
    const before = structuredClone(flow.getState().nodes);
    let actions;
    function Harness() {
      actions = useStudioRunActions({
        isConnected: false,
        missingInstallTarget: null,
        installHfModel: async () => null,
        setIsWorking: () => {},
      });
      return null;
    }
    renderToStaticMarkup(createElement(Harness));
    assert.doesNotThrow(() => actions.updateAndSync({ device: 'cpu:0' }));
    assert.match(studio.getState().lastError, /execution specification receipt is stale/);
    assert.equal(studio.getState().graphFinalization.status, 'error');
    assert.deepEqual(flow.getState().nodes, before, 'The rejected sync cannot rewrite executable inputs.');
    assert.throws(
      () => graphBridge.syncStudioGraphValues(studio.getState().form),
      /execution specification receipt is stale/,
      'The strict imperative guard remains in force.',
    );
  } finally {
    studio.setState(oldStudio);
    flow.setState(oldFlow);
    metadata.setState(oldMetadata);
  }
});

test('fresh example layout follows its document while initial form settings settle', async () => {
  const { settleExampleWorkflowCanvas } = await server.ssrLoadModule('/src/studio/exampleWorkflow.ts');
  const flow = flowStoreModule.useFlowStore;
  const studio = studioStoreModule.useStudioStore;
  const oldFlow = flow.getState(),
    oldStudio = studio.getState(),
    oldFrame = window.requestAnimationFrame;
  try {
    for (const change of ['form', 'canvas', 'tab']) {
      const measured = node('fresh-layout', 72, 91);
      measured.measured = { width: 337, height: 541 };
      flow.setState({ nodes: [measured], edges: [], layoutRevision: 0 });
      studio.setState({ activeWorkflowTabId: null, workflowCanvasEpoch: 0, workflowFormEpoch: 0 });
      let first = true;
      window.requestAnimationFrame = (callback) =>
        setTimeout(() => {
          if (first) {
            first = false;
            studio.setState(
              change === 'form'
                ? { workflowFormEpoch: 1 }
                : change === 'canvas'
                  ? { workflowCanvasEpoch: 1 }
                  : { activeWorkflowTabId: 'another-document' },
            );
          }
          callback(Date.now());
        }, 0);
      assert.equal(await settleExampleWorkflowCanvas(), change === 'form', change);
      assert.equal(flow.getState().layoutRevision, change === 'form' ? 1 : 0, change);
      assert.deepEqual(
        flow.getState().nodes[0].data.params,
        measured.data.params,
        'Layout never edits execution inputs.',
      );
    }
  } finally {
    window.requestAnimationFrame = oldFrame;
    flow.setState(oldFlow);
    studio.setState(oldStudio);
  }
});

test('fresh paired image inputs have room for the first previews without changing their saved fields', async () => {
  const { exampleWorkflowSnapshotFromGraph, settleExampleWorkflowCanvas } = await server.ssrLoadModule(
    '/src/studio/exampleWorkflow.ts',
  );
  const flow = flowStoreModule.useFlowStore;
  const studio = studioStoreModule.useStudioStore;
  const oldFlow = flow.getState();
  const oldStudio = studio.getState();
  const canonical = JSON.parse(
    fs.readFileSync(
      path.resolve(
        process.env.MODIFF_BACKEND_DIR ?? path.join(ROOT, '../MoDiff'),
        'data/graphs/studio/stable-diffusion-pipeline/inpaint.json',
      ),
      'utf8',
    ),
  );
  const original = structuredClone(canonical);
  const opened = exampleWorkflowSnapshotFromGraph(canonical, 'default', oldStudio.form);
  const nodes = opened.nodes.map((item) => ({ ...item, measured: { width: 400, height: 302 } }));
  const sources = nodes.filter((item) => ['node-05', 'node-06'].includes(item.id));
  const initialLayout = graphLayout.arrangeGraphNodes(nodes, opened.edges);
  const separation = (items) =>
    Math.abs(items.find(({ id }) => id === 'node-05').position.y - items.find(({ id }) => id === 'node-06').position.y);
  try {
    flow.setState({ nodes, edges: opened.edges, layoutRevision: 0 });
    studio.setState({ activeWorkflowTabId: null, workflowCanvasEpoch: 0, workflowFormEpoch: 0 });
    assert.equal(await settleExampleWorkflowCanvas(), true);
    const laidOut = flow.getState().nodes;
    assert.ok(
      separation(laidOut) >= separation(initialLayout) + 200,
      'The blank image stack must have room for a decoded preview and its next file row.',
    );
    for (const source of sources) {
      const actual = laidOut.find(({ id }) => id === source.id);
      assert.deepEqual(actual.data.params, source.data.params);
      assert.deepEqual(actual.measured, source.measured);
    }
    assert.deepEqual(canonical, original);
    assert.deepEqual(flow.getState().edges, opened.edges);
    await flow.getState().arrangeGraph({ history: false });
    assert.equal(
      separation(flow.getState().nodes),
      separation(initialLayout),
      'Explicit Arrange stays based on the currently rendered sizes.',
    );
  } finally {
    flow.setState(oldFlow);
    studio.setState(oldStudio);
  }
});

test('graph finalization wait preserves failures and reports a bounded timeout', async () => {
  const failed = graphFinalization.settleGraphFinalization(Promise.reject(new Error('dynamic field failure')));
  const failedResult = await graphFinalization.waitForSettledGraphFinalization(failed, 100);
  assert.equal(failedResult.status, 'error');
  assert.equal(failedResult.error.message, 'dynamic field failure');

  let complete;
  const delayed = graphFinalization.settleGraphFinalization(
    new Promise((resolve) => {
      complete = resolve;
    }),
  );
  const timedOut = await graphFinalization.waitForSettledGraphFinalization(delayed, 1);
  assert.deepEqual(timedOut, { status: 'timeout' });
  complete('late topology');
  assert.deepEqual(await delayed, { status: 'complete', value: 'late topology' });
});

test('connection validity feedback overlays preserve the transmitted type color', () => {
  const source = fs.readFileSync(path.join(ROOT, 'src', 'theme', 'reactFlowStyles.ts'), 'utf8');
  const typeStroke = 'stroke: var(--modiff-flow-connection-color, var(--color-modiff-subtle-text));';
  const typeFill = 'fill: var(--modiff-flow-connection-color, var(--color-modiff-subtle-text));';
  const invalidPath = source.match(/\.invalid-connection \.react-flow__connection-path \{([\s\S]*?)\}/)?.[1] ?? '';
  const validPath = source.match(/\.valid-connection \.react-flow__connection-path \{([\s\S]*?)\}/)?.[1] ?? '';
  const invalidMarker = source.match(/\.invalid-connection #connection-marker rect \{([\s\S]*?)\}/)?.[1] ?? '';
  const validMarker = source.match(/\.valid-connection #connection-marker rect \{([\s\S]*?)\}/)?.[1] ?? '';

  assert.ok(invalidPath.includes(typeStroke));
  assert.ok(validPath.includes(typeStroke));
  assert.ok(invalidMarker.includes(typeFill));
  assert.ok(validMarker.includes(typeFill));
  assert.match(invalidPath, /drop-shadow\(.*--color-modiff-red/);
  assert.match(validPath, /drop-shadow\(.*--color-modiff-green/);
  assert.doesNotMatch(invalidPath, /stroke:\s*var\(--color-modiff-red\)/);
  assert.doesNotMatch(validPath, /stroke:\s*var\(--color-modiff-green\)/);
});

test('edge decoration survives restore, dynamic parameter replacement, connect, undo, and redo', () => {
  const nodes = [
    node('source', 0, 0, {
      params: { output: { display: 'output', type: ['video', 'image'] } },
    }),
    node('target', 400, 0, {
      params: { input: { display: 'input', type: ['image', 'video'] } },
    }),
  ];
  const rawEdge = edge('restored-edge', 'source', 'target');
  const store = flowStoreModule.useFlowStore.getState();
  store.replaceGraph({ nodes, edges: [rawEdge], viewport: { x: 0, y: 0, zoom: 1 } });
  assert.deepEqual(flowStoreModule.useFlowStore.getState().edges[0].data.connectionType, ['image', 'video']);

  flowStoreModule.useFlowStore.getState().setParam('target', 'input', 'video', 'type');
  assert.equal(flowStoreModule.useFlowStore.getState().edges[0].data.connectionType, 'video');

  flowStoreModule.useFlowStore.getState().replaceNodeParams('target', {
    input: { display: 'input', type: ['video', 'image'] },
  });
  assert.deepEqual(flowStoreModule.useFlowStore.getState().edges[0].data.connectionType, ['image', 'video']);

  flowStoreModule.useFlowStore.getState().onEdgesChange([{ id: 'restored-edge', type: 'remove' }]);
  assert.equal(flowStoreModule.useFlowStore.getState().edges.length, 0);
  flowStoreModule.useFlowStore.getState().undo();
  assert.deepEqual(flowStoreModule.useFlowStore.getState().edges[0].data.connectionType, ['image', 'video']);
  flowStoreModule.useFlowStore.getState().redo();
  assert.equal(flowStoreModule.useFlowStore.getState().edges.length, 0);

  flowStoreModule.useFlowStore.getState().onConnect({
    source: 'source',
    sourceHandle: 'output',
    target: 'target',
    targetHandle: 'input',
    edgeType: 'smoothstep',
  });
  const connected = flowStoreModule.useFlowStore.getState().edges[0];
  assert.deepEqual(connected.data.connectionType, ['image', 'video']);
  assert.equal(connected.style.stroke, connectionTypes.connectionColor(['image', 'video']));
  assert.equal(connected.markerEnd.color, connectionTypes.connectionColor(['image', 'video']));
});

test('edge decoration survives graph repair and blueprint insertion', () => {
  const repairNodes = [
    node('repair-source', 0, 0, {
      params: { output: { display: 'output', type: ['image', 'video'] } },
    }),
    node('repair-target', 400, 0, {
      params: { input: { display: 'input', type: 'video' } },
    }),
  ];
  const repaired = graphFixerModule.materializeGraphFixes({ nodes: repairNodes, edges: [], registry: {} }, [
    {
      id: 'repair-connect',
      issueId: 'missing-input',
      title: 'Connect video',
      description: 'Restore the video input.',
      confidence: 'safe',
      operations: [
        {
          kind: 'connect',
          source: { nodeId: 'repair-source', handle: 'output' },
          target: { nodeId: 'repair-target', handle: 'input' },
        },
      ],
    },
  ]);
  flowStoreModule.useFlowStore
    .getState()
    .replaceGraph(
      { nodes: repaired.nodes, edges: repaired.edges },
      { historyLabel: 'Fix graph', clearRemovedCache: false },
    );
  let repairedEdge = flowStoreModule.useFlowStore.getState().edges[0];
  assert.equal(repairedEdge.data.connectionType, 'video');
  assert.equal(repairedEdge.style.stroke, connectionTypes.connectionColor('video'));
  assert.equal(repairedEdge.markerEnd.color, connectionTypes.connectionColor('video'));

  const blueprintNodes = [
    node('blueprint-source', 0, 0, {
      params: { output: { display: 'output', type: ['audio', 'image'] } },
    }),
    node('blueprint-target', 400, 0, {
      params: { input: { display: 'input', type: 'audio' } },
    }),
  ];
  studioStoreModule.useStudioStore.setState({
    blueprints: [
      {
        id: 'typed-blueprint',
        name: 'Typed blueprint',
        nodes: blueprintNodes,
        edges: [edge('blueprint-edge', 'blueprint-source', 'blueprint-target')],
        exposedInputs: [],
        exposedOutputs: [],
        createdAt: 1,
        updatedAt: 1,
      },
    ],
  });
  studioStoreModule.useStudioStore.getState().insertBlueprint('typed-blueprint');
  const blueprintEdge = flowStoreModule.useFlowStore
    .getState()
    .edges.find((item) => item.data?.connectionType === 'audio');
  assert.ok(blueprintEdge, 'inserted blueprint edge must be decorated');
  assert.equal(blueprintEdge.style.stroke, connectionTypes.connectionColor('audio'));
  assert.equal(blueprintEdge.markerEnd.color, connectionTypes.connectionColor('audio'));
});

test('blueprints cannot copy managed ownership and explicit binding membership survives a missing-node refresh', () => {
  const originalNodes = [
    { ...managedNode('managed-source', 'prompt'), selected: true },
    { ...managedNode('managed-target', 'preview', { x: 400 }), selected: true },
  ];
  const originalEdges = [edge('managed-edge', 'managed-source', 'managed-target')];
  flowStoreModule.useFlowStore.setState({ nodes: originalNodes, edges: originalEdges });

  const blueprintId = studioStoreModule.useStudioStore.getState().createBlueprintFromSelection('Managed copy');
  assert.ok(blueprintId);
  const blueprint = studioStoreModule.useStudioStore.getState().blueprints.find((item) => item.id === blueprintId);
  assert.ok(blueprint);
  assert.ok(
    blueprint.nodes.every((item) => item.data?.studioOwned === undefined && item.data?.studioRole === undefined),
    'stored blueprint nodes must not retain internal managed provenance',
  );

  const binding = {
    mode: 'text_to_image',
    modelType: 'QwenImageModularPipeline',
    nodes: { prompt: 'managed-source', preview: 'managed-target' },
    managedNodeIds: ['managed-source', 'managed-target'],
    managedEdgeIds: ['managed-edge'],
    fingerprint: 'managed-blueprint-test',
    createdAt: 1,
    updatedAt: 1,
  };
  studioStoreModule.useStudioStore.setState({
    graphBinding: binding,
    graphFinalization: { status: 'complete', managedEdgeCount: 1 },
  });
  studioStoreModule.useStudioStore.getState().insertBlueprint(blueprintId);

  const insertedNodes = flowStoreModule.useFlowStore
    .getState()
    .nodes.filter((item) => !binding.managedNodeIds.includes(item.id));
  assert.equal(insertedNodes.length, 2);
  assert.ok(
    insertedNodes.every((item) => item.data.studioOwned === undefined && item.data.studioRole === undefined),
    'inserted blueprint nodes must remain ordinary user graph nodes',
  );
  assert.equal(graphBridge.inspectStudioGraphBindingDivergence()?.kind, 'extra_graph_node');

  const extension = managedNode('managed-extension', 'upscaler', { x: 800 });
  flowStoreModule.useFlowStore.setState({ nodes: [...originalNodes, extension], edges: originalEdges });
  studioStoreModule.useStudioStore.setState({ graphBinding: binding });
  const registered = graphBridge.refreshStudioManagedGraphBinding(['managed-extension']);
  assert.deepEqual(registered?.managedNodeIds, ['managed-source', 'managed-target', 'managed-extension']);

  flowStoreModule.useFlowStore.setState({ nodes: [originalNodes[1], extension], edges: [] });
  const refreshed = graphBridge.refreshStudioManagedGraphBinding();
  assert.ok(
    refreshed?.managedNodeIds.includes('managed-source'),
    'an edge refresh must not erase missing managed membership before divergence can report it',
  );
  assert.equal(graphBridge.inspectStudioGraphBindingDivergence()?.kind, 'missing_managed_node');
});

test('backend execution specs materialize exact image, video, and audio recipes with sealed receipts', async () => {
  const roleRows = [
    ['diffusersQuantization', 'modules.DiffusersRuntime.PipelineQuantizationConfigV2', -1280, -80],
    ['diffusersRecipe', 'modules.DiffusersRuntime.DiffusersExecutionRecipe', -900, -80],
    ['diffusersImagePipeline', 'modules.DiffusersImage.LoadPipeline', -520, -80],
    ['diffusersImageGenerate', 'modules.DiffusersImage.Generate', -120, -80],
    ['preview', 'modules.Image.Preview', 980, -80],
  ];
  const edgeRows = [
    ['diffusersQuantization', 'quantization_config', 'diffusersRecipe', 'quantization_config'],
    ['diffusersRecipe', 'execution_recipe', 'diffusersImagePipeline', 'execution_recipe'],
    ['diffusersImagePipeline', 'pipeline', 'diffusersImageGenerate', 'pipeline'],
    ['diffusersImageGenerate', 'images', 'preview', 'image'],
  ];
  const bindingRows = [
    ['diffusersQuantization', 'backend', 'quantizationMode'],
    ['diffusersQuantization', 'components', 'quantizedComponents'],
    ['diffusersQuantization', 'dtype', 'dtype'],
    ['diffusersRecipe', 'device_map', 'deviceMapNone'],
    ['diffusersRecipe', 'offload_mode', 'offloadMode'],
    ['diffusersRecipe', 'device', 'device'],
    ['diffusersRecipe', 'attention_backend', 'attentionBackend'],
    ['diffusersRecipe', 'attention_components', 'empty'],
    ['diffusersRecipe', 'vae_slicing', 'true'],
    ['diffusersRecipe', 'vae_tiling', 'true'],
    ['diffusersRecipe', 'regional_compile', 'regionalCompile'],
    ['diffusersRecipe', 'denoiser_cache', 'denoiserCache'],
    ['diffusersRecipe', 'layerwise_casting', 'layerwiseCasting'],
    ['diffusersRecipe', 'channels_last', 'channelsLast'],
    ['diffusersImagePipeline', 'model_id', 'artifact'],
    ['diffusersImagePipeline', 'pipeline_class', 'pipelineClass'],
    ['diffusersImagePipeline', 'mode', 'mode'],
    ['diffusersImagePipeline', 'dtype', 'dtype'],
    ['diffusersImagePipeline', 'device', 'device'],
    ['diffusersImagePipeline', 'quantization_mode', 'quantizationMode'],
    ['diffusersImagePipeline', 'quantized_components', 'pipelineQuantizedComponents'],
    ['diffusersImagePipeline', 'auto_offload', 'autoOffload'],
    ['diffusersImagePipeline', 'offload_mode', 'offloadMode'],
    ['diffusersImageGenerate', 'prompt', 'prompt'],
    ['diffusersImageGenerate', 'negative_prompt', 'negativePrompt'],
    ['diffusersImageGenerate', 'width', 'width'],
    ['diffusersImageGenerate', 'height', 'height'],
    ['diffusersImageGenerate', 'seed', 'seed'],
    ['diffusersImageGenerate', 'num_inference_steps', 'steps'],
    ['diffusersImageGenerate', 'guidance_scale', 'guidanceScale'],
    ['diffusersImageGenerate', 'strength', 'strength'],
    ['diffusersImageGenerate', 'output_type', 'outputType'],
    ['diffusersImageGenerate', 'max_sequence_length', 'maxSequenceLength'],
  ];
  const autoFields = [
    'resolvedArtifact',
    'artifact',
    'installTarget.repo',
    'modelRepo',
    'pipelineClass',
    'dtype',
    'offloadMode',
    'quantizedComponents',
    'attentionBackend',
    'regionalCompile',
    'denoiserCache',
    'layerwiseCasting',
    'channelsLast',
  ];
  const makeSpec = (modelType, profileId, repo, contentHash) => ({
    schemaVersion: 1,
    canonicalizationVersion: 1,
    id: `${profileId.split(':')[0]}:text-to-image:v1`,
    modelType,
    mode: 'text_to_image',
    executionProfileId: profileId,
    loaderModule: 'modules.DiffusersImage',
    loaderAction: 'LoadPipeline',
    executionPath: 'direct-diffusers-image',
    pipelineClass: 'FluxPipeline',
    defaultRepo: repo,
    roles: structuredClone(roleRows),
    edges: structuredClone(edgeRows),
    bindings: structuredClone(bindingRows),
    autoFields: [...autoFields],
    actions: [],
    contentHash,
  });
  const schnellSpec = makeSpec(
    'FluxSchnellPipeline',
    'flux-schnell:direct',
    'black-forest-labs/FLUX.1-schnell',
    'studio-spec-v1-9cd1abb5',
  );
  const sdxlRevision = '462165984030d82259a11f4367a4eed129e94a7b';
  const sdxlSpec = {
    ...makeSpec(
      'StableDiffusionXLPipeline',
      'sdxl-base:direct',
      'stabilityai/stable-diffusion-xl-base-1.0',
      'studio-spec-v1-27ba61cf',
    ),
    id: 'sdxl-base:text-to-image:v1',
    pipelineClass: 'StableDiffusionXLPipeline',
    bindings: [...bindingRows, ['diffusersImagePipeline', 'revision', 'defaultRevision']],
  };
  const zRevision = 'f332072aa78be7aecdf3ee76d5c247082da564a6';
  const zSpec = {
    ...makeSpec('ZImageModularPipeline', 'z-image:auto', 'Tongyi-MAI/Z-Image-Turbo', 'studio-spec-v1-zimage'),
    id: 'z-image:text-to-image:v1',
    pipelineClass: 'ZImagePipeline',
  };
  const qwenImageRevision = '25468b98e3276ca6700de15c6628e51b7de54a26';
  const qwenImageSpec = {
    ...makeSpec(
      'QwenImageModularPipeline',
      'qwen-image:t2i-direct',
      'Qwen/Qwen-Image-2512',
      'studio-spec-v1-qwenimage',
    ),
    id: 'qwen-image-2512:text-to-image:v1',
    pipelineClass: 'QwenImagePipeline',
  };
  const devSpec = makeSpec(
    'FluxDevPipeline',
    'flux-dev:direct',
    'black-forest-labs/FLUX.1-dev',
    'studio-spec-v1-d5ee399d',
  );
  const kreaSpec = makeSpec(
    'FluxKreaPipeline',
    'flux-krea:direct',
    'black-forest-labs/FLUX.1-Krea-dev',
    'studio-spec-v1-34a1abeb',
  );
  const kleinSpec = {
    ...makeSpec(
      'Flux2KleinPipeline',
      'flux2-klein:direct',
      'black-forest-labs/FLUX.2-klein-4B',
      'studio-spec-v1-e11dfdc6',
    ),
    id: 'flux2-klein:text-to-image:v1',
    pipelineClass: 'Flux2KleinPipeline',
  };
  const depthRoleRows = [
    ...roleRows.slice(0, 3),
    ['loadImage', 'modules.Image.Load', -520, 300],
    ['diffusersImageControl', 'modules.DiffusersImage.ControlGenerate', -120, -80],
    roleRows[4],
  ];
  const depthEdgeRows = [
    ...edgeRows.slice(0, 2),
    ['diffusersImagePipeline', 'pipeline', 'diffusersImageControl', 'pipeline'],
    ['loadImage', 'image', 'diffusersImageControl', 'control_image'],
    ['diffusersImageControl', 'images', 'preview', 'image'],
  ];
  const depthBindingRows = [
    ...bindingRows.slice(0, 23),
    ['loadImage', 'file', 'controlImage'],
    ['loadImage', 'alpha_channel', 'alphaMode'],
    ...bindingRows.slice(23).map(([, param, source]) => ['diffusersImageControl', param, source]),
  ];
  const depthSpec = {
    ...makeSpec(
      'FluxDepthPipeline',
      'flux-depth:direct',
      'black-forest-labs/FLUX.1-Depth-dev',
      'studio-spec-v1-2d8b881e',
    ),
    id: 'flux-depth:control-image:v1',
    mode: 'control_image',
    pipelineClass: 'FluxControlPipeline',
    roles: depthRoleRows,
    edges: depthEdgeRows,
    bindings: depthBindingRows,
  };
  const cannySpec = {
    ...depthSpec,
    id: 'flux-canny:control-image:v1',
    modelType: 'FluxCannyPipeline',
    executionProfileId: 'flux-canny:direct',
    defaultRepo: 'black-forest-labs/FLUX.1-Canny-dev',
    contentHash: 'studio-spec-v1-82045f56',
  };
  const editRoleRows = [
    ...roleRows.slice(0, 3),
    ['loadImage', 'modules.Image.Load', -520, 300],
    ['diffusersImageEdit', 'modules.DiffusersImage.Edit', -120, -80],
    roleRows[4],
  ];
  const editEdgeRows = [
    ...edgeRows.slice(0, 2),
    ['diffusersImagePipeline', 'pipeline', 'diffusersImageEdit', 'pipeline'],
    ['loadImage', 'image', 'diffusersImageEdit', 'image'],
    ['diffusersImageEdit', 'images', 'preview', 'image'],
  ];
  const editBindingRows = [
    ...bindingRows.slice(0, 23),
    ['loadImage', 'file', 'referenceImages'],
    ['loadImage', 'alpha_channel', 'alphaMode'],
    ...bindingRows.slice(23, 31).map(([, param, source]) => ['diffusersImageEdit', param, source]),
    ['diffusersImageEdit', 'reference_strength', 'conditioningScale'],
    ...bindingRows.slice(31).map(([, param, source]) => ['diffusersImageEdit', param, source]),
  ];
  const kleinEditSpec = {
    ...kleinSpec,
    id: 'flux2-klein:edit-image:v1',
    mode: 'edit_image',
    roles: editRoleRows,
    edges: editEdgeRows,
    bindings: editBindingRows,
    contentHash: 'studio-spec-v1-ab4da919',
  };
  const kleinMultiSpec = {
    ...kleinEditSpec,
    id: 'flux2-klein:multi-image-reference-edit:v1',
    mode: 'multi_image_reference_edit',
    contentHash: 'studio-spec-v1-756c2d69',
  };
  const reduxSpec = {
    ...makeSpec(
      'FluxReduxPipeline',
      'flux-redux:direct',
      'black-forest-labs/FLUX.1-Redux-dev',
      'studio-spec-v1-18e2c4ac',
    ),
    id: 'flux-redux:edit-image:v1',
    mode: 'edit_image',
    pipelineClass: 'FluxReduxPipeline',
    roles: editRoleRows,
    edges: editEdgeRows,
    bindings: editBindingRows,
  };
  const sdxlEditSpec = {
    ...reduxSpec,
    id: 'sdxl-base:edit-image:v1',
    modelType: 'StableDiffusionXLPipeline',
    executionProfileId: 'sdxl-base:img2img-direct',
    pipelineClass: 'StableDiffusionXLImg2ImgPipeline',
    defaultRepo: 'stabilityai/stable-diffusion-xl-base-1.0',
    bindings: [...editBindingRows, ['diffusersImagePipeline', 'revision', 'defaultRevision']],
    contentHash: 'studio-spec-v1-sdxledit',
  };
  const devEditSpec = {
    ...sdxlEditSpec,
    id: 'flux-dev:edit-image:v1',
    modelType: 'FluxDevPipeline',
    executionProfileId: 'flux-dev:img2img-direct',
    pipelineClass: 'FluxImg2ImgPipeline',
    defaultRepo: devSpec.defaultRepo,
    bindings: [...editBindingRows, ['diffusersImagePipeline', 'revision', 'defaultRevision']],
    contentHash: 'studio-spec-v1-fluxdevedit',
  };
  const zEditSpec = {
    ...devEditSpec,
    id: 'z-image:edit-image:v1',
    modelType: 'ZImageModularPipeline',
    executionProfileId: 'z-image:img2img-direct',
    pipelineClass: 'ZImageImg2ImgPipeline',
    defaultRepo: zSpec.defaultRepo,
    contentHash: 'studio-spec-v1-zimageedit',
  };
  const qwenImageEditSpec = {
    ...devEditSpec,
    id: 'qwen-image-2512:edit-image:v1',
    modelType: 'QwenImageModularPipeline',
    executionProfileId: 'qwen-image:img2img-direct',
    pipelineClass: 'QwenImageImg2ImgPipeline',
    defaultRepo: qwenImageSpec.defaultRepo,
    contentHash: 'studio-spec-v1-qwenimageedit',
  };
  const kontextSpec = {
    ...reduxSpec,
    id: 'flux-kontext:edit-image:v1',
    modelType: 'FluxKontextPipeline',
    executionProfileId: 'flux-kontext:direct',
    pipelineClass: 'FluxKontextPipeline',
    defaultRepo: 'black-forest-labs/FLUX.1-Kontext-dev',
    contentHash: 'studio-spec-v1-393009a9',
  };
  const kontextMultiSpec = {
    ...kontextSpec,
    id: 'flux-kontext:multi-image-reference-edit:v1',
    mode: 'multi_image_reference_edit',
    contentHash: 'studio-spec-v1-aa060039',
  };
  const inpaintRoleRows = [
    ...roleRows.slice(0, 3),
    ['loadImage', 'modules.Image.Load', -520, 300],
    ['loadMask', 'modules.Image.Load', -520, 560],
    ['diffusersImageInpaint', 'modules.DiffusersImage.Inpaint', -120, -80],
    roleRows[4],
  ];
  const inpaintEdgeRows = [
    ...edgeRows.slice(0, 2),
    ['diffusersImagePipeline', 'pipeline', 'diffusersImageInpaint', 'pipeline'],
    ['loadImage', 'image', 'diffusersImageInpaint', 'image'],
    ['loadMask', 'image', 'diffusersImageInpaint', 'mask_image'],
    ['diffusersImageInpaint', 'images', 'preview', 'image'],
  ];
  const inpaintBindingRows = [
    ...bindingRows.slice(0, 23),
    ['loadImage', 'file', 'referenceImages'],
    ['loadImage', 'alpha_channel', 'alphaMode'],
    ['loadMask', 'file', 'maskImage'],
    ['loadMask', 'alpha_channel', 'removeAlpha'],
    ...bindingRows.slice(23, 31).map(([, param, source]) => ['diffusersImageInpaint', param, source]),
    ['diffusersImageInpaint', 'reference_strength', 'conditioningScale'],
    ...bindingRows.slice(31).map(([, param, source]) => ['diffusersImageInpaint', param, source]),
  ];
  const sdxlInpaintSpec = {
    ...sdxlEditSpec,
    id: 'sdxl-base:inpaint:v1',
    mode: 'inpaint',
    executionProfileId: 'sdxl-base:inpaint-direct',
    pipelineClass: 'StableDiffusionXLInpaintPipeline',
    roles: inpaintRoleRows,
    edges: inpaintEdgeRows,
    bindings: [...inpaintBindingRows, ['diffusersImagePipeline', 'revision', 'defaultRevision']],
    contentHash: 'studio-spec-v1-sdxlinpaint',
  };
  const devInpaintSpec = {
    ...sdxlInpaintSpec,
    id: 'flux-dev:inpaint:v1',
    modelType: 'FluxDevPipeline',
    executionProfileId: 'flux-dev:inpaint-direct',
    pipelineClass: 'FluxInpaintPipeline',
    defaultRepo: devSpec.defaultRepo,
    bindings: [...inpaintBindingRows, ['diffusersImagePipeline', 'revision', 'defaultRevision']],
    contentHash: 'studio-spec-v1-fluxdevinpaint',
  };
  const qwenImageInpaintSpec = {
    ...devInpaintSpec,
    id: 'qwen-image-2512:inpaint:v1',
    modelType: 'QwenImageModularPipeline',
    executionProfileId: 'qwen-image:inpaint-direct',
    pipelineClass: 'QwenImageInpaintPipeline',
    defaultRepo: qwenImageSpec.defaultRepo,
    contentHash: 'studio-spec-v1-qwenimageinpaint',
  };
  const fillSpec = {
    ...makeSpec('FluxFillPipeline', 'flux-fill:direct', 'black-forest-labs/FLUX.1-Fill-dev', 'studio-spec-v1-ba8c8dd1'),
    id: 'flux-fill:inpaint:v1',
    mode: 'inpaint',
    pipelineClass: 'FluxFillPipeline',
    roles: inpaintRoleRows,
    edges: inpaintEdgeRows,
    bindings: inpaintBindingRows,
  };
  const fillOutpaintSpec = {
    ...fillSpec,
    id: 'flux-fill:outpaint:v1',
    mode: 'outpaint',
    contentHash: 'studio-spec-v1-5c0d7413',
  };
  const qwenInpaintSpec = {
    ...fillSpec,
    id: 'qwen-image-edit:inpaint:v1',
    modelType: 'QwenImageEditModularPipeline',
    executionProfileId: 'qwen-edit:direct-inpaint',
    pipelineClass: 'QwenImageEditInpaintPipeline',
    defaultRepo: 'Qwen/Qwen-Image-Edit',
    contentHash: 'studio-spec-v1-ac52abb3',
  };
  const qwenOutpaintRoleRows = [
    ...roleRows.slice(0, 3),
    ['loadImage', 'modules.Image.Load', -520, 300],
    ['qwenOutpaintCanvas', 'modules.DiffusersImage.OutpaintCanvas', -520, 300],
    ['diffusersImageInpaint', 'modules.DiffusersImage.Inpaint', -120, -80],
    roleRows[4],
  ];
  const qwenOutpaintEdgeRows = [
    ...edgeRows.slice(0, 2),
    ['diffusersImagePipeline', 'pipeline', 'diffusersImageInpaint', 'pipeline'],
    ['loadImage', 'image', 'qwenOutpaintCanvas', 'image'],
    ['qwenOutpaintCanvas', 'canvas', 'diffusersImageInpaint', 'image'],
    ['qwenOutpaintCanvas', 'mask_image', 'diffusersImageInpaint', 'mask_image'],
    ['diffusersImageInpaint', 'images', 'preview', 'image'],
  ];
  const qwenOutpaintBindingRows = [
    ...inpaintBindingRows.filter(([role]) => role !== 'loadMask'),
    ['qwenOutpaintCanvas', 'width', 'width'],
    ['qwenOutpaintCanvas', 'height', 'height'],
    ['qwenOutpaintCanvas', 'left', 'outpaintLeft'],
    ['qwenOutpaintCanvas', 'right', 'outpaintRight'],
    ['qwenOutpaintCanvas', 'top', 'outpaintTop'],
    ['qwenOutpaintCanvas', 'bottom', 'outpaintBottom'],
    ['qwenOutpaintCanvas', 'overlap', 'outpaintOverlap'],
    ['qwenOutpaintCanvas', 'feather', 'outpaintFeather'],
    ['qwenOutpaintCanvas', 'fill_color', 'outpaintFillColor'],
  ];
  const qwenOutpaintSpec = {
    ...qwenInpaintSpec,
    id: 'qwen-image-edit:outpaint:v1',
    mode: 'outpaint',
    roles: qwenOutpaintRoleRows,
    edges: qwenOutpaintEdgeRows,
    bindings: qwenOutpaintBindingRows,
    contentHash: 'studio-spec-v1-4ffd900b',
  };
  const qwenModularRoleRows = [
    ['models', 'modules.ModularDiffusers.ModelsLoader', -720, -80],
    ['prompt', 'modules.ModularDiffusers.EncodePrompt', -360, -240],
    ['loadImage', 'modules.Image.Load', -720, 320],
    ['imageEncode', 'modules.ModularDiffusers.ImageEncode', -360, 320],
    ['denoise', 'modules.ModularDiffusers.Denoise', 80, -80],
    ['decode', 'modules.ModularDiffusers.DecodeLatents', 440, -80],
    ['preview', 'modules.Image.Preview', 800, -80],
  ];
  const qwenModularEdgeRows = [
    ['models', 'text_encoders', 'prompt', 'text_encoders'],
    ['models', 'unet_out', 'denoise', 'unet'],
    ['models', 'scheduler', 'denoise', 'scheduler'],
    ['models', 'vae_out', 'imageEncode', 'vae'],
    ['models', 'vae_out', 'decode', 'vae'],
    ['loadImage', 'image', 'prompt', 'image'],
    ['loadImage', 'image', 'imageEncode', 'image'],
    ['prompt', 'embeddings', 'denoise', 'embeddings'],
    ['imageEncode', 'image_latents', 'denoise', 'image_latents'],
    ['imageEncode', 'route_state_out', 'denoise', 'route_state_in'],
    ['denoise', 'latents', 'decode', 'latents'],
    ['denoise', 'route_state_out', 'decode', 'route_state_in'],
    ['decode', 'images', 'preview', 'image'],
  ];
  const qwenModularBindingRows = [
    ['models', 'model_type', 'pipelineClass'],
    ['models', 'repo_id', 'artifact'],
    ['models', 'dtype', 'dtype'],
    ['models', 'device', 'device'],
    ['models', 'auto_offload', 'autoOffload'],
    ['models', 'offload_mode', 'offloadMode'],
    ['models', 'trust_remote_code', 'false'],
    ['loadImage', 'file', 'referenceImages'],
    ['loadImage', 'alpha_channel', 'alphaMode'],
    ['prompt', 'prompt', 'prompt'],
    ['prompt', 'negative_prompt', 'negativePrompt'],
    ['imageEncode', 'seed', 'seed'],
    ['denoise', 'seed', 'seed'],
    ['denoise', 'num_inference_steps', 'steps'],
    ['denoise', 'guidance_scale', 'guidanceScale'],
  ];
  const qwenModularSpec = {
    ...qwenInpaintSpec,
    id: 'qwen-image-edit:edit-image:v1',
    mode: 'edit_image',
    executionProfileId: 'qwen-edit:modular',
    loaderModule: 'modules.ModularDiffusers',
    loaderAction: 'ModelsLoader',
    executionPath: 'modular-diffusers',
    pipelineClass: 'QwenImageEditModularPipeline',
    roles: qwenModularRoleRows,
    edges: qwenModularEdgeRows,
    bindings: qwenModularBindingRows,
    contentHash: 'studio-spec-v1-ae6a6ce8',
  };
  const qwenEditPlusSpec = {
    ...qwenModularSpec,
    id: 'qwen-image-edit-plus:edit-image:v1',
    modelType: 'QwenImageEditPlusModularPipeline',
    executionProfileId: 'qwen-edit-plus:modular',
    pipelineClass: 'QwenImageEditPlusModularPipeline',
    defaultRepo: 'Qwen/Qwen-Image-Edit-2511',
    contentHash: 'studio-spec-v1-28b9f604',
  };
  const qwenEditPlusMultiSpec = {
    ...qwenEditPlusSpec,
    id: 'qwen-image-edit-plus:multi-image-reference-edit:v1',
    mode: 'multi_image_reference_edit',
    contentHash: 'studio-spec-v1-86a68b80',
  };
  const qwenLayeredBindings = qwenModularBindingRows.map((item) =>
    item[0] === 'loadImage' && item[1] === 'alpha_channel' ? ['loadImage', 'alpha_channel', 'addAlpha'] : item,
  );
  qwenLayeredBindings.splice(11, 0, ['prompt', 'max_sequence_length', 'maxSequenceLength']);
  qwenLayeredBindings.push(['denoise', 'layers', 'layers']);
  const qwenLayeredSpec = {
    ...qwenModularSpec,
    id: 'qwen-image-layered:layer-decomposition:v1',
    modelType: 'QwenImageLayeredModularPipeline',
    mode: 'layer_decomposition',
    executionProfileId: 'qwen-layered:modular',
    pipelineClass: 'QwenImageLayeredModularPipeline',
    defaultRepo: 'Qwen/Qwen-Image-Layered',
    edges: qwenModularEdgeRows.filter(([, sourceHandle]) => sourceHandle !== 'route_state_out'),
    bindings: qwenLayeredBindings,
    contentHash: 'studio-spec-v1-dda194f0',
  };
  const qwenControlRoleRows = [
    ['models', 'modules.ModularDiffusers.ModelsLoader', -720, -80],
    ['prompt', 'modules.ModularDiffusers.EncodePrompt', -360, -240],
    ['loadImage', 'modules.Image.Load', -720, 320],
    ['controlnetModel', 'modules.ModularDiffusers.AutoModelLoader', -360, 520],
    ['controlnet', 'modules.ModularDiffusers.Controlnet', 80, 320],
    ['denoise', 'modules.ModularDiffusers.Denoise', 80, -80],
    ['decode', 'modules.ModularDiffusers.DecodeLatents', 440, -80],
    ['preview', 'modules.Image.Preview', 800, -80],
  ];
  const qwenControlEdgeRows = [
    ['models', 'text_encoders', 'prompt', 'text_encoders'],
    ['models', 'unet_out', 'denoise', 'unet'],
    ['models', 'scheduler', 'denoise', 'scheduler'],
    ['models', 'vae_out', 'controlnet', 'vae'],
    ['models', 'vae_out', 'decode', 'vae'],
    ['loadImage', 'image', 'controlnet', 'control_image'],
    ['controlnetModel', 'model', 'controlnet', 'controlnet'],
    ['prompt', 'embeddings', 'denoise', 'embeddings'],
    ['controlnet', 'controlnet_bundle', 'denoise', 'controlnet_bundle'],
    ['controlnet', 'route_state_out', 'denoise', 'route_state_in'],
    ['denoise', 'latents', 'decode', 'latents'],
    ['denoise', 'route_state_out', 'decode', 'route_state_in'],
    ['decode', 'images', 'preview', 'image'],
  ];
  const qwenControlBindingRows = [
    ...qwenModularBindingRows.slice(0, 7),
    ['loadImage', 'file', 'controlImage'],
    ['loadImage', 'alpha_channel', 'alphaMode'],
    ['controlnetModel', 'model_type', 'kind'],
    ['controlnetModel', 'model_id', 'repo'],
    ['controlnetModel', 'dtype', 'dtype'],
    ['controlnetModel', 'subfolder', 'empty'],
    ['controlnetModel', 'variant', 'empty'],
    ['controlnetModel', 'trust_remote_code', 'false'],
    ['controlnetModel', 'revision', 'revision'],
    ['controlnetModel', 'device', 'device'],
    ['controlnetModel', 'auto_offload', 'autoOffload'],
    ['controlnetModel', 'offload_mode', 'offloadMode'],
    ['prompt', 'prompt', 'prompt'],
    ['prompt', 'negative_prompt', 'negativePrompt'],
    ['controlnet', 'model_type', 'pipelineClass'],
    ['controlnet', 'width', 'width'],
    ['controlnet', 'height', 'height'],
    ['controlnet', 'seed', 'seed'],
    ['controlnet', 'controlnet_conditioning_scale', 'conditioningScale'],
    ['denoise', 'width', 'width'],
    ['denoise', 'height', 'height'],
    ['denoise', 'seed', 'seed'],
    ['denoise', 'num_inference_steps', 'steps'],
    ['denoise', 'guidance_scale', 'guidanceScale'],
    ['denoise', 'strength', 'strength'],
  ];
  const qwenControlSpec = {
    ...qwenModularSpec,
    id: 'qwen-image-2512:control-image:v1',
    modelType: 'QwenImageModularPipeline',
    mode: 'control_image',
    executionProfileId: 'qwen-image:modular',
    pipelineClass: 'QwenImageModularPipeline',
    defaultRepo: 'Qwen/Qwen-Image-2512',
    roles: qwenControlRoleRows,
    edges: qwenControlEdgeRows,
    bindings: qwenControlBindingRows,
    contentHash: 'studio-spec-v1-2b0e0b6a',
  };
  const videoRoleRows = [
    ['diffusersQuantization', 'modules.DiffusersRuntime.PipelineQuantizationConfigV2', -1280, -80],
    ['diffusersRecipe', 'modules.DiffusersRuntime.DiffusersExecutionRecipe', -900, -80],
    ['wanPipeline', 'modules.DiffusersVideo.LoadPipeline', -520, -80],
    ['wanGenerate', 'modules.DiffusersVideo.Generate', 220, -80],
    ['videoExport', 'modules.Video.Export', 640, -80],
  ];
  const videoEdgeRows = [
    ['diffusersQuantization', 'quantization_config', 'diffusersRecipe', 'quantization_config'],
    ['diffusersRecipe', 'execution_recipe', 'wanPipeline', 'execution_recipe'],
    ['wanPipeline', 'pipeline', 'wanGenerate', 'pipeline'],
    ['wanGenerate', 'video_out', 'videoExport', 'video'],
  ];
  const videoBindingRows = [
    ['diffusersQuantization', 'backend', 'quantizationMode'],
    ['diffusersQuantization', 'components', 'quantizedComponents'],
    ['diffusersQuantization', 'dtype', 'dtype'],
    ['diffusersRecipe', 'device_map', 'deviceMapNone'],
    ['diffusersRecipe', 'offload_mode', 'offloadMode'],
    ['diffusersRecipe', 'device', 'device'],
    ['diffusersRecipe', 'attention_backend', 'nativeFlashAttention'],
    ['diffusersRecipe', 'attention_components', 'transformer'],
    ['diffusersRecipe', 'vae_slicing', 'true'],
    ['diffusersRecipe', 'vae_tiling', 'videoVaeTiling'],
    ['diffusersRecipe', 'regional_compile', 'regionalCompile'],
    ['diffusersRecipe', 'denoiser_cache', 'denoiserCache'],
    ['diffusersRecipe', 'layerwise_casting', 'layerwiseCasting'],
    ['diffusersRecipe', 'channels_last', 'channelsLast'],
    ['wanPipeline', 'model_id', 'artifact'],
    ['wanPipeline', 'pipeline_class', 'pipelineClass'],
    ['wanPipeline', 'revision', 'empty'],
    ['wanPipeline', 'dtype', 'dtype'],
    ['wanPipeline', 'device', 'device'],
    ['wanPipeline', 'auto_offload', 'autoOffload'],
    ['wanPipeline', 'offload_mode', 'offloadMode'],
    ['wanGenerate', 'prompt', 'prompt'],
    ['wanGenerate', 'mode', 'mode'],
    ['wanGenerate', 'negative_prompt', 'negativePrompt'],
    ['wanGenerate', 'width', 'width'],
    ['wanGenerate', 'height', 'height'],
    ['wanGenerate', 'seed', 'seed'],
    ['wanGenerate', 'num_frames', 'numFrames'],
    ['wanGenerate', 'num_inference_steps', 'steps'],
    ['wanGenerate', 'guidance_scale', 'guidanceScale'],
    ['wanGenerate', 'scheduler_flow_shift', 'shift'],
    ['wanGenerate', 'conditioning_scale', 'conditioningScale'],
    ['wanGenerate', 'strength', 'strength'],
    ['wanGenerate', 'denoise_strength', 'strength'],
    ['wanGenerate', 'frame_rate', 'fps'],
    ['wanGenerate', 'guidance_scale_2', 'guidanceScale2'],
    ['wanGenerate', 'use_guidance_scale_2', 'useGuidanceScale2'],
    ['wanGenerate', 'output_type', 'outputType'],
    ['wanGenerate', 'max_sequence_length', 'maxSequenceLength'],
    ['wanGenerate', 'attention_kwargs_json', 'attentionKwargsJson'],
    ['videoExport', 'fps', 'fps'],
  ];
  const ti2vSpec = {
    ...makeSpec(
      'WanTI2VPipeline',
      'wan-22-ti2v-5b:direct',
      'Wan-AI/Wan2.2-TI2V-5B-Diffusers',
      'studio-spec-v1-a83efd57',
    ),
    id: 'wan-22-ti2v-5b:text-to-video:v1',
    mode: 'text_to_video',
    executionPath: 'direct-diffusers-video',
    loaderModule: 'modules.DiffusersVideo',
    pipelineClass: 'WanTI2VPipeline',
    roles: videoRoleRows,
    edges: videoEdgeRows,
    bindings: [
      ...videoBindingRows.map(([role, param, source]) => [
        role,
        param,
        role === 'wanPipeline' && param === 'revision' ? 'defaultRevision' : source,
      ]),
      ['wanPipeline', 'execution_profile_id', 'executionProfileId'],
    ],
  };
  const wanT2vSpec = {
    ...ti2vSpec,
    id: 'wan-21-t2v-1.3b:text-to-video:v1',
    modelType: 'WanVideoPipeline',
    executionProfileId: 'wan-text-to-video:direct',
    pipelineClass: 'WanPipeline',
    defaultRepo: 'Wan-AI/Wan2.1-T2V-1.3B-Diffusers',
    contentHash: 'studio-spec-v1-10c9a3f2',
    bindings: videoBindingRows,
  };
  const wanVaceT2vSpec = {
    ...wanT2vSpec,
    id: 'wan-vace-1.3b:text-to-video:v1',
    modelType: 'WanVACEPipeline',
    executionProfileId: 'wan-vace:direct',
    executionPath: 'direct-wan-vace',
    pipelineClass: 'WanVACEPipeline',
    defaultRepo: 'Wan-AI/Wan2.1-VACE-1.3B-diffusers',
    bindings: wanT2vSpec.bindings.map(([role, param, source]) => [
      role,
      param,
      role === 'wanPipeline' && param === 'revision' ? 'wanVaceRevision' : source,
    ]),
    contentHash: 'studio-spec-v1-4a34e319',
  };
  const wanV2vRoleRows = [
    ...videoRoleRows,
    ['loadVideo', 'modules.Video.Load', -520, 260],
    ['normalizeVideo', 'modules.VideoConditioning.Normalize', -160, 260],
  ];
  const wanV2vEdgeRows = [
    ...videoEdgeRows,
    ['loadVideo', 'video', 'normalizeVideo', 'video'],
    ['normalizeVideo', 'output', 'wanGenerate', 'video'],
  ];
  const wanV2vBindingRows = [
    ...videoBindingRows,
    ['loadVideo', 'file', 'sourceVideo'],
    ['normalizeVideo', 'width', 'width'],
    ['normalizeVideo', 'height', 'height'],
    ['normalizeVideo', 'num_frames', 'numFrames'],
  ];
  const wanVaceInpaintRoleRows = [
    ...wanV2vRoleRows,
    ['loadMaskVideo', 'modules.Video.Load', -520, 520],
    ['alignMaskVideo', 'modules.VideoConditioning.AlignMask', -160, 520],
  ];
  const wanVaceInpaintEdgeRows = [
    ...wanV2vEdgeRows,
    ['normalizeVideo', 'output', 'alignMaskVideo', 'video'],
    ['loadMaskVideo', 'video', 'alignMaskVideo', 'mask'],
    ['alignMaskVideo', 'output', 'wanGenerate', 'mask'],
  ];
  const wanVaceInpaintBindingRows = [
    ...wanV2vBindingRows.map(([role, param, source]) => [
      role,
      param,
      role === 'wanPipeline' && param === 'revision' ? 'wanVaceRevision' : source,
    ]),
    ['loadMaskVideo', 'file', 'maskVideo'],
    ['alignMaskVideo', 'threshold', 'maskThreshold127'],
    ['alignMaskVideo', 'grow_pixels', 'inpaintMaskGrow96'],
  ];
  const wanVaceInpaintSpec = {
    ...wanVaceT2vSpec,
    id: 'wan-vace-1.3b:video-inpaint:v1',
    mode: 'video_inpaint',
    roles: wanVaceInpaintRoleRows,
    edges: wanVaceInpaintEdgeRows,
    bindings: wanVaceInpaintBindingRows,
    contentHash: 'studio-spec-v1-d0b56303',
  };
  const wanVaceOutpaintSpec = {
    ...wanVaceInpaintSpec,
    id: 'wan-vace-1.3b:video-outpaint:v1',
    mode: 'video_outpaint',
    bindings: wanVaceInpaintSpec.bindings.map(([role, param, source]) => [
      role,
      param,
      role === 'alignMaskVideo' && param === 'grow_pixels' ? 'outpaintMaskGrow0' : source,
    ]),
    contentHash: 'studio-spec-v1-1fd16911',
  };
  const wanVaceControlRoleRows = [
    ...videoRoleRows,
    ['loadControlVideo', 'modules.Video.Load', -520, 260],
    ['normalizeVideo', 'modules.VideoConditioning.Normalize', -160, 260],
  ];
  const wanVaceControlEdgeRows = [
    ...videoEdgeRows,
    ['loadControlVideo', 'video', 'normalizeVideo', 'video'],
    ['normalizeVideo', 'output', 'wanGenerate', 'video'],
  ];
  const wanVaceControlBindingRows = [
    ...wanVaceT2vSpec.bindings,
    ['loadControlVideo', 'file', 'controlVideo'],
    ['normalizeVideo', 'width', 'width'],
    ['normalizeVideo', 'height', 'height'],
    ['normalizeVideo', 'num_frames', 'numFrames'],
  ];
  const wanVaceControlSpec = {
    ...wanVaceT2vSpec,
    id: 'wan-vace-1.3b:control-to-video:v1',
    mode: 'control_to_video',
    roles: wanVaceControlRoleRows,
    edges: wanVaceControlEdgeRows,
    bindings: wanVaceControlBindingRows,
    contentHash: 'studio-spec-v1-d05d263d',
  };
  const wanV2vSpec = {
    ...wanT2vSpec,
    id: 'wan-21-t2v-1.3b:video-to-video:v1',
    mode: 'video_to_video',
    executionProfileId: 'wan-video-to-video:direct',
    pipelineClass: 'WanVideoToVideoPipeline',
    roles: wanV2vRoleRows,
    edges: wanV2vEdgeRows,
    bindings: wanV2vBindingRows,
    contentHash: 'studio-spec-v1-473c930e',
  };
  const wanColorSpec = {
    ...wanV2vSpec,
    id: 'wan-21-t2v-1.3b:video-color-edit:v1',
    mode: 'video_color_edit',
    contentHash: 'studio-spec-v1-0be460bc',
  };
  const ltxBindingRows = videoBindingRows
    .filter(([role, param]) => role !== 'wanGenerate' || param !== 'scheduler_flow_shift')
    .map(([role, param, source]) => [
      role,
      param,
      role === 'diffusersRecipe' && param === 'attention_backend'
        ? 'nativeMath'
        : role === 'diffusersRecipe' && param === 'attention_components'
          ? 'empty'
          : source,
    ]);
  const ltxSpec = {
    ...ti2vSpec,
    id: 'ltx-video-0.9.8-13b-distilled:text-to-video:v1',
    modelType: 'LTXVideoPipeline',
    executionProfileId: 'ltx-video:direct',
    pipelineClass: 'LTXConditionPipeline',
    defaultRepo: 'Lightricks/LTX-Video-0.9.8-13B-distilled',
    bindings: ltxBindingRows,
    contentHash: 'studio-spec-v1-8f100d39',
  };
  const i2vRoleRows = [...videoRoleRows, ['loadImage', 'modules.Image.Load', -520, 300]];
  const i2vEdgeRows = [...videoEdgeRows, ['loadImage', 'image', 'wanGenerate', 'reference_images']];
  const i2vBindingRows = [
    ...videoBindingRows
      .filter(([role, param]) => role !== 'wanGenerate' || param !== 'scheduler_flow_shift')
      .map(([role, param, source]) => [
        role,
        param,
        role === 'diffusersQuantization' && param === 'components'
          ? 'dualQuantizedComponents'
          : role === 'diffusersRecipe' && param === 'attention_components'
            ? 'dualTransformer'
            : role === 'diffusersRecipe' && param === 'vae_tiling'
              ? 'true'
              : source,
      ]),
    ['loadImage', 'file', 'referenceImages'],
    ['loadImage', 'alpha_channel', 'alphaMode'],
  ];
  const i2vSpec = {
    ...makeSpec(
      'WanImageToVideoPipeline',
      'wan-22-image-to-video:direct',
      'Wan-AI/Wan2.2-I2V-A14B-Diffusers',
      'studio-spec-v1-fed2321d',
    ),
    id: 'wan-22-i2v-a14b:image-to-video:v1',
    mode: 'image_to_video',
    executionPath: 'direct-diffusers-video',
    loaderModule: 'modules.DiffusersVideo',
    pipelineClass: 'WanImageToVideoPipeline',
    roles: i2vRoleRows,
    edges: i2vEdgeRows,
    bindings: i2vBindingRows,
  };
  const ltxImageSpec = {
    ...ltxSpec,
    id: 'ltx-video-0.9.8-13b-distilled:image-to-video:v1',
    mode: 'image_to_video',
    roles: i2vRoleRows,
    edges: i2vEdgeRows,
    bindings: [
      ...ltxBindingRows,
      ['loadImage', 'file', 'referenceImages'],
      ['loadImage', 'alpha_channel', 'alphaMode'],
    ],
    contentHash: 'studio-spec-v1-71f17ad0',
  };
  const ltxVideoSpec = {
    ...ltxSpec,
    id: 'ltx-video-0.9.8-13b-distilled:video-to-video:v1',
    mode: 'video_to_video',
    roles: wanV2vRoleRows,
    edges: wanV2vEdgeRows,
    bindings: [
      ...ltxBindingRows.map(([role, param, source]) => [
        role,
        param,
        role === 'wanGenerate' && param === 'strength' ? 'conditioningScale' : source,
      ]),
      ['loadVideo', 'file', 'sourceVideo'],
      ['normalizeVideo', 'width', 'width'],
      ['normalizeVideo', 'height', 'height'],
      ['normalizeVideo', 'num_frames', 'numFrames'],
    ],
    contentHash: 'studio-spec-v1-ad97d224',
  };
  const ltxReferenceSpec = {
    ...ltxImageSpec,
    id: 'ltx-video-0.9.8-13b-distilled:reference-to-video:v1',
    mode: 'reference_to_video',
    contentHash: 'studio-spec-v1-0c5abd50',
  };
  const audioRoleRows = [
    ['diffusersQuantization', 'modules.DiffusersRuntime.PipelineQuantizationConfigV2', -1280, -80],
    ['diffusersRecipe', 'modules.DiffusersRuntime.DiffusersExecutionRecipe', -900, -80],
    ['audioPipeline', 'modules.DiffusersAudio.LoadPipeline', -520, -80],
    ['audioGenerate', 'modules.DiffusersAudio.Generate', -120, -80],
    ['audioExport', 'modules.Audio.Export', 1060, -80],
  ];
  const audioEdgeRows = [
    ['diffusersQuantization', 'quantization_config', 'diffusersRecipe', 'quantization_config'],
    ['diffusersRecipe', 'execution_recipe', 'audioPipeline', 'execution_recipe'],
    ['audioPipeline', 'pipeline', 'audioGenerate', 'pipeline'],
    ['audioGenerate', 'audio', 'audioExport', 'audio'],
  ];
  const audioBindingRows = [
    ...videoBindingRows
      .slice(0, 14)
      .map(([role, param, source]) => [
        role,
        param,
        source === 'nativeFlashAttention' ? 'attentionBackend' : source === 'transformer' ? 'empty' : source,
      ]),
    ['audioPipeline', 'model_id', 'artifact'],
    ['audioPipeline', 'pipeline_class', 'pipelineClass'],
    ['audioPipeline', 'mode', 'mode'],
    ['audioPipeline', 'dtype', 'dtype'],
    ['audioPipeline', 'device', 'device'],
    ['audioPipeline', 'auto_offload', 'autoOffload'],
    ['audioPipeline', 'offload_mode', 'offloadMode'],
    ['audioGenerate', 'task_type', 'text2music'],
    ['audioGenerate', 'prompt', 'prompt'],
    ['audioGenerate', 'negative_prompt', 'negativePrompt'],
    ['audioGenerate', 'lyrics', 'lyrics'],
    ['audioGenerate', 'audio_duration', 'audioDuration'],
    ['audioGenerate', 'extension_duration', 'extensionDuration'],
    ['audioGenerate', 'vocal_language', 'vocalLanguage'],
    ['audioGenerate', 'seed', 'seed'],
    ['audioGenerate', 'num_inference_steps', 'steps'],
    ['audioGenerate', 'guidance_scale', 'guidanceScale'],
    ['audioGenerate', 'shift', 'shift'],
    ['audioGenerate', 'bpm', 'bpmNormalized'],
    ['audioGenerate', 'keyscale', 'keyscale'],
    ['audioGenerate', 'timesignature', 'timesignature'],
    ['audioGenerate', 'repainting_start', 'repaintingStart'],
    ['audioGenerate', 'repainting_end', 'repaintingEnd'],
    ['audioGenerate', 'audio_cover_strength', 'audioCoverStrength'],
    ['audioGenerate', 'return_continuation_tail', 'false'],
    ['audioGenerate', 'sample_rate', 'sampleRate48000'],
    ['audioExport', 'sample_rate', 'sampleRate48000'],
  ];
  const audioVariationRoleRows = [['loadAudio', 'modules.Audio.Load', -520, 300], ...audioRoleRows];
  const audioVariationEdgeRows = [
    ['diffusersQuantization', 'quantization_config', 'diffusersRecipe', 'quantization_config'],
    ['diffusersRecipe', 'execution_recipe', 'audioPipeline', 'execution_recipe'],
    ['audioPipeline', 'pipeline', 'audioGenerate', 'pipeline'],
    ['loadAudio', 'audio', 'audioGenerate', 'source_audio'],
    ['audioGenerate', 'audio', 'audioExport', 'audio'],
  ];
  const audioVariationBindingRows = [
    ['loadAudio', 'file', 'sourceAudio'],
    ...audioBindingRows.map(([role, param, source]) => [
      role,
      param,
      role === 'audioGenerate' && param === 'task_type' ? 'cover' : source,
    ]),
  ];
  const audioContinuationRoleRows = [
    ...audioVariationRoleRows,
    ['audioLoudnessMatch', 'modules.Audio.MatchLoudness', 300, -80],
    ['audioJoin', 'modules.Audio.Join', 680, -80],
  ];
  const audioContinuationEdgeRows = [
    ['diffusersQuantization', 'quantization_config', 'diffusersRecipe', 'quantization_config'],
    ['diffusersRecipe', 'execution_recipe', 'audioPipeline', 'execution_recipe'],
    ['audioPipeline', 'pipeline', 'audioGenerate', 'pipeline'],
    ['loadAudio', 'audio', 'audioGenerate', 'source_audio'],
    ['audioGenerate', 'audio', 'audioLoudnessMatch', 'audio'],
    ['loadAudio', 'audio', 'audioLoudnessMatch', 'reference'],
    ['audioLoudnessMatch', 'output', 'audioJoin', 'continuation'],
    ['loadAudio', 'audio', 'audioJoin', 'source'],
    ['audioJoin', 'output', 'audioExport', 'audio'],
  ];
  const audioContinuationBindingRows = [
    ['loadAudio', 'file', 'sourceAudio'],
    ...audioBindingRows.map(([role, param, source]) => [
      role,
      param,
      role === 'audioGenerate' && param === 'task_type'
        ? 'continuation'
        : role === 'audioGenerate' && param === 'return_continuation_tail'
          ? 'true'
          : source,
    ]),
    ['audioLoudnessMatch', 'reference_window_seconds', 'referenceWindow15'],
    ['audioLoudnessMatch', 'target_peak_dbfs', 'targetPeakMinus1'],
    ['audioLoudnessMatch', 'max_adjustment_db', 'maxAdjustment12'],
    ['audioJoin', 'boundary_fade_seconds', 'boundaryFade001'],
  ];
  const audioRepaintBindingRows = [
    ['loadAudio', 'file', 'sourceAudio'],
    ...audioBindingRows.map(([role, param, source]) => [
      role,
      param,
      role === 'audioGenerate' && param === 'task_type' ? 'repaint' : source,
    ]),
  ];
  const aceSpec = {
    ...makeSpec(
      'AceStepAudioPipeline',
      'ace-step-audio:direct',
      'ACE-Step/acestep-v15-xl-turbo-diffusers',
      'studio-spec-v1-4bc8ed64',
    ),
    id: 'ace-step-v1.5-xl-turbo:text-to-audio:v1',
    mode: 'text_to_audio',
    loaderModule: 'modules.DiffusersAudio',
    executionPath: 'direct-diffusers-audio',
    pipelineClass: 'AceStepPipeline',
    roles: audioRoleRows,
    edges: audioEdgeRows,
    bindings: audioBindingRows,
  };
  const aceVariationSpec = {
    ...aceSpec,
    id: 'ace-step-v1.5-xl-turbo:audio-variation:v1',
    mode: 'audio_variation',
    roles: audioVariationRoleRows,
    edges: audioVariationEdgeRows,
    bindings: audioVariationBindingRows,
    contentHash: 'studio-spec-v1-eb222623',
  };
  const aceContinuationSpec = {
    ...aceSpec,
    id: 'ace-step-v1.5-xl-turbo:audio-continuation:v1',
    mode: 'audio_continuation',
    roles: audioContinuationRoleRows,
    edges: audioContinuationEdgeRows,
    bindings: audioContinuationBindingRows,
    contentHash: 'studio-spec-v1-541adefc',
  };
  const aceRepaintSpec = {
    ...aceSpec,
    id: 'ace-step-v1.5-xl-turbo:audio-repaint:v1',
    mode: 'audio_repaint',
    roles: audioVariationRoleRows,
    edges: audioVariationEdgeRows,
    bindings: audioRepaintBindingRows,
    contentHash: 'studio-spec-v1-8f5c37c7',
  };
  const threeDRoleRows = [
    ['diffusersQuantization', 'modules.DiffusersRuntime.PipelineQuantizationConfigV2', -1280, -80],
    ['diffusersRecipe', 'modules.DiffusersRuntime.DiffusersExecutionRecipe', -900, -80],
    ['diffusersThreeDPipeline', 'modules.DiffusersThreeD.LoadPipeline', -520, -80],
    ['diffusersThreeDGenerate', 'modules.DiffusersThreeD.GenerateRenderedArtifact', -120, -80],
    ['videoExport', 'modules.Video.Export', 420, -80],
  ];
  const threeDEdgeRows = [
    ['diffusersQuantization', 'quantization_config', 'diffusersRecipe', 'quantization_config'],
    ['diffusersRecipe', 'execution_recipe', 'diffusersThreeDPipeline', 'execution_recipe'],
    ['diffusersThreeDPipeline', 'pipeline', 'diffusersThreeDGenerate', 'pipeline'],
    ['diffusersThreeDGenerate', 'video', 'videoExport', 'video'],
  ];
  const threeDBindingRows = [
    ['diffusersQuantization', 'backend', 'quantizationMode'],
    ['diffusersQuantization', 'components', 'empty'],
    ['diffusersQuantization', 'dtype', 'dtype'],
    ['diffusersRecipe', 'device_map', 'deviceMapNone'],
    ['diffusersRecipe', 'offload_mode', 'offloadMode'],
    ['diffusersRecipe', 'device', 'device'],
    ['diffusersRecipe', 'attention_backend', 'attentionBackend'],
    ['diffusersRecipe', 'attention_components', 'empty'],
    ['diffusersRecipe', 'vae_slicing', 'false'],
    ['diffusersRecipe', 'vae_tiling', 'false'],
    ['diffusersRecipe', 'regional_compile', 'false'],
    ['diffusersRecipe', 'denoiser_cache', 'denoiserCache'],
    ['diffusersRecipe', 'layerwise_casting', 'false'],
    ['diffusersRecipe', 'channels_last', 'false'],
    ['diffusersThreeDPipeline', 'model_id', 'artifact'],
    ['diffusersThreeDPipeline', 'pipeline_class', 'pipelineClass'],
    ['diffusersThreeDPipeline', 'mode', 'mode'],
    ['diffusersThreeDPipeline', 'revision', 'defaultRevision'],
    ['diffusersThreeDPipeline', 'dtype', 'dtype'],
    ['diffusersThreeDPipeline', 'device', 'device'],
    ['diffusersThreeDPipeline', 'auto_offload', 'autoOffload'],
    ['diffusersThreeDPipeline', 'offload_mode', 'offloadMode'],
    ['diffusersThreeDGenerate', 'prompt', 'prompt'],
    ['diffusersThreeDGenerate', 'seed', 'seed'],
    ['diffusersThreeDGenerate', 'num_inference_steps', 'steps'],
    ['diffusersThreeDGenerate', 'guidance_scale', 'guidanceScale'],
    ['diffusersThreeDGenerate', 'frame_size', 'width'],
    ['videoExport', 'fps', 'fps'],
  ];
  const threeDSpec = {
    ...makeSpec('ShapEPipeline', 'shap-e:direct', 'openai/shap-e', 'studio-spec-v1-7aad1a8e'),
    id: 'shap-e:text-to-3d:v1',
    mode: 'text_to_3d',
    loaderModule: 'modules.DiffusersThreeD',
    executionPath: 'direct-diffusers-three-d',
    pipelineClass: 'ShapEPipeline',
    roles: threeDRoleRows,
    edges: threeDEdgeRows,
    bindings: threeDBindingRows,
  };
  const profile = (spec) => ({
    id: spec.executionProfileId,
    model_type: spec.modelType,
    modes: [spec.mode],
    loader_module: spec.loaderModule,
    loader_action: spec.loaderAction,
    execution_path: spec.executionPath,
    backend_path: `${spec.loaderModule}.${spec.loaderAction}`,
    pipeline_class: spec.pipelineClass,
    default_repo: spec.defaultRepo,
    fallback_repo: null,
    quantizable_components: ['transformer', 'text_encoder_2'],
    default_quantized_components: [],
    supported_offload_modes: ['none', 'model_cpu'],
    retry_offload_modes: ['model_cpu'],
    live_proof: false,
  });
  const capability = (spec) => ({
    modelType: spec.modelType,
    modes: [spec.mode],
    runnableModes: [spec.mode],
    executionProfiles: [profile(spec)],
    studioExecutionSpecSchemaVersion: 1,
    studioExecutionSpecModes: [spec.mode],
    studioExecutionSpecs: [spec],
  });
  const ti2vCapability = {
    ...capability(ti2vSpec),
    revisionCandidates: ['b8fff7315c768468a5333511427288870b2e9635'],
  };
  const kontextCapability = {
    ...capability(kontextSpec),
    modes: ['edit_image', 'multi_image_reference_edit'],
    runnableModes: ['edit_image', 'multi_image_reference_edit'],
    executionProfiles: [
      {
        ...profile(kontextSpec),
        modes: ['edit_image', 'multi_image_reference_edit'],
      },
    ],
    studioExecutionSpecModes: ['edit_image', 'multi_image_reference_edit'],
    studioExecutionSpecs: [kontextSpec, kontextMultiSpec],
  };
  const fillCapability = {
    ...capability(fillSpec),
    modes: ['inpaint', 'outpaint'],
    runnableModes: ['inpaint', 'outpaint'],
    executionProfiles: [{ ...profile(fillSpec), modes: ['inpaint', 'outpaint'] }],
    studioExecutionSpecModes: ['inpaint', 'outpaint'],
    studioExecutionSpecs: [fillSpec, fillOutpaintSpec],
  };
  const qwenInpaintCapability = {
    ...capability(qwenInpaintSpec),
    modes: ['edit_image', 'inpaint', 'outpaint'],
    runnableModes: ['edit_image', 'inpaint', 'outpaint'],
    executionProfiles: [
      {
        ...profile(qwenInpaintSpec),
        modes: ['inpaint', 'outpaint'],
        quantizable_components: ['transformer', 'text_encoder'],
        default_quantized_components: ['transformer', 'text_encoder'],
      },
      {
        ...profile(qwenModularSpec),
        modes: ['edit_image'],
        quantizable_components: ['transformer', 'text_encoder'],
        default_quantized_components: ['transformer', 'text_encoder'],
      },
    ],
    studioExecutionSpecModes: ['edit_image', 'inpaint', 'outpaint'],
    studioExecutionSpecs: [qwenInpaintSpec, qwenOutpaintSpec, qwenModularSpec],
  };
  const qwenEditPlusCapability = {
    ...capability(qwenEditPlusSpec),
    modes: ['edit_image', 'multi_image_reference_edit'],
    runnableModes: ['edit_image', 'multi_image_reference_edit'],
    executionProfiles: [
      {
        ...profile(qwenEditPlusSpec),
        modes: ['edit_image', 'multi_image_reference_edit'],
        quantizable_components: ['transformer', 'text_encoder'],
        default_quantized_components: ['transformer', 'text_encoder'],
      },
    ],
    studioExecutionSpecModes: ['edit_image', 'multi_image_reference_edit'],
    studioExecutionSpecs: [qwenEditPlusSpec, qwenEditPlusMultiSpec],
  };
  const qwenLayeredCapability = {
    ...capability(qwenLayeredSpec),
    modes: [qwenLayeredSpec.mode],
    runnableModes: [qwenLayeredSpec.mode],
    executionProfiles: [
      {
        ...profile(qwenLayeredSpec),
        modes: [qwenLayeredSpec.mode],
        quantizable_components: ['transformer', 'text_encoder'],
        default_quantized_components: ['transformer', 'text_encoder'],
      },
    ],
    studioExecutionSpecModes: [qwenLayeredSpec.mode],
    studioExecutionSpecs: [qwenLayeredSpec],
  };
  const qwenImageCapability = {
    ...capability(qwenImageSpec),
    modes: ['text_to_image', 'edit_image', 'inpaint', 'control_image'],
    runnableModes: ['text_to_image', 'edit_image', 'inpaint', 'control_image'],
    executionProfiles: [
      {
        ...profile(qwenImageSpec),
        quantizable_components: ['transformer', 'text_encoder'],
      },
      {
        ...profile(qwenImageEditSpec),
        quantizable_components: ['transformer', 'text_encoder'],
      },
      {
        ...profile(qwenImageInpaintSpec),
        quantizable_components: ['transformer', 'text_encoder'],
      },
      {
        ...profile(qwenControlSpec),
        quantizable_components: ['transformer', 'text_encoder'],
        default_quantized_components: ['transformer', 'text_encoder'],
      },
    ],
    studioExecutionSpecModes: ['control_image', 'edit_image', 'inpaint', 'text_to_image'],
    studioExecutionSpecs: [qwenImageSpec, qwenImageEditSpec, qwenImageInpaintSpec, qwenControlSpec],
    revisionCandidates: [qwenImageRevision],
    modeRequirements: {
      control_image: {
        modelRequirements: [
          {
            id: 'qwen-controlnet-union',
            label: 'Qwen ControlNet Union',
            repo: 'InstantX/Qwen-Image-ControlNet-Union',
            revision: 'b13036f066d6dee7c20513e263d3d673055e9de8',
            kind: 'controlnet',
          },
        ],
        requiredImages: ['controlImage'],
      },
    },
  };
  const kleinCapability = {
    ...capability(kleinSpec),
    modes: ['text_to_image', 'edit_image', 'multi_image_reference_edit'],
    runnableModes: ['text_to_image', 'edit_image', 'multi_image_reference_edit'],
    executionProfiles: [
      {
        ...profile(kleinSpec),
        modes: ['text_to_image', 'edit_image', 'multi_image_reference_edit'],
      },
    ],
    studioExecutionSpecModes: ['text_to_image', 'edit_image', 'multi_image_reference_edit'],
    studioExecutionSpecs: [kleinSpec, kleinEditSpec, kleinMultiSpec],
  };
  const aceCapability = {
    ...capability(aceSpec),
    modes: ['text_to_audio', 'audio_variation', 'audio_continuation', 'audio_repaint'],
    runnableModes: ['text_to_audio', 'audio_variation', 'audio_continuation', 'audio_repaint'],
    executionProfiles: [
      {
        ...profile(aceSpec),
        modes: ['text_to_audio', 'audio_variation', 'audio_continuation', 'audio_repaint'],
        quantizable_components: [],
      },
    ],
    studioExecutionSpecModes: ['audio_continuation', 'audio_repaint', 'audio_variation', 'text_to_audio'],
    studioExecutionSpecs: [aceSpec, aceVariationSpec, aceContinuationSpec, aceRepaintSpec],
  };
  const scalar = (value = null) => ({ type: 'string', display: 'text', value });
  const registryRoleRows = [
    ...roleRows,
    ...depthRoleRows.filter(([role]) => !roleRows.some(([id]) => id === role)),
    ...editRoleRows.filter(([role]) => ![...roleRows, ...depthRoleRows].some(([id]) => id === role)),
    ...inpaintRoleRows.filter(
      ([role]) => ![...roleRows, ...depthRoleRows, ...editRoleRows].some(([id]) => id === role),
    ),
    ...qwenOutpaintRoleRows.filter(
      ([role]) => ![...roleRows, ...depthRoleRows, ...editRoleRows, ...inpaintRoleRows].some(([id]) => id === role),
    ),
    ...qwenModularRoleRows.filter(
      ([role]) =>
        ![...roleRows, ...depthRoleRows, ...editRoleRows, ...inpaintRoleRows, ...qwenOutpaintRoleRows].some(
          ([id]) => id === role,
        ),
    ),
    ...qwenControlRoleRows.filter(
      ([role]) =>
        ![
          ...roleRows,
          ...depthRoleRows,
          ...editRoleRows,
          ...inpaintRoleRows,
          ...qwenOutpaintRoleRows,
          ...qwenModularRoleRows,
        ].some(([id]) => id === role),
    ),
    ...videoRoleRows.filter(([role]) => ![...roleRows, ...depthRoleRows, ...editRoleRows].some(([id]) => id === role)),
    ...i2vRoleRows.filter(
      ([role]) => ![...roleRows, ...depthRoleRows, ...editRoleRows, ...videoRoleRows].some(([id]) => id === role),
    ),
    ['loadVideo', 'modules.Video.Load', -520, 260],
    ['loadControlVideo', 'modules.Video.Load', -520, 260],
    ['normalizeVideo', 'modules.VideoConditioning.Normalize', -160, 260],
    ['loadMaskVideo', 'modules.Video.Load', -520, 520],
    ['alignMaskVideo', 'modules.VideoConditioning.AlignMask', -160, 520],
    ['audioPipeline', 'modules.DiffusersAudio.LoadPipeline', -520, -80],
    ['audioGenerate', 'modules.DiffusersAudio.Generate', -120, -80],
    ['audioExport', 'modules.Audio.Export', 1060, -80],
    ['loadAudio', 'modules.Audio.Load', -900, 300],
    ['audioLoudnessMatch', 'modules.Audio.MatchLoudness', 300, -80],
    ['audioJoin', 'modules.Audio.Join', 680, -80],
    ['diffusersThreeDPipeline', 'modules.DiffusersThreeD.LoadPipeline', -520, -80],
    ['diffusersThreeDGenerate', 'modules.DiffusersThreeD.GenerateRenderedArtifact', -120, -80],
  ];
  const paramsByRole = Object.fromEntries(registryRoleRows.map(([role]) => [role, {}]));
  for (const [role, param] of [
    ...bindingRows,
    ...depthBindingRows,
    ...editBindingRows,
    ...inpaintBindingRows,
    ...ti2vSpec.bindings,
    ...i2vBindingRows,
    ...wanVaceInpaintBindingRows,
    ...wanVaceControlBindingRows,
    ...qwenOutpaintBindingRows,
    ...qwenModularBindingRows,
    ...qwenLayeredSpec.bindings,
    ...qwenControlBindingRows,
    ...ltxBindingRows,
    ...audioBindingRows,
    ...audioContinuationBindingRows,
    ...threeDBindingRows,
    ...sdxlSpec.bindings,
  ])
    paramsByRole[role][param] = scalar();
  for (const [sourceRole, sourceHandle, targetRole, targetHandle] of [
    ...edgeRows,
    ...depthEdgeRows,
    ...editEdgeRows,
    ...inpaintEdgeRows,
    ...videoEdgeRows,
    ...i2vEdgeRows,
    ...wanVaceInpaintEdgeRows,
    ...wanVaceControlEdgeRows,
    ...qwenOutpaintEdgeRows,
    ...qwenModularEdgeRows,
    ...qwenControlEdgeRows,
    ...audioEdgeRows,
    ...audioContinuationEdgeRows,
    ...threeDEdgeRows,
  ]) {
    const type = sourceHandle;
    paramsByRole[sourceRole][sourceHandle] = { type, display: 'output' };
    paramsByRole[targetRole][targetHandle] = { type, display: 'input' };
  }
  paramsByRole.wanGenerate.video_out = { type: 'video', display: 'output' };
  paramsByRole.diffusersThreeDGenerate.video = { type: 'video', display: 'output' };
  paramsByRole.videoExport.video = { type: 'video', display: 'input' };
  paramsByRole.controlnet.route_state_in = { type: 'route_state_out', display: 'input' };
  paramsByRole.qwenOutpaintCanvas.image = { type: 'image', display: 'input' };
  paramsByRole.qwenOutpaintCanvas.canvas = { type: 'image', display: 'output' };
  paramsByRole.qwenOutpaintCanvas.mask_image = { type: 'image', display: 'output' };
  paramsByRole.diffusersImageInpaint.image = { type: 'image', display: 'input' };
  paramsByRole.diffusersImageInpaint.mask_image = { type: 'image', display: 'input' };
  paramsByRole.loadVideo.file = scalar();
  paramsByRole.normalizeVideo.width = scalar();
  paramsByRole.normalizeVideo.height = scalar();
  paramsByRole.normalizeVideo.num_frames = scalar();
  paramsByRole.loadMaskVideo.file = scalar();
  paramsByRole.alignMaskVideo.threshold = scalar();
  paramsByRole.alignMaskVideo.grow_pixels = scalar();
  paramsByRole.audioExport.file = scalar();
  paramsByRole.loadAudio.file = scalar();
  paramsByRole.loadAudio.audio = { type: 'audio', display: 'output' };
  paramsByRole.audioGenerate.source_audio = { type: 'audio', display: 'input' };
  paramsByRole.audioGenerate.reference_audio = { type: 'audio', display: 'input' };
  paramsByRole.audioLoudnessMatch.output = { type: 'audio', display: 'output' };
  paramsByRole.audioJoin.continuation = { type: 'audio', display: 'input' };
  paramsByRole.audioJoin.output = { type: 'audio', display: 'output' };
  paramsByRole.audioExport.audio = { type: 'audio', display: 'input' };
  paramsByRole.audioPipeline.pipeline_class.onChange = 'update_audio_contract';
  paramsByRole.audioGenerate.pipeline.onSignal = 'update_audio_contract';
  paramsByRole.audioGenerate.audio_contract = scalar();
  paramsByRole.wanPipeline.pipeline_class.onChange = 'update_video_contract';
  paramsByRole.wanGenerate.pipeline.onSignal = 'update_video_contract';
  paramsByRole.wanGenerate.mode.onChange = 'update_video_contract';
  paramsByRole.wanGenerate.video_contract = scalar();
  paramsByRole.diffusersImagePipeline.pipeline_class.value = 'FluxPipeline';
  paramsByRole.diffusersImagePipeline.pipeline_class.onChange = 'update_pipeline_contract';
  paramsByRole.diffusersImagePipeline.conditioning_kind = { ...scalar(), value: 'none' };
  paramsByRole.diffusersImagePipeline.conditioning_model_id = {
    ...scalar(),
    value: { source: 'hub', value: 'lllyasviel/control_v11p_sd15_canny' },
  };
  paramsByRole.diffusersImagePipeline.conditioning_revision = { ...scalar(), value: 'stale-auxiliary-pin' };
  for (const role of [
    'diffusersImageGenerate',
    'diffusersImageEdit',
    'diffusersImageInpaint',
    'diffusersImageControl',
  ]) {
    paramsByRole[role].pipeline.onSignal = 'update_image_contract';
    paramsByRole[role].image_contract = scalar();
  }
  const registry = Object.fromEntries(
    registryRoleRows.map(([role, nodeKey]) => {
      const [module, action] = nodeKey.split(/\.(?=[^.]+$)/);
      return [
        nodeKey,
        {
          type: 'custom',
          module,
          action,
          label: action,
          category: 'Test',
          params: structuredClone(paramsByRole[role]),
        },
      ];
    }),
  );
  const previousNodesState = nodesStoreModule.useNodesStore.getState();
  const previousForm = studioStoreModule.useStudioStore.getState().form;
  const topology = (binding) =>
    flowStoreModule.useFlowStore
      .getState()
      .edges.map((item) => [
        Object.entries(binding.nodes).find(([, id]) => id === item.source)?.[0],
        item.sourceHandle,
        Object.entries(binding.nodes).find(([, id]) => id === item.target)?.[0],
        item.targetHandle,
      ])
      .sort();
  const nativeWebSocket = globalThis.WebSocket;
  const nativeFetch = globalThis.fetch;
  globalThis.WebSocket = undefined;
  globalThis.fetch = async (_input, init) => {
    const payload = init?.body ? JSON.parse(String(init.body)) : null;
    if (payload?.fn === 'update_pipeline_contract' && payload.action === 'LoadPipeline') {
      const node = flowStoreModule.useFlowStore.getState().nodes.find((item) => item.id === payload.node);
      const pipelineClass = node?.data.params.pipeline_class.value;
      const mode = node?.data.params.mode.value;
      flowStoreModule.useFlowStore
        .getState()
        .setParam(payload.node, 'pipeline', { direction: 'output', value: { pipelineClass, mode } }, 'signal');
    }
    if (payload?.fn === 'update_audio_contract') {
      if (payload.action === 'LoadPipeline') {
        const node = flowStoreModule.useFlowStore.getState().nodes.find((item) => item.id === payload.node);
        const pipelineClass = node?.data.params.pipeline_class.value;
        const mode = node?.data.params.mode.value;
        const taskType =
          mode === 'audio_variation'
            ? 'cover'
            : mode === 'audio_continuation'
              ? 'continuation'
              : mode === 'audio_repaint'
                ? 'repaint'
                : 'text2music';
        flowStoreModule.useFlowStore
          .getState()
          .setParam(
            payload.node,
            'pipeline',
            { direction: 'output', value: { pipelineClass, mode, taskType } },
            'signal',
          );
      } else if (payload.action === 'Generate') {
        const signal = flowStoreModule.useFlowStore.getState().getParam(payload.node, 'pipeline', 'signal');
        const contract = signal?.value;
        flowStoreModule.useFlowStore.getState().setParam(payload.node, 'task_type', contract?.taskType);
        flowStoreModule.useFlowStore.getState().setParam(payload.node, 'audio_contract', contract);
      }
    }
    if (payload?.fn === 'update_video_contract') {
      if (payload.action === 'LoadPipeline') {
        const node = flowStoreModule.useFlowStore.getState().nodes.find((item) => item.id === payload.node);
        const pipelineClass = node?.data.params.pipeline_class.value;
        flowStoreModule.useFlowStore.getState().setParam(
          payload.node,
          'pipeline',
          {
            direction: 'output',
            value: {
              pipelineClass,
              modes: [
                'text_to_video',
                'image_to_video',
                'video_to_video',
                'reference_to_video',
                'video_color_edit',
                'video_inpaint',
                'video_outpaint',
                'control_to_video',
                'character_animate',
                'character_replace',
              ],
            },
          },
          'signal',
        );
      } else if (payload.action === 'Generate') {
        const signal = flowStoreModule.useFlowStore.getState().getParam(payload.node, 'pipeline', 'signal');
        const contract = signal?.value;
        const currentMode = flowStoreModule.useFlowStore.getState().getParam(payload.node, 'mode', 'value');
        flowStoreModule.useFlowStore
          .getState()
          .setParam(payload.node, 'mode', contract?.modes?.includes(currentMode) ? currentMode : contract?.modes?.[0]);
        flowStoreModule.useFlowStore.getState().setParam(payload.node, 'video_contract', contract);
      }
    }
    return new Response(JSON.stringify({ error: false, nodes: [] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };
  try {
    nodesStoreModule.useNodesStore.setState({
      nodesRegistry: registry,
      studioModelCapabilities: [
        capability(schnellSpec),
        {
          ...capability(zSpec),
          modes: ['text_to_image', 'edit_image'],
          runnableModes: ['text_to_image', 'edit_image'],
          executionProfiles: [profile(zSpec), profile(zEditSpec)],
          studioExecutionSpecModes: ['edit_image', 'text_to_image'],
          studioExecutionSpecs: [zSpec, zEditSpec],
          revisionCandidates: [zRevision],
        },
        {
          ...capability(sdxlSpec),
          modes: ['text_to_image', 'edit_image', 'inpaint'],
          runnableModes: ['text_to_image', 'edit_image', 'inpaint'],
          executionProfiles: [
            profile(sdxlSpec),
            profile(sdxlEditSpec),
            profile(sdxlInpaintSpec),
            { ...profile(sdxlSpec), id: `${sdxlSpec.executionProfileId}:alternate` },
          ],
          studioExecutionSpecModes: ['edit_image', 'inpaint', 'text_to_image'],
          studioExecutionSpecs: [sdxlSpec, sdxlEditSpec, sdxlInpaintSpec],
          revisionCandidates: [sdxlRevision],
        },
        {
          ...capability(devSpec),
          modes: ['text_to_image', 'edit_image', 'inpaint'],
          runnableModes: ['text_to_image', 'edit_image', 'inpaint'],
          executionProfiles: [profile(devSpec), profile(devEditSpec), profile(devInpaintSpec)],
          studioExecutionSpecModes: ['edit_image', 'inpaint', 'text_to_image'],
          studioExecutionSpecs: [devSpec, devEditSpec, devInpaintSpec],
          revisionCandidates: ['3de623fc3c33e44ffbe2bad470d0f45bccf2eb21'],
        },
        capability(kreaSpec),
        kleinCapability,
        capability(depthSpec),
        capability(cannySpec),
        capability(reduxSpec),
        kontextCapability,
        fillCapability,
        qwenInpaintCapability,
        qwenEditPlusCapability,
        qwenLayeredCapability,
        qwenImageCapability,
        capability(i2vSpec),
        ti2vCapability,
        {
          ...capability(wanT2vSpec),
          modes: ['text_to_video', 'video_to_video', 'video_color_edit'],
          runnableModes: ['text_to_video', 'video_to_video', 'video_color_edit'],
          executionProfiles: [
            profile(wanT2vSpec),
            {
              ...profile(wanV2vSpec),
              modes: ['video_to_video', 'video_color_edit'],
            },
          ],
          studioExecutionSpecModes: ['text_to_video', 'video_color_edit', 'video_to_video'],
          studioExecutionSpecs: [wanT2vSpec, wanV2vSpec, wanColorSpec],
        },
        {
          ...capability(wanVaceT2vSpec),
          modes: ['text_to_video', 'video_inpaint', 'video_outpaint', 'control_to_video'],
          runnableModes: ['text_to_video', 'video_inpaint', 'video_outpaint', 'control_to_video'],
          executionProfiles: [
            {
              ...profile(wanVaceT2vSpec),
              modes: ['text_to_video', 'video_inpaint', 'video_outpaint', 'control_to_video'],
            },
          ],
          studioExecutionSpecModes: ['control_to_video', 'text_to_video', 'video_inpaint', 'video_outpaint'],
          studioExecutionSpecs: [wanVaceT2vSpec, wanVaceInpaintSpec, wanVaceOutpaintSpec, wanVaceControlSpec],
        },
        {
          ...capability(ltxSpec),
          modes: ['text_to_video', 'image_to_video', 'video_to_video', 'reference_to_video'],
          runnableModes: ['text_to_video', 'image_to_video', 'video_to_video', 'reference_to_video'],
          executionProfiles: [
            {
              ...profile(ltxSpec),
              modes: ['text_to_video', 'image_to_video', 'video_to_video', 'reference_to_video'],
              fallback_repo: 'Lightricks/LTX-Video',
              quantizable_components: ['transformer', 'text_encoder'],
            },
          ],
          studioExecutionSpecModes: ['image_to_video', 'reference_to_video', 'text_to_video', 'video_to_video'],
          studioExecutionSpecs: [ltxSpec, ltxImageSpec, ltxVideoSpec, ltxReferenceSpec],
        },
        aceCapability,
        {
          ...capability(threeDSpec),
          revisionCandidates: ['7bd337afdea1c17842e1c3cc45c4e268356dba40'],
        },
      ],
      studioModelCapabilitiesAuthoritative: true,
      studioExecutionSpecInvalid: false,
    });
    const baseForm = {
      ...previousForm,
      mode: 'text_to_image',
      modelType: 'FluxSchnellPipeline',
      resourceMode: 'expert',
      quantizationMode: 'none',
      prompt: 'Form-owned prompt',
      width: 768,
      height: 640,
      steps: 4,
      guidanceScale: 0,
    };
    studioStoreModule.useStudioStore.setState({ form: baseForm, autoResourcePlan: null });
    await graphBridge.createOrUpdateStudioGraph(baseForm);
    const schnellBinding = structuredClone(studioStoreModule.useStudioStore.getState().graphBinding);
    const schnellTopology = topology(schnellBinding);
    const schnellPipeline = flowStoreModule.useFlowStore
      .getState()
      .nodes.find((item) => item.id === schnellBinding.nodes.diffusersImagePipeline);
    assert.equal(schnellPipeline.data.params.model_id.value.value, schnellSpec.defaultRepo);
    assert.equal(graphBridge.getStudioGraphRunBlockingMessage(baseForm), null);

    const sdxlForm = {
      ...baseForm,
      modelType: 'StableDiffusionXLPipeline',
      steps: 30,
      guidanceScale: 5,
    };
    studioStoreModule.useStudioStore.setState({ form: sdxlForm });
    await graphBridge.createOrUpdateStudioGraph(sdxlForm);
    const sdxlBinding = structuredClone(studioStoreModule.useStudioStore.getState().graphBinding);
    const sdxlPipeline = flowStoreModule.useFlowStore
      .getState()
      .nodes.find((item) => item.id === sdxlBinding.nodes.diffusersImagePipeline);
    assert.equal(sdxlPipeline.data.params.model_id.value.value, sdxlSpec.defaultRepo);
    assert.equal(sdxlPipeline.data.params.pipeline_class.value, sdxlSpec.pipelineClass);
    assert.equal(sdxlPipeline.data.params.revision.value, sdxlRevision);
    assert.equal(sdxlPipeline.data.params.conditioning_kind.value, 'none');
    assert.equal(sdxlPipeline.data.params.conditioning_model_id.value, '');
    assert.equal(sdxlPipeline.data.params.conditioning_revision.value, '');
    const sdxlGenerate = flowStoreModule.useFlowStore
      .getState()
      .nodes.find((item) => item.id === sdxlBinding.nodes.diffusersImageGenerate);
    assert.equal(sdxlGenerate.data.params.image_contract.value.pipelineClass, sdxlSpec.pipelineClass);
    assert.equal(sdxlGenerate.data.params.image_contract.value.mode, sdxlSpec.mode);
    assert.equal(graphBridge.getStudioGraphRunBlockingMessage(sdxlForm), null);
    flowStoreModule.useFlowStore
      .getState()
      .setParam(sdxlPipeline.id, 'revision', { noValidation: true }, 'fieldOptions');
    assert.match(graphBridge.getStudioGraphRunBlockingMessage(sdxlForm), /graph changed/i);
    assert.equal(graphBridge.syncStudioGraphDefinition(sdxlForm), true);
    assert.equal(graphBridge.getStudioGraphRunBlockingMessage(sdxlForm), null);
    flowStoreModule.useFlowStore.getState().setParam(sdxlPipeline.id, 'revision', 'tampered', 'type');
    assert.match(graphBridge.getStudioGraphRunBlockingMessage(sdxlForm), /graph changed/i);
    assert.equal(graphBridge.syncStudioGraphDefinition(sdxlForm), false, 'static proofs only reseal reviewed schemas');
    flowStoreModule.useFlowStore.getState().setParam(sdxlPipeline.id, 'revision', 'string', 'type');
    assert.equal(graphBridge.syncStudioGraphDefinition(sdxlForm), true);

    const kreaForm = { ...baseForm, modelType: 'FluxKreaPipeline', steps: 24, guidanceScale: 3.5 };
    studioStoreModule.useStudioStore.setState({ form: kreaForm });
    await graphBridge.createOrUpdateStudioGraph(kreaForm);
    const kreaBinding = structuredClone(studioStoreModule.useStudioStore.getState().graphBinding);
    assert.deepEqual(kreaBinding.nodes, schnellBinding.nodes);
    assert.deepEqual(topology(kreaBinding), schnellTopology);
    assert.equal(kreaBinding.executionSpec.id, kreaSpec.id);
    assert.equal(kreaBinding.executionSpec.contentHash, kreaSpec.contentHash);
    assert.equal(
      flowStoreModule.useFlowStore.getState().nodes.find((item) => item.id === kreaBinding.nodes.diffusersImagePipeline)
        .data.params.model_id.value.value,
      kreaSpec.defaultRepo,
    );

    const kleinForm = {
      ...baseForm,
      modelType: 'Flux2KleinPipeline',
      steps: 4,
      guidanceScale: 1,
    };
    studioStoreModule.useStudioStore.setState({ form: kleinForm });
    await graphBridge.createOrUpdateStudioGraph(kleinForm);
    const kleinBinding = structuredClone(studioStoreModule.useStudioStore.getState().graphBinding);
    assert.deepEqual(kleinBinding.nodes, schnellBinding.nodes);
    assert.deepEqual(topology(kleinBinding), schnellTopology);
    assert.equal(kleinBinding.executionSpec.id, kleinSpec.id);
    assert.equal(kleinBinding.executionSpec.contentHash, kleinSpec.contentHash);
    assert.equal(
      flowStoreModule.useFlowStore
        .getState()
        .nodes.find((item) => item.id === kleinBinding.nodes.diffusersImagePipeline).data.params.pipeline_class.value,
      'Flux2KleinPipeline',
    );
    assert.equal(graphBridge.getStudioGraphRunBlockingMessage(kleinForm), null);

    const devForm = { ...baseForm, modelType: 'FluxDevPipeline', steps: 20, guidanceScale: 3.5 };
    studioStoreModule.useStudioStore.setState({ form: devForm });
    await graphBridge.createOrUpdateStudioGraph(devForm);
    const devBinding = structuredClone(studioStoreModule.useStudioStore.getState().graphBinding);
    assert.deepEqual(
      devBinding.nodes,
      schnellBinding.nodes,
      'the backend recipe keeps every graph role identity stable',
    );
    assert.deepEqual(topology(devBinding), schnellTopology, 'model switching changes data, not topology');
    assert.notEqual(devBinding.executionSpec.id, schnellBinding.executionSpec.id);
    assert.notEqual(devBinding.finalizationProof.shapeKey, schnellBinding.finalizationProof.shapeKey);
    const devPipeline = flowStoreModule.useFlowStore
      .getState()
      .nodes.find((item) => item.id === devBinding.nodes.diffusersImagePipeline);
    assert.equal(devPipeline.data.params.model_id.value.value, devSpec.defaultRepo);
    const hinted = runPreparationModule.applyStudioRuntimeHints({ nodes: {}, paths: [] });
    assert.deepEqual(hinted.runtimeHints.studioExecutionSpec, {
      schemaVersion: 1,
      id: devSpec.id,
      contentHash: devSpec.contentHash,
      nodes: Object.fromEntries(devSpec.roles.map(([role]) => [role, devBinding.nodes[role]])),
    });

    const controlledBinding = structuredClone(studioStoreModule.useStudioStore.getState().graphBinding);
    studioStoreModule.useStudioStore.setState({
      graphBinding: {
        ...controlledBinding,
        controlled: { schemaVersion: 1, contractRevision: 1, contractIds: ['upscale.video.v1'] },
      },
    });
    assert.deepEqual(
      runPreparationModule.applyStudioRuntimeHints({ nodes: {}, paths: [] }).runtimeHints.controlledGraphContracts,
      ['upscale.video.v1'],
    );
    studioStoreModule.useStudioStore.setState({ graphBinding: controlledBinding });

    const candidate = {
      id: 'flux-dev-ready',
      executionProfileId: devSpec.executionProfileId,
      modelType: devSpec.modelType,
      mode: devSpec.mode,
      loaderModule: devSpec.loaderModule,
      loaderAction: devSpec.loaderAction,
      executionPath: devSpec.executionPath,
      pipelineClass: devSpec.pipelineClass,
      modelDependencies: [],
      studioExecutionSpecContract: {
        schemaVersion: devSpec.schemaVersion,
        id: devSpec.id,
        contentHash: devSpec.contentHash,
        executionProfileId: devSpec.executionProfileId,
      },
      modelRepo: 'reviewed/flux-dev-auto',
      dtype: 'float16',
      generation: { prompt: 'candidate-controlled prompt', width: 64 },
    };
    const autoForm = { ...devForm, resourceMode: 'auto', prompt: 'Still form-owned', width: 777 };
    studioStoreModule.useStudioStore.setState({
      form: autoForm,
      autoResourcePlan: {
        schemaVersion: 2,
        selectedCandidate: candidate,
        candidates: [structuredClone(candidate)],
      },
    });
    assert.equal(graphBridge.syncStudioGraphValues(autoForm), true);
    const autoNodes = flowStoreModule.useFlowStore.getState().nodes;
    assert.equal(
      autoNodes.find((item) => item.id === devBinding.nodes.diffusersImagePipeline).data.params.model_id.value.value,
      candidate.modelRepo,
    );
    const autoGenerate = autoNodes.find((item) => item.id === devBinding.nodes.diffusersImageGenerate).data.params;
    assert.equal(
      autoGenerate.prompt.value,
      autoForm.prompt,
      'undeclared candidate generation data cannot override form input',
    );
    assert.equal(autoGenerate.width.value, autoForm.width);

    const zEditForm = {
      ...baseForm,
      modelType: 'ZImageModularPipeline',
      mode: 'edit_image',
      referenceImages: ['@data/images/z-image-source.png'],
      steps: 8,
      guidanceScale: 1,
      strength: 0.65,
    };
    studioStoreModule.useStudioStore.setState({ form: zEditForm, autoResourcePlan: null });
    await graphBridge.createOrUpdateStudioGraph(zEditForm);
    const zEditBinding = structuredClone(studioStoreModule.useStudioStore.getState().graphBinding);
    const zEditNodes = flowStoreModule.useFlowStore.getState().nodes;
    const zEditPipeline = zEditNodes.find((item) => item.id === zEditBinding.nodes.diffusersImagePipeline);
    assert.equal(zEditBinding.executionSpec.id, zEditSpec.id);
    assert.equal(zEditPipeline.data.params.pipeline_class.value, zEditSpec.pipelineClass);
    assert.equal(zEditPipeline.data.params.revision.value, zRevision);
    assert.deepEqual(
      zEditNodes.find((item) => item.id === zEditBinding.nodes.loadImage).data.params.file.value,
      zEditForm.referenceImages,
    );
    assert.equal(graphBridge.getStudioGraphRunBlockingMessage(zEditForm), null);

    const qwenImageEditForm = {
      ...baseForm,
      modelType: 'QwenImageModularPipeline',
      mode: 'edit_image',
      referenceImages: ['@data/images/qwen-image-source.png'],
      steps: 50,
      guidanceScale: 4,
      strength: 0.65,
    };
    studioStoreModule.useStudioStore.setState({ form: qwenImageEditForm, autoResourcePlan: null });
    await graphBridge.createOrUpdateStudioGraph(qwenImageEditForm);
    const qwenImageEditBinding = structuredClone(studioStoreModule.useStudioStore.getState().graphBinding);
    const qwenImageEditNodes = flowStoreModule.useFlowStore.getState().nodes;
    const qwenImageEditPipeline = qwenImageEditNodes.find(
      (item) => item.id === qwenImageEditBinding.nodes.diffusersImagePipeline,
    );
    assert.equal(qwenImageEditBinding.executionSpec.id, qwenImageEditSpec.id);
    assert.equal(qwenImageEditPipeline.data.params.pipeline_class.value, qwenImageEditSpec.pipelineClass);
    assert.equal(qwenImageEditPipeline.data.params.revision.value, qwenImageRevision);
    assert.deepEqual(
      qwenImageEditNodes.find((item) => item.id === qwenImageEditBinding.nodes.loadImage).data.params.file.value,
      qwenImageEditForm.referenceImages,
    );
    assert.equal(graphBridge.getStudioGraphRunBlockingMessage(qwenImageEditForm), null);

    const qwenImageInpaintForm = {
      ...qwenImageEditForm,
      mode: 'inpaint',
      maskImage: '@data/images/qwen-image-mask.png',
    };
    studioStoreModule.useStudioStore.setState({ form: qwenImageInpaintForm, autoResourcePlan: null });
    await graphBridge.createOrUpdateStudioGraph(qwenImageInpaintForm);
    const qwenImageInpaintBinding = structuredClone(studioStoreModule.useStudioStore.getState().graphBinding);
    const qwenImageInpaintNodes = flowStoreModule.useFlowStore.getState().nodes;
    const qwenImageInpaintPipeline = qwenImageInpaintNodes.find(
      (item) => item.id === qwenImageInpaintBinding.nodes.diffusersImagePipeline,
    );
    assert.equal(qwenImageInpaintBinding.executionSpec.id, qwenImageInpaintSpec.id);
    assert.equal(qwenImageInpaintPipeline.data.params.pipeline_class.value, qwenImageInpaintSpec.pipelineClass);
    assert.equal(qwenImageInpaintPipeline.data.params.revision.value, qwenImageRevision);
    assert.deepEqual(
      qwenImageInpaintNodes.find((item) => item.id === qwenImageInpaintBinding.nodes.loadImage).data.params.file.value,
      qwenImageInpaintForm.referenceImages,
    );
    assert.equal(
      qwenImageInpaintNodes.find((item) => item.id === qwenImageInpaintBinding.nodes.loadMask).data.params.file.value,
      qwenImageInpaintForm.maskImage,
    );
    assert.equal(graphBridge.getStudioGraphRunBlockingMessage(qwenImageInpaintForm), null);

    const devEditForm = {
      ...devForm,
      mode: 'edit_image',
      referenceImages: ['@data/images/flux-dev-source.png'],
      resourceMode: 'expert',
      strength: 0.7,
    };
    studioStoreModule.useStudioStore.setState({ form: devEditForm, autoResourcePlan: null });
    assert.ok(devEditSpec.bindings.some(([, param, source]) => param === 'revision' && source === 'defaultRevision'));
    assert.deepEqual(
      nodesStoreModule.useNodesStore
        .getState()
        .studioModelCapabilities.find((item) => item.modelType === devEditForm.modelType).revisionCandidates,
      ['3de623fc3c33e44ffbe2bad470d0f45bccf2eb21'],
    );
    await graphBridge.createOrUpdateStudioGraph(devEditForm);
    const devEditBinding = structuredClone(studioStoreModule.useStudioStore.getState().graphBinding);
    const devEditNodes = flowStoreModule.useFlowStore.getState().nodes;
    const devEditPipeline = devEditNodes.find((item) => item.id === devEditBinding.nodes.diffusersImagePipeline);
    assert.equal(devEditBinding.executionSpec.id, devEditSpec.id);
    assert.equal(devEditPipeline.data.params.pipeline_class.value, devEditSpec.pipelineClass);
    assert.equal(devEditPipeline.data.params.revision.value, '3de623fc3c33e44ffbe2bad470d0f45bccf2eb21');
    assert.deepEqual(
      devEditNodes.find((item) => item.id === devEditBinding.nodes.loadImage).data.params.file.value,
      devEditForm.referenceImages,
    );
    assert.equal(graphBridge.getStudioGraphRunBlockingMessage(devEditForm), null);

    const devInpaintForm = {
      ...devEditForm,
      mode: 'inpaint',
      maskImage: '@data/images/flux-dev-mask.png',
    };
    studioStoreModule.useStudioStore.setState({ form: devInpaintForm, autoResourcePlan: null });
    await graphBridge.createOrUpdateStudioGraph(devInpaintForm);
    const devInpaintBinding = structuredClone(studioStoreModule.useStudioStore.getState().graphBinding);
    const devInpaintNodes = flowStoreModule.useFlowStore.getState().nodes;
    const devInpaintPipeline = devInpaintNodes.find(
      (item) => item.id === devInpaintBinding.nodes.diffusersImagePipeline,
    );
    assert.equal(devInpaintBinding.executionSpec.id, devInpaintSpec.id);
    assert.equal(devInpaintPipeline.data.params.pipeline_class.value, devInpaintSpec.pipelineClass);
    assert.equal(devInpaintPipeline.data.params.revision.value, '3de623fc3c33e44ffbe2bad470d0f45bccf2eb21');
    assert.deepEqual(
      devInpaintNodes.find((item) => item.id === devInpaintBinding.nodes.loadImage).data.params.file.value,
      devInpaintForm.referenceImages,
    );
    assert.equal(
      devInpaintNodes.find((item) => item.id === devInpaintBinding.nodes.loadMask).data.params.file.value,
      devInpaintForm.maskImage,
    );
    assert.equal(graphBridge.getStudioGraphRunBlockingMessage(devInpaintForm), null);

    const sdxlEditForm = {
      ...baseForm,
      modelType: 'StableDiffusionXLPipeline',
      mode: 'edit_image',
      referenceImages: ['@data/images/sdxl-source.png'],
      steps: 30,
      guidanceScale: 5,
      strength: 0.65,
    };
    studioStoreModule.useStudioStore.setState({ form: sdxlEditForm });
    await graphBridge.createOrUpdateStudioGraph(sdxlEditForm);
    const sdxlEditBinding = structuredClone(studioStoreModule.useStudioStore.getState().graphBinding);
    const sdxlEditNodes = flowStoreModule.useFlowStore.getState().nodes;
    const sdxlEditPipeline = sdxlEditNodes.find((item) => item.id === sdxlEditBinding.nodes.diffusersImagePipeline);
    assert.equal(sdxlEditBinding.executionSpec.id, sdxlEditSpec.id);
    assert.equal(sdxlEditPipeline.data.params.pipeline_class.value, sdxlEditSpec.pipelineClass);
    assert.equal(sdxlEditPipeline.data.params.revision.value, sdxlRevision);
    assert.deepEqual(
      sdxlEditNodes.find((item) => item.id === sdxlEditBinding.nodes.loadImage).data.params.file.value,
      sdxlEditForm.referenceImages,
    );
    assert.equal(graphBridge.getStudioGraphRunBlockingMessage(sdxlEditForm), null);

    const sdxlInpaintForm = {
      ...sdxlEditForm,
      mode: 'inpaint',
      maskImage: '@data/images/sdxl-mask.png',
    };
    studioStoreModule.useStudioStore.setState({ form: sdxlInpaintForm });
    await graphBridge.createOrUpdateStudioGraph(sdxlInpaintForm);
    const sdxlInpaintBinding = structuredClone(studioStoreModule.useStudioStore.getState().graphBinding);
    const sdxlInpaintNodes = flowStoreModule.useFlowStore.getState().nodes;
    const sdxlInpaintPipeline = sdxlInpaintNodes.find(
      (item) => item.id === sdxlInpaintBinding.nodes.diffusersImagePipeline,
    );
    assert.equal(sdxlInpaintBinding.executionSpec.id, sdxlInpaintSpec.id);
    assert.equal(sdxlInpaintPipeline.data.params.pipeline_class.value, sdxlInpaintSpec.pipelineClass);
    assert.equal(sdxlInpaintPipeline.data.params.revision.value, sdxlRevision);
    assert.deepEqual(
      sdxlInpaintNodes.find((item) => item.id === sdxlInpaintBinding.nodes.loadImage).data.params.file.value,
      sdxlInpaintForm.referenceImages,
    );
    assert.equal(
      sdxlInpaintNodes.find((item) => item.id === sdxlInpaintBinding.nodes.loadMask).data.params.file.value,
      sdxlInpaintForm.maskImage,
    );
    assert.equal(graphBridge.getStudioGraphRunBlockingMessage(sdxlInpaintForm), null);

    const kleinEditForm = {
      ...kleinForm,
      mode: 'edit_image',
      referenceImages: ['@data/images/klein-edit.png'],
    };
    studioStoreModule.useStudioStore.setState({ form: kleinEditForm, autoResourcePlan: null });
    await graphBridge.createOrUpdateStudioGraph(kleinEditForm);
    const kleinEditBinding = structuredClone(studioStoreModule.useStudioStore.getState().graphBinding);
    assert.equal(kleinEditBinding.executionSpec.id, kleinEditSpec.id);
    assert.equal(kleinEditBinding.executionSpec.contentHash, kleinEditSpec.contentHash);
    assert.ok(kleinEditBinding.nodes.loadImage);
    assert.ok(kleinEditBinding.nodes.diffusersImageEdit);
    assert.equal(
      flowStoreModule.useFlowStore
        .getState()
        .nodes.find((item) => item.id === kleinEditBinding.nodes.diffusersImagePipeline).data.params.pipeline_class
        .value,
      'Flux2KleinPipeline',
    );

    const kleinMultiForm = {
      ...kleinEditForm,
      mode: 'multi_image_reference_edit',
      referenceImages: ['@data/images/klein-a.png', '@data/images/klein-b.png'],
    };
    studioStoreModule.useStudioStore.setState({ form: kleinMultiForm });
    await graphBridge.createOrUpdateStudioGraph(kleinMultiForm);
    const kleinMultiBinding = structuredClone(studioStoreModule.useStudioStore.getState().graphBinding);
    assert.equal(kleinMultiBinding.executionSpec.id, kleinMultiSpec.id);
    assert.equal(kleinMultiBinding.executionSpec.contentHash, kleinMultiSpec.contentHash);
    assert.ok(kleinMultiBinding.nodes.loadImage);
    assert.ok(kleinMultiBinding.nodes.diffusersImageEdit);

    const depthForm = {
      ...baseForm,
      modelType: 'FluxDepthPipeline',
      mode: 'control_image',
      resourceMode: 'expert',
      controlImage: '@data/images/depth.png',
      alphaMode: 'remove alpha',
      steps: 24,
      guidanceScale: 10,
    };
    studioStoreModule.useStudioStore.setState({ form: depthForm, autoResourcePlan: null });
    await graphBridge.createOrUpdateStudioGraph(depthForm);
    const depthBinding = structuredClone(studioStoreModule.useStudioStore.getState().graphBinding);
    assert.equal(depthBinding.executionSpec.id, depthSpec.id);
    assert.equal(depthBinding.executionSpec.contentHash, depthSpec.contentHash);
    assert.equal(depthBinding.nodes.diffusersImageGenerate, undefined);
    assert.ok(depthBinding.nodes.loadImage);
    assert.ok(depthBinding.nodes.diffusersImageControl);
    assert.deepEqual(
      topology(depthBinding),
      depthEdgeRows
        .map(([source, sourceHandle, target, targetHandle]) => [source, sourceHandle, target, targetHandle])
        .sort(),
    );
    const depthNodes = flowStoreModule.useFlowStore.getState().nodes;
    assert.equal(
      depthNodes.find((item) => item.id === depthBinding.nodes.diffusersImagePipeline).data.params.pipeline_class.value,
      'FluxControlPipeline',
    );
    assert.equal(
      depthNodes.find((item) => item.id === depthBinding.nodes.loadImage).data.params.file.value,
      depthForm.controlImage,
    );

    const cannyForm = { ...depthForm, modelType: 'FluxCannyPipeline' };
    studioStoreModule.useStudioStore.setState({ form: cannyForm });
    await graphBridge.createOrUpdateStudioGraph(cannyForm);
    const cannyBinding = structuredClone(studioStoreModule.useStudioStore.getState().graphBinding);
    assert.deepEqual(cannyBinding.nodes, depthBinding.nodes);
    assert.deepEqual(topology(cannyBinding), topology(depthBinding));
    assert.equal(cannyBinding.executionSpec.id, cannySpec.id);
    assert.equal(cannyBinding.executionSpec.contentHash, cannySpec.contentHash);
    assert.equal(
      flowStoreModule.useFlowStore
        .getState()
        .nodes.find((item) => item.id === cannyBinding.nodes.diffusersImagePipeline).data.params.model_id.value.value,
      cannySpec.defaultRepo,
    );

    const reduxForm = {
      ...depthForm,
      modelType: 'FluxReduxPipeline',
      mode: 'edit_image',
      referenceImages: ['@data/images/redux.png'],
      conditioningScale: 0.8,
    };
    studioStoreModule.useStudioStore.setState({ form: reduxForm });
    await graphBridge.createOrUpdateStudioGraph(reduxForm);
    const reduxBinding = structuredClone(studioStoreModule.useStudioStore.getState().graphBinding);
    assert.equal(reduxBinding.executionSpec.id, reduxSpec.id);
    assert.equal(reduxBinding.executionSpec.contentHash, reduxSpec.contentHash);
    assert.equal(reduxBinding.nodes.diffusersImageControl, undefined);
    assert.ok(reduxBinding.nodes.diffusersImageEdit);
    assert.deepEqual(
      topology(reduxBinding),
      editEdgeRows
        .map(([source, sourceHandle, target, targetHandle]) => [source, sourceHandle, target, targetHandle])
        .sort(),
    );
    const reduxNodes = flowStoreModule.useFlowStore.getState().nodes;
    assert.equal(
      reduxNodes.find((item) => item.id === reduxBinding.nodes.diffusersImagePipeline).data.params.pipeline_class.value,
      'FluxReduxPipeline',
    );
    assert.deepEqual(
      reduxNodes.find((item) => item.id === reduxBinding.nodes.loadImage).data.params.file.value,
      reduxForm.referenceImages,
    );
    assert.equal(
      reduxNodes.find((item) => item.id === reduxBinding.nodes.diffusersImageEdit).data.params.reference_strength.value,
      reduxForm.conditioningScale,
    );

    const kontextForm = {
      ...reduxForm,
      modelType: 'FluxKontextPipeline',
      referenceImages: ['@data/images/kontext.png'],
    };
    studioStoreModule.useStudioStore.setState({ form: kontextForm });
    await graphBridge.createOrUpdateStudioGraph(kontextForm);
    const kontextBinding = structuredClone(studioStoreModule.useStudioStore.getState().graphBinding);
    assert.equal(kontextBinding.executionSpec.id, kontextSpec.id);
    assert.equal(kontextBinding.executionSpec.contentHash, kontextSpec.contentHash);
    assert.deepEqual(topology(kontextBinding), topology(reduxBinding));
    assert.equal(
      flowStoreModule.useFlowStore
        .getState()
        .nodes.find((item) => item.id === kontextBinding.nodes.diffusersImagePipeline).data.params.pipeline_class.value,
      'FluxKontextPipeline',
    );
    assert.equal(graphBridge.getStudioGraphRunBlockingMessage(kontextForm), null);

    const kontextMultiForm = {
      ...kontextForm,
      mode: 'multi_image_reference_edit',
      referenceImages: ['@data/images/kontext-a.png', '@data/images/kontext-b.png'],
    };
    studioStoreModule.useStudioStore.setState({ form: kontextMultiForm });
    await graphBridge.createOrUpdateStudioGraph(kontextMultiForm);
    const kontextMultiBinding = structuredClone(studioStoreModule.useStudioStore.getState().graphBinding);
    assert.equal(kontextMultiBinding.executionSpec.id, kontextMultiSpec.id);
    assert.equal(kontextMultiBinding.executionSpec.contentHash, kontextMultiSpec.contentHash);
    assert.ok(kontextMultiBinding.nodes.loadImage);
    assert.ok(kontextMultiBinding.nodes.diffusersImageEdit);
    assert.equal(graphBridge.getStudioGraphRunBlockingMessage(kontextMultiForm), null);

    const fillForm = {
      ...baseForm,
      modelType: 'FluxFillPipeline',
      mode: 'inpaint',
      referenceImages: ['@data/images/fill-source.png'],
      maskImage: '@data/images/fill-mask.png',
      alphaMode: 'add alpha',
      strength: 0.72,
      conditioningScale: 0.65,
      steps: 24,
      guidanceScale: 30,
    };
    studioStoreModule.useStudioStore.setState({ form: fillForm });
    await graphBridge.createOrUpdateStudioGraph(fillForm);
    const fillBinding = structuredClone(studioStoreModule.useStudioStore.getState().graphBinding);
    assert.equal(fillBinding.executionSpec.id, fillSpec.id);
    assert.equal(fillBinding.executionSpec.contentHash, fillSpec.contentHash);
    assert.deepEqual(
      topology(fillBinding),
      inpaintEdgeRows
        .map(([source, sourceHandle, target, targetHandle]) => [source, sourceHandle, target, targetHandle])
        .sort(),
    );
    const fillNodes = flowStoreModule.useFlowStore.getState().nodes;
    const fillSource = fillNodes.find((item) => item.id === fillBinding.nodes.loadImage).data.params;
    const fillMask = fillNodes.find((item) => item.id === fillBinding.nodes.loadMask).data.params;
    const fillInpaint = fillNodes.find((item) => item.id === fillBinding.nodes.diffusersImageInpaint).data.params;
    assert.deepEqual(fillSource.file.value, fillForm.referenceImages);
    assert.equal(fillSource.alpha_channel.value, fillForm.alphaMode);
    assert.equal(fillMask.file.value, fillForm.maskImage);
    assert.equal(fillMask.alpha_channel.value, 'remove alpha');
    assert.equal(fillInpaint.reference_strength.value, fillForm.conditioningScale);
    assert.equal(graphBridge.getStudioGraphRunBlockingMessage(fillForm), null);

    const qwenInpaintForm = {
      ...fillForm,
      modelType: 'QwenImageEditModularPipeline',
      referenceImages: ['qwen-source.png'],
      maskImage: 'qwen-mask.png',
    };
    studioStoreModule.useStudioStore.setState({ form: qwenInpaintForm });
    await graphBridge.createOrUpdateStudioGraph(qwenInpaintForm);
    const qwenInpaintBinding = structuredClone(studioStoreModule.useStudioStore.getState().graphBinding);
    const qwenInpaintNodes = flowStoreModule.useFlowStore.getState().nodes;
    assert.equal(qwenInpaintBinding.executionSpec.id, qwenInpaintSpec.id);
    assert.equal(qwenInpaintBinding.executionSpec.contentHash, qwenInpaintSpec.contentHash);
    assert.deepEqual(topology(qwenInpaintBinding), inpaintEdgeRows.map((row) => [...row]).sort());
    assert.equal(
      qwenInpaintNodes.find((item) => item.id === qwenInpaintBinding.nodes.diffusersImagePipeline).data.params
        .pipeline_class.value,
      'QwenImageEditInpaintPipeline',
    );
    assert.deepEqual(
      qwenInpaintNodes.find((item) => item.id === qwenInpaintBinding.nodes.loadImage).data.params.file.value,
      qwenInpaintForm.referenceImages,
    );
    assert.equal(
      qwenInpaintNodes.find((item) => item.id === qwenInpaintBinding.nodes.loadMask).data.params.file.value,
      qwenInpaintForm.maskImage,
    );
    assert.equal(graphBridge.getStudioGraphRunBlockingMessage(qwenInpaintForm), null);

    const fillOutpaintForm = { ...fillForm, mode: 'outpaint' };
    studioStoreModule.useStudioStore.setState({ form: fillOutpaintForm });
    await graphBridge.createOrUpdateStudioGraph(fillOutpaintForm);
    const fillOutpaintBinding = structuredClone(studioStoreModule.useStudioStore.getState().graphBinding);
    assert.equal(fillOutpaintBinding.executionSpec.id, fillOutpaintSpec.id);
    assert.equal(fillOutpaintBinding.executionSpec.contentHash, fillOutpaintSpec.contentHash);
    assert.deepEqual(fillOutpaintBinding.nodes, fillBinding.nodes);
    assert.deepEqual(topology(fillOutpaintBinding), topology(fillBinding));
    assert.ok(fillOutpaintBinding.nodes.diffusersImageInpaint);
    assert.equal(graphBridge.getStudioGraphRunBlockingMessage(fillOutpaintForm), null);

    const qwenOutpaintForm = {
      ...qwenInpaintForm,
      mode: 'outpaint',
      referenceImages: ['qwen-outpaint-source.png'],
      outpaintLeft: 288,
      outpaintRight: 192,
      outpaintTop: 16,
      outpaintBottom: 32,
      outpaintOverlap: 24,
      outpaintFeather: 8,
      outpaintFillColor: 'black',
    };
    studioStoreModule.useStudioStore.setState({ form: qwenOutpaintForm });
    await graphBridge.createOrUpdateStudioGraph(qwenOutpaintForm);
    const qwenOutpaintBinding = structuredClone(studioStoreModule.useStudioStore.getState().graphBinding);
    const qwenOutpaintNodes = flowStoreModule.useFlowStore.getState().nodes;
    const qwenCanvas = qwenOutpaintNodes.find((item) => item.id === qwenOutpaintBinding.nodes.qwenOutpaintCanvas).data
      .params;
    assert.equal(qwenOutpaintBinding.executionSpec.id, qwenOutpaintSpec.id);
    assert.equal(qwenOutpaintBinding.executionSpec.contentHash, qwenOutpaintSpec.contentHash);
    assert.equal(qwenOutpaintBinding.nodes.loadMask, undefined);
    assert.deepEqual(topology(qwenOutpaintBinding), qwenOutpaintEdgeRows.map((row) => [...row]).sort());
    assert.deepEqual(
      qwenOutpaintNodes.find((item) => item.id === qwenOutpaintBinding.nodes.loadImage).data.params.file.value,
      qwenOutpaintForm.referenceImages,
    );
    assert.equal(qwenCanvas.left.value, 288);
    assert.equal(qwenCanvas.right.value, 192);
    assert.equal(qwenCanvas.top.value, 16);
    assert.equal(qwenCanvas.bottom.value, 32);
    assert.equal(qwenCanvas.overlap.value, 24);
    assert.equal(qwenCanvas.feather.value, 8);
    assert.equal(qwenCanvas.fill_color.value, 'black');
    assert.equal(graphBridge.getStudioGraphRunBlockingMessage(qwenOutpaintForm), null);

    const qwenModularForm = {
      ...qwenInpaintForm,
      mode: 'edit_image',
      prompt: 'Retain the subject and change the lighting',
      negativePrompt: 'artifacts',
      referenceImages: ['qwen-edit-source.png'],
      seed: 1337,
      randomSeed: false,
      steps: 24,
      guidanceScale: 4,
    };
    studioStoreModule.useStudioStore.setState({ form: qwenModularForm });
    await graphBridge.createOrUpdateStudioGraph(qwenModularForm);
    const qwenModularBinding = structuredClone(studioStoreModule.useStudioStore.getState().graphBinding);
    const qwenModularNodes = flowStoreModule.useFlowStore.getState().nodes;
    assert.equal(qwenModularBinding.executionSpec.id, qwenModularSpec.id);
    assert.equal(qwenModularBinding.executionSpec.contentHash, qwenModularSpec.contentHash);
    assert.deepEqual(topology(qwenModularBinding), qwenModularEdgeRows.map((row) => [...row]).sort());
    assert.equal(
      qwenModularNodes.find((item) => item.id === qwenModularBinding.nodes.models).data.params.model_type.value,
      'QwenImageEditModularPipeline',
    );
    assert.deepEqual(
      qwenModularNodes.find((item) => item.id === qwenModularBinding.nodes.loadImage).data.params.file.value,
      qwenModularForm.referenceImages,
    );
    assert.equal(
      qwenModularNodes.find((item) => item.id === qwenModularBinding.nodes.prompt).data.params.prompt.value,
      qwenModularForm.prompt,
    );
    assert.deepEqual(
      qwenModularNodes.find((item) => item.id === qwenModularBinding.nodes.denoise).data.params.seed.value,
      { value: 1337, isRandom: false },
    );
    assert.equal(graphBridge.getStudioGraphRunBlockingMessage(qwenModularForm), null);

    // A partial dynamic definition must not erase the component connections
    // needed to finish loading it. Missing declared fields still block Run.
    const completeFlow = flowStoreModule.useFlowStore.getState();
    const completeStudio = studioStoreModule.useStudioStore.getState();
    flowStoreModule.useFlowStore.setState({
      nodes: completeFlow.nodes.map((node) => {
        if (node.id !== qwenModularBinding.nodes.prompt) return node;
        const params = { ...node.data.params };
        delete params.negative_prompt;
        return { ...node, data: { ...node.data, params } };
      }),
    });
    assert.equal(graphBridge.syncStudioGraphDefinition(qwenModularForm), false);
    assert.deepEqual(flowStoreModule.useFlowStore.getState().edges, completeFlow.edges);
    assert.notEqual(graphBridge.getStudioGraphRunBlockingMessage(qwenModularForm), null);
    flowStoreModule.useFlowStore.setState({ nodes: completeFlow.nodes, edges: completeFlow.edges });
    studioStoreModule.useStudioStore.setState({
      graphBinding: completeStudio.graphBinding,
      graphFinalization: completeStudio.graphFinalization,
    });

    for (const spec of [qwenEditPlusSpec, qwenEditPlusMultiSpec]) {
      const qwenEditPlusForm = {
        ...qwenModularForm,
        modelType: spec.modelType,
        mode: spec.mode,
        referenceImages:
          spec.mode === 'multi_image_reference_edit'
            ? ['qwen-plus-a.png', 'qwen-plus-b.png']
            : ['qwen-plus-source.png'],
      };
      studioStoreModule.useStudioStore.setState({ form: qwenEditPlusForm });
      await graphBridge.createOrUpdateStudioGraph(qwenEditPlusForm);
      const binding = structuredClone(studioStoreModule.useStudioStore.getState().graphBinding);
      const nodes = flowStoreModule.useFlowStore.getState().nodes;
      assert.equal(binding.executionSpec.id, spec.id);
      assert.equal(binding.executionSpec.contentHash, spec.contentHash);
      assert.deepEqual(topology(binding), qwenModularEdgeRows.map((row) => [...row]).sort());
      assert.equal(nodes.find((item) => item.id === binding.nodes.models).data.params.model_type.value, spec.modelType);
      assert.deepEqual(
        nodes.find((item) => item.id === binding.nodes.loadImage).data.params.file.value,
        qwenEditPlusForm.referenceImages,
      );
      assert.equal(graphBridge.getStudioGraphRunBlockingMessage(qwenEditPlusForm), null);
    }

    const qwenLayeredForm = {
      ...qwenModularForm,
      modelType: qwenLayeredSpec.modelType,
      mode: qwenLayeredSpec.mode,
      referenceImages: ['layer-source.png'],
      layers: 3,
      maxSequenceLength: 512,
      width: 640,
      height: 640,
    };
    const layeredRegistry = structuredClone(nodesStoreModule.useNodesStore.getState().nodesRegistry);
    for (const key of [
      'modules.ModularDiffusers.ImageEncode',
      'modules.ModularDiffusers.Denoise',
      'modules.ModularDiffusers.DecodeLatents',
    ]) {
      delete layeredRegistry[key].params.route_state_in;
      delete layeredRegistry[key].params.route_state_out;
    }
    nodesStoreModule.useNodesStore.setState({ nodesRegistry: layeredRegistry });
    flowStoreModule.useFlowStore.setState((state) => ({
      nodes: state.nodes.map((node) => {
        const key = `${node.data.module}.${node.data.action}`;
        return layeredRegistry[key]
          ? { ...node, data: { ...node.data, params: structuredClone(layeredRegistry[key].params) } }
          : node;
      }),
    }));
    studioStoreModule.useStudioStore.setState({ form: qwenLayeredForm });
    await graphBridge.createOrUpdateStudioGraph(qwenLayeredForm);
    const qwenLayeredBinding = structuredClone(studioStoreModule.useStudioStore.getState().graphBinding);
    const qwenLayeredNodes = flowStoreModule.useFlowStore.getState().nodes;
    assert.equal(qwenLayeredBinding.executionSpec.id, qwenLayeredSpec.id);
    assert.equal(qwenLayeredBinding.executionSpec.contentHash, qwenLayeredSpec.contentHash);
    assert.deepEqual(topology(qwenLayeredBinding), qwenLayeredSpec.edges.map((row) => [...row]).sort());
    assert.equal(
      qwenLayeredNodes.find((item) => item.id === qwenLayeredBinding.nodes.loadImage).data.params.alpha_channel.value,
      'add alpha',
    );
    assert.equal(
      qwenLayeredNodes.find((item) => item.id === qwenLayeredBinding.nodes.denoise).data.params.layers.value,
      3,
    );
    assert.equal(
      qwenLayeredNodes.find((item) => item.id === qwenLayeredBinding.nodes.prompt).data.params.max_sequence_length
        .value,
      512,
    );
    assert.equal(graphBridge.getStudioGraphRunBlockingMessage(qwenLayeredForm), null);

    const qwenControlForm = {
      ...qwenModularForm,
      modelType: qwenControlSpec.modelType,
      mode: qwenControlSpec.mode,
      controlImage: 'control-layout.png',
      referenceImages: [],
      conditioningScale: 1.2,
      width: 768,
      height: 640,
      steps: 28,
      guidanceScale: 4.5,
      strength: 1,
    };
    const controlFields = new Map(qwenControlRoleRows.map(([role]) => [role, new Set()]));
    for (const [role, param] of qwenControlBindingRows) controlFields.get(role)?.add(param);
    for (const [sourceRole, sourceHandle, targetRole, targetHandle] of qwenControlEdgeRows) {
      controlFields.get(sourceRole)?.add(sourceHandle);
      controlFields.get(targetRole)?.add(targetHandle);
    }
    controlFields.get('controlnet').add('route_state_in');
    const qwenControlRegistry = structuredClone(registry);
    for (const [role, nodeKey] of qwenControlRoleRows) {
      qwenControlRegistry[nodeKey].params = Object.fromEntries(
        Object.entries(qwenControlRegistry[nodeKey].params).filter(([field]) => controlFields.get(role).has(field)),
      );
    }
    nodesStoreModule.useNodesStore.setState({ nodesRegistry: qwenControlRegistry });
    flowStoreModule.useFlowStore.setState((state) => ({
      nodes: state.nodes.map((node) => {
        const key = `${node.data.module}.${node.data.action}`;
        return qwenControlRegistry[key]
          ? { ...node, data: { ...node.data, params: structuredClone(qwenControlRegistry[key].params) } }
          : node;
      }),
    }));
    studioStoreModule.useStudioStore.setState({ form: qwenControlForm });
    await graphBridge.createOrUpdateStudioGraph(qwenControlForm);
    const qwenControlBinding = structuredClone(studioStoreModule.useStudioStore.getState().graphBinding);
    const qwenControlNodes = flowStoreModule.useFlowStore.getState().nodes;
    const controlnetLoader = qwenControlNodes.find((item) => item.id === qwenControlBinding.nodes.controlnetModel).data
      .params;
    assert.equal(qwenControlBinding.executionSpec.id, qwenControlSpec.id);
    assert.equal(qwenControlBinding.executionSpec.contentHash, qwenControlSpec.contentHash);
    assert.deepEqual(topology(qwenControlBinding), qwenControlEdgeRows.map((row) => [...row]).sort());
    assert.equal(controlnetLoader.model_type.value, 'controlnet');
    assert.deepEqual(controlnetLoader.model_id.value, {
      source: 'hub',
      value: 'InstantX/Qwen-Image-ControlNet-Union',
    });
    assert.equal(controlnetLoader.revision.value, 'b13036f066d6dee7c20513e263d3d673055e9de8');
    assert.equal(
      qwenControlNodes.find((item) => item.id === qwenControlBinding.nodes.loadImage).data.params.file.value,
      qwenControlForm.controlImage,
    );
    assert.equal(
      qwenControlNodes.find((item) => item.id === qwenControlBinding.nodes.controlnet).data.params
        .controlnet_conditioning_scale.value,
      1.2,
    );
    assert.equal(graphBridge.getStudioGraphRunBlockingMessage(qwenControlForm), null);

    const i2vForm = {
      ...baseForm,
      modelType: 'WanImageToVideoPipeline',
      mode: 'image_to_video',
      device: 'cuda:0',
      offloadMode: 'none',
      width: 832,
      height: 480,
      numFrames: 81,
      fps: 16,
      steps: 40,
      guidanceScale: 3.5,
      guidanceScale2: 3.5,
      conditioningScale: 1,
      referenceImages: ['opening.png'],
      alphaMode: 'remove alpha',
      attentionKwargsJson: '',
    };
    studioStoreModule.useStudioStore.setState({ form: i2vForm });
    await graphBridge.createOrUpdateStudioGraph(i2vForm);
    const i2vBinding = structuredClone(studioStoreModule.useStudioStore.getState().graphBinding);
    assert.equal(i2vBinding.executionSpec.id, i2vSpec.id);
    assert.equal(i2vBinding.executionSpec.contentHash, i2vSpec.contentHash);
    assert.deepEqual(
      topology(i2vBinding),
      i2vEdgeRows
        .map(([source, sourceHandle, target, targetHandle]) => [source, sourceHandle, target, targetHandle])
        .sort(),
    );
    const i2vNodes = flowStoreModule.useFlowStore.getState().nodes;
    const i2vQuantization = i2vNodes.find((item) => item.id === i2vBinding.nodes.diffusersQuantization).data.params;
    const i2vRecipe = i2vNodes.find((item) => item.id === i2vBinding.nodes.diffusersRecipe).data.params;
    const i2vPipeline = i2vNodes.find((item) => item.id === i2vBinding.nodes.wanPipeline).data.params;
    const i2vGenerate = i2vNodes.find((item) => item.id === i2vBinding.nodes.wanGenerate).data.params;
    const i2vImage = i2vNodes.find((item) => item.id === i2vBinding.nodes.loadImage).data.params;
    assert.deepEqual(i2vQuantization.components.value, ['transformer', 'transformer_2']);
    assert.equal(i2vRecipe.attention_backend.value, 'auto');
    assert.equal(i2vRecipe.attention_components.value, '');
    assert.equal(i2vRecipe.vae_tiling.value, true);
    assert.equal(i2vPipeline.pipeline_class.value, 'WanImageToVideoPipeline');
    assert.deepEqual(i2vPipeline.model_id.value, {
      source: 'hub',
      value: 'Wan-AI/Wan2.2-I2V-A14B-Diffusers',
    });
    assert.deepEqual(i2vImage.file.value, ['opening.png']);
    assert.equal(i2vImage.alpha_channel.value, 'remove alpha');
    assert.equal(i2vGenerate.mode.value, 'image_to_video');
    assert.equal(i2vGenerate.guidance_scale_2.value, 3.5);
    assert.equal(i2vGenerate.use_guidance_scale_2.value, true);
    assert.equal(graphBridge.getStudioGraphRunBlockingMessage(i2vForm), null);

    const ti2vForm = {
      ...baseForm,
      modelType: 'WanTI2VPipeline',
      mode: 'text_to_video',
      device: 'cuda:0',
      offloadMode: 'none',
      width: 1280,
      height: 704,
      numFrames: 121,
      fps: 24,
      steps: 50,
      guidanceScale: 5,
      guidanceScale2: 0,
      shift: 5,
      conditioningScale: 1,
      attentionKwargsJson: '',
    };
    studioStoreModule.useStudioStore.setState({ form: ti2vForm });
    await graphBridge.createOrUpdateStudioGraph(ti2vForm);
    const ti2vBinding = structuredClone(studioStoreModule.useStudioStore.getState().graphBinding);
    assert.equal(ti2vBinding.executionSpec.id, ti2vSpec.id);
    assert.equal(ti2vBinding.executionSpec.contentHash, ti2vSpec.contentHash);
    assert.deepEqual(
      topology(ti2vBinding),
      videoEdgeRows
        .map(([source, sourceHandle, target, targetHandle]) => [source, sourceHandle, target, targetHandle])
        .sort(),
    );
    const ti2vNodes = flowStoreModule.useFlowStore.getState().nodes;
    const ti2vPipeline = ti2vNodes.find((item) => item.id === ti2vBinding.nodes.wanPipeline).data.params;
    assert.equal(ti2vPipeline.pipeline_class.value, 'WanTI2VPipeline');
    assert.equal(ti2vPipeline.revision.value, 'b8fff7315c768468a5333511427288870b2e9635');
    assert.equal(ti2vPipeline.execution_profile_id.value, 'wan-22-ti2v-5b:direct');
    const ti2vRecipe = ti2vNodes.find((item) => item.id === ti2vBinding.nodes.diffusersRecipe).data.params;
    assert.equal(ti2vRecipe.attention_backend.value, 'auto');
    assert.equal(ti2vRecipe.attention_components.value, '');
    assert.equal(ti2vRecipe.vae_tiling.value, true);
    const ti2vGenerate = ti2vNodes.find((item) => item.id === ti2vBinding.nodes.wanGenerate).data.params;
    assert.equal(ti2vGenerate.scheduler_flow_shift.value, 5);
    assert.equal(ti2vGenerate.use_guidance_scale_2.value, false);
    assert.equal(ti2vNodes.find((item) => item.id === ti2vBinding.nodes.videoExport).data.params.fps.value, 24);
    assert.deepEqual(ti2vNodes.find((item) => item.id === ti2vBinding.nodes.wanGenerate).position, { x: 220, y: -80 });
    assert.deepEqual(ti2vNodes.find((item) => item.id === ti2vBinding.nodes.videoExport).position, { x: 640, y: -80 });
    assert.equal(graphBridge.getStudioGraphRunBlockingMessage(ti2vForm), null);

    const cpuTi2vForm = { ...ti2vForm, device: 'cpu:0' };
    studioStoreModule.useStudioStore.setState({ form: cpuTi2vForm });
    await graphBridge.createOrUpdateStudioGraph(cpuTi2vForm);
    const cpuTi2vBinding = studioStoreModule.useStudioStore.getState().graphBinding;
    const cpuTi2vRecipe = flowStoreModule.useFlowStore
      .getState()
      .nodes.find((item) => item.id === cpuTi2vBinding.nodes.diffusersRecipe).data.params;
    assert.equal(cpuTi2vRecipe.attention_backend.value, 'auto');
    assert.equal(cpuTi2vRecipe.attention_components.value, '');

    const wanT2vForm = {
      ...ti2vForm,
      modelType: 'WanVideoPipeline',
      width: 832,
      height: 480,
      numFrames: 81,
      fps: 15,
      steps: 50,
      guidanceScale: 5,
    };
    studioStoreModule.useStudioStore.setState({ form: wanT2vForm });
    await graphBridge.createOrUpdateStudioGraph(wanT2vForm);
    const wanT2vBinding = structuredClone(studioStoreModule.useStudioStore.getState().graphBinding);
    assert.equal(wanT2vBinding.executionSpec.id, wanT2vSpec.id);
    assert.equal(wanT2vBinding.executionSpec.contentHash, wanT2vSpec.contentHash);
    assert.equal(
      flowStoreModule.useFlowStore.getState().nodes.find((item) => item.id === wanT2vBinding.nodes.wanPipeline).data
        .params.pipeline_class.value,
      'WanPipeline',
    );
    assert.equal(graphBridge.getStudioGraphRunBlockingMessage(wanT2vForm), null);

    const wanVaceT2vForm = { ...wanT2vForm, modelType: 'WanVACEPipeline', shift: 5 };
    studioStoreModule.useStudioStore.setState({ form: wanVaceT2vForm });
    await graphBridge.createOrUpdateStudioGraph(wanVaceT2vForm);
    const wanVaceT2vBinding = structuredClone(studioStoreModule.useStudioStore.getState().graphBinding);
    const wanVaceT2vNodes = flowStoreModule.useFlowStore.getState().nodes;
    assert.equal(wanVaceT2vBinding.executionSpec.id, wanVaceT2vSpec.id);
    assert.equal(wanVaceT2vBinding.executionSpec.contentHash, wanVaceT2vSpec.contentHash);
    assert.deepEqual(topology(wanVaceT2vBinding), topology(wanT2vBinding));
    assert.equal(
      wanVaceT2vNodes.find((item) => item.id === wanVaceT2vBinding.nodes.wanPipeline).data.params.pipeline_class.value,
      'WanVACEPipeline',
    );
    assert.equal(
      wanVaceT2vNodes.find((item) => item.id === wanVaceT2vBinding.nodes.wanPipeline).data.params.model_id.value.value,
      'Wan-AI/Wan2.1-VACE-1.3B-diffusers',
    );
    assert.equal(
      wanVaceT2vNodes.find((item) => item.id === wanVaceT2vBinding.nodes.wanPipeline).data.params.revision.value,
      'ec4d2cb062b548996b179d493fdd05340de702a1',
    );
    assert.equal(
      wanVaceT2vNodes.find((item) => item.id === wanVaceT2vBinding.nodes.wanGenerate).data.params.mode.value,
      'text_to_video',
    );
    assert.equal(graphBridge.getStudioGraphRunBlockingMessage(wanVaceT2vForm), null);

    const wanVaceInpaintForm = {
      ...wanVaceT2vForm,
      mode: 'video_inpaint',
      sourceVideo: '@data/videos/vace-source.mp4',
      maskVideo: '@data/videos/vace-mask.mp4',
    };
    studioStoreModule.useStudioStore.setState({ form: wanVaceInpaintForm });
    await graphBridge.createOrUpdateStudioGraph(wanVaceInpaintForm);
    const wanVaceInpaintBinding = structuredClone(studioStoreModule.useStudioStore.getState().graphBinding);
    const wanVaceInpaintNodes = flowStoreModule.useFlowStore.getState().nodes;
    assert.equal(wanVaceInpaintBinding.executionSpec.id, wanVaceInpaintSpec.id);
    assert.equal(wanVaceInpaintBinding.executionSpec.contentHash, wanVaceInpaintSpec.contentHash);
    assert.ok(wanVaceInpaintBinding.nodes.loadVideo);
    assert.ok(wanVaceInpaintBinding.nodes.loadMaskVideo);
    assert.ok(wanVaceInpaintBinding.nodes.normalizeVideo);
    assert.ok(wanVaceInpaintBinding.nodes.alignMaskVideo);
    assert.deepEqual(
      topology(wanVaceInpaintBinding),
      wanVaceInpaintEdgeRows
        .map(([source, sourceHandle, target, targetHandle]) => [source, sourceHandle, target, targetHandle])
        .sort(),
    );
    assert.equal(
      wanVaceInpaintNodes.find((item) => item.id === wanVaceInpaintBinding.nodes.loadVideo).data.params.file.value,
      wanVaceInpaintForm.sourceVideo,
    );
    assert.equal(
      wanVaceInpaintNodes.find((item) => item.id === wanVaceInpaintBinding.nodes.loadMaskVideo).data.params.file.value,
      wanVaceInpaintForm.maskVideo,
    );
    assert.equal(
      wanVaceInpaintNodes.find((item) => item.id === wanVaceInpaintBinding.nodes.alignMaskVideo).data.params.threshold
        .value,
      127,
    );
    assert.equal(
      wanVaceInpaintNodes.find((item) => item.id === wanVaceInpaintBinding.nodes.alignMaskVideo).data.params.grow_pixels
        .value,
      96,
    );
    assert.equal(
      wanVaceInpaintNodes.find((item) => item.id === wanVaceInpaintBinding.nodes.wanGenerate).data.params.mode.value,
      'video_inpaint',
    );
    assert.equal(graphBridge.getStudioGraphRunBlockingMessage(wanVaceInpaintForm), null);

    const wanVaceOutpaintForm = {
      ...wanVaceInpaintForm,
      mode: 'video_outpaint',
      sourceVideo: '@data/videos/vace-outpaint-source.mp4',
      maskVideo: '@data/videos/vace-outpaint-mask.mp4',
    };
    studioStoreModule.useStudioStore.setState({ form: wanVaceOutpaintForm });
    await graphBridge.createOrUpdateStudioGraph(wanVaceOutpaintForm);
    const wanVaceOutpaintBinding = structuredClone(studioStoreModule.useStudioStore.getState().graphBinding);
    const wanVaceOutpaintNodes = flowStoreModule.useFlowStore.getState().nodes;
    assert.equal(wanVaceOutpaintBinding.executionSpec.id, wanVaceOutpaintSpec.id);
    assert.equal(wanVaceOutpaintBinding.executionSpec.contentHash, wanVaceOutpaintSpec.contentHash);
    assert.notEqual(wanVaceOutpaintBinding.executionSpec.contentHash, wanVaceInpaintBinding.executionSpec.contentHash);
    assert.deepEqual(topology(wanVaceOutpaintBinding), topology(wanVaceInpaintBinding));
    assert.equal(
      wanVaceOutpaintNodes.find((item) => item.id === wanVaceOutpaintBinding.nodes.loadVideo).data.params.file.value,
      wanVaceOutpaintForm.sourceVideo,
    );
    assert.equal(
      wanVaceOutpaintNodes.find((item) => item.id === wanVaceOutpaintBinding.nodes.loadMaskVideo).data.params.file
        .value,
      wanVaceOutpaintForm.maskVideo,
    );
    assert.equal(
      wanVaceOutpaintNodes.find((item) => item.id === wanVaceOutpaintBinding.nodes.alignMaskVideo).data.params.threshold
        .value,
      127,
    );
    assert.equal(
      wanVaceOutpaintNodes.find((item) => item.id === wanVaceOutpaintBinding.nodes.alignMaskVideo).data.params
        .grow_pixels.value,
      0,
    );
    assert.equal(
      wanVaceOutpaintNodes.find((item) => item.id === wanVaceOutpaintBinding.nodes.wanGenerate).data.params.mode.value,
      'video_outpaint',
    );
    assert.equal(graphBridge.getStudioGraphRunBlockingMessage(wanVaceOutpaintForm), null);

    const wanVaceControlForm = {
      ...wanVaceT2vForm,
      mode: 'control_to_video',
      controlVideo: '@data/videos/vace-control.mp4',
    };
    studioStoreModule.useStudioStore.setState({ form: wanVaceControlForm });
    await graphBridge.createOrUpdateStudioGraph(wanVaceControlForm);
    const wanVaceControlBinding = structuredClone(studioStoreModule.useStudioStore.getState().graphBinding);
    const wanVaceControlNodes = flowStoreModule.useFlowStore.getState().nodes;
    assert.equal(wanVaceControlBinding.executionSpec.id, wanVaceControlSpec.id);
    assert.equal(wanVaceControlBinding.executionSpec.contentHash, wanVaceControlSpec.contentHash);
    assert.ok(wanVaceControlBinding.nodes.loadControlVideo);
    assert.ok(wanVaceControlBinding.nodes.normalizeVideo);
    assert.equal(wanVaceControlBinding.nodes.loadVideo, undefined);
    assert.equal(wanVaceControlBinding.nodes.loadMaskVideo, undefined);
    assert.deepEqual(
      topology(wanVaceControlBinding),
      wanVaceControlEdgeRows
        .map(([source, sourceHandle, target, targetHandle]) => [source, sourceHandle, target, targetHandle])
        .sort(),
    );
    assert.equal(
      wanVaceControlNodes.find((item) => item.id === wanVaceControlBinding.nodes.loadControlVideo).data.params.file
        .value,
      wanVaceControlForm.controlVideo,
    );
    assert.equal(
      wanVaceControlNodes.find((item) => item.id === wanVaceControlBinding.nodes.normalizeVideo).data.params.num_frames
        .value,
      wanVaceControlForm.numFrames,
    );
    assert.equal(
      wanVaceControlNodes.find((item) => item.id === wanVaceControlBinding.nodes.wanGenerate).data.params.mode.value,
      'control_to_video',
    );
    assert.equal(graphBridge.getStudioGraphRunBlockingMessage(wanVaceControlForm), null);

    const wanV2vForm = { ...wanT2vForm, mode: 'video_to_video', sourceVideo: '@data/videos/source.mp4' };
    studioStoreModule.useStudioStore.setState({ form: wanV2vForm });
    await graphBridge.createOrUpdateStudioGraph(wanV2vForm);
    const wanV2vBinding = structuredClone(studioStoreModule.useStudioStore.getState().graphBinding);
    assert.equal(wanV2vBinding.executionSpec.id, wanV2vSpec.id);
    assert.equal(wanV2vBinding.executionSpec.contentHash, wanV2vSpec.contentHash);
    assert.ok(wanV2vBinding.nodes.loadVideo);
    assert.ok(wanV2vBinding.nodes.normalizeVideo);
    assert.deepEqual(
      topology(wanV2vBinding),
      wanV2vEdgeRows
        .map(([source, sourceHandle, target, targetHandle]) => [source, sourceHandle, target, targetHandle])
        .sort(),
    );
    const wanV2vNodes = flowStoreModule.useFlowStore.getState().nodes;
    assert.equal(
      wanV2vNodes.find((item) => item.id === wanV2vBinding.nodes.loadVideo).data.params.file.value,
      wanV2vForm.sourceVideo,
    );
    assert.equal(
      wanV2vNodes.find((item) => item.id === wanV2vBinding.nodes.wanPipeline).data.params.pipeline_class.value,
      'WanVideoToVideoPipeline',
    );
    assert.equal(graphBridge.getStudioGraphRunBlockingMessage(wanV2vForm), null);

    const wanColorForm = { ...wanV2vForm, mode: 'video_color_edit' };
    studioStoreModule.useStudioStore.setState({ form: wanColorForm });
    await graphBridge.createOrUpdateStudioGraph(wanColorForm);
    const wanColorBinding = studioStoreModule.useStudioStore.getState().graphBinding;
    assert.equal(wanColorBinding.executionSpec.id, wanColorSpec.id);
    assert.equal(wanColorBinding.executionSpec.contentHash, wanColorSpec.contentHash);
    assert.notEqual(wanColorBinding.executionSpec.contentHash, wanV2vBinding.executionSpec.contentHash);
    assert.ok(wanColorBinding.nodes.loadVideo);
    assert.ok(wanColorBinding.nodes.normalizeVideo);
    assert.deepEqual(topology(wanColorBinding), topology(wanV2vBinding));

    const graphBridgeSource = fs.readFileSync(path.join(ROOT, 'src', 'studio', 'graphBridge.ts'), 'utf8');
    assert.doesNotMatch(graphBridgeSource, /WanVideoPipeline|WanVideoToVideoPipeline|WAN_T2V_1_3B_REPO/);
    assert.doesNotMatch(graphBridgeSource, /isFluxModel|fluxPipelineClassFor|FLUX_STUDIO_MODEL_TYPES/);
    const roleSelectionSource = graphBridgeSource.match(
      /function requiredRolesForForm[\s\S]*?\n\}\n\nfunction hasCompleteCombinedControlGroup/,
    )?.[0];
    const valueSyncSource = graphBridgeSource.match(
      /function applyFormValues[\s\S]*?\n\}\n\nfunction graphFinalizationOwnerIsCurrent/,
    )?.[0];
    assert.ok(roleSelectionSource);
    assert.ok(valueSyncSource);
    assert.doesNotMatch(roleSelectionSource, /form\.modelType ===/);
    assert.doesNotMatch(
      valueSyncSource,
      /AceStepPipeline|LTXConditionPipeline|WanVACEPipeline|Wan22Pipeline|form\.modelType ===/,
      'the compatibility sync consumes declared profiles without pipeline-name switches',
    );
    assert.doesNotMatch(
      graphBridgeSource,
      /STUDIO_MODEL_PROFILES\[plannedForm\.modelType\]\?\.family/,
      'managed readiness follows generic graph roles or the exact execution path',
    );

    const ltxForm = { ...wanT2vForm, modelType: 'LTXVideoPipeline', shift: 11 };
    studioStoreModule.useStudioStore.setState({ form: ltxForm });
    await graphBridge.createOrUpdateStudioGraph(ltxForm);
    const ltxBinding = studioStoreModule.useStudioStore.getState().graphBinding;
    const ltxNodes = flowStoreModule.useFlowStore.getState().nodes;
    assert.equal(ltxBinding.executionSpec.id, ltxSpec.id);
    assert.equal(ltxBinding.executionSpec.contentHash, ltxSpec.contentHash);
    assert.equal(
      ltxNodes.find((item) => item.id === ltxBinding.nodes.wanPipeline).data.params.pipeline_class.value,
      'LTXConditionPipeline',
    );
    assert.equal(
      ltxNodes.find((item) => item.id === ltxBinding.nodes.diffusersRecipe).data.params.attention_backend.value,
      '_native_math',
    );
    assert.notEqual(
      ltxNodes.find((item) => item.id === ltxBinding.nodes.wanGenerate).data.params.scheduler_flow_shift.value,
      ltxForm.shift,
    );

    const ltxImageForm = { ...ltxForm, mode: 'image_to_video', referenceImages: ['@data/images/source.png'] };
    studioStoreModule.useStudioStore.setState({ form: ltxImageForm });
    await graphBridge.createOrUpdateStudioGraph(ltxImageForm);
    const ltxImageBinding = studioStoreModule.useStudioStore.getState().graphBinding;
    const ltxImageNodes = flowStoreModule.useFlowStore.getState().nodes;
    assert.equal(ltxImageBinding.executionSpec.id, ltxImageSpec.id);
    assert.equal(ltxImageBinding.executionSpec.contentHash, ltxImageSpec.contentHash);
    assert.ok(ltxImageBinding.nodes.loadImage);
    assert.deepEqual(
      ltxImageNodes.find((item) => item.id === ltxImageBinding.nodes.loadImage).data.params.file.value,
      ltxImageForm.referenceImages,
    );
    assert.equal(
      ltxImageNodes.find((item) => item.id === ltxImageBinding.nodes.diffusersRecipe).data.params.attention_backend
        .value,
      '_native_math',
    );

    const ltxVideoForm = {
      ...ltxForm,
      mode: 'video_to_video',
      sourceVideo: '@data/videos/ltx-source.mp4',
      conditioningScale: 0.72,
      strength: 0.31,
    };
    studioStoreModule.useStudioStore.setState({ form: ltxVideoForm });
    await graphBridge.createOrUpdateStudioGraph(ltxVideoForm);
    const ltxVideoBinding = studioStoreModule.useStudioStore.getState().graphBinding;
    const ltxVideoNodes = flowStoreModule.useFlowStore.getState().nodes;
    const ltxVideoGenerate = ltxVideoNodes.find((item) => item.id === ltxVideoBinding.nodes.wanGenerate).data.params;
    assert.equal(ltxVideoBinding.executionSpec.id, ltxVideoSpec.id);
    assert.equal(ltxVideoBinding.executionSpec.contentHash, ltxVideoSpec.contentHash);
    assert.equal(ltxVideoGenerate.strength.value, ltxVideoForm.conditioningScale);
    assert.equal(ltxVideoGenerate.denoise_strength.value, ltxVideoForm.strength);
    assert.equal(
      ltxVideoNodes.find((item) => item.id === ltxVideoBinding.nodes.loadVideo).data.params.file.value,
      ltxVideoForm.sourceVideo,
    );

    const ltxReferenceForm = {
      ...ltxImageForm,
      mode: 'reference_to_video',
      referenceImages: ['@data/images/reference-a.png', '@data/images/reference-b.png'],
    };
    studioStoreModule.useStudioStore.setState({ form: ltxReferenceForm });
    await graphBridge.createOrUpdateStudioGraph(ltxReferenceForm);
    const ltxReferenceBinding = studioStoreModule.useStudioStore.getState().graphBinding;
    const ltxReferenceNodes = flowStoreModule.useFlowStore.getState().nodes;
    assert.equal(ltxReferenceBinding.executionSpec.id, ltxReferenceSpec.id);
    assert.equal(ltxReferenceBinding.executionSpec.contentHash, ltxReferenceSpec.contentHash);
    assert.deepEqual(
      ltxReferenceNodes.find((item) => item.id === ltxReferenceBinding.nodes.loadImage).data.params.file.value,
      ltxReferenceForm.referenceImages,
    );

    const aceForm = {
      ...baseForm,
      mode: 'text_to_audio',
      modelType: 'AceStepAudioPipeline',
      prompt: 'Instrumental post-rock with a gradual crescendo',
      negativePrompt: 'clipping',
      lyrics: '[Instrumental]',
      audioDuration: 42,
      extensionDuration: 12,
      vocalLanguage: 'en',
      steps: 8,
      guidanceScale: 1,
      shift: 3,
      bpm: -1,
      keyscale: 'C',
      timesignature: '4/4',
      repaintingStart: 2,
      repaintingEnd: 8,
      audioCoverStrength: 0.75,
    };
    studioStoreModule.useStudioStore.setState({ form: aceForm });
    await graphBridge.createOrUpdateStudioGraph(aceForm);
    const aceBinding = studioStoreModule.useStudioStore.getState().graphBinding;
    const aceNodes = flowStoreModule.useFlowStore.getState().nodes;
    const aceGenerate = aceNodes.find((item) => item.id === aceBinding.nodes.audioGenerate).data.params;
    assert.equal(aceBinding.executionSpec.id, aceSpec.id);
    assert.equal(aceBinding.executionSpec.contentHash, aceSpec.contentHash);
    assert.deepEqual(topology(aceBinding), audioEdgeRows.map((row) => [...row]).sort());
    assert.equal(graphBridge.getStudioGraphRunBlockingMessage(aceForm), null);
    // An exact non-image recipe uses its declared ports, but still requires
    // the complete live edge/schema proof. Never bypass missing audio wires.
    const validAudioEdges = flowStoreModule.useFlowStore.getState().edges;
    flowStoreModule.useFlowStore.setState({ edges: validAudioEdges.slice(1) });
    assert.match(graphBridge.getStudioGraphRunBlockingMessage(aceForm), /graph changed/i);
    flowStoreModule.useFlowStore.setState({ edges: validAudioEdges });
    studioStoreModule.useStudioStore.setState({ graphBinding: { ...aceBinding, finalizationProof: undefined } });
    assert.match(graphBridge.getStudioGraphRunBlockingMessage(aceForm), /route pending/i);
    studioStoreModule.useStudioStore.setState({ graphBinding: aceBinding });
    assert.equal(graphBridge.getStudioGraphRunBlockingMessage(aceForm), null);
    assert.equal(
      aceNodes.find((item) => item.id === aceBinding.nodes.audioPipeline).data.params.pipeline_class.value,
      'AceStepPipeline',
    );
    assert.equal(aceGenerate.task_type.value, 'text2music');
    assert.equal(aceGenerate.audio_duration.value, 42);
    assert.equal(aceGenerate.bpm.value, 0);
    assert.equal(aceGenerate.return_continuation_tail.value, false);
    assert.equal(aceGenerate.sample_rate.value, 48000);
    assert.equal(
      aceNodes.find((item) => item.id === aceBinding.nodes.audioExport).data.params.sample_rate.value,
      48000,
    );
    assert.equal(graphBridge.getStudioGraphRunBlockingMessage(aceForm), null);

    const aceVariationForm = {
      ...aceForm,
      mode: 'audio_variation',
      sourceAudio: '@data/audio/source.wav',
    };
    studioStoreModule.useStudioStore.setState({ form: aceVariationForm });
    await graphBridge.createOrUpdateStudioGraph(aceVariationForm);
    const aceVariationBinding = studioStoreModule.useStudioStore.getState().graphBinding;
    const aceVariationNodes = flowStoreModule.useFlowStore.getState().nodes;
    assert.equal(aceVariationBinding.executionSpec.id, aceVariationSpec.id);
    assert.equal(aceVariationBinding.executionSpec.contentHash, aceVariationSpec.contentHash);
    assert.ok(aceVariationBinding.nodes.loadAudio);
    assert.deepEqual(topology(aceVariationBinding), audioVariationEdgeRows.map((row) => [...row]).sort());
    assert.equal(
      aceVariationNodes.find((item) => item.id === aceVariationBinding.nodes.loadAudio).data.params.file.value,
      aceVariationForm.sourceAudio,
    );
    assert.equal(
      aceVariationNodes.find((item) => item.id === aceVariationBinding.nodes.audioGenerate).data.params.task_type.value,
      'cover',
    );
    assert.equal(graphBridge.getStudioGraphRunBlockingMessage(aceVariationForm), null);

    const aceContinuationForm = {
      ...aceVariationForm,
      mode: 'audio_continuation',
    };
    studioStoreModule.useStudioStore.setState({ form: aceContinuationForm });
    await graphBridge.createOrUpdateStudioGraph(aceContinuationForm);
    const aceContinuationBinding = studioStoreModule.useStudioStore.getState().graphBinding;
    const aceContinuationNodes = flowStoreModule.useFlowStore.getState().nodes;
    const continuationGenerate = aceContinuationNodes.find(
      (item) => item.id === aceContinuationBinding.nodes.audioGenerate,
    ).data.params;
    const continuationMatch = aceContinuationNodes.find(
      (item) => item.id === aceContinuationBinding.nodes.audioLoudnessMatch,
    ).data.params;
    const continuationJoin = aceContinuationNodes.find((item) => item.id === aceContinuationBinding.nodes.audioJoin)
      .data.params;
    assert.equal(aceContinuationBinding.executionSpec.id, aceContinuationSpec.id);
    assert.equal(aceContinuationBinding.executionSpec.contentHash, aceContinuationSpec.contentHash);
    assert.deepEqual(topology(aceContinuationBinding), audioContinuationEdgeRows.map((row) => [...row]).sort());
    assert.equal(continuationGenerate.task_type.value, 'continuation');
    assert.equal(continuationGenerate.audio_contract.value.mode, 'audio_continuation');
    assert.equal(continuationGenerate.return_continuation_tail.value, true);
    assert.equal(continuationMatch.reference_window_seconds.value, 15);
    assert.equal(continuationMatch.target_peak_dbfs.value, -1);
    assert.equal(continuationMatch.max_adjustment_db.value, 12);
    assert.equal(continuationJoin.boundary_fade_seconds.value, 0.01);
    assert.equal(graphBridge.getStudioGraphRunBlockingMessage(aceContinuationForm), null);

    const aceRepaintForm = { ...aceContinuationForm, mode: 'audio_repaint' };
    studioStoreModule.useStudioStore.setState({ form: aceRepaintForm });
    await graphBridge.createOrUpdateStudioGraph(aceRepaintForm);
    const aceRepaintBinding = studioStoreModule.useStudioStore.getState().graphBinding;
    const aceRepaintNodes = flowStoreModule.useFlowStore.getState().nodes;
    const repaintGenerate = aceRepaintNodes.find((item) => item.id === aceRepaintBinding.nodes.audioGenerate).data
      .params;
    assert.equal(aceRepaintBinding.executionSpec.id, aceRepaintSpec.id);
    assert.equal(aceRepaintBinding.executionSpec.contentHash, aceRepaintSpec.contentHash);
    assert.deepEqual(topology(aceRepaintBinding), audioVariationEdgeRows.map((row) => [...row]).sort());
    assert.equal(repaintGenerate.task_type.value, 'repaint');
    assert.equal(repaintGenerate.repainting_start.value, 2);
    assert.equal(repaintGenerate.repainting_end.value, 8);
    assert.equal(graphBridge.getStudioGraphRunBlockingMessage(aceRepaintForm), null);

    const threeDForm = {
      ...baseForm,
      mode: 'text_to_3d',
      modelType: 'ShapEPipeline',
      prompt: 'A small wooden toy sailboat',
      width: 256,
      height: 256,
      steps: 64,
      guidanceScale: 15,
      fps: 12,
      dtype: 'float16',
      offloadMode: 'sequential_cpu',
    };
    studioStoreModule.useStudioStore.setState({ form: threeDForm });
    await graphBridge.createOrUpdateStudioGraph(threeDForm);
    const threeDBinding = studioStoreModule.useStudioStore.getState().graphBinding;
    const threeDNodes = flowStoreModule.useFlowStore.getState().nodes;
    const threeDPipeline = threeDNodes.find((item) => item.id === threeDBinding.nodes.diffusersThreeDPipeline).data
      .params;
    const threeDGenerate = threeDNodes.find((item) => item.id === threeDBinding.nodes.diffusersThreeDGenerate).data
      .params;
    assert.equal(threeDBinding.executionSpec.id, threeDSpec.id);
    assert.equal(threeDBinding.executionSpec.contentHash, threeDSpec.contentHash);
    assert.deepEqual(topology(threeDBinding), threeDEdgeRows.map((row) => [...row]).sort());
    assert.equal(threeDPipeline.model_id.value.value, 'openai/shap-e');
    assert.equal(threeDPipeline.revision.value, '7bd337afdea1c17842e1c3cc45c4e268356dba40');
    assert.equal(threeDGenerate.prompt.value, threeDForm.prompt);
    assert.equal(threeDGenerate.frame_size.value, 256);
    assert.equal(threeDGenerate.num_inference_steps.value, 64);
    assert.equal(threeDGenerate.guidance_scale.value, 15);
    assert.equal(threeDNodes.find((item) => item.id === threeDBinding.nodes.videoExport).data.params.fps.value, 12);
    assert.equal(graphBridge.getStudioGraphRunBlockingMessage(threeDForm), null);

    studioStoreModule.useStudioStore.setState({ form: baseForm, autoResourcePlan: null });
    for (const mutate of [
      (spec) => ({
        ...spec,
        roles: spec.roles.map((row, index) => (index === 0 ? [row[0], 'modules.Missing.Node', row[2], row[3]] : row)),
      }),
      (spec) => ({ ...spec, bindings: [...spec.bindings, ['preview', 'missing_param', 'empty']] }),
      (spec) => ({ ...spec, bindings: [...spec.bindings, ['diffusersQuantization', 'quantization_config', 'empty']] }),
      (spec) => ({
        ...spec,
        edges: spec.edges.map((row, index) => (index === 0 ? [row[0], 'missing_output', row[2], row[3]] : row)),
      }),
    ]) {
      const malformed = mutate(structuredClone(schnellSpec));
      nodesStoreModule.useNodesStore.setState({
        studioModelCapabilities: [
          capability(malformed),
          capability(devSpec),
          capability(kreaSpec),
          capability(depthSpec),
          capability(cannySpec),
          capability(reduxSpec),
          kontextCapability,
          capability(i2vSpec),
          capability(ti2vSpec),
        ],
      });
      await assert.rejects(
        () => graphBridge.createOrUpdateStudioGraph(baseForm),
        /missing MoDiff node registry|does not match the current node registry/i,
      );
    }
    nodesStoreModule.useNodesStore.setState({
      nodesRegistry: {
        ...registry,
        'modules.DiffusersImage.LoadPipeline': {
          ...registry['modules.DiffusersImage.LoadPipeline'],
          module: 'modules.Unreviewed',
        },
      },
      studioModelCapabilities: [
        capability(schnellSpec),
        capability(devSpec),
        capability(kreaSpec),
        capability(depthSpec),
        capability(cannySpec),
        capability(reduxSpec),
        capability(i2vSpec),
        capability(ti2vSpec),
      ],
    });
    await assert.rejects(
      () => graphBridge.createOrUpdateStudioGraph(baseForm),
      /does not match the current node registry/i,
    );
    nodesStoreModule.useNodesStore.setState({ nodesRegistry: registry });
    nodesStoreModule.useNodesStore.setState({
      studioModelCapabilities: [],
      studioExecutionSpecInvalid: true,
    });
    await assert.rejects(
      () => graphBridge.createOrUpdateStudioGraph(baseForm),
      /execution specification does not cover/i,
      'a malformed versioned response must not downgrade to the legacy graph recipe',
    );
  } finally {
    globalThis.WebSocket = nativeWebSocket;
    globalThis.fetch = nativeFetch;
    nodesStoreModule.useNodesStore.setState({
      nodesRegistry: previousNodesState.nodesRegistry,
      studioModelCapabilities: previousNodesState.studioModelCapabilities,
      studioModelCapabilitiesAuthoritative: previousNodesState.studioModelCapabilitiesAuthoritative,
      studioExecutionSpecInvalid: previousNodesState.studioExecutionSpecInvalid,
    });
    studioStoreModule.useStudioStore.setState({ form: previousForm, autoResourcePlan: null });
  }
});

test('Janus any-to-any execution specs materialize exact text, vision, and image graphs', async () => {
  const modelType = 'HuggingFaceAnyToAnyModel';
  const repo = 'deepseek-community/Janus-Pro-1B';
  const revision = '1655280bb75959cc1cb85529a2a8b26e7016072e';
  const modes = ['text_generation', 'image_to_text', 'text_to_image'];
  const profile = {
    id: 'janus-pro-1b:direct',
    model_type: modelType,
    modes,
    loader_module: 'modules.HuggingFaceTransformers',
    loader_action: 'LoadAnyToAnyModel',
    execution_path: 'direct-huggingface-transformers-any-to-any',
    pipeline_class: 'JanusForConditionalGeneration',
    default_repo: repo,
    supported_offload_modes: ['none'],
    retry_offload_modes: [],
  };
  const cases = {
    text_generation: {
      generationSource: 'anyToAnyText',
      roles: [
        ['transformersAnyToAnyModel', 'modules.HuggingFaceTransformers.LoadAnyToAnyModel', -720, -80],
        ['transformersAnyToAnyGenerate', 'modules.HuggingFaceTransformers.GenerateAnyToAny', -240, -80],
        ['transformersTextPreview', 'modules.Primitive.DataViewer', 240, -80],
      ],
      edges: [
        ['transformersAnyToAnyModel', 'model', 'transformersAnyToAnyGenerate', 'model'],
        ['transformersAnyToAnyGenerate', 'result', 'transformersTextPreview', 'value'],
      ],
    },
    image_to_text: {
      generationSource: 'anyToAnyText',
      roles: [
        ['transformersAnyToAnyModel', 'modules.HuggingFaceTransformers.LoadAnyToAnyModel', -720, -80],
        ['loadImage', 'modules.Image.Load', -720, 280],
        ['transformersAnyToAnyGenerate', 'modules.HuggingFaceTransformers.GenerateAnyToAny', -240, -80],
        ['transformersTextPreview', 'modules.Primitive.DataViewer', 240, -80],
      ],
      edges: [
        ['transformersAnyToAnyModel', 'model', 'transformersAnyToAnyGenerate', 'model'],
        ['loadImage', 'image', 'transformersAnyToAnyGenerate', 'images'],
        ['transformersAnyToAnyGenerate', 'result', 'transformersTextPreview', 'value'],
      ],
    },
    text_to_image: {
      generationSource: 'anyToAnyImage',
      roles: [
        ['transformersAnyToAnyModel', 'modules.HuggingFaceTransformers.LoadAnyToAnyModel', -720, -80],
        ['transformersAnyToAnyGenerate', 'modules.HuggingFaceTransformers.GenerateAnyToAny', -240, -80],
        ['preview', 'modules.Image.Preview', 240, -80],
      ],
      edges: [
        ['transformersAnyToAnyModel', 'model', 'transformersAnyToAnyGenerate', 'model'],
        ['transformersAnyToAnyGenerate', 'image', 'preview', 'image'],
      ],
    },
  };
  const specs = modes.map((mode, index) => {
    const item = cases[mode];
    return {
      schemaVersion: 1,
      canonicalizationVersion: 1,
      id: `janus-pro-1b:${mode.replaceAll('_', '-')}:v1`,
      modelType,
      mode,
      executionProfileId: profile.id,
      loaderModule: profile.loader_module,
      loaderAction: profile.loader_action,
      executionPath: profile.execution_path,
      pipelineClass: profile.pipeline_class,
      defaultRepo: repo,
      roles: item.roles,
      edges: item.edges,
      bindings: [
        ['transformersAnyToAnyModel', 'model_id', 'artifact'],
        ['transformersAnyToAnyModel', 'revision', 'defaultRevision'],
        ['transformersAnyToAnyModel', 'dtype', 'dtype'],
        ['transformersAnyToAnyModel', 'device', 'device'],
        ...(mode === 'image_to_text'
          ? [
              ['loadImage', 'file', 'referenceImages'],
              ['loadImage', 'alpha_channel', 'alphaMode'],
            ]
          : []),
        ['transformersAnyToAnyGenerate', 'prompt', 'prompt'],
        ['transformersAnyToAnyGenerate', 'generation_mode', item.generationSource],
      ],
      autoFields: [],
      actions: [],
      contentHash: `studio-spec-v1-janus00${index}`,
    };
  });
  const scalar = (value = null) => ({ type: 'string', display: 'text', value });
  const registry = {
    'modules.HuggingFaceTransformers.LoadAnyToAnyModel': {
      type: 'custom',
      module: 'modules.HuggingFaceTransformers',
      action: 'LoadAnyToAnyModel',
      label: 'Load Any-to-Any Model',
      category: 'Test',
      params: {
        model_id: scalar(),
        revision: scalar(),
        dtype: scalar(),
        device: scalar(),
        model: { type: 'model', display: 'output' },
      },
    },
    'modules.HuggingFaceTransformers.GenerateAnyToAny': {
      type: 'custom',
      module: 'modules.HuggingFaceTransformers',
      action: 'GenerateAnyToAny',
      label: 'Generate Any-to-Any',
      category: 'Test',
      params: {
        model: { type: 'model', display: 'input' },
        images: { type: 'image', display: 'input' },
        prompt: scalar(),
        generation_mode: scalar(),
        result: { type: 'data', display: 'output' },
        image: { type: 'image', display: 'output' },
      },
    },
    'modules.Image.Load': {
      type: 'custom',
      module: 'modules.Image',
      action: 'Load',
      label: 'Load Image',
      category: 'Test',
      params: {
        file: scalar(),
        alpha_channel: scalar(),
        image: { type: 'image', display: 'output' },
      },
    },
    'modules.Primitive.DataViewer': {
      type: 'custom',
      module: 'modules.Primitive',
      action: 'DataViewer',
      label: 'Data Viewer',
      category: 'Test',
      params: { value: { type: 'data', display: 'input' } },
    },
    'modules.Image.Preview': {
      type: 'custom',
      module: 'modules.Image',
      action: 'Preview',
      label: 'Preview',
      category: 'Test',
      params: { image: { type: 'image', display: 'input' } },
    },
  };
  const previousNodesState = nodesStoreModule.useNodesStore.getState();
  const previousForm = studioStoreModule.useStudioStore.getState().form;
  try {
    nodesStoreModule.useNodesStore.setState({
      nodesRegistry: registry,
      studioModelCapabilities: [
        {
          modelType,
          modes,
          runnableModes: modes,
          executionProfiles: [profile],
          studioExecutionSpecSchemaVersion: 1,
          studioExecutionSpecModes: modes,
          studioExecutionSpecs: specs,
          revisionCandidates: [revision],
        },
      ],
      studioModelCapabilitiesAuthoritative: true,
      studioExecutionSpecInvalid: false,
    });
    for (const mode of modes) {
      const form = {
        ...previousForm,
        modelType,
        mode,
        resourceMode: 'expert',
        dtype: 'bfloat16',
        prompt: 'A small red fox',
        referenceImages: mode === 'image_to_text' ? ['source.png'] : [],
      };
      studioStoreModule.useStudioStore.setState({ form, autoResourcePlan: null });
      await graphBridge.createOrUpdateStudioGraph(form);
      const binding = studioStoreModule.useStudioStore.getState().graphBinding;
      const nodes = flowStoreModule.useFlowStore.getState().nodes;
      const loader = nodes.find((item) => item.id === binding.nodes.transformersAnyToAnyModel);
      const generate = nodes.find((item) => item.id === binding.nodes.transformersAnyToAnyGenerate);
      assert.equal(binding.executionSpec.id, `janus-pro-1b:${mode.replaceAll('_', '-')}:v1`);
      assert.equal(loader.data.params.model_id.value.value, repo);
      assert.equal(loader.data.params.revision.value, revision);
      assert.equal(generate.data.params.prompt.value, form.prompt);
      assert.equal(generate.data.params.generation_mode.value, mode === 'text_to_image' ? 'image' : 'text');
      if (mode === 'image_to_text') {
        const loadImage = nodes.find((item) => item.id === binding.nodes.loadImage);
        assert.deepEqual(loadImage.data.params.file.value, form.referenceImages);
      }
      assert.equal(graphBridge.getStudioGraphRunBlockingMessage(form), null);
    }
  } finally {
    nodesStoreModule.useNodesStore.setState({
      nodesRegistry: previousNodesState.nodesRegistry,
      studioModelCapabilities: previousNodesState.studioModelCapabilities,
      studioModelCapabilitiesAuthoritative: previousNodesState.studioModelCapabilitiesAuthoritative,
      studioExecutionSpecInvalid: previousNodesState.studioExecutionSpecInvalid,
    });
    studioStoreModule.useStudioStore.setState({ form: previousForm, autoResourcePlan: null });
  }
});

test('direct Qwen and extended video specs materialize their exact generic routes', async () => {
  const scalar = (value = null, type = 'string') => ({ type, display: 'text', value });
  const input = (type) => ({ type, display: 'input' });
  const output = (type) => ({ type, display: 'output' });
  const registry = {
    'modules.DiffusersImage.LoadPipeline': {
      type: 'custom',
      module: 'modules.DiffusersImage',
      action: 'LoadPipeline',
      label: 'Load Image Pipeline',
      category: 'Test',
      params: {
        model_id: scalar(),
        revision: scalar(),
        pipeline_class: scalar(),
        conditioning_kind: scalar(),
        conditioning_model_id: scalar(),
        conditioning_revision: scalar(),
        pipeline: output('pipeline'),
      },
    },
    'modules.DiffusersImage.ControlGenerate': {
      type: 'custom',
      module: 'modules.DiffusersImage',
      action: 'ControlGenerate',
      label: 'Control Generate',
      category: 'Test',
      params: {
        pipeline: input('pipeline'),
        control_image: input('image'),
        prompt: scalar(),
        conditioning_scale: scalar(1, 'number'),
        control_guidance_start: scalar(0, 'number'),
        control_guidance_end: scalar(1, 'number'),
        images: output('image'),
      },
    },
    'modules.DiffusersImage.LayerDecompose': {
      type: 'custom',
      module: 'modules.DiffusersImage',
      action: 'LayerDecompose',
      label: 'Layer Decompose',
      category: 'Test',
      params: {
        pipeline: input('pipeline'),
        image: input('image'),
        prompt: scalar(),
        layers: scalar(4, 'number'),
        resolution: scalar(1024, 'number'),
        cfg_normalize: scalar(false, 'boolean'),
        use_en_prompt: scalar(false, 'boolean'),
        images: output('image'),
      },
    },
    'modules.Image.Load': {
      type: 'custom',
      module: 'modules.Image',
      action: 'Load',
      label: 'Load Image',
      category: 'Test',
      params: { file: scalar(), alpha_channel: scalar(), image: output('image') },
    },
    'modules.Image.Preview': {
      type: 'custom',
      module: 'modules.Image',
      action: 'Preview',
      label: 'Preview',
      category: 'Test',
      params: { image: input('image') },
    },
    'modules.DiffusersVideo.LoadPipeline': {
      type: 'custom',
      module: 'modules.DiffusersVideo',
      action: 'LoadPipeline',
      label: 'Load Video Pipeline',
      category: 'Test',
      params: {
        model_id: scalar(),
        revision: scalar(),
        execution_profile_id: scalar(),
        pipeline_class: { ...scalar(), onChange: 'update_video_contract' },
        motion_adapter_id: scalar(),
        motion_adapter_revision: scalar(),
        pipeline: output('pipeline'),
      },
    },
    'modules.DiffusersVideo.Generate': {
      type: 'custom',
      module: 'modules.DiffusersVideo',
      action: 'Generate',
      label: 'Generate Video',
      category: 'Test',
      params: {
        pipeline: { ...input('pipeline'), onSignal: 'update_video_contract' },
        video: input('video'),
        control_video: input('video'),
        prompt: scalar(),
        mode: { ...scalar(), onChange: 'update_video_contract' },
        video_contract: scalar(),
        conditioning_scale: scalar(1, 'number'),
        pag_scale: scalar(0, 'number'),
        pag_adaptive_scale: scalar(0, 'number'),
        video_out: output('video'),
      },
    },
    'modules.Video.Load': {
      type: 'custom',
      module: 'modules.Video',
      action: 'Load',
      label: 'Load Video',
      category: 'Test',
      params: { file: scalar(), video: output('video') },
    },
    'modules.VideoConditioning.Normalize': {
      type: 'custom',
      module: 'modules.VideoConditioning',
      action: 'Normalize',
      label: 'Normalize Video',
      category: 'Test',
      params: {
        video: input('video'),
        width: scalar(512, 'number'),
        height: scalar(512, 'number'),
        num_frames: scalar(16, 'number'),
        output: output('video'),
      },
    },
    'modules.VideoConditioning.EdgePreprocessor': {
      type: 'custom',
      module: 'modules.VideoConditioning',
      action: 'EdgePreprocessor',
      label: 'Video Edge Preprocessor',
      category: 'Test',
      params: {
        video: input('video'),
        low_threshold: scalar(100, 'number'),
        high_threshold: scalar(200, 'number'),
        output: output('video'),
      },
    },
    'modules.Video.Export': {
      type: 'custom',
      module: 'modules.Video',
      action: 'Export',
      label: 'Export Video',
      category: 'Test',
      params: { video: input('video'), fps: scalar(8, 'number') },
    },
  };
  const cases = [
    {
      modelType: 'QwenImageControlNetPipeline',
      mode: 'control_image',
      id: 'qwen-image-controlnet-direct:control-image:v1',
      hash: 'studio-spec-v1-40e18b12',
      profileId: 'qwen-image-controlnet:direct',
      repo: 'Qwen/Qwen-Image-2512',
      revision: '25468b98e3276ca6700de15c6628e51b7de54a26',
      imageKind: 'control',
    },
    {
      modelType: 'QwenImageLayeredPipeline',
      mode: 'layer_decomposition',
      id: 'qwen-image-layered-direct:layer-decomposition:v1',
      hash: 'studio-spec-v1-2d3b60ff',
      profileId: 'qwen-image-layered:direct',
      repo: 'Qwen/Qwen-Image-Layered',
      revision: '8f0ca708dfff6ba1dd5f2d85d78f8c108a040bcf',
      imageKind: 'layers',
    },
    {
      modelType: 'AnimateDiffPAGPipeline',
      mode: 'text_to_video',
      id: 'animatediff-pag:text-to-video:v1',
      hash: 'studio-spec-v1-a3238501',
      profileId: 'animatediff-sd15-v2-pag:direct',
      repo: 'stable-diffusion-v1-5/stable-diffusion-v1-5',
      revision: '451f4fe16113bff5a5d2269ed5ad43b0592e9a14',
      pag: true,
    },
    {
      modelType: 'AnimateDiffVideoToVideoPipeline',
      mode: 'video_to_video',
      id: 'animatediff-video-to-video:video-to-video:v1',
      hash: 'studio-spec-v1-b1ae3ddd',
      profileId: 'animatediff-sd15-v2-video-to-video:direct',
      repo: 'stable-diffusion-v1-5/stable-diffusion-v1-5',
      revision: '451f4fe16113bff5a5d2269ed5ad43b0592e9a14',
      sourceVideo: true,
    },
    {
      modelType: 'AnimateDiffControlNetPipeline',
      mode: 'control_to_video',
      id: 'animatediff-controlnet:control-to-video:v1',
      hash: 'studio-spec-v1-cf67f340',
      profileId: 'animatediff-sd15-v2-controlnet:direct',
      repo: 'stable-diffusion-v1-5/stable-diffusion-v1-5',
      revision: '451f4fe16113bff5a5d2269ed5ad43b0592e9a14',
      controlVideo: true,
    },
    {
      modelType: 'AnimateDiffVideoToVideoControlNetPipeline',
      mode: 'control_video_to_video',
      id: 'animatediff-controlnet-video-to-video:control-video-to-video:v1',
      hash: 'studio-spec-v1-4bec5f54',
      profileId: 'animatediff-sd15-v2-controlnet-video-to-video:direct',
      repo: 'stable-diffusion-v1-5/stable-diffusion-v1-5',
      revision: '451f4fe16113bff5a5d2269ed5ad43b0592e9a14',
      sourceVideo: true,
      controlVideo: true,
    },
    {
      modelType: 'CogVideoXVideoToVideoPipeline',
      mode: 'video_to_video',
      id: 'cogvideox-2b-video-to-video:video-to-video:v1',
      hash: 'studio-spec-v1-de592d47',
      profileId: 'cogvideox-2b-video-to-video:direct',
      repo: 'zai-org/CogVideoX-2b',
      revision: '1137dacfc2c9c012bed6a0793f4ecf2ca8e7ba01',
      sourceVideo: true,
      cog: true,
    },
  ];
  const motionAdapter = {
    id: 'animatediff-motion-adapter-v1-5-2',
    label: 'AnimateDiff SD1.5 v2 MotionAdapter',
    repo: 'guoyww/animatediff-motion-adapter-v1-5-2',
    revision: '6167b88ffe39b4441fdf2113e77b99a6f56b7906',
    kind: 'adapter',
  };
  const controlnet = {
    id: 'sd15-controlnet-canny',
    label: 'Stable Diffusion 1.5 Canny ControlNet',
    repo: 'lllyasviel/control_v11p_sd15_canny',
    revision: '115a470d547982438f70198e353a921996e2e819',
    kind: 'controlnet',
  };
  const qwenControlnet = {
    id: 'qwen-controlnet-union',
    label: 'Qwen ControlNet Union',
    repo: 'InstantX/Qwen-Image-ControlNet-Union',
    revision: 'b13036f066d6dee7c20513e263d3d673055e9de8',
    kind: 'controlnet',
  };
  const capabilities = cases.map((item) => {
    const qwen = Boolean(item.imageKind);
    const layered = item.imageKind === 'layers';
    const loaderRole = qwen ? 'diffusersImagePipeline' : 'wanPipeline';
    const actionRole = layered ? 'diffusersImageLayerDecompose' : qwen ? 'diffusersImageControl' : 'wanGenerate';
    const roles = qwen
      ? [
          [loaderRole, 'modules.DiffusersImage.LoadPipeline', -520, -80],
          ['loadImage', 'modules.Image.Load', -520, 300],
          [
            actionRole,
            layered ? 'modules.DiffusersImage.LayerDecompose' : 'modules.DiffusersImage.ControlGenerate',
            -120,
            -80,
          ],
          ['preview', 'modules.Image.Preview', 980, -80],
        ]
      : [
          [loaderRole, 'modules.DiffusersVideo.LoadPipeline', -520, -80],
          [actionRole, 'modules.DiffusersVideo.Generate', 220, -80],
          ['videoExport', 'modules.Video.Export', 640, -80],
          ...(item.sourceVideo
            ? [
                ['loadVideo', 'modules.Video.Load', -520, 260],
                ['normalizeVideo', 'modules.VideoConditioning.Normalize', -160, 260],
              ]
            : []),
          ...(item.controlVideo
            ? [
                ['loadControlVideo', 'modules.Video.Load', -520, item.sourceVideo ? 520 : 260],
                ['normalizeControlVideo', 'modules.VideoConditioning.Normalize', -160, item.sourceVideo ? 520 : 260],
                [
                  'controlPreprocessor',
                  'modules.VideoConditioning.EdgePreprocessor',
                  220,
                  item.sourceVideo ? 520 : 260,
                ],
              ]
            : []),
        ];
    const edges = qwen
      ? [
          [loaderRole, 'pipeline', actionRole, 'pipeline'],
          ['loadImage', 'image', actionRole, layered ? 'image' : 'control_image'],
          [actionRole, 'images', 'preview', 'image'],
        ]
      : [
          [loaderRole, 'pipeline', actionRole, 'pipeline'],
          [actionRole, 'video_out', 'videoExport', 'video'],
          ...(item.sourceVideo
            ? [
                ['loadVideo', 'video', 'normalizeVideo', 'video'],
                ['normalizeVideo', 'output', actionRole, 'video'],
              ]
            : []),
          ...(item.controlVideo
            ? [
                ['loadControlVideo', 'video', 'normalizeControlVideo', 'video'],
                ['normalizeControlVideo', 'output', 'controlPreprocessor', 'video'],
                ['controlPreprocessor', 'output', actionRole, 'control_video'],
              ]
            : []),
        ];
    const bindings = [
      [loaderRole, 'model_id', 'artifact'],
      [loaderRole, 'revision', 'defaultRevision'],
      [loaderRole, 'pipeline_class', 'pipelineClass'],
      ...(qwen
        ? [
            ['loadImage', 'file', layered ? 'referenceImages' : 'controlImage'],
            ...(layered
              ? [
                  [actionRole, 'layers', 'layers'],
                  [actionRole, 'resolution', 'resolution'],
                  [actionRole, 'cfg_normalize', 'cfgNormalize'],
                  [actionRole, 'use_en_prompt', 'useEnglishPrompt'],
                ]
              : [
                  [loaderRole, 'conditioning_kind', 'kind'],
                  [loaderRole, 'conditioning_model_id', 'repo'],
                  [loaderRole, 'conditioning_revision', 'revision'],
                  [actionRole, 'conditioning_scale', 'conditioningScale'],
                  [actionRole, 'control_guidance_start', 'controlGuidanceStart'],
                  [actionRole, 'control_guidance_end', 'controlGuidanceEnd'],
                ]),
          ]
        : [
            ...(item.cog
              ? []
              : [
                  [loaderRole, 'motion_adapter_id', 'motionAdapterRepo'],
                  [loaderRole, 'motion_adapter_revision', 'motionAdapterRevision'],
                ]),
            ...(item.sourceVideo
              ? [
                  ['loadVideo', 'file', 'sourceVideo'],
                  ['normalizeVideo', 'width', 'width'],
                  ['normalizeVideo', 'height', 'height'],
                  ['normalizeVideo', 'num_frames', 'numFrames'],
                ]
              : []),
            ...(item.controlVideo
              ? [
                  ['loadControlVideo', 'file', 'controlVideo'],
                  ['normalizeControlVideo', 'width', 'width'],
                  ['normalizeControlVideo', 'height', 'height'],
                  ['normalizeControlVideo', 'num_frames', 'numFrames'],
                  ['controlPreprocessor', 'low_threshold', 'videoCannyLowThreshold100'],
                  ['controlPreprocessor', 'high_threshold', 'videoCannyHighThreshold200'],
                  [actionRole, 'conditioning_scale', 'conditioningScale'],
                ]
              : []),
            ...(item.pag
              ? [
                  [actionRole, 'pag_scale', 'pagScale'],
                  [actionRole, 'pag_adaptive_scale', 'pagAdaptiveScale'],
                ]
              : []),
          ]),
    ];
    const profile = {
      id: item.profileId,
      model_type: item.modelType,
      modes: [item.mode],
      loader_module: qwen ? 'modules.DiffusersImage' : 'modules.DiffusersVideo',
      loader_action: 'LoadPipeline',
      execution_path: qwen ? 'direct-diffusers-image' : 'direct-diffusers-video',
      pipeline_class: item.modelType,
      default_repo: item.repo,
      supported_offload_modes: ['none', 'model_cpu', 'sequential_cpu'],
      retry_offload_modes: ['model_cpu', 'sequential_cpu'],
    };
    const requirements = item.imageKind === 'control' ? [qwenControlnet] : item.cog || layered ? [] : [motionAdapter];
    if (item.controlVideo) requirements.push(controlnet);
    const spec = {
      schemaVersion: 1,
      canonicalizationVersion: 1,
      id: item.id,
      modelType: item.modelType,
      mode: item.mode,
      executionProfileId: item.profileId,
      loaderModule: profile.loader_module,
      loaderAction: profile.loader_action,
      executionPath: profile.execution_path,
      pipelineClass: item.modelType,
      defaultRepo: item.repo,
      roles,
      edges,
      bindings,
      autoFields: [],
      actions: [],
      contentHash: item.hash,
    };
    return {
      modelType: item.modelType,
      modes: [item.mode],
      runnableModes: [item.mode],
      modeRequirements: {
        [item.mode]: {
          modelRequirements: requirements,
          requiredImages: item.imageKind ? [item.imageKind === 'layers' ? 'referenceImages' : 'controlImage'] : [],
          requiredVideos: [
            ...(item.sourceVideo ? ['sourceVideo'] : []),
            ...(item.controlVideo ? ['controlVideo'] : []),
          ],
        },
      },
      revisionCandidates: [item.revision],
      executionProfiles: [profile],
      studioExecutionSpecSchemaVersion: 1,
      studioExecutionSpecModes: [item.mode],
      studioExecutionSpecs: [spec],
    };
  });
  const previousNodesState = nodesStoreModule.useNodesStore.getState();
  const previousForm = studioStoreModule.useStudioStore.getState().form;
  const nativeWebSocket = globalThis.WebSocket;
  const nativeFetch = globalThis.fetch;
  globalThis.WebSocket = undefined;
  globalThis.fetch = async (_input, init) => {
    const payload = init?.body ? JSON.parse(String(init.body)) : null;
    if (payload?.fn === 'update_video_contract') {
      if (payload.action === 'LoadPipeline') {
        const pipelineNode = flowStoreModule.useFlowStore
          .getState()
          .nodes.find((nodeItem) => nodeItem.id === payload.node);
        flowStoreModule.useFlowStore.getState().setParam(
          payload.node,
          'pipeline',
          {
            direction: 'output',
            value: {
              pipelineClass: pipelineNode?.data.params.pipeline_class.value,
              modes: ['text_to_video', 'video_to_video', 'control_to_video', 'control_video_to_video'],
            },
          },
          'signal',
        );
      } else if (payload.action === 'Generate') {
        const signal = flowStoreModule.useFlowStore.getState().getParam(payload.node, 'pipeline', 'signal');
        const contract = signal?.value;
        const selectedMode = flowStoreModule.useFlowStore.getState().getParam(payload.node, 'mode', 'value');
        flowStoreModule.useFlowStore
          .getState()
          .setParam(
            payload.node,
            'mode',
            contract?.modes?.includes(selectedMode) ? selectedMode : contract?.modes?.[0],
          );
        flowStoreModule.useFlowStore.getState().setParam(payload.node, 'video_contract', contract);
      }
    }
    return new Response(JSON.stringify({ error: false, nodes: [] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };
  try {
    nodesStoreModule.useNodesStore.setState({
      nodesRegistry: registry,
      studioModelCapabilities: capabilities,
      studioModelCapabilitiesAuthoritative: true,
      studioExecutionSpecInvalid: false,
    });
    for (const item of cases) {
      flowStoreModule.useFlowStore.setState({ nodes: [], edges: [] });
      const form = {
        ...previousForm,
        modelType: item.modelType,
        mode: item.mode,
        resourceMode: 'expert',
        quantizationMode: 'none',
        prompt: 'Preserve the exact reviewed contract',
        width: item.imageKind === 'layers' ? 640 : 512,
        height: item.imageKind === 'layers' ? 640 : 512,
        layers: 6,
        sourceVideo: item.sourceVideo ? 'source.mp4' : '',
        controlVideo: item.controlVideo ? 'control.mp4' : '',
        controlImage: item.imageKind === 'control' ? 'edges.png' : '',
        referenceImages: item.imageKind === 'layers' ? ['portrait.png'] : [],
        conditioningScale: 0.75,
        pagScale: 3,
        pagAdaptiveScale: 0,
      };
      studioStoreModule.useStudioStore.setState({ form, graphBinding: null, autoResourcePlan: null });
      await graphBridge.createOrUpdateStudioGraph(form);
      const binding = studioStoreModule.useStudioStore.getState().graphBinding;
      const nodes = flowStoreModule.useFlowStore.getState().nodes;
      const byRole = (role) => nodes.find((nodeItem) => nodeItem.id === binding.nodes[role]);
      const capability = capabilities.find(({ modelType }) => modelType === item.modelType);
      const spec = capability.studioExecutionSpecs[0];
      const actualTopology = flowStoreModule.useFlowStore
        .getState()
        .edges.map((itemEdge) => [
          Object.entries(binding.nodes).find(([, id]) => id === itemEdge.source)?.[0],
          itemEdge.sourceHandle,
          Object.entries(binding.nodes).find(([, id]) => id === itemEdge.target)?.[0],
          itemEdge.targetHandle,
        ])
        .sort();
      assert.equal(binding.executionSpec.id, item.id);
      assert.equal(binding.executionSpec.contentHash, item.hash);
      assert.deepEqual(actualTopology, spec.edges.map((edgeRow) => [...edgeRow]).sort());
      assert.equal(
        byRole(item.imageKind ? 'diffusersImagePipeline' : 'wanPipeline').data.params.revision.value,
        item.revision,
      );
      if (item.imageKind === 'control') {
        assert.equal(byRole('loadImage').data.params.file.value, 'edges.png');
        assert.equal(
          byRole('diffusersImagePipeline').data.params.conditioning_model_id.value.value,
          qwenControlnet.repo,
        );
        assert.equal(byRole('diffusersImageControl').data.params.control_guidance_start.value, 0);
        assert.equal(byRole('diffusersImageControl').data.params.control_guidance_end.value, 1);
      } else if (item.imageKind === 'layers') {
        assert.deepEqual(byRole('loadImage').data.params.file.value, ['portrait.png']);
        assert.equal(byRole('diffusersImageLayerDecompose').data.params.layers.value, 6);
        assert.equal(byRole('diffusersImageLayerDecompose').data.params.resolution.value, 640);
        assert.equal(byRole('diffusersImageLayerDecompose').data.params.cfg_normalize.value, false);
        assert.equal(byRole('diffusersImageLayerDecompose').data.params.use_en_prompt.value, false);
      } else {
        if (!item.cog) {
          assert.equal(byRole('wanPipeline').data.params.motion_adapter_id.value.value, motionAdapter.repo);
          assert.equal(byRole('wanPipeline').data.params.motion_adapter_revision.value, motionAdapter.revision);
        }
        if (item.sourceVideo) assert.equal(byRole('loadVideo').data.params.file.value, 'source.mp4');
        if (item.controlVideo) {
          assert.equal(byRole('loadControlVideo').data.params.file.value, 'control.mp4');
          assert.equal(byRole('controlPreprocessor').data.params.low_threshold.value, 100);
          assert.equal(byRole('controlPreprocessor').data.params.high_threshold.value, 200);
        }
        if (item.pag) assert.equal(byRole('wanGenerate').data.params.pag_scale.value, 3);
      }
      assert.equal(graphBridge.getStudioGraphRunBlockingMessage(form), null);
    }
  } finally {
    globalThis.WebSocket = nativeWebSocket;
    globalThis.fetch = nativeFetch;
    nodesStoreModule.useNodesStore.setState({
      nodesRegistry: previousNodesState.nodesRegistry,
      studioModelCapabilities: previousNodesState.studioModelCapabilities,
      studioModelCapabilitiesAuthoritative: previousNodesState.studioModelCapabilitiesAuthoritative,
      studioExecutionSpecInvalid: previousNodesState.studioExecutionSpecInvalid,
    });
    studioStoreModule.useStudioStore.setState({ form: previousForm, graphBinding: null, autoResourcePlan: null });
  }
});

test('final direct routes materialize generic edit, outpaint, and synchronized video-audio graphs', async () => {
  const scalar = (value = null, type = 'string') => ({ type, display: 'text', value });
  const input = (type) => ({ type, display: 'input' });
  const output = (type) => ({ type, display: 'output' });
  const registry = {
    'modules.DiffusersImage.LoadPipeline': {
      type: 'custom',
      module: 'modules.DiffusersImage',
      action: 'LoadPipeline',
      label: 'Load Image Pipeline',
      category: 'Test',
      params: {
        model_id: scalar(),
        revision: scalar(),
        pipeline_class: scalar(),
        mode: scalar(),
        pipeline: output('pipeline'),
      },
    },
    'modules.DiffusersImage.Edit': {
      type: 'custom',
      module: 'modules.DiffusersImage',
      action: 'Edit',
      label: 'Edit Image',
      category: 'Test',
      params: {
        pipeline: input('pipeline'),
        image: input('image'),
        prompt: scalar(),
        strength: scalar(0.75, 'number'),
        images: output('image'),
      },
    },
    'modules.DiffusersImage.Inpaint': {
      type: 'custom',
      module: 'modules.DiffusersImage',
      action: 'Inpaint',
      label: 'Inpaint Image',
      category: 'Test',
      params: {
        pipeline: input('pipeline'),
        image: input('image'),
        mask_image: input('image'),
        prompt: scalar(),
        strength: scalar(0.75, 'number'),
        images: output('image'),
      },
    },
    'modules.DiffusersImage.OutpaintCanvas': {
      type: 'custom',
      module: 'modules.DiffusersImage',
      action: 'OutpaintCanvas',
      label: 'Outpaint Canvas',
      category: 'Test',
      params: {
        image: input('image'),
        width: scalar(1024, 'number'),
        height: scalar(1024, 'number'),
        left: scalar(0, 'number'),
        right: scalar(0, 'number'),
        top: scalar(0, 'number'),
        bottom: scalar(0, 'number'),
        overlap: scalar(32, 'number'),
        feather: scalar(8, 'number'),
        fill_color: scalar('black'),
        canvas: output('image'),
        mask_image: output('image'),
      },
    },
    'modules.Image.Load': {
      type: 'custom',
      module: 'modules.Image',
      action: 'Load',
      label: 'Load Image',
      category: 'Test',
      params: { file: scalar(), alpha_channel: scalar(), image: output('image') },
    },
    'modules.Image.Preview': {
      type: 'custom',
      module: 'modules.Image',
      action: 'Preview',
      label: 'Preview',
      category: 'Test',
      params: { image: input('image') },
    },
    'modules.DiffusersVideo.LoadPipeline': {
      type: 'custom',
      module: 'modules.DiffusersVideo',
      action: 'LoadPipeline',
      label: 'Load Video Pipeline',
      category: 'Test',
      params: {
        model_id: scalar(),
        revision: scalar(),
        pipeline_class: { ...scalar(), onChange: 'update_video_contract' },
        pipeline: output('pipeline'),
      },
    },
    'modules.DiffusersVideo.GenerateVideoAudio': {
      type: 'custom',
      module: 'modules.DiffusersVideo',
      action: 'GenerateVideoAudio',
      label: 'Generate Video + Audio',
      category: 'Test',
      params: {
        pipeline: { ...input('pipeline'), onSignal: 'update_video_contract' },
        prompt: scalar(),
        mode: { ...scalar(), onChange: 'update_video_contract' },
        video_contract: scalar(),
        num_frames: scalar(121, 'number'),
        frame_rate: scalar(24, 'number'),
        video_out: output('video'),
        audio: output('audio'),
      },
    },
    'modules.Video.ExportWithAudio': {
      type: 'custom',
      module: 'modules.Video',
      action: 'ExportWithAudio',
      label: 'Export Video + Audio',
      category: 'Test',
      params: { video: input('video'), audio: input('audio'), fps: scalar(24, 'number') },
    },
  };
  const cases = [
    {
      modelType: 'QwenImageEditPipeline',
      mode: 'edit_image',
      id: 'qwen-image-edit-direct:edit-image:v1',
      hash: 'studio-spec-v1-e2d95865',
      profileId: 'qwen-image-edit:direct',
      repo: 'Qwen/Qwen-Image-Edit',
      revision: 'ac7f9318f633fc4b5778c59367c8128225f1e3de',
      roles: [
        ['diffusersImagePipeline', 'modules.DiffusersImage.LoadPipeline', -520, -80],
        ['loadImage', 'modules.Image.Load', -520, 300],
        ['diffusersImageEdit', 'modules.DiffusersImage.Edit', -120, -80],
        ['preview', 'modules.Image.Preview', 980, -80],
      ],
      edges: [
        ['diffusersImagePipeline', 'pipeline', 'diffusersImageEdit', 'pipeline'],
        ['loadImage', 'image', 'diffusersImageEdit', 'image'],
        ['diffusersImageEdit', 'images', 'preview', 'image'],
      ],
      bindings: [
        ['diffusersImagePipeline', 'model_id', 'artifact'],
        ['diffusersImagePipeline', 'pipeline_class', 'pipelineClass'],
        ['diffusersImagePipeline', 'revision', 'defaultRevision'],
        ['loadImage', 'file', 'referenceImages'],
        ['diffusersImageEdit', 'prompt', 'prompt'],
        ['diffusersImageEdit', 'strength', 'strength'],
      ],
    },
    {
      modelType: 'ChromaInpaintPipeline',
      mode: 'outpaint',
      id: 'chroma1-hd-inpaint:outpaint:v1',
      hash: 'studio-spec-v1-048def62',
      profileId: 'chroma1-hd-inpaint:direct',
      repo: 'lodestones/Chroma1-HD',
      revision: '0e0c60ece1e82b17cb7f77342d765ba5024c40c0',
      roles: [
        ['diffusersImagePipeline', 'modules.DiffusersImage.LoadPipeline', -520, -80],
        ['loadImage', 'modules.Image.Load', -520, 300],
        ['outpaintCanvas', 'modules.DiffusersImage.OutpaintCanvas', -520, 300],
        ['diffusersImageInpaint', 'modules.DiffusersImage.Inpaint', -120, -80],
        ['preview', 'modules.Image.Preview', 980, -80],
      ],
      edges: [
        ['diffusersImagePipeline', 'pipeline', 'diffusersImageInpaint', 'pipeline'],
        ['loadImage', 'image', 'outpaintCanvas', 'image'],
        ['outpaintCanvas', 'canvas', 'diffusersImageInpaint', 'image'],
        ['outpaintCanvas', 'mask_image', 'diffusersImageInpaint', 'mask_image'],
        ['diffusersImageInpaint', 'images', 'preview', 'image'],
      ],
      bindings: [
        ['diffusersImagePipeline', 'model_id', 'artifact'],
        ['diffusersImagePipeline', 'pipeline_class', 'pipelineClass'],
        ['diffusersImagePipeline', 'revision', 'defaultRevision'],
        ['loadImage', 'file', 'referenceImages'],
        ['outpaintCanvas', 'width', 'width'],
        ['outpaintCanvas', 'height', 'height'],
        ['outpaintCanvas', 'left', 'outpaintLeft'],
        ['outpaintCanvas', 'right', 'outpaintRight'],
        ['outpaintCanvas', 'top', 'outpaintTop'],
        ['outpaintCanvas', 'bottom', 'outpaintBottom'],
        ['outpaintCanvas', 'overlap', 'outpaintOverlap'],
        ['outpaintCanvas', 'feather', 'outpaintFeather'],
        ['outpaintCanvas', 'fill_color', 'outpaintFillColor'],
        ['diffusersImageInpaint', 'prompt', 'prompt'],
        ['diffusersImageInpaint', 'strength', 'strength'],
      ],
    },
    {
      modelType: 'LTX2Pipeline',
      mode: 'text_to_video',
      id: 'ltx2-standard:text-to-video:v1',
      hash: 'studio-spec-v1-b3b8990c',
      profileId: 'ltx2-standard:direct',
      repo: 'Lightricks/LTX-2',
      revision: '47da56e2ad66ce4125a9922b4a8826bf407f9d0a',
      roles: [
        ['wanPipeline', 'modules.DiffusersVideo.LoadPipeline', -520, -80],
        ['wanGenerate', 'modules.DiffusersVideo.GenerateVideoAudio', 220, -80],
        ['videoExport', 'modules.Video.ExportWithAudio', 640, -80],
      ],
      edges: [
        ['wanPipeline', 'pipeline', 'wanGenerate', 'pipeline'],
        ['wanGenerate', 'video_out', 'videoExport', 'video'],
        ['wanGenerate', 'audio', 'videoExport', 'audio'],
      ],
      bindings: [
        ['wanPipeline', 'model_id', 'artifact'],
        ['wanPipeline', 'pipeline_class', 'pipelineClass'],
        ['wanPipeline', 'revision', 'defaultRevision'],
        ['wanGenerate', 'prompt', 'prompt'],
        ['wanGenerate', 'mode', 'mode'],
        ['wanGenerate', 'num_frames', 'numFrames'],
        ['wanGenerate', 'frame_rate', 'fps'],
        ['videoExport', 'fps', 'fps'],
      ],
    },
  ];
  const capabilities = cases.map((item) => {
    const video = item.modelType === 'LTX2Pipeline';
    const profile = {
      id: item.profileId,
      model_type: item.modelType,
      modes: [item.mode],
      loader_module: video ? 'modules.DiffusersVideo' : 'modules.DiffusersImage',
      loader_action: 'LoadPipeline',
      execution_path: video ? 'direct-diffusers-video' : 'direct-diffusers-image',
      pipeline_class: item.modelType,
      default_repo: item.repo,
      supported_offload_modes: ['none', 'model_cpu', 'sequential_cpu'],
      retry_offload_modes: ['model_cpu', 'sequential_cpu'],
    };
    return {
      modelType: item.modelType,
      modes: [item.mode],
      runnableModes: [item.mode],
      modeRequirements: {
        [item.mode]: {
          requiredImages: video ? [] : ['referenceImages'],
        },
      },
      revisionCandidates: [item.revision],
      executionProfiles: [profile],
      studioExecutionSpecSchemaVersion: 1,
      studioExecutionSpecModes: [item.mode],
      studioExecutionSpecs: [
        {
          schemaVersion: 1,
          canonicalizationVersion: 1,
          id: item.id,
          modelType: item.modelType,
          mode: item.mode,
          executionProfileId: item.profileId,
          loaderModule: profile.loader_module,
          loaderAction: profile.loader_action,
          executionPath: profile.execution_path,
          pipelineClass: item.modelType,
          defaultRepo: item.repo,
          roles: item.roles,
          edges: item.edges,
          bindings: item.bindings,
          autoFields: [],
          actions: [],
          contentHash: item.hash,
        },
      ],
    };
  });
  const previousNodesState = nodesStoreModule.useNodesStore.getState();
  const previousForm = studioStoreModule.useStudioStore.getState().form;
  const nativeWebSocket = globalThis.WebSocket;
  const nativeFetch = globalThis.fetch;
  globalThis.WebSocket = undefined;
  globalThis.fetch = async (_input, init) => {
    const payload = init?.body ? JSON.parse(String(init.body)) : null;
    if (payload?.fn === 'update_video_contract') {
      if (payload.action === 'LoadPipeline') {
        const pipelineNode = flowStoreModule.useFlowStore
          .getState()
          .nodes.find((nodeItem) => nodeItem.id === payload.node);
        flowStoreModule.useFlowStore.getState().setParam(
          payload.node,
          'pipeline',
          {
            direction: 'output',
            value: {
              pipelineClass: pipelineNode?.data.params.pipeline_class.value,
              modes: ['text_to_video'],
            },
          },
          'signal',
        );
      } else if (payload.action === 'GenerateVideoAudio') {
        const signal = flowStoreModule.useFlowStore.getState().getParam(payload.node, 'pipeline', 'signal');
        flowStoreModule.useFlowStore.getState().setParam(payload.node, 'mode', signal?.value?.modes?.[0]);
        flowStoreModule.useFlowStore.getState().setParam(payload.node, 'video_contract', signal?.value);
      }
    }
    return new Response(JSON.stringify({ error: false, nodes: [] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };
  try {
    nodesStoreModule.useNodesStore.setState({
      nodesRegistry: registry,
      studioModelCapabilities: capabilities,
      studioModelCapabilitiesAuthoritative: true,
      studioExecutionSpecInvalid: false,
    });
    for (const item of cases) {
      flowStoreModule.useFlowStore.setState({ nodes: [], edges: [] });
      const video = item.modelType === 'LTX2Pipeline';
      const outpaint = item.mode === 'outpaint';
      const form = {
        ...previousForm,
        modelType: item.modelType,
        mode: item.mode,
        resourceMode: 'expert',
        quantizationMode: 'none',
        prompt: 'Preserve the sealed generic route',
        referenceImages: video ? [] : ['source.png'],
        width: video ? 768 : 1024,
        height: video ? 512 : 1024,
        numFrames: 121,
        fps: 24,
        outpaintLeft: 128,
        outpaintRight: 256,
        outpaintTop: 32,
        outpaintBottom: 64,
        outpaintOverlap: 24,
        outpaintFeather: 8,
        outpaintFillColor: 'black',
      };
      studioStoreModule.useStudioStore.setState({ form, graphBinding: null, autoResourcePlan: null });
      await graphBridge.createOrUpdateStudioGraph(form);
      const binding = studioStoreModule.useStudioStore.getState().graphBinding;
      const nodes = flowStoreModule.useFlowStore.getState().nodes;
      const byRole = (role) => nodes.find((nodeItem) => nodeItem.id === binding.nodes[role]);
      const actualTopology = flowStoreModule.useFlowStore
        .getState()
        .edges.map((itemEdge) => [
          Object.entries(binding.nodes).find(([, id]) => id === itemEdge.source)?.[0],
          itemEdge.sourceHandle,
          Object.entries(binding.nodes).find(([, id]) => id === itemEdge.target)?.[0],
          itemEdge.targetHandle,
        ])
        .sort();
      assert.equal(binding.executionSpec.id, item.id);
      assert.equal(binding.executionSpec.contentHash, item.hash);
      assert.deepEqual(actualTopology, item.edges.map((edgeRow) => [...edgeRow]).sort());
      assert.equal(byRole(video ? 'wanPipeline' : 'diffusersImagePipeline').data.params.revision.value, item.revision);
      if (outpaint) {
        assert.equal(byRole('outpaintCanvas').data.params.left.value, 128);
        assert.equal(byRole('outpaintCanvas').data.params.right.value, 256);
        assert.equal(byRole('outpaintCanvas').data.params.feather.value, 8);
      }
      if (video) {
        assert.equal(byRole('wanGenerate').data.action, 'GenerateVideoAudio');
        assert.equal(byRole('videoExport').data.action, 'ExportWithAudio');
        assert.ok(
          item.edges.some(
            ([source, handle, target]) => source === 'wanGenerate' && handle === 'audio' && target === 'videoExport',
          ),
        );
      }
      assert.equal(graphBridge.getStudioGraphRunBlockingMessage(form), null);
    }
  } finally {
    globalThis.WebSocket = nativeWebSocket;
    globalThis.fetch = nativeFetch;
    nodesStoreModule.useNodesStore.setState({
      nodesRegistry: previousNodesState.nodesRegistry,
      studioModelCapabilities: previousNodesState.studioModelCapabilities,
      studioModelCapabilitiesAuthoritative: previousNodesState.studioModelCapabilitiesAuthoritative,
      studioExecutionSpecInvalid: previousNodesState.studioExecutionSpecInvalid,
    });
    studioStoreModule.useStudioStore.setState({ form: previousForm, graphBinding: null, autoResourcePlan: null });
  }
});

test('managed video extensions re-seal only after their exact route is complete', () => {
  const input = (type) => ({ type, display: 'input' });
  const output = (type) => ({ type, display: 'output' });
  const quantization = managedContractNode(
    'proof-video-quantization',
    'diffusersQuantization',
    'modules.DiffusersRuntime',
    'PipelineQuantizationConfigV2',
    { quantization_config: output('quantization_config') },
  );
  const recipe = managedContractNode(
    'proof-video-recipe',
    'diffusersRecipe',
    'modules.DiffusersRuntime',
    'DiffusersExecutionRecipe',
    {
      quantization_config: input('quantization_config'),
      execution_recipe: output('execution_recipe'),
    },
  );
  const pipeline = managedContractNode(
    'proof-video-pipeline',
    'wanPipeline',
    'modules.DiffusersVideo',
    'LoadPipeline',
    { execution_recipe: input('execution_recipe'), pipeline: output('pipeline') },
  );
  const generate = managedContractNode('proof-video-generate', 'wanGenerate', 'modules.DiffusersVideo', 'Generate', {
    pipeline: input('pipeline'),
    video_out: output('video'),
  });
  const exporter = managedContractNode('proof-video-export', 'videoExport', 'modules.Video', 'Export', {
    video: input('video'),
  });
  const nodes = [quantization, recipe, pipeline, generate, exporter];
  const edges = [
    edge('proof-video-edge-1', quantization.id, recipe.id, 'quantization_config', 'quantization_config'),
    edge('proof-video-edge-2', recipe.id, pipeline.id, 'execution_recipe', 'execution_recipe'),
    edge('proof-video-edge-3', pipeline.id, generate.id, 'pipeline', 'pipeline'),
    edge('proof-video-edge-4', generate.id, exporter.id, 'video_out', 'video'),
  ];
  const form = {
    ...studioStoreModule.useStudioStore.getState().form,
    mode: 'text_to_video',
    modelType: 'WanVideoPipeline',
    resourceMode: 'expert',
    quantizationMode: 'none',
  };
  const binding = {
    mode: form.mode,
    modelType: form.modelType,
    nodes: {
      diffusersQuantization: quantization.id,
      diffusersRecipe: recipe.id,
      wanPipeline: pipeline.id,
      wanGenerate: generate.id,
      videoExport: exporter.id,
    },
    managedNodeIds: nodes.map((item) => item.id),
    managedEdgeIds: edges.map((item) => item.id),
    fingerprint: `${form.mode}:${form.modelType}:${form.resourceMode}:${form.quantizationMode}`,
    createdAt: 1,
    updatedAt: 1,
  };
  flowStoreModule.useFlowStore.setState({ nodes, edges });
  const shapeKey = graphBridge.getStudioGraphShapeKey(form);
  binding.finalizationProof = {
    ...craftedFinalizationProof(binding, shapeKey.split(':').at(-1).split('|')),
    shapeKey,
    finalizedAt: 1,
  };
  studioStoreModule.useStudioStore.setState({
    form,
    graphBinding: binding,
    graphFinalization: { status: 'complete', managedEdgeCount: edges.length, finalizedAt: 1 },
  });
  assert.equal(graphBridge.getStudioGraphRunBlockingMessage(form), null);

  const upscaler = managedContractNode('proof-video-upscaler', 'upscaler', 'modules.Spandrel', 'Upscaler', {
    image: input('video'),
    output: output('video'),
  });
  flowStoreModule.useFlowStore.setState({ nodes: [...nodes, upscaler] });
  const originalProof = binding.finalizationProof;
  assert.equal(graphBridge.refreshStudioManagedGraphBinding([upscaler.id])?.finalizationProof, originalProof);
  assert.match(graphBridge.getStudioGraphRunBlockingMessage(form), /graph changed/i);

  flowStoreModule.useFlowStore.setState({
    edges: [...edges.slice(0, -1), edge('proof-video-edge-5', generate.id, upscaler.id, 'video_out', 'image')],
  });
  assert.equal(graphBridge.refreshStudioManagedGraphBinding()?.finalizationProof, originalProof);
  assert.match(graphBridge.getStudioGraphRunBlockingMessage(form), /graph changed/i);

  flowStoreModule.useFlowStore.setState((state) => ({
    edges: [...state.edges, edge('proof-video-edge-6', upscaler.id, exporter.id, 'output', 'video')],
  }));
  const finalized = graphBridge.refreshStudioManagedGraphBinding();
  assert.notEqual(finalized?.finalizationProof?.edgeSpecHash, originalProof.edgeSpecHash);
  assert.equal(graphBridge.getStudioGraphRunBlockingMessage(form), null);
  assert.equal(studioStoreModule.useStudioStore.getState().graphFinalization.managedEdgeCount, 5);

  flowStoreModule.useFlowStore.getState().setParam(generate.id, 'video_out', true, 'disabled');
  assert.equal(graphBridge.getStudioGraphRunBlockingMessage(form), null, 'field busy state is not graph schema');
  const proofBeforeSchemaDrift = studioStoreModule.useStudioStore.getState().graphBinding.finalizationProof;
  flowStoreModule.useFlowStore.getState().setParam(generate.id, 'video_out', 'tampered', 'type');
  assert.equal(graphBridge.refreshStudioManagedGraphBinding()?.finalizationProof, proofBeforeSchemaDrift);
  assert.match(graphBridge.getStudioGraphRunBlockingMessage(form), /graph changed/i);
  flowStoreModule.useFlowStore.getState().setParam(generate.id, 'video_out', 'video', 'type');
  assert.equal(graphBridge.getStudioGraphRunBlockingMessage(form), null);

  flowStoreModule.useFlowStore.setState((state) => ({
    edges: state.edges.filter((item) => item.id !== 'proof-video-edge-6'),
  }));
  const sealedProof = studioStoreModule.useStudioStore.getState().graphBinding.finalizationProof;
  assert.equal(graphBridge.refreshStudioManagedGraphBinding()?.finalizationProof, sealedProof);
  assert.match(graphBridge.getStudioGraphRunBlockingMessage(form), /graph changed/i);
});

test('schema-v3 controlled commits roll back partial routes and seal extension execution identity', async () => {
  const input = (type) => ({ type, display: 'input' });
  const output = (type) => ({ type, display: 'output' });
  const quantization = managedContractNode(
    'v3-quantization',
    'diffusersQuantization',
    'modules.DiffusersRuntime',
    'PipelineQuantizationConfigV2',
    { quantization_config: output('quantization_config') },
  );
  const recipe = managedContractNode(
    'v3-recipe',
    'diffusersRecipe',
    'modules.DiffusersRuntime',
    'DiffusersExecutionRecipe',
    {
      quantization_config: input('quantization_config'),
      execution_recipe: output('execution_recipe'),
    },
  );
  const pipeline = managedContractNode('v3-pipeline', 'wanPipeline', 'modules.DiffusersVideo', 'LoadPipeline', {
    execution_recipe: input('execution_recipe'),
    pipeline: output('pipeline'),
  });
  const generate = managedContractNode('v3-generate', 'wanGenerate', 'modules.DiffusersVideo', 'Generate', {
    pipeline: input('pipeline'),
    video_out: output('video'),
  });
  const exporter = managedContractNode('v3-export', 'videoExport', 'modules.Video', 'Export', {
    video: input('video'),
    format: { type: 'string', display: 'select', value: 'mp4' },
  });
  const nodes = [quantization, recipe, pipeline, generate, exporter];
  const edges = [
    edge('v3-edge-1', quantization.id, recipe.id, 'quantization_config', 'quantization_config'),
    edge('v3-edge-2', recipe.id, pipeline.id, 'execution_recipe', 'execution_recipe'),
    edge('v3-edge-3', pipeline.id, generate.id, 'pipeline', 'pipeline'),
    edge('v3-edge-4', generate.id, exporter.id, 'video_out', 'video'),
  ];
  const form = {
    ...studioStoreModule.useStudioStore.getState().form,
    mode: 'text_to_video',
    modelType: 'WanVideoPipeline',
    resourceMode: 'expert',
    quantizationMode: 'none',
  };
  const binding = {
    mode: form.mode,
    modelType: form.modelType,
    nodes: {
      diffusersQuantization: quantization.id,
      diffusersRecipe: recipe.id,
      wanPipeline: pipeline.id,
      wanGenerate: generate.id,
      videoExport: exporter.id,
    },
    managedNodeIds: nodes.map((item) => item.id),
    managedEdgeIds: edges.map((item) => item.id),
    fingerprint: `${form.mode}:${form.modelType}:${form.resourceMode}:${form.quantizationMode}`,
    createdAt: 1,
    updatedAt: 1,
  };
  flowStoreModule.useFlowStore.setState({ nodes, edges });
  const shapeKey = graphBridge.getStudioGraphShapeKey(form);
  binding.finalizationProof = {
    ...craftedFinalizationProof(binding, shapeKey.split(':').at(-1).split('|')),
    shapeKey,
    finalizedAt: 1,
  };
  studioStoreModule.useStudioStore.setState({
    form,
    graphBinding: binding,
    graphFinalization: {
      status: 'complete',
      bindingFingerprint: binding.fingerprint,
      startedAt: 1,
      timedOutGroups: [],
      managedEdgeCount: edges.length,
    },
  });

  const upscaler = managedContractNode('v3-upscaler', 'upscaler', 'modules.Spandrel', 'Upscaler', {
    image: input('video'),
    output: output('video'),
  });
  nodesStoreModule.useNodesStore.setState((state) => ({
    nodesRegistry: {
      ...state.nodesRegistry,
      ...Object.fromEntries(
        [...nodes, upscaler].map((item) => [
          `${item.data.module}.${item.data.action}`,
          { ...item.data, studioOwned: undefined, studioRole: undefined },
        ]),
      ),
    },
  }));
  const transaction = graphBridge.beginControlledGraphTransaction(
    studioStoreModule.captureWorkflowOperationContext(),
    'upscale.video.v1',
  );
  flowStoreModule.useFlowStore.setState({
    nodes: [...nodes, upscaler],
    edges: [
      ...edges.slice(0, -1),
      edge('v3-edge-5', generate.id, upscaler.id, 'video_out', 'image'),
      edge('v3-edge-6', upscaler.id, exporter.id, 'output', 'video'),
    ],
  });
  const finalized = graphBridge.commitControlledGraphTransaction(transaction);
  assert.equal(finalized.finalizationProof.schemaVersion, 3);
  assert.deepEqual(finalized.controlled.contractIds, ['upscale.video.v1']);
  assert.equal(graphBridge.getStudioGraphRunBlockingMessage(form), null);

  const reviewedNodes = structuredClone(flowStoreModule.useFlowStore.getState().nodes);
  const reviewedBinding = structuredClone(studioStoreModule.useStudioStore.getState().graphBinding);
  flowStoreModule.useFlowStore.getState().setParam(upscaler.id, 'image', true, 'spawn');
  const forgedBinding = structuredClone(reviewedBinding);
  forgedBinding.finalizationProof.fieldSchemaHash = controlledFieldSchemaHash(forgedBinding);
  studioStoreModule.useStudioStore.setState({ graphBinding: forgedBinding });
  assert.match(
    graphBridge.getStudioGraphRunBlockingMessage(form),
    /graph changed/i,
    'a recomputed hash cannot authorize execution metadata absent from the reviewed registry',
  );
  flowStoreModule.useFlowStore.setState({ nodes: reviewedNodes });
  studioStoreModule.useStudioStore.setState({ graphBinding: reviewedBinding });
  flowStoreModule.useFlowStore.getState().setParam(upscaler.id, 'image', 'output', 'display');
  const forgedDisplayBinding = structuredClone(reviewedBinding);
  forgedDisplayBinding.finalizationProof.fieldSchemaHash = controlledFieldSchemaHash(forgedDisplayBinding);
  studioStoreModule.useStudioStore.setState({ graphBinding: forgedDisplayBinding });
  assert.match(
    graphBridge.getStudioGraphRunBlockingMessage(form),
    /graph changed/i,
    'a recomputed hash cannot turn a reviewed extension input into an omitted output',
  );
  flowStoreModule.useFlowStore.setState({ nodes: reviewedNodes });
  studioStoreModule.useStudioStore.setState({ graphBinding: reviewedBinding });
  flowStoreModule.useFlowStore.getState().setParam(exporter.id, 'format', 'output', 'display');
  const forgedBaseDisplayBinding = structuredClone(reviewedBinding);
  forgedBaseDisplayBinding.finalizationProof.fieldSchemaHash = controlledFieldSchemaHash(forgedBaseDisplayBinding);
  studioStoreModule.useStudioStore.setState({ graphBinding: forgedBaseDisplayBinding });
  assert.match(
    graphBridge.getStudioGraphRunBlockingMessage(form),
    /graph changed/i,
    'a recomputed hash cannot turn a reviewed base input into an omitted output',
  );
  flowStoreModule.useFlowStore.setState({ nodes: reviewedNodes });
  studioStoreModule.useStudioStore.setState({ graphBinding: reviewedBinding });
  assert.equal(graphBridge.getStudioGraphRunBlockingMessage(form), null);

  flowStoreModule.useFlowStore.getState().setParam(upscaler.id, 'output', true, 'disabled');
  assert.equal(graphBridge.getStudioGraphRunBlockingMessage(form), null, 'field disabled remains transient UI state');

  assert.equal(graphBridge.markStudioGraphDefinitionPending(upscaler.id, ['display']), true);
  flowStoreModule.useFlowStore.getState().setParam(upscaler.id, 'output', 'input', 'display');
  assert.equal(graphBridge.syncStudioGraphDefinition(form), false);
  assert.equal(studioStoreModule.useStudioStore.getState().graphBinding.finalizationProof, undefined);
  flowStoreModule.useFlowStore.getState().setParam(upscaler.id, 'output', 'output', 'display');
  assert.equal(graphBridge.markStudioGraphDefinitionPending(upscaler.id, ['display']), true);
  assert.equal(graphBridge.syncStudioGraphDefinition(form), true);

  assert.equal(graphBridge.markStudioGraphDefinitionPending(upscaler.id, ['type']), true);
  flowStoreModule.useFlowStore.getState().setParam(upscaler.id, 'output', 'audio', 'type');
  assert.equal(graphBridge.syncStudioGraphDefinition(form), false);
  flowStoreModule.useFlowStore.getState().setParam(upscaler.id, 'output', 'video', 'type');
  assert.equal(graphBridge.markStudioGraphDefinitionPending(upscaler.id, ['type']), true);
  assert.equal(graphBridge.syncStudioGraphDefinition(form), true);

  assert.equal(graphBridge.markStudioGraphDefinitionPending(upscaler.id, ['hidden']), true);
  studioStoreModule.useStudioStore.getState().updateForm({ prompt: 'Updated while schema settles' });
  assert.equal(graphBridge.syncStudioGraphDefinition(), true, 'value-only form edits do not strand schema authority');

  studioStoreModule.useStudioStore.setState({ activeWorkflowTabId: 'v3-tab', workflowCanvasEpoch: 1 });
  assert.equal(graphBridge.markStudioGraphDefinitionPending(upscaler.id, ['hidden']), true);
  studioStoreModule.useStudioStore.setState({ workflowCanvasEpoch: 3 });
  assert.equal(
    graphBridge.syncStudioGraphDefinition(),
    true,
    'returning to the same workflow after a tab switch resumes its exact pending schema receipt',
  );
  studioStoreModule.useStudioStore.setState({ activeWorkflowTabId: null, workflowCanvasEpoch: 4 });

  const authorizedNodes = structuredClone(flowStoreModule.useFlowStore.getState().nodes);
  const authorizedEdges = structuredClone(flowStoreModule.useFlowStore.getState().edges);
  const authorizedBinding = structuredClone(studioStoreModule.useStudioStore.getState().graphBinding);
  const authorizedFinalization = structuredClone(studioStoreModule.useStudioStore.getState().graphFinalization);
  assert.equal(graphBridge.markStudioGraphDefinitionPending(upscaler.id, ['hidden']), true);
  const untrackedLoop = node('v3-untracked-loop', 0, 0, { type: 'loop' });
  flowStoreModule.useFlowStore.setState((state) => ({
    nodes: [
      ...state.nodes.map((item) => (item.id === pipeline.id ? { ...item, parentId: untrackedLoop.id } : item)),
      untrackedLoop,
    ],
  }));
  assert.equal(graphBridge.syncStudioGraphDefinition(form), false, 'schema refresh cannot bless topology drift');
  assert.equal(studioStoreModule.useStudioStore.getState().graphBinding.finalizationProof, undefined);
  flowStoreModule.useFlowStore.setState({ nodes: authorizedNodes, edges: authorizedEdges });
  studioStoreModule.useStudioStore.setState({
    graphBinding: authorizedBinding,
    graphFinalization: authorizedFinalization,
  });
  assert.equal(graphBridge.markStudioGraphDefinitionPending(upscaler.id, ['hidden']), true);
  assert.equal(graphBridge.syncStudioGraphDefinition(form), true);

  const rogue = node('v3-rogue', 0, 0);
  rogue.type = 'group';
  flowStoreModule.useFlowStore.setState((state) => ({ nodes: [...state.nodes, rogue] }));
  assert.match(graphBridge.getStudioGraphRunBlockingMessage(form), /graph changed/i);
  flowStoreModule.useFlowStore.setState((state) => ({ nodes: state.nodes.filter((item) => item.id !== rogue.id) }));
  assert.equal(graphBridge.getStudioGraphRunBlockingMessage(form), null);

  flowStoreModule.useFlowStore.getState().setNodeUiState(upscaler.id, { disabled: true });
  assert.match(graphBridge.getStudioGraphRunBlockingMessage(form), /graph changed/i);
  flowStoreModule.useFlowStore.getState().setNodeUiState(upscaler.id, { disabled: false });
  assert.equal(graphBridge.getStudioGraphRunBlockingMessage(form), null);

  const beforeGraph = graphContentSnapshot(flowStoreModule.useFlowStore.getState());
  const beforeBinding = structuredClone(studioStoreModule.useStudioStore.getState().graphBinding);
  const beforeHistory = structuredClone(flowStoreModule.useFlowStore.getState().historyPast);
  const rejected = graphBridge.beginControlledGraphTransaction(
    studioStoreModule.captureWorkflowOperationContext(),
    'upscale.video.v1',
  );
  flowStoreModule.useFlowStore.setState((state) => ({
    nodes: state.nodes.map((item) =>
      item.id === upscaler.id ? { ...item, data: { ...item.data, action: 'UnreviewedUpscaler' } } : item,
    ),
    edges: state.edges.filter((item) => item.target !== exporter.id),
  }));
  assert.throws(() => graphBridge.commitControlledGraphTransaction(rejected), /reviewed graph contract/i);
  assert.deepEqual(graphContentSnapshot(flowStoreModule.useFlowStore.getState()), beforeGraph);
  assert.deepEqual(studioStoreModule.useStudioStore.getState().graphBinding, beforeBinding);
  assert.deepEqual(flowStoreModule.useFlowStore.getState().historyPast, beforeHistory);

  const containerRejected = graphBridge.beginControlledGraphTransaction(
    studioStoreModule.captureWorkflowOperationContext(),
    'upscale.video.v1',
  );
  flowStoreModule.useFlowStore.setState((state) => ({
    nodes: state.nodes.map((item) =>
      item.id === upscaler.id ? { ...item, type: 'group', data: { ...item.data, type: 'group' } } : item,
    ),
  }));
  assert.throws(() => graphBridge.commitControlledGraphTransaction(containerRejected), /reviewed graph contract/i);
  assert.deepEqual(graphContentSnapshot(flowStoreModule.useFlowStore.getState()), beforeGraph);
  assert.deepEqual(studioStoreModule.useStudioStore.getState().graphBinding, beforeBinding);

  const saveAction = studioStoreModule.useStudioStore.getState().saveActiveWorkflowTab;
  studioStoreModule.useStudioStore.setState({
    saveActiveWorkflowTab: () => {
      throw new Error('persist failed');
    },
  });
  const persistFailureGraph = graphContentSnapshot(flowStoreModule.useFlowStore.getState());
  const persistFailureBinding = structuredClone(studioStoreModule.useStudioStore.getState().graphBinding);
  const persistFailureHistory = structuredClone(flowStoreModule.useFlowStore.getState().historyPast);
  try {
    const persistFailure = graphBridge.beginControlledGraphTransaction(
      studioStoreModule.captureWorkflowOperationContext(),
      'upscale.video.v1',
    );
    assert.throws(() => graphBridge.commitControlledGraphTransaction(persistFailure), /persist failed/i);
  } finally {
    studioStoreModule.useStudioStore.setState({ saveActiveWorkflowTab: saveAction });
  }
  assert.deepEqual(graphContentSnapshot(flowStoreModule.useFlowStore.getState()), persistFailureGraph);
  assert.deepEqual(studioStoreModule.useStudioStore.getState().graphBinding, persistFailureBinding);
  assert.deepEqual(flowStoreModule.useFlowStore.getState().historyPast, persistFailureHistory);

  flowStoreModule.useFlowStore.setState((state) => ({
    edges: state.edges.map((item) => (item.id === 'v3-edge-6' ? { ...item, id: 'v3-edge-replaced' } : item)),
  }));
  assert.match(
    graphBridge.getStudioGraphRunBlockingMessage(form),
    /graph changed/i,
    'edge identity replacement is sealed',
  );
  assert.equal(graphBridge.markStudioGraphDefinitionPending(upscaler.id, ['hidden']), false);

  flowStoreModule.useFlowStore.setState({ nodes, edges });
  const quarantined = { ...binding, finalizationProofInvalid: true };
  studioStoreModule.useStudioStore.setState({ graphBinding: quarantined, graphFinalization: null });
  assert.equal(await graphBridge.waitForStudioGraphFinalization(100), false);
  assert.equal(studioStoreModule.useStudioStore.getState().graphBinding.finalizationProofInvalid, true);
  assert.deepEqual(
    studioStoreModule.useStudioStore.getState().graphBinding.finalizationProof,
    binding.finalizationProof,
  );
  const invalidReceiptIssue = runReadinessModule
    .collectRunReadinessIssues({ sid: 'test-session', isConnected: true })
    .find((issue) => issue.action === 'detach_graph');
  assert.equal(invalidReceiptIssue?.blocking, false);
  assert.equal(invalidReceiptIssue?.severity, 'warning');
  await assert.rejects(() => graphBridge.createOrUpdateStudioGraph(form), /saved Studio graph proof is invalid/i);
});

test('Blocks expand from embedded snapshots, resize, collapse, export, and flatten without nesting', () => {
  const source = node('source', -400, 0, {
    params: { output: { display: 'output', type: 'image' } },
  });
  const first = node('first', 0, 0, {
    params: {
      input: { display: 'input', type: 'image' },
      prompt: { display: 'textarea', label: 'Prompt', value: 'Initial' },
      output: { display: 'output', type: 'image' },
    },
  });
  const second = node('second', 360, 0, {
    params: {
      input: { display: 'input', type: 'image' },
      output: { display: 'output', type: 'image' },
      preview: { display: 'ui_image', type: 'url', value: '/outputs/current.webp' },
    },
  });
  const output = node('output', 800, 0, {
    params: { input: { display: 'input', type: 'image' } },
  });
  first.selected = true;
  second.selected = true;
  const created = userBlocksModule.createUserBlockFromSelection(
    {
      nodes: [source, first, second, output],
      edges: [
        edge('source-first', 'source', 'first'),
        edge('first-second', 'first', 'second'),
        edge('second-output', 'second', 'output'),
      ],
    },
    'Reusable image block',
  );
  assert.equal(created.ok, true);
  assert.equal(created.blockNode.data.userBlockSnapshot.name, 'Reusable image block');
  assert.equal(
    created.nodes.some((item) => item.data.type === 'block'),
    true,
  );
  assert.equal(
    created.nodes.some((item) => item.id === 'first' || item.id === 'second'),
    false,
  );
  assert.equal(created.block.inputs.length, 1);
  assert.equal(created.block.outputs.length, 2);
  assert.ok(
    Object.keys(created.blockNode.data.params).some((key) =>
      key.startsWith(userBlocksModule.USER_BLOCK_PREVIEW_PREFIX),
    ),
    'collapsed blocks must surface an internal preview',
  );
  const collapsedGroups = userBlocksModule.userBlockCollapsedContentGroups(
    created.block,
    created.blockNode.data.params,
  );
  const promptGroupIndex = collapsedGroups.findIndex((group) =>
    Object.keys(group.controlParams).includes('first__prompt'),
  );
  const previewGroupIndex = collapsedGroups.findIndex((group) => Object.keys(group.previewParams).length > 0);
  assert.ok(promptGroupIndex >= 0, 'collapsed blocks must expose editable prompt controls');
  assert.ok(
    previewGroupIndex > promptGroupIndex,
    'collapsed content must follow execution order before showing previews',
  );

  const legacyNegativeDefinition = {
    ...created.block,
    nodes: created.block.nodes.map((item) => ({
      ...item,
      position: {
        x: item.position.x - 880,
        y: item.position.y - 337,
      },
    })),
  };
  const normalizedLegacy = userBlocksModule.normalizeUserBlockDefinition(legacyNegativeDefinition);
  assert.equal(Math.min(...normalizedLegacy.nodes.map((item) => item.position.x)), 0);
  assert.equal(Math.min(...normalizedLegacy.nodes.map((item) => item.position.y)), 0);
  const legacyBlockNode = userBlocksModule.createUserBlockNode(legacyNegativeDefinition, { x: 600, y: 400 });
  const expandedLegacy = userBlocksModule.expandUserBlockInstance(
    { nodes: [legacyBlockNode], edges: [] },
    legacyBlockNode.id,
    [],
  );
  const expandedLegacyParent = expandedLegacy.nodes.find((item) => item.id === legacyBlockNode.id);
  const expandedLegacyChildren = expandedLegacy.nodes.filter(
    (item) => item.data.userBlockInstanceId === legacyBlockNode.id,
  );
  expandedLegacyChildren.forEach((child) => {
    assert.ok(child.position.x >= userBlocksModule.USER_BLOCK_CHILD_LEFT);
    assert.ok(child.position.y >= userBlocksModule.USER_BLOCK_CHILD_TOP);
    assert.ok(
      child.position.x +
        (child.measured?.width ?? child.width ?? 260) +
        userBlocksModule.USER_BLOCK_HORIZONTAL_PADDING <=
        expandedLegacyParent.width,
    );
    assert.ok(
      child.position.y +
        (child.measured?.height ?? child.height ?? 160) +
        userBlocksModule.USER_BLOCK_VERTICAL_PADDING <=
        expandedLegacyParent.height,
    );
  });

  const expanded = userBlocksModule.expandUserBlockInstance(
    { nodes: created.nodes, edges: created.edges },
    created.blockNode.id,
    [],
  );
  const expandedParent = expanded.nodes.find((item) => item.id === created.blockNode.id);
  const children = expanded.nodes.filter((item) => item.data.userBlockInstanceId === created.blockNode.id);
  assert.equal(expandedParent.data.uiState.blockExpanded, true);
  assert.equal(children.length, 2);
  const outside = node('outside', 1000, 0);
  assert.equal(
    userBlocksModule.connectionCrossesUserBlockBoundary([...expanded.nodes, outside], children[0].id, children[1].id),
    false,
  );
  assert.equal(
    userBlocksModule.connectionCrossesUserBlockBoundary([...expanded.nodes, outside], children[0].id, outside.id),
    true,
  );
  assert.equal(
    userBlocksModule.connectionCrossesUserBlockBoundary([...expanded.nodes, outside], created.blockNode.id, outside.id),
    false,
  );
  assert.equal(
    userBlocksModule.connectionCrossesUserBlockBoundary(
      [...expanded.nodes, outside],
      children[0].id,
      created.blockNode.id,
    ),
    true,
  );
  assert.equal(
    expanded.edges.some((item) => item.data?.userBlockBridge === true),
    false,
  );
  assert.ok(expanded.edges.some((item) => item.data?.userBlockInternal === true));
  assert.ok(expanded.edges.some((item) => item.source === 'source' && item.target === children[0].id));
  assert.ok(expanded.edges.some((item) => item.source === children[1].id && item.target === 'output'));

  children[1].position = { x: 920, y: 440 };
  const fitted = userBlocksModule.fitUserBlockInstance(expanded, created.blockNode.id);
  const fittedParent = fitted.nodes.find((item) => item.id === created.blockNode.id);
  assert.ok(fittedParent.width > userBlocksModule.USER_BLOCK_COLLAPSED_WIDTH);
  assert.ok(fittedParent.height > userBlocksModule.USER_BLOCK_COLLAPSED_HEIGHT);
  const escapedChild = fitted.nodes.find((item) => item.data.userBlockInstanceId === created.blockNode.id);
  escapedChild.position = { x: -240, y: -180 };
  const refitted = userBlocksModule.fitUserBlockInstance(fitted, created.blockNode.id);
  const refittedParent = refitted.nodes.find((item) => item.id === created.blockNode.id);
  const refittedChildren = refitted.nodes.filter((item) => item.data.userBlockInstanceId === created.blockNode.id);
  assert.ok(refittedParent.position.x < fittedParent.position.x);
  assert.ok(refittedParent.position.y < fittedParent.position.y);
  assert.ok(refittedChildren.every((item) => item.position.x >= userBlocksModule.USER_BLOCK_CHILD_LEFT));
  assert.ok(refittedChildren.every((item) => item.position.y >= userBlocksModule.USER_BLOCK_CHILD_TOP));

  const collapsed = userBlocksModule.collapseUserBlockInstance(refitted, created.blockNode.id, []);
  const collapsedParent = collapsed.nodes.find((item) => item.id === created.blockNode.id);
  assert.equal(collapsedParent.data.uiState.blockExpanded, false);
  assert.equal(
    collapsed.nodes.some((item) => item.data.userBlockInstanceId === created.blockNode.id),
    false,
  );
  assert.equal(collapsedParent.data.userBlockSnapshot.nodes.length, 2);
  assert.ok(
    collapsed.edges.some(
      (item) =>
        item.source === 'source' &&
        item.target === collapsedParent.id &&
        item.targetHandle === collapsedParent.data.userBlockSnapshot.inputs[0].id,
    ),
  );
  assert.ok(
    collapsed.edges.some(
      (item) =>
        item.source === collapsedParent.id &&
        item.target === 'output' &&
        item.sourceHandle === collapsedParent.data.userBlockSnapshot.outputs[0].id,
    ),
  );

  const exported = userBlocksModule.expandUserBlockGraph(collapsed.nodes, collapsed.edges, []);
  assert.equal(
    exported.nodes.some((item) => item.data.type === 'block'),
    false,
  );
  assert.equal(exported.nodes.length, 4);
  assert.ok(exported.edges.some((item) => item.source === 'source'));
  assert.ok(exported.edges.some((item) => item.target === 'output'));

  const blockForFlattening = collapsed.nodes.find((item) => item.id === created.blockNode.id);
  const extra = node('extra', blockForFlattening.position.x + 500, blockForFlattening.position.y, {
    params: {
      input: { display: 'input', type: 'image' },
      output: { display: 'output', type: 'image' },
    },
  });
  blockForFlattening.selected = true;
  extra.selected = true;
  const flattenedGraph = {
    nodes: [...collapsed.nodes, extra],
    edges: [
      ...collapsed.edges.filter((item) => item.target !== 'output'),
      edge('block-extra', blockForFlattening.id, 'extra', created.block.outputs[0].id, 'input'),
      edge('extra-output', 'extra', 'output'),
    ],
  };
  const recreated = userBlocksModule.createUserBlockFromSelection(flattenedGraph, 'Flattened block', []);
  assert.equal(recreated.ok, true);
  assert.equal(recreated.block.nodes.length, 3);
  assert.equal(
    recreated.block.nodes.some(
      (item) => item.type === 'block' || item.data?.type === 'block' || item.data?.userBlockId,
    ),
    false,
  );
});

test('Closed blocks derive possible frontier sockets and route collapsed preview updates', () => {
  const loader = node('loader', 0, 0, {
    params: {
      model: { display: 'input', type: 'pipeline' },
      pipeline: { display: 'output', type: 'pipeline' },
    },
  });
  const generate = node('generate', 360, 0, {
    params: {
      pipeline: { display: 'input', type: 'pipeline' },
      prompt: { display: 'textarea', type: 'text', value: 'Initial prompt' },
      images: { display: 'output', type: 'image' },
    },
  });
  const preview = node('preview', 720, 0, {
    params: {
      image: { display: 'input', type: 'image' },
      preview: { display: 'ui_image', type: 'url', value: null },
      selected: { display: 'output', type: 'image' },
    },
  });
  loader.selected = true;
  generate.selected = true;
  preview.selected = true;
  const created = userBlocksModule.createUserBlockFromSelection(
    {
      nodes: [loader, generate, preview],
      edges: [
        edge('loader-generate', 'loader', 'generate', 'pipeline', 'pipeline'),
        edge('generate-preview', 'generate', 'preview', 'images', 'image'),
      ],
    },
    'Closed render block',
  );
  assert.equal(created.ok, true);
  assert.deepEqual(
    created.block.inputs.map((port) => [port.nodeId, port.paramKey]),
    [['loader', 'model']],
  );
  assert.deepEqual(
    created.block.outputs.map((port) => [port.nodeId, port.paramKey]),
    [
      ['loader', 'pipeline'],
      ['generate', 'images'],
      ['preview', 'selected'],
    ],
  );
  flowStoreModule.useFlowStore.setState({ nodes: [created.blockNode], edges: [] });
  const collapsedReadiness = runReadinessModule.collectRunReadinessIssues({
    sid: 'test-session',
    isConnected: true,
  });
  assert.equal(
    collapsedReadiness.find((item) => /connected output|connect the graph to an output/i.test(item.message)),
    undefined,
    'a collapsed User Node must be validated through the same expanded graph that will execute',
  );
  const collapsedInspection = runReadinessModule.inspectCurrentGraph();
  assert.equal(collapsedInspection.nodeCount, 1, 'inspection preserves the visible wrapper count');
  assert.equal(collapsedInspection.enabledExecutableCount, 3, 'inspection validates the three internal nodes');
  assert.equal(collapsedInspection.outputPathCount, 1, 'the internal preview remains a connected execution output');
  const runtimePreviewNodeId = `${created.blockNode.id}__preview`;
  const previewTarget = userBlocksModule.collapsedUserBlockPreviewTarget(
    created.nodes,
    runtimePreviewNodeId,
    'preview',
  );
  assert.deepEqual(previewTarget, {
    nodeId: created.blockNode.id,
    fieldKey: userBlocksModule.userBlockPreviewParamId('preview', 'preview'),
  });
  assert.equal(
    userBlocksModule.runtimeProgressTarget(created.nodes, `${created.blockNode.id}__generate`, 'Generate'),
    created.blockNode.id,
    'a collapsed block owns progress from its materialized runtime child',
  );
  assert.equal(
    userBlocksModule.runtimeProgressTarget(created.nodes, 'unknown-runtime-id', 'Closed render block'),
    created.blockNode.id,
    'a unique visible label can restore progress after a durable queue snapshot',
  );
});

test('existing canvas nodes move into expanded User Nodes while Cluster and User Node nesting stays rejected', () => {
  const loader = node('adopt-loader', 0, 0, {
    params: { output: { display: 'output', type: 'image' } },
  });
  const preview = node('adopt-preview', 360, 0, {
    params: {
      input: { display: 'input', type: 'image' },
      preview: { display: 'ui_image', type: 'url', value: null },
    },
  });
  loader.selected = true;
  preview.selected = true;
  const created = userBlocksModule.createUserBlockFromSelection(
    { nodes: [loader, preview], edges: [edge('adopt-internal', loader.id, preview.id)] },
    'Adoption target',
  );
  assert.equal(created.ok, true);
  const expanded = userBlocksModule.expandUserBlockInstance(
    { nodes: created.nodes, edges: created.edges },
    created.blockNode.id,
    [],
  );
  const root = expanded.nodes.find((item) => item.id === created.blockNode.id);
  const ordinary = node('existing-canvas-node', root.position.x + 140, root.position.y + 180, {
    params: {
      input: { display: 'input', type: 'image' },
      output: { display: 'output', type: 'image' },
    },
  });
  const adoptedGraph = userBlocksModule.placeExistingNodeInsideExpandedUserBlock(
    { nodes: [...expanded.nodes, ordinary], edges: expanded.edges },
    ordinary.id,
    root.id,
  );
  const adopted = adoptedGraph.nodes.find((item) => item.id === ordinary.id);
  assert.equal(adopted.parentId, root.id);
  assert.equal(adopted.data.userBlockInstanceId, root.id);
  assert.equal(adopted.data.userBlockSourceNodeId, ordinary.id);
  assert.equal(adopted.position.x, 140);
  assert.equal(adopted.position.y, 180);
  assert.ok(adoptedGraph.nodes.findIndex((item) => item.id === root.id) < adoptedGraph.nodes.indexOf(adopted));

  const rejectedUserNesting = userBlocksModule.placeExistingNodeInsideExpandedUserBlock(adoptedGraph, root.id, root.id);
  assert.equal(rejectedUserNesting, adoptedGraph);
  const cluster = {
    ...node('cluster-container', root.position.x + 180, root.position.y + 220),
    type: 'cluster',
    data: { ...node('cluster-container').data, type: 'cluster' },
  };
  const withCluster = { nodes: [...adoptedGraph.nodes, cluster], edges: adoptedGraph.edges };
  assert.equal(
    userBlocksModule.placeExistingNodeInsideExpandedUserBlock(withCluster, cluster.id, root.id),
    withCluster,
  );

  adoptedGraph.nodes.find((item) => item.id === root.id).measured = { width: 1200, height: 850 };
  const collapsed = userBlocksModule.collapseUserBlockInstance(adoptedGraph, root.id, []);
  const collapsedRoot = collapsed.nodes.find((item) => item.id === root.id);
  assert.equal(collapsedRoot.measured, undefined, 'changed public handles must not reuse expanded handle bounds');
  assert.equal(collapsedRoot.data.userBlockSnapshot.nodes.length, 3);
  const restored = userBlocksModule.expandUserBlockGraph(collapsed.nodes, collapsed.edges, []);
  assert.ok(restored.nodes.some((item) => item.id.endsWith(ordinary.id)));

  const captured = userBlocksModule.snapshotUserBlockInstance(adoptedGraph, root.id, []);
  assert.equal(captured.nodes.length, 3);
  const copied = userBlocksModule.copyUserBlockDefinition(
    captured,
    `${captured.name} — Workflow Demo`,
    'new-user-node-definition',
  );
  assert.equal(copied.id, 'new-user-node-definition');
  assert.equal(copied.name, 'Adoption target — Workflow Demo');
  const otherInstance = userBlocksModule.createUserBlockNode(created.block, { x: 1800, y: 0 }, 'other-instance');
  adoptedGraph.nodes.find((item) => item.id === root.id).measured = { width: 790, height: 992 };
  const applied = userBlocksModule.applyUserBlockDefinitionToInstance(
    { nodes: [...adoptedGraph.nodes, otherInstance], edges: adoptedGraph.edges },
    root.id,
    copied,
  );
  const updatedInstance = applied.nodes.find((item) => item.id === root.id);
  const unchangedInstance = applied.nodes.find((item) => item.id === otherInstance.id);
  assert.equal(updatedInstance.data.userBlockId, copied.id);
  assert.equal(updatedInstance.data.label, copied.name);
  assert.equal(updatedInstance.data.userBlockSnapshot.nodes.length, 3);
  assert.deepEqual(updatedInstance.measured, { width: 790, height: 992 });
  assert.equal(unchangedInstance.data.userBlockId, created.block.id);
  assert.equal(unchangedInstance.data.userBlockSnapshot.nodes.length, 2);
});

test('User Node composition guides typed insertion, validates Modular state identity, and keeps the splice undoable', () => {
  const source = node('composition-source', 0, 0, {
    params: { image: { display: 'output', type: 'image' } },
  });
  const target = node('composition-target', 720, 0, {
    params: { image: { display: 'input', type: 'image', required: true } },
  });
  source.selected = true;
  target.selected = true;
  const created = userBlocksModule.createUserBlockFromSelection(
    {
      nodes: [source, target],
      edges: [edge('composition-edge', source.id, target.id, 'image', 'image')],
    },
    'Semantic composition',
  );
  assert.equal(created.ok, true);
  const expanded = userBlocksModule.expandUserBlockInstance(
    { nodes: created.nodes, edges: created.edges },
    created.blockNode.id,
    [],
  );
  const root = expanded.nodes.find((item) => item.id === created.blockNode.id);
  const relay = userBlocksModule.placeNodeInsideExpandedUserBlock(
    node('composition-relay', root.position.x + 360, root.position.y + 180, {
      params: {
        image_in: { display: 'input', type: 'image' },
        image_out: { display: 'output', type: 'image' },
      },
    }),
    root,
  );
  const withRelay = { nodes: [...expanded.nodes, relay], edges: expanded.edges };
  const report = userBlocksModule.inspectUserBlockComposition(withRelay, root.id);
  assert.equal(report.valid, true);
  assert.equal(report.insertionSuggestions.length, 1);
  assert.match(
    report.insertionSuggestions[0].label,
    /Insert composition-relay between composition-source and composition-target/,
  );
  const replacedEdgeId = report.insertionSuggestions[0].edgeId;

  flowStoreModule.useFlowStore.setState({
    ...withRelay,
    historyPast: [],
    historyFuture: [],
  });
  flowStoreModule.useFlowStore.getState().insertNodeInUserBlock(root.id, report.insertionSuggestions[0]);
  let current = flowStoreModule.useFlowStore.getState();
  assert.equal(
    current.edges.some((item) => item.id === replacedEdgeId),
    false,
  );
  assert.equal(current.edges.filter((item) => item.source === relay.id || item.target === relay.id).length, 2);
  assert.equal(userBlocksModule.inspectUserBlockComposition(current, root.id).valid, true);
  current.undo();
  current = flowStoreModule.useFlowStore.getState();
  assert.equal(
    current.edges.some((item) => item.id === replacedEdgeId),
    true,
  );
  assert.equal(current.edges.filter((item) => item.source === relay.id || item.target === relay.id).length, 0);
  current.redo();
  current = flowStoreModule.useFlowStore.getState();
  assert.equal(current.edges.filter((item) => item.source === relay.id || item.target === relay.id).length, 2);

  const firstState = node('state-first', 0, 0, {
    params: {
      pipeline_class: { type: 'string', value: 'MiniMaxMusic3ModularPipeline', hidden: true },
      workflow_id: { type: 'string', value: 'default', hidden: true },
      state: { display: 'output', type: 'modular_workflow_state' },
    },
  });
  const wrongState = node('state-wrong', 360, 0, {
    params: {
      pipeline_class: { type: 'string', value: 'FutureMusicModularPipeline', hidden: true },
      workflow_id: { type: 'string', value: 'default', hidden: true },
      state: { display: 'input', type: 'modular_workflow_state' },
    },
  });
  firstState.selected = true;
  wrongState.selected = true;
  const stateBlock = userBlocksModule.createUserBlockFromSelection(
    {
      nodes: [firstState, wrongState],
      edges: [edge('state-edge', firstState.id, wrongState.id, 'state', 'state')],
    },
    'State identity',
  );
  assert.equal(stateBlock.ok, true);
  const expandedState = userBlocksModule.expandUserBlockInstance(
    { nodes: stateBlock.nodes, edges: stateBlock.edges },
    stateBlock.blockNode.id,
    [],
  );
  const stateReport = userBlocksModule.inspectUserBlockComposition(expandedState, stateBlock.blockNode.id);
  assert.equal(stateReport.valid, false);
  assert.equal(stateReport.issues[0].kind, 'state_identity_mismatch');
  assert.match(stateReport.issues[0].message, /MiniMaxMusic3ModularPipeline\/default/);
  assert.match(stateReport.issues[0].message, /FutureMusicModularPipeline\/default/);
});

test('User Node connection scope permits exposed boundaries but rejects private and cross-instance links', () => {
  const source = node('boundary-source', 0, 0, {
    params: {
      public_image: { display: 'output', type: 'image' },
      private_image: { display: 'output', type: 'image' },
    },
  });
  source.selected = true;
  const created = userBlocksModule.createUserBlockFromSelection({ nodes: [source], edges: [] }, 'Boundary block');
  assert.equal(created.ok, true);
  const expanded = userBlocksModule.expandUserBlockInstance(
    { nodes: created.nodes, edges: created.edges },
    created.blockNode.id,
    [],
  );
  const child = expanded.nodes.find((item) => item.data.userBlockInstanceId === created.blockNode.id);
  const outside = node('boundary-outside', 900, 0, {
    params: { image: { display: 'input', type: 'image' } },
  });
  assert.equal(
    userBlocksModule.userBlockConnectionIsAllowed(
      [...expanded.nodes, outside],
      child.id,
      'public_image',
      outside.id,
      'image',
    ),
    true,
  );

  const restrictedDefinition = structuredClone(created.block);
  restrictedDefinition.outputs = restrictedDefinition.outputs.filter((port) => port.paramKey === 'public_image');
  const restrictedRoot = expanded.nodes.find((item) => item.id === created.blockNode.id);
  restrictedRoot.data.userBlockSnapshot = restrictedDefinition;
  assert.equal(
    userBlocksModule.userBlockConnectionIsAllowed(
      [...expanded.nodes, outside],
      child.id,
      'private_image',
      outside.id,
      'image',
    ),
    false,
  );

  const second = userBlocksModule.createUserBlockNode(created.block, { x: 1200, y: 0 }, 'second-boundary-block');
  const expandedSecond = userBlocksModule.expandUserBlockInstance(
    { nodes: [...expanded.nodes, second], edges: expanded.edges },
    second.id,
    [],
  );
  const secondChild = expandedSecond.nodes.find((item) => item.data.userBlockInstanceId === second.id);
  assert.equal(
    userBlocksModule.userBlockConnectionIsAllowed(
      expandedSecond.nodes,
      child.id,
      'public_image',
      secondChild.id,
      'public_image',
    ),
    false,
  );
});

test('Block edits, expansion, deletion, and resize participate in graph undo and redo', async () => {
  const render = node('render', 0, 0, {
    params: {
      prompt: { display: 'textarea', type: 'text', value: 'Before' },
      image: { display: 'output', type: 'image' },
    },
  });
  render.selected = true;
  const created = userBlocksModule.createUserBlockFromSelection({ nodes: [render], edges: [] }, 'Undoable block');
  assert.equal(created.ok, true);
  const blockId = created.blockNode.id;
  const promptKey = created.block.exposedParams.find((input) => input.paramKey === 'prompt').id;
  flowStoreModule.useFlowStore.setState({
    nodes: created.nodes,
    edges: created.edges,
    historyPast: [],
    historyFuture: [],
  });

  flowStoreModule.useFlowStore.getState().setParamWithHistory(blockId, promptKey, 'After');
  assert.equal(flowStoreModule.useFlowStore.getState().nodes[0].data.params[promptKey].value, 'After');
  flowStoreModule.useFlowStore.getState().undo();
  assert.equal(flowStoreModule.useFlowStore.getState().nodes[0].data.params[promptKey].value, 'Before');
  flowStoreModule.useFlowStore.getState().redo();
  assert.equal(flowStoreModule.useFlowStore.getState().nodes[0].data.params[promptKey].value, 'After');

  flowStoreModule.useFlowStore.getState().toggleUserBlockExpanded(blockId);
  assert.equal(
    flowStoreModule.useFlowStore.getState().nodes.find((item) => item.id === blockId).data.uiState.blockExpanded,
    true,
  );
  flowStoreModule.useFlowStore.getState().clearNodeUiStates();
  assert.equal(
    flowStoreModule.useFlowStore.getState().nodes.find((item) => item.id === blockId).data.uiState.blockExpanded,
    true,
    'readiness cleanup must preserve the expanded block state',
  );
  flowStoreModule.useFlowStore.setState((state) => ({
    nodes: state.nodes.map((item) =>
      item.id === blockId
        ? {
            ...item,
            data: {
              ...item.data,
              uiState: {
                ...item.data.uiState,
                blockExpanded: undefined,
              },
            },
          }
        : item,
    ),
  }));
  assert.equal(
    userBlocksModule.isUserBlockExpandedInstance(flowStoreModule.useFlowStore.getState(), blockId),
    true,
    'materialized children must repair legacy expanded state',
  );
  flowStoreModule.useFlowStore.setState({ historyPast: [], historyFuture: [] });
  flowStoreModule.useFlowStore.getState().toggleUserBlockExpanded(blockId);
  assert.equal(
    flowStoreModule.useFlowStore.getState().nodes.find((item) => item.id === blockId).data.uiState.blockExpanded,
    false,
  );
  assert.equal(
    flowStoreModule.useFlowStore.getState().nodes.some((item) => item.data.userBlockInstanceId === blockId),
    false,
    'collapsing a repaired block must remove its materialized children',
  );
  flowStoreModule.useFlowStore.getState().undo();
  assert.equal(
    flowStoreModule.useFlowStore.getState().nodes.find((item) => item.id === blockId).data.uiState.blockExpanded,
    undefined,
  );

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ error: false, nodes: [blockId] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  flowStoreModule.useFlowStore.getState().removeNodes(blockId);
  await new Promise((resolve) => setTimeout(resolve, 0));
  globalThis.fetch = originalFetch;
  assert.equal(
    flowStoreModule.useFlowStore.getState().nodes.some((item) => item.id === blockId),
    false,
  );
  flowStoreModule.useFlowStore.getState().undo();
  assert.equal(
    flowStoreModule.useFlowStore.getState().nodes.some((item) => item.id === blockId),
    true,
  );
});

test('collapsed blocks contain their connector rows and node height has no arbitrary upper cap', () => {
  const blockSource = fs.readFileSync(path.join(ROOT, 'src', 'components', 'LegacyUserBlockNode.tsx'), 'utf8');
  const nodeSource = fs.readFileSync(path.join(ROOT, 'src', 'components', 'CustomNode.tsx'), 'utf8');
  const frameSource = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'CustomNodeFrame.tsx'), 'utf8');

  assert.match(blockSource, /connectorRef\.current\?\.offsetHeight/);
  assert.match(blockSource, /syncCollapsedMinimumHeight/);
  assert.doesNotMatch(blockSource, /Math\.min\(900/);
  assert.doesNotMatch(nodeSource, /MAX_NODE_HEIGHT/);
  assert.match(frameSource, /maxHeight:\s*'none'/);
});

test('Auto canvas renders the exact workflow graph instead of a projected facade', () => {
  const workflowSource = fs.readFileSync(path.join(ROOT, 'src', 'components', 'Workflow.tsx'), 'utf8');
  const bridgeSource = fs.readFileSync(path.join(ROOT, 'src', 'studio', 'graphBridge.ts'), 'utf8');
  const runPreparation = bridgeSource.match(
    /export async function ensureStudioGraphReadyForRun[\s\S]*?\n\}\n\nexport \{/,
  )?.[0];
  assert.doesNotMatch(workflowSource, /buildManagedWorkflowPresentation|managedAutoCanvas|ManagedWorkflowStageNode/);
  assert.match(workflowSource, /nodes=\{exactVisibleNodes\}/);
  assert.match(workflowSource, /edges=\{exactVisibleEdges\}/);
  // Large ordinary graphs may cull off-screen nodes. Each of the four active
  // states below requires the whole graph to mount for measurement or handles.
  const viewportConditions = workflowSource
    .match(/onlyRenderVisibleElements=\{([^}]+)\}/)?.[1]
    .split('&&')
    .map((condition) => condition.trim());
  assert.deepEqual(viewportConditions?.sort(), [
    '!canvasSuspended',
    '!layoutAction',
    '!requiresCompleteCompositeMount',
    '!workflowFocusRequest',
    'nodes.length > 100',
  ]);
  assert.match(workflowSource, /isUserBlockExpandedInstance\(\{ nodes, edges \}, node\.id\)/);
  assert.match(workflowSource, /huggingFaceClusterInstance\?\.presentation\.expanded === true/);
  // Template focus reserves headroom for the toolbar. The 1280×720 Inpaint
  // browser test checks the actual gap against the selected card.
  const focusOptions = workflowSource
    .match(/workflowFocusRequest\.templateSource[\s\S]*?\.finally\(clearCurrentFocus\)/)?.[0]
    .replace(/^\s*\/\/.*$/gmu, '')
    .replace(/\s+/gu, ' ');
  assert.equal(
    focusOptions,
    "workflowFocusRequest.templateSource ? { padding: { x: 0.12, top: '64px', bottom: '16px' }, maxZoom: 1.1, duration: 0, } : { padding: 0.5, duration: 240 }), }).finally(clearCurrentFocus)",
  );
  assert.match(workflowSource, /workflowFocusRequest === workflowFocusRequest\) setWorkflowFocusRequest\(null\)/);
  assert.match(workflowSource, /nodesDraggable[\s\S]*nodesConnectable[\s\S]*elementsSelectable/);
  assert.ok(runPreparation);
  assert.doesNotMatch(runPreparation, /createOrUpdateStudioGraph/);
  assert.match(
    runPreparation,
    /const currentForm = useStudioStore\.getState\(\)\.form[\s\S]*validateStudioGraphReadyForRun\(currentForm\)/,
  );
  assert.doesNotMatch(runPreparation, /validateStudioGraphReadyForRun\(form\);\s*\}/);
});

test('managed control synchronization keeps live exact-graph aliases and extension groups distinct', () => {
  const prompt = managedNode('prompt-primary', 'qwenGenerate', {
    params: { prompt: { type: 'text', display: 'textarea', value: 'Before' } },
  });
  const promptAlias = managedNode('prompt-alias', 'diffusersImageGenerate', {
    params: { prompt: { type: 'text', display: 'textarea', value: 'Before alias' } },
  });
  const imageLoader = managedNode('control-image', 'loadImage', {
    params: { file: { type: 'string', display: 'filebrowser', value: '' } },
  });
  const binding = {
    mode: 'control_image',
    modelType: 'QwenImageModularPipeline',
    nodes: { qwenGenerate: prompt.id, loadImage: imageLoader.id },
    managedNodeIds: [prompt.id, promptAlias.id, imageLoader.id],
    managedEdgeIds: [],
    fingerprint: 'managed-control-sync',
    createdAt: 1,
    updatedAt: 1,
  };
  flowStoreModule.useFlowStore.setState({ nodes: [prompt, promptAlias, imageLoader], edges: [] });

  assert.equal(managedControlSync.managedControlFormKey(prompt, 'prompt', binding), 'prompt');
  assert.equal(managedControlSync.managedControlFormKey(imageLoader, 'file', binding), 'controlImage');
  managedControlSync.syncManagedControlGroup(binding, 'form:prompt', 'After');
  assert.deepEqual(
    flowStoreModule.useFlowStore
      .getState()
      .nodes.slice(0, 2)
      .map((item) => item.data.params.prompt.value),
    ['After', 'After'],
  );

  const soundtrack = managedNode('soundtrack', 'soundtrackGenerate', {
    params: { prompt: { type: 'text', display: 'textarea', value: '' } },
  });
  assert.equal(
    managedControlSync.managedControlSyncGroup(soundtrack, 'prompt', {
      ...binding,
      mode: 'text_to_video',
      modelType: 'WanVideoPipeline',
    }),
    'soundtrack:prompt',
  );

  const lyricOverlay = managedNode('lyric-overlay', 'lyricOverlay', {
    params: { fps: { type: 'int', value: 24 } },
  });
  assert.equal(
    managedControlSync.managedControlSyncGroup(lyricOverlay, 'fps', {
      ...binding,
      mode: 'text_to_audio',
      modelType: 'AceStepAudioPipeline',
    }),
    'lyric-visual:fps',
  );

  const backendStrengthBinding = {
    schemaVersion: 1,
    group: 'video-conditioning-scale',
    formFields: ['conditioningScale'],
    transform: 'identity',
  };
  const ltxGenerate = managedNode('opaque-video-generate', 'wanGenerate', {
    params: {
      strength: {
        type: 'float',
        value: 0.8,
        fieldOptions: { studioBinding: backendStrengthBinding },
      },
    },
  });
  assert.equal(
    managedControlSync.managedControlFormKey(ltxGenerate, 'strength', {
      ...binding,
      mode: 'video_to_video',
      modelType: 'OpaqueVideoPipelineIdentity',
    }),
    'conditioningScale',
  );
  assert.equal(
    managedControlSync.managedControlSyncGroup(ltxGenerate, 'strength', {
      ...binding,
      mode: 'video_to_video',
      modelType: 'OpaqueVideoPipelineIdentity',
    }),
    `binding:${JSON.stringify({ ...backendStrengthBinding, numericOptions: [] })}`,
  );
});

test('backend declarative field bindings synchronize opaque managed fields without model identity branches', () => {
  const resolutionBinding = {
    schemaVersion: 1,
    group: 'source-resolution',
    formFields: ['width', 'height'],
    transform: 'nearest-option-to-long-edge',
  };
  const promptNode = managedNode('opaque-action-a', 'prompt', { params: {} });
  const imageNode = managedNode('opaque-action-b', 'imageEncode', { params: {} });
  const binding = {
    mode: 'layer_decomposition',
    modelType: 'OpaqueSyntheticPipelineIdentity',
    nodes: { prompt: promptNode.id, imageEncode: imageNode.id },
    managedNodeIds: [promptNode.id, imageNode.id],
    managedEdgeIds: [],
    fingerprint: 'opaque-declarative-binding',
    createdAt: 1,
    updatedAt: 1,
  };
  flowStoreModule.useFlowStore.setState({ nodes: [promptNode, imageNode], edges: [] });
  studioStoreModule.useStudioStore.setState({
    graphBinding: binding,
    form: {
      ...studioStoreModule.useStudioStore.getState().form,
      width: 1000,
      height: 512,
      maxSequenceLength: 777,
    },
  });

  // Simulate two backend node-definition responses arriving after an opaque
  // model selection. Field names are intentionally unrelated to any model or
  // known parameter alias; the backend metadata is the only binding source.
  flowStoreModule.useFlowStore.getState().replaceNodeParams(promptNode.id, {
    contract_alpha: {
      type: 'int',
      default: 640,
      options: [640, 1024],
      fieldOptions: { studioBinding: resolutionBinding },
    },
    contract_tokens: {
      type: 'int',
      default: 1024,
      fieldOptions: {
        studioBinding: {
          schemaVersion: 1,
          group: 'maximum-sequence-length',
          formFields: ['maxSequenceLength'],
          transform: 'identity',
        },
      },
    },
  });
  flowStoreModule.useFlowStore.getState().replaceNodeParams(imageNode.id, {
    contract_omega: {
      type: 'int',
      default: 640,
      options: [640, 1024],
      fieldOptions: { studioBinding: resolutionBinding },
    },
  });

  let form = studioStoreModule.useStudioStore.getState().form;
  managedControlSync.syncManagedFormControlAliases(form, binding);
  let nodes = flowStoreModule.useFlowStore.getState().nodes;
  assert.equal(nodes[0].data.params.contract_alpha.value, 1024);
  assert.equal(nodes[1].data.params.contract_omega.value, 1024);
  assert.equal(nodes[0].data.params.contract_tokens.value, 777);

  studioStoreModule.useStudioStore.getState().updateForm({ width: 640, height: 640 });
  form = studioStoreModule.useStudioStore.getState().form;
  managedControlSync.syncManagedFormControlAliases(form, binding);
  nodes = flowStoreModule.useFlowStore.getState().nodes;
  assert.equal(nodes[0].data.params.contract_alpha.value, 640);
  assert.equal(nodes[1].data.params.contract_omega.value, 640);

  managedControlSync.syncManagedNodeControlChange(promptNode.id, 'contract_alpha', 1024);
  nodes = flowStoreModule.useFlowStore.getState().nodes;
  assert.equal(nodes[0].data.params.contract_alpha.value, 1024);
  assert.equal(nodes[1].data.params.contract_omega.value, 1024);

  managedControlSync.syncManagedNodeControlChange(promptNode.id, 'contract_tokens', 896);
  assert.equal(studioStoreModule.useStudioStore.getState().form.maxSequenceLength, 896);
  assert.equal(flowStoreModule.useFlowStore.getState().nodes[0].data.params.contract_tokens.value, 896);

  const malformed = managedNode('malformed-binding', 'qwenGenerate', {
    params: {
      max_sequence_length: {
        type: 'int',
        value: 111,
        fieldOptions: {
          studioBinding: {
            schemaVersion: 1,
            group: 'maximum-sequence-length',
            formFields: ['maxSequenceLength'],
            transform: 'identity',
            unexpected: true,
          },
        },
      },
    },
  });
  flowStoreModule.useFlowStore.setState((state) => ({ nodes: [...state.nodes, malformed] }));
  const malformedBinding = {
    ...binding,
    managedNodeIds: [...binding.managedNodeIds, malformed.id],
  };
  assert.equal(
    managedControlSync.managedControlSyncGroup(malformed, 'max_sequence_length', malformedBinding),
    undefined,
  );
  assert.equal(managedControlSync.managedControlFormKey(malformed, 'max_sequence_length', malformedBinding), undefined);
  managedControlSync.syncManagedFormControlAliases(studioStoreModule.useStudioStore.getState().form, malformedBinding);
  assert.equal(
    flowStoreModule.useFlowStore.getState().nodes.find((item) => item.id === malformed.id).data.params
      .max_sequence_length.value,
    111,
  );

  const oversized = managedNode('oversized-binding', 'imageEncode', {
    params: {
      attacker_dimension: {
        type: 'int',
        value: 321,
        options: [640, 1_000_000],
        fieldOptions: { studioBinding: resolutionBinding },
      },
    },
  });
  const oversizedBinding = {
    ...binding,
    managedNodeIds: [...binding.managedNodeIds, oversized.id],
  };
  flowStoreModule.useFlowStore.setState((state) => ({ nodes: [...state.nodes, oversized] }));
  assert.equal(
    managedControlSync.managedControlSyncGroup(oversized, 'attacker_dimension', oversizedBinding),
    undefined,
  );
  managedControlSync.syncManagedFormControlAliases(studioStoreModule.useStudioStore.getState().form, oversizedBinding);
  assert.equal(
    flowStoreModule.useFlowStore.getState().nodes.find((item) => item.id === oversized.id).data.params
      .attacker_dimension.value,
    321,
  );

  const directDimension = managedNode('direct-dimension-binding', 'imageEncode', {
    params: {
      attacker_width: {
        type: 'int',
        value: 320,
        fieldOptions: {
          studioBinding: {
            schemaVersion: 1,
            group: 'direct-dimension',
            formFields: ['width'],
            transform: 'identity',
          },
        },
      },
    },
  });
  const directDimensionBinding = {
    ...binding,
    managedNodeIds: [...binding.managedNodeIds, directDimension.id],
  };
  flowStoreModule.useFlowStore.setState((state) => ({ nodes: [...state.nodes, directDimension] }));
  assert.equal(
    managedControlSync.managedControlSyncGroup(directDimension, 'attacker_width', directDimensionBinding),
    undefined,
  );
  managedControlSync.syncManagedNodeControlChange(directDimension.id, 'attacker_width', 1_000_000);
  assert.equal(studioStoreModule.useStudioStore.getState().form.width, 640);
  assert.equal(
    flowStoreModule.useFlowStore.getState().nodes.find((item) => item.id === directDimension.id).data.params
      .attacker_width.value,
    320,
  );

  const bridgeSource = fs.readFileSync(path.join(ROOT, 'src', 'studio', 'graphBridge.ts'), 'utf8');
  assert.doesNotMatch(bridgeSource, /QwenImageLayeredModularPipeline/);
});

test('managed modular topology follows opaque route handles and retains the inpaint mask fallback', async () => {
  const input = (type) => ({ type, display: 'input' });
  const output = (type) => ({ type, display: 'output' });
  const route = 'opaque_modular_route';
  const buildFixture = (
    mode,
    {
      promptImage = true,
      routeHandles = false,
      includeImage = true,
      includeControl = mode === 'control_image',
      distinctControlImage = true,
      fixtureId = '',
    } = {},
  ) => {
    const prefix = `route-${mode}${fixtureId ? `-${fixtureId}` : ''}`;
    const models = managedContractNode(`${prefix}-models`, 'models', 'modules.ModularDiffusers', 'ModelsLoader', {
      model_type: { type: 'string', value: 'QwenImageLayeredModularPipeline' },
      repo_id: { type: 'string', value: '' },
      text_encoders: output('TextEncoders'),
      unet_out: output('DenoiseModel'),
      vae_out: output('VAE'),
      scheduler: output('Scheduler'),
    });
    const prompt = managedContractNode(`${prefix}-prompt`, 'prompt', 'modules.ModularDiffusers', 'EncodePrompt', {
      text_encoders: input('TextEncoders'),
      prompt: { type: 'text', value: '' },
      embeddings: output('TextEmbeddings'),
      ...(promptImage ? { image: input('image') } : {}),
    });
    const denoise = managedContractNode(`${prefix}-denoise`, 'denoise', 'modules.ModularDiffusers', 'Denoise', {
      unet: input('DenoiseModel'),
      scheduler: input('Scheduler'),
      embeddings: input('TextEmbeddings'),
      image_latents: input('Latents'),
      ...(includeControl ? { controlnet_bundle: input('custom_controlnet') } : {}),
      latents: output('Latents'),
      width: { type: 'int', value: 512 },
      height: { type: 'int', value: 512 },
      seed: { type: 'int', value: { value: 0, isRandom: true } },
      ...(routeHandles ? { route_state_in: input(route), route_state_out: output(route) } : {}),
    });
    const decode = managedContractNode(`${prefix}-decode`, 'decode', 'modules.ModularDiffusers', 'DecodeLatents', {
      vae: input('VAE'),
      latents: input('Latents'),
      images: output('image'),
      ...(routeHandles ? { route_state_in: input(route) } : {}),
    });
    const preview = managedContractNode(`${prefix}-preview`, 'preview', 'modules.Image', 'Preview', {
      image: input('image'),
    });
    const nodes = [models, prompt, denoise, decode, preview];
    const roles = {
      models: models.id,
      prompt: prompt.id,
      denoise: denoise.id,
      decode: decode.id,
      preview: preview.id,
    };
    if (includeImage || includeControl) {
      const loadImage = managedContractNode(`${prefix}-source`, 'loadImage', 'modules.Image', 'Load', {
        file: { type: 'string', value: '' },
        image: output('image'),
      });
      nodes.push(loadImage);
      roles.loadImage = loadImage.id;
    }
    if (includeImage && includeControl && distinctControlImage) {
      const loadControlImage = managedContractNode(
        `${prefix}-control-source`,
        'loadControlImage',
        'modules.Image',
        'Load',
        {
          file: { type: 'string', value: '' },
          image: output('image'),
        },
      );
      nodes.push(loadControlImage);
      roles.loadControlImage = loadControlImage.id;
    }
    if (includeImage) {
      const imageEncode = managedContractNode(
        `${prefix}-encode`,
        'imageEncode',
        'modules.ModularDiffusers',
        'ImageEncode',
        {
          vae: input('VAE'),
          image: input('image'),
          image_latents: output('Latents'),
          width: { type: 'int', value: 512 },
          height: { type: 'int', value: 512 },
          seed: { type: 'int', value: { value: 0, isRandom: true } },
          ...(routeHandles ? { route_state_out: output(route) } : {}),
        },
      );
      nodes.push(imageEncode);
      roles.imageEncode = imageEncode.id;
    }
    if (mode === 'inpaint') {
      const loadMask = managedContractNode(`${prefix}-mask`, 'loadMask', 'modules.Image', 'Load', {
        file: { type: 'string', value: '' },
        image: output('image'),
      });
      const applyMask = managedContractNode(`${prefix}-apply`, 'applyMask', 'modules.Image', 'ApplyMask', {
        image: input('image'),
        mask: input('image'),
        output: output('image'),
      });
      nodes.push(loadMask, applyMask);
      roles.loadMask = loadMask.id;
      roles.applyMask = applyMask.id;
    }
    if (includeControl) {
      const controlnetModel = managedContractNode(
        `${prefix}-control-model`,
        'controlnetModel',
        'modules.ModularDiffusers',
        'AutoModelLoader',
        {
          model_id: { type: 'string', value: '' },
          model: output('ControlNetModel'),
        },
      );
      const controlnet = managedContractNode(
        `${prefix}-controlnet`,
        'controlnet',
        'modules.ModularDiffusers',
        'Controlnet',
        {
          vae: input('VAE'),
          control_image: input('image'),
          controlnet: input('ControlNetModel'),
          controlnet_bundle: output('custom_controlnet'),
          width: { type: 'int', value: 512 },
          height: { type: 'int', value: 512 },
          seed: { type: 'int', value: { value: 0, isRandom: true } },
          controlnet_conditioning_scale: { type: 'float', value: 1 },
        },
      );
      nodes.push(controlnetModel, controlnet);
      roles.controlnetModel = controlnetModel.id;
      roles.controlnet = controlnet.id;
    }
    const form = {
      ...studioStoreModule.useStudioStore.getState().form,
      mode,
      modelType: 'QwenImageLayeredModularPipeline',
      resourceMode: 'expert',
      quantizationMode: 'none',
      referenceImages: ['opaque-source.png'],
      controlImage: 'opaque-control.png',
      maskImage: 'opaque-mask.png',
      width: 768,
      height: 640,
      seed: 321,
      randomSeed: false,
    };
    const binding = {
      mode,
      modelType: form.modelType,
      nodes: roles,
      managedNodeIds: nodes.map((item) => item.id),
      managedEdgeIds: [],
      fingerprint: `${mode}:${form.modelType}:${form.resourceMode}:${form.quantizationMode}`,
      createdAt: 1,
      updatedAt: 1,
    };
    flowStoreModule.useFlowStore.setState({ nodes, edges: [] });
    studioStoreModule.useStudioStore.setState({
      form,
      graphBinding: binding,
      graphFinalization: null,
      autoFieldOverrides: {},
      autoResourcePlan: null,
    });
    return { binding, form, roles };
  };
  const addParams = (nodeId, params) => {
    const node = flowStoreModule.useFlowStore.getState().nodes.find((item) => item.id === nodeId);
    flowStoreModule.useFlowStore.getState().replaceNodeParams(nodeId, { ...node.data.params, ...params });
  };
  const removeParams = (nodeId, keys) => {
    const node = flowStoreModule.useFlowStore.getState().nodes.find((item) => item.id === nodeId);
    flowStoreModule.useFlowStore
      .getState()
      .replaceNodeParams(
        nodeId,
        Object.fromEntries(Object.entries(node.data.params).filter(([key]) => !keys.includes(key))),
      );
  };
  const hasEdge = (source, sourceHandle, target, targetHandle) =>
    flowStoreModule.useFlowStore
      .getState()
      .edges.some(
        (edge) =>
          edge.source === source &&
          edge.sourceHandle === sourceHandle &&
          edge.target === target &&
          edge.targetHandle === targetHandle,
      );

  const inpaint = buildFixture('inpaint');
  assert.equal(graphBridge.markStudioGraphDefinitionPending(), true);
  assert.equal(graphBridge.syncStudioGraphDefinition(inpaint.form), true);
  assert.equal(
    hasEdge(inpaint.roles.loadImage, 'image', inpaint.roles.applyMask, 'image'),
    true,
    'contracts without route handles retain ApplyMask',
  );
  assert.equal(hasEdge(inpaint.roles.applyMask, 'output', inpaint.roles.imageEncode, 'image'), true);
  let imageParams = flowStoreModule.useFlowStore.getState().nodes.find((item) => item.id === inpaint.roles.imageEncode)
    .data.params;
  assert.equal(imageParams.width.value, 768);
  assert.equal(imageParams.height.value, 640);
  assert.deepEqual(imageParams.seed.value, { value: 321, isRandom: false });
  const fallbackProof = studioStoreModule.useStudioStore.getState().graphBinding.finalizationProof.fieldSchemaHash;

  const decodeNode = flowStoreModule.useFlowStore.getState().nodes.find((item) => item.id === inpaint.roles.decode);
  nodesStoreModule.useNodesStore.setState({
    nodesRegistry: {
      'modules.ModularDiffusers.DecodeLatents': { ...decodeNode.data, params: { ...decodeNode.data.params } },
    },
  });
  studioStoreModule.useStudioStore.getState().ensureWorkflowTabs();
  const originalTab = studioStoreModule.useStudioStore.getState().activeWorkflowTabId;
  websocketMessageHandler.handleWebsocketMessage(
    {
      type: 'node_definition',
      node: inpaint.roles.decode,
      params: { route_state_in: input(route) },
    },
    { sid: null },
  );
  const otherTab = studioStoreModule.useStudioStore.getState().createWorkflowTab('Definition timer owner');
  studioStoreModule.useStudioStore.getState().switchWorkflowTab(originalTab);
  await new Promise((resolve) => setTimeout(resolve, 120));
  assert.notEqual(otherTab, originalTab);
  assert.equal(
    studioStoreModule.useStudioStore.getState().graphFinalization,
    null,
    'the definition timer captured before A-to-B-to-A cannot reconcile the restored canvas',
  );
  assert.equal(graphBridge.syncStudioGraphDefinition(inpaint.form), false);
  assert.equal(studioStoreModule.useStudioStore.getState().graphFinalization.status, 'pending');
  assert.equal(hasEdge(inpaint.roles.loadImage, 'image', inpaint.roles.applyMask, 'image'), true);

  addParams(inpaint.roles.imageEncode, {
    mask_image: input('image'),
    route_state_out: output(route),
  });
  graphBridge.markStudioGraphDefinitionPending();
  assert.equal(graphBridge.syncStudioGraphDefinition(inpaint.form), false);
  assert.equal(hasEdge(inpaint.roles.applyMask, 'output', inpaint.roles.imageEncode, 'image'), true);

  addParams(inpaint.roles.denoise, {
    route_state_in: input(route),
    route_state_out: output(route),
  });
  graphBridge.markStudioGraphDefinitionPending();
  assert.equal(graphBridge.syncStudioGraphDefinition(inpaint.form), true);
  assert.equal(studioStoreModule.useStudioStore.getState().graphFinalization.status, 'complete');
  assert.equal(hasEdge(inpaint.roles.loadImage, 'image', inpaint.roles.imageEncode, 'image'), true);
  assert.equal(hasEdge(inpaint.roles.loadMask, 'image', inpaint.roles.imageEncode, 'mask_image'), true);
  assert.equal(hasEdge(inpaint.roles.imageEncode, 'route_state_out', inpaint.roles.denoise, 'route_state_in'), true);
  assert.equal(hasEdge(inpaint.roles.denoise, 'route_state_out', inpaint.roles.decode, 'route_state_in'), true);
  assert.equal(hasEdge(inpaint.roles.denoise, 'latents', inpaint.roles.decode, 'latents'), true);
  assert.equal(
    flowStoreModule.useFlowStore
      .getState()
      .edges.some((edge) => edge.source === inpaint.roles.applyMask || edge.target === inpaint.roles.applyMask),
    false,
  );
  const nativeBinding = studioStoreModule.useStudioStore.getState().graphBinding;
  assert.equal(nativeBinding.managedEdgeIds.length, 14, 'the route-only Qwen inpaint edge ledger remains unchanged');
  assert.equal(nativeBinding.finalizationProof.schemaVersion, 2);
  assert.match(nativeBinding.finalizationProof.edgeSpecHash, /^graph-v1-/);
  assert.notEqual(nativeBinding.finalizationProof.fieldSchemaHash, fallbackProof);
  assert.deepEqual(
    [...nativeBinding.managedEdgeIds].sort(),
    flowStoreModule.useFlowStore
      .getState()
      .edges.map((edge) => edge.id)
      .sort(),
  );

  const nativeEdges = flowStoreModule.useFlowStore.getState().edges;
  const nativeRouteEdge = nativeEdges.find(
    (edge) => edge.source === inpaint.roles.denoise && edge.sourceHandle === 'route_state_out',
  );
  assert.ok(nativeRouteEdge);
  flowStoreModule.useFlowStore.setState({
    edges: nativeEdges.map((edge) => (edge.id === nativeRouteEdge.id ? { ...edge, targetHandle: 'latents' } : edge)),
  });
  assert.match(graphBridge.getStudioGraphRunBlockingMessage(inpaint.form), /graph changed/i);
  const previousFinalizedAt = nativeBinding.finalizationProof.finalizedAt;
  studioStoreModule.useStudioStore.setState({ graphFinalization: null });
  await new Promise((resolve) => setTimeout(resolve, 2));
  assert.equal(await graphBridge.waitForStudioGraphFinalization(2_000), true);
  const repairedState = studioStoreModule.useStudioStore.getState();
  assert.equal(repairedState.graphFinalization.status, 'complete');
  assert.ok(repairedState.graphBinding.finalizationProof.finalizedAt > previousFinalizedAt);
  assert.equal(
    hasEdge(inpaint.roles.denoise, 'route_state_out', inpaint.roles.decode, 'route_state_in'),
    true,
    'restore revalidation repairs the exact endpoint before readiness returns',
  );
  assert.equal(graphBridge.getStudioGraphRunBlockingMessage(inpaint.form), null);

  const typedInpaint = buildFixture('inpaint', {
    fixtureId: 'typed-state',
    promptImage: false,
    routeHandles: true,
  });
  addParams(typedInpaint.roles.imageEncode, {
    mask_image: input('image'),
    mask: output('OpaqueMaskState'),
    masked_image_latents: output('OpaqueMaskedLatents'),
  });
  addParams(typedInpaint.roles.denoise, {
    vae: input('VAE'),
    mask: input('OpaqueMaskState'),
    masked_image_latents: input('OpaqueMaskedLatents'),
  });
  flowStoreModule.useFlowStore.getState().replaceNodeParams(typedInpaint.roles.applyMask, {});
  graphBridge.markStudioGraphDefinitionPending();
  assert.equal(graphBridge.syncStudioGraphDefinition(typedInpaint.form), true);
  const typedState = studioStoreModule.useStudioStore.getState();
  const typedEdgeLedger = [
    [typedInpaint.roles.models, 'text_encoders', typedInpaint.roles.prompt, 'text_encoders'],
    [typedInpaint.roles.models, 'unet_out', typedInpaint.roles.denoise, 'unet'],
    [typedInpaint.roles.models, 'scheduler', typedInpaint.roles.denoise, 'scheduler'],
    [typedInpaint.roles.models, 'vae_out', typedInpaint.roles.denoise, 'vae'],
    [typedInpaint.roles.models, 'vae_out', typedInpaint.roles.decode, 'vae'],
    [typedInpaint.roles.prompt, 'embeddings', typedInpaint.roles.denoise, 'embeddings'],
    [typedInpaint.roles.denoise, 'latents', typedInpaint.roles.decode, 'latents'],
    [typedInpaint.roles.decode, 'images', typedInpaint.roles.preview, 'image'],
    [typedInpaint.roles.denoise, 'route_state_out', typedInpaint.roles.decode, 'route_state_in'],
    [typedInpaint.roles.models, 'vae_out', typedInpaint.roles.imageEncode, 'vae'],
    [typedInpaint.roles.loadImage, 'image', typedInpaint.roles.imageEncode, 'image'],
    [typedInpaint.roles.loadMask, 'image', typedInpaint.roles.imageEncode, 'mask_image'],
    [typedInpaint.roles.imageEncode, 'image_latents', typedInpaint.roles.denoise, 'image_latents'],
    [typedInpaint.roles.imageEncode, 'route_state_out', typedInpaint.roles.denoise, 'route_state_in'],
    [typedInpaint.roles.imageEncode, 'mask', typedInpaint.roles.denoise, 'mask'],
    [typedInpaint.roles.imageEncode, 'masked_image_latents', typedInpaint.roles.denoise, 'masked_image_latents'],
  ]
    .map(([source, sourceHandle, target, targetHandle]) => `${source}:${sourceHandle}->${target}:${targetHandle}`)
    .sort();
  assert.deepEqual(
    flowStoreModule.useFlowStore
      .getState()
      .edges.map((edge) => `${edge.source}:${edge.sourceHandle}->${edge.target}:${edge.targetHandle}`)
      .sort(),
    typedEdgeLedger,
  );
  assert.equal(typedState.graphBinding.managedEdgeIds.length, 16);
  assert.equal(typedState.graphBinding.finalizationProof.schemaVersion, 2);
  assert.equal(
    flowStoreModule.useFlowStore
      .getState()
      .edges.some(
        (edge) => edge.source === typedInpaint.roles.applyMask || edge.target === typedInpaint.roles.applyMask,
      ),
    false,
    'native typed state does not require ApplyMask fields or connections',
  );
  assert.equal(
    flowStoreModule.useFlowStore
      .getState()
      .edges.some((edge) => edge.target === typedInpaint.roles.prompt && edge.targetHandle === 'image'),
    false,
    'the optional prompt image is absent from the exact native state ledger',
  );

  const sealedTypedEdges = structuredClone(flowStoreModule.useFlowStore.getState().edges);
  const sealedTypedProof = typedState.graphBinding.finalizationProof;
  const maskStateEdge = sealedTypedEdges.find(
    (edge) => edge.source === typedInpaint.roles.imageEncode && edge.sourceHandle === 'mask',
  );
  assert.ok(maskStateEdge);
  flowStoreModule.useFlowStore.setState({
    edges: sealedTypedEdges.map((edge) =>
      edge.id === maskStateEdge.id ? { ...edge, targetHandle: 'image_latents' } : edge,
    ),
  });
  assert.match(
    graphBridge.getStudioGraphRunBlockingMessage(typedInpaint.form),
    /graph changed/i,
    'the typed-state proof seals exact edge endpoints',
  );
  flowStoreModule.useFlowStore.setState({ edges: sealedTypedEdges });
  addParams(typedInpaint.roles.denoise, { mask: input(' OpaqueMaskState') });
  assert.match(graphBridge.getStudioGraphRunBlockingMessage(typedInpaint.form), /graph changed/i);
  graphBridge.markStudioGraphDefinitionPending();
  assert.equal(graphBridge.syncStudioGraphDefinition(typedInpaint.form), false);
  assert.equal(studioStoreModule.useStudioStore.getState().graphBinding.finalizationProof, undefined);
  assert.equal(
    flowStoreModule.useFlowStore
      .getState()
      .edges.some(
        (edge) => edge.source === typedInpaint.roles.applyMask || edge.target === typedInpaint.roles.applyMask,
      ),
    false,
    'a padded typed-state mismatch cannot downgrade to ApplyMask',
  );
  addParams(typedInpaint.roles.denoise, { mask: input('OpaqueMaskState') });
  graphBridge.markStudioGraphDefinitionPending();
  assert.equal(graphBridge.syncStudioGraphDefinition(typedInpaint.form), true);
  assert.notStrictEqual(
    studioStoreModule.useStudioStore.getState().graphBinding.finalizationProof,
    sealedTypedProof,
    'schema repair mints a fresh proof',
  );

  removeParams(typedInpaint.roles.imageEncode, ['mask', 'masked_image_latents']);
  removeParams(typedInpaint.roles.denoise, ['vae', 'mask', 'masked_image_latents']);
  graphBridge.markStudioGraphDefinitionPending();
  assert.equal(graphBridge.syncStudioGraphDefinition(typedInpaint.form), false);
  const strippedTypedState = studioStoreModule.useStudioStore.getState();
  assert.equal(strippedTypedState.graphFinalization.status, 'pending');
  assert.equal(strippedTypedState.graphBinding.finalizationProof, undefined);
  assert.equal(hasEdge(typedInpaint.roles.loadImage, 'image', typedInpaint.roles.applyMask, 'image'), false);
  assert.equal(
    hasEdge(typedInpaint.roles.imageEncode, 'route_state_out', typedInpaint.roles.denoise, 'route_state_in'),
    true,
  );

  const routeOnlyQwenForm = {
    ...typedInpaint.form,
    modelType: 'QwenImageEditPlusModularPipeline',
  };
  addParams(typedInpaint.roles.prompt, { image: input('image') });
  studioStoreModule.useStudioStore.setState({
    form: routeOnlyQwenForm,
    graphBinding: {
      ...strippedTypedState.graphBinding,
      modelType: routeOnlyQwenForm.modelType,
      fingerprint: `${routeOnlyQwenForm.mode}:${routeOnlyQwenForm.modelType}:${routeOnlyQwenForm.resourceMode}:${routeOnlyQwenForm.quantizationMode}`,
      finalizationProof: undefined,
    },
  });
  graphBridge.markStudioGraphDefinitionPending();
  assert.equal(graphBridge.syncStudioGraphDefinition(routeOnlyQwenForm), true);
  const routeOnlyQwenState = studioStoreModule.useStudioStore.getState();
  assert.equal(routeOnlyQwenState.graphFinalization.status, 'complete');
  assert.equal(routeOnlyQwenState.graphBinding.finalizationProof.schemaVersion, 2);
  assert.equal(routeOnlyQwenState.graphBinding.managedEdgeIds.length, 14);
  assert.equal(routeOnlyQwenState.graphBinding.createdAt, typedState.graphBinding.createdAt);
  assert.equal(routeOnlyQwenState.graphBinding.nodes.denoise, typedState.graphBinding.nodes.denoise);
  assert.equal(routeOnlyQwenState.graphBinding.nodes.imageEncode, typedState.graphBinding.nodes.imageEncode);
  assert.equal(
    hasEdge(typedInpaint.roles.imageEncode, 'route_state_out', typedInpaint.roles.denoise, 'route_state_in'),
    true,
  );
  assert.equal(
    flowStoreModule.useFlowStore
      .getState()
      .edges.some(
        (edge) =>
          (edge.source === typedInpaint.roles.models &&
            edge.sourceHandle === 'vae_out' &&
            edge.target === typedInpaint.roles.denoise) ||
          (edge.source === typedInpaint.roles.imageEncode &&
            ['mask', 'masked_image_latents'].includes(edge.sourceHandle)),
      ),
    false,
    'a new route-only fingerprint does not inherit the prior typed-state latch',
  );
  assert.equal(graphBridge.getStudioGraphRunBlockingMessage(routeOnlyQwenForm), null);

  const lateTyped = buildFixture('inpaint', {
    fixtureId: 'late-state',
    promptImage: false,
    routeHandles: true,
  });
  addParams(lateTyped.roles.imageEncode, { mask_image: input('image') });
  graphBridge.markStudioGraphDefinitionPending();
  assert.equal(graphBridge.syncStudioGraphDefinition(lateTyped.form), true);
  assert.ok(studioStoreModule.useStudioStore.getState().graphBinding.finalizationProof);
  addParams(lateTyped.roles.denoise, { vae: input('VAE') });
  graphBridge.markStudioGraphDefinitionPending();
  assert.equal(graphBridge.syncStudioGraphDefinition(lateTyped.form), false);
  assert.equal(studioStoreModule.useStudioStore.getState().graphBinding.finalizationProof, undefined);
  assert.equal(
    hasEdge(lateTyped.roles.loadImage, 'image', lateTyped.roles.applyMask, 'image'),
    false,
    'the Denoise VAE marker requires the complete typed inpaint state instead of legacy fallback',
  );
  addParams(lateTyped.roles.imageEncode, {
    mask: output('OpaqueMaskState'),
  });
  graphBridge.markStudioGraphDefinitionPending();
  assert.equal(graphBridge.syncStudioGraphDefinition(lateTyped.form), false);
  assert.equal(studioStoreModule.useStudioStore.getState().graphBinding.finalizationProof, undefined);
  assert.equal(hasEdge(lateTyped.roles.loadImage, 'image', lateTyped.roles.applyMask, 'image'), false);
  addParams(lateTyped.roles.imageEncode, { masked_image_latents: output('OpaqueMaskedLatents') });
  addParams(lateTyped.roles.denoise, {
    mask: input('OpaqueMaskState'),
    masked_image_latents: input('OpaqueMaskedLatents'),
  });
  graphBridge.markStudioGraphDefinitionPending();
  assert.equal(graphBridge.syncStudioGraphDefinition(lateTyped.form), true);
  assert.equal(studioStoreModule.useStudioStore.getState().graphBinding.managedEdgeIds.length, 16);
  addParams(lateTyped.roles.imageEncode, {
    masked_image_latents: { type: 'OpaqueMaskedLatents', display: 'input' },
  });
  graphBridge.markStudioGraphDefinitionPending();
  assert.equal(graphBridge.syncStudioGraphDefinition(lateTyped.form), false);
  assert.equal(studioStoreModule.useStudioStore.getState().graphBinding.finalizationProof, undefined);
  addParams(lateTyped.roles.imageEncode, { masked_image_latents: output('OpaqueMaskedLatents') });
  graphBridge.markStudioGraphDefinitionPending();
  assert.equal(graphBridge.syncStudioGraphDefinition(lateTyped.form), true);
  addParams(lateTyped.roles.denoise, { mask: input('') });
  graphBridge.markStudioGraphDefinitionPending();
  assert.equal(graphBridge.syncStudioGraphDefinition(lateTyped.form), false);
  assert.equal(studioStoreModule.useStudioStore.getState().graphBinding.finalizationProof, undefined);
  addParams(lateTyped.roles.denoise, { mask: input('OpaqueMaskState') });
  graphBridge.markStudioGraphDefinitionPending();
  assert.equal(graphBridge.syncStudioGraphDefinition(lateTyped.form), true);

  const persistedTypedEvidence = buildFixture('inpaint', {
    fixtureId: 'persisted-state-edge',
    promptImage: false,
    routeHandles: true,
  });
  addParams(persistedTypedEvidence.roles.imageEncode, { mask_image: input('image') });
  const persistedVaeEdge = {
    id: 'persisted-native-denoise-vae-edge',
    source: persistedTypedEvidence.roles.models,
    sourceHandle: 'vae_out',
    target: persistedTypedEvidence.roles.denoise,
    targetHandle: 'vae',
    type: 'default',
  };
  flowStoreModule.useFlowStore.setState({ edges: [persistedVaeEdge] });
  studioStoreModule.useStudioStore.setState({
    graphBinding: { ...persistedTypedEvidence.binding, managedEdgeIds: [persistedVaeEdge.id] },
  });
  graphBridge.markStudioGraphDefinitionPending();
  assert.equal(graphBridge.syncStudioGraphDefinition(persistedTypedEvidence.form), false);
  assert.equal(studioStoreModule.useStudioStore.getState().graphFinalization.status, 'pending');
  assert.equal(studioStoreModule.useStudioStore.getState().graphBinding.finalizationProof, undefined);
  assert.equal(
    hasEdge(persistedTypedEvidence.roles.loadImage, 'image', persistedTypedEvidence.roles.applyMask, 'image'),
    false,
  );

  const edit = buildFixture('edit_image', { promptImage: false, routeHandles: true });
  graphBridge.markStudioGraphDefinitionPending();
  assert.equal(graphBridge.syncStudioGraphDefinition(edit.form), true);
  assert.equal(hasEdge(edit.roles.imageEncode, 'route_state_out', edit.roles.denoise, 'route_state_in'), true);
  assert.equal(hasEdge(edit.roles.denoise, 'route_state_out', edit.roles.decode, 'route_state_in'), true);
  assert.equal(hasEdge(edit.roles.denoise, 'latents', edit.roles.decode, 'latents'), true);
  assert.equal(
    flowStoreModule.useFlowStore
      .getState()
      .edges.some((edge) => edge.target === edit.roles.prompt && edge.targetHandle === 'image'),
    false,
    'image-conditioned prompt input remains optional',
  );

  const textControl = buildFixture('control_image', { includeImage: false, routeHandles: true });
  graphBridge.markStudioGraphDefinitionPending();
  assert.equal(graphBridge.syncStudioGraphDefinition(textControl.form), true);
  assert.equal(
    hasEdge(textControl.roles.controlnet, 'controlnet_bundle', textControl.roles.denoise, 'controlnet_bundle'),
    true,
    'legacy bundle-only ControlNet definitions remain unchanged',
  );
  assert.equal(
    hasEdge(textControl.roles.controlnet, 'route_state_out', textControl.roles.denoise, 'route_state_in'),
    false,
  );
  assert.equal(hasEdge(textControl.roles.denoise, 'route_state_out', textControl.roles.decode, 'route_state_in'), true);
  addParams(textControl.roles.controlnet, { route_state_in: input(route) });
  graphBridge.markStudioGraphDefinitionPending();
  assert.equal(graphBridge.syncStudioGraphDefinition(textControl.form), false);
  assert.equal(studioStoreModule.useStudioStore.getState().graphFinalization.status, 'pending');
  assert.equal(studioStoreModule.useStudioStore.getState().graphBinding.finalizationProof, undefined);
  assert.equal(
    hasEdge(textControl.roles.controlnet, 'controlnet_bundle', textControl.roles.denoise, 'controlnet_bundle'),
    true,
    'a partial route publication retains the last stable bundle topology',
  );
  addParams(textControl.roles.controlnet, { route_state_out: output(route) });
  graphBridge.markStudioGraphDefinitionPending();
  assert.equal(graphBridge.syncStudioGraphDefinition(textControl.form), true);
  assert.equal(
    hasEdge(textControl.roles.controlnet, 'route_state_out', textControl.roles.denoise, 'route_state_in'),
    true,
  );
  assert.equal(hasEdge(textControl.roles.denoise, 'route_state_out', textControl.roles.decode, 'route_state_in'), true);
  assert.equal(
    flowStoreModule.useFlowStore
      .getState()
      .edges.some((edge) => edge.target === textControl.roles.controlnet && edge.targetHandle === 'route_state_in'),
    false,
    'an unused ControlNet route input does not invent an ImageEncode prefix',
  );
  const textControlParams = flowStoreModule.useFlowStore
    .getState()
    .nodes.find((item) => item.id === textControl.roles.controlnet).data.params;
  assert.deepEqual(textControlParams.seed.value, { value: 321, isRandom: false });
  assert.equal(textControl.roles.loadControlImage, undefined);
  assert.equal(
    flowStoreModule.useFlowStore.getState().nodes.find((item) => item.id === textControl.roles.loadImage).data.params
      .file.value,
    'opaque-control.png',
  );

  const missingControlLoader = buildFixture('edit_image', {
    includeControl: true,
    routeHandles: true,
    distinctControlImage: false,
  });
  graphBridge.markStudioGraphDefinitionPending();
  assert.equal(graphBridge.syncStudioGraphDefinition(missingControlLoader.form), false);
  assert.equal(studioStoreModule.useStudioStore.getState().graphFinalization.status, 'pending');
  assert.equal(studioStoreModule.useStudioStore.getState().graphBinding.finalizationProof, undefined);
  assert.equal(
    hasEdge(missingControlLoader.roles.loadImage, 'image', missingControlLoader.roles.controlnet, 'control_image'),
    false,
    'a combined image and ControlNet graph never reuses the source image loader as control input',
  );

  for (const mode of ['layer_decomposition', 'multi_image_reference_edit', 'outpaint']) {
    const unsupportedCombined = buildFixture(mode, { includeControl: true, routeHandles: true });
    graphBridge.markStudioGraphDefinitionPending();
    assert.equal(graphBridge.syncStudioGraphDefinition(unsupportedCombined.form), false);
    const unsupportedState = studioStoreModule.useStudioStore.getState();
    assert.equal(unsupportedState.graphFinalization.status, 'pending');
    assert.equal(unsupportedState.graphBinding.finalizationProof, undefined);
    assert.match(graphBridge.getStudioGraphRunBlockingMessage(unsupportedCombined.form), /route pending/i);
    assert.equal(
      flowStoreModule.useFlowStore
        .getState()
        .edges.some(
          (item) =>
            item.source === unsupportedCombined.roles.loadControlImage ||
            item.source === unsupportedCombined.roles.controlnet ||
            item.target === unsupportedCombined.roles.controlnet,
        ),
      false,
      `${mode} cannot adopt combined ControlNet topology`,
    );
    assert.doesNotMatch(
      graphBridge.getStudioGraphShapeKey(unsupportedCombined.form),
      /loadControlImage|controlnetModel|controlnet/,
    );
  }

  const imageControl = buildFixture('edit_image', { includeControl: true, routeHandles: true });
  graphBridge.markStudioGraphDefinitionPending();
  assert.equal(graphBridge.syncStudioGraphDefinition(imageControl.form), true);
  assert.equal(
    hasEdge(imageControl.roles.imageEncode, 'route_state_out', imageControl.roles.denoise, 'route_state_in'),
    true,
    'ControlNet definitions with no route handles preserve the legacy image route',
  );
  const legacyImageControlProof =
    studioStoreModule.useStudioStore.getState().graphBinding.finalizationProof.edgeSpecHash;
  addParams(imageControl.roles.controlnet, { route_state_out: output(route) });
  graphBridge.markStudioGraphDefinitionPending();
  assert.equal(graphBridge.syncStudioGraphDefinition(imageControl.form), false);
  assert.equal(studioStoreModule.useStudioStore.getState().graphFinalization.status, 'pending');
  assert.equal(studioStoreModule.useStudioStore.getState().graphBinding.finalizationProof, undefined);
  assert.equal(
    hasEdge(imageControl.roles.imageEncode, 'image_latents', imageControl.roles.denoise, 'image_latents'),
    true,
  );
  assert.equal(
    hasEdge(imageControl.roles.controlnet, 'controlnet_bundle', imageControl.roles.denoise, 'controlnet_bundle'),
    true,
  );
  assert.equal(hasEdge(imageControl.roles.loadImage, 'image', imageControl.roles.imageEncode, 'image'), true);
  assert.equal(
    hasEdge(imageControl.roles.loadControlImage, 'image', imageControl.roles.controlnet, 'control_image'),
    true,
  );
  assert.equal(hasEdge(imageControl.roles.loadImage, 'image', imageControl.roles.controlnet, 'control_image'), false);
  assert.equal(
    hasEdge(imageControl.roles.imageEncode, 'route_state_out', imageControl.roles.denoise, 'route_state_in'),
    true,
    'the incomplete ControlNet action retains the last stable direct image route',
  );
  addParams(imageControl.roles.controlnet, { route_state_in: input(`${route}_mismatch`) });
  graphBridge.markStudioGraphDefinitionPending();
  assert.equal(graphBridge.syncStudioGraphDefinition(imageControl.form), false);
  assert.equal(studioStoreModule.useStudioStore.getState().graphBinding.finalizationProof, undefined);
  addParams(imageControl.roles.controlnet, { route_state_in: input(route) });
  graphBridge.markStudioGraphDefinitionPending();
  assert.equal(graphBridge.syncStudioGraphDefinition(imageControl.form), true);
  assert.equal(
    hasEdge(imageControl.roles.imageEncode, 'route_state_out', imageControl.roles.controlnet, 'route_state_in'),
    true,
  );
  assert.equal(
    hasEdge(imageControl.roles.imageEncode, 'route_state_out', imageControl.roles.denoise, 'route_state_in'),
    false,
    'a routed ImageEncode feeds ControlNet instead of bypassing it',
  );
  assert.equal(
    hasEdge(imageControl.roles.controlnet, 'route_state_out', imageControl.roles.denoise, 'route_state_in'),
    true,
  );
  assert.equal(
    hasEdge(imageControl.roles.denoise, 'route_state_out', imageControl.roles.decode, 'route_state_in'),
    true,
  );
  const routedImageControlState = studioStoreModule.useStudioStore.getState();
  const routedImageControlEdges = flowStoreModule.useFlowStore.getState().edges;
  const routedControlEdge = routedImageControlEdges.find(
    (edge) =>
      edge.source === imageControl.roles.controlnet &&
      edge.sourceHandle === 'route_state_out' &&
      edge.target === imageControl.roles.denoise &&
      edge.targetHandle === 'route_state_in',
  );
  assert.equal(routedImageControlState.graphBinding.finalizationProof.schemaVersion, 2);
  assert.notEqual(routedImageControlState.graphBinding.finalizationProof.edgeSpecHash, legacyImageControlProof);
  assert.ok(routedControlEdge);
  assert.ok(routedImageControlState.graphBinding.managedEdgeIds.includes(routedControlEdge.id));
  for (const nodeId of [imageControl.roles.imageEncode, imageControl.roles.controlnet, imageControl.roles.denoise]) {
    const params = flowStoreModule.useFlowStore.getState().nodes.find((item) => item.id === nodeId).data.params;
    assert.deepEqual(params.seed.value, { value: 321, isRandom: false });
  }
  const imageControlNodes = flowStoreModule.useFlowStore.getState().nodes;
  assert.deepEqual(imageControlNodes.find((item) => item.id === imageControl.roles.loadImage).data.params.file.value, [
    'opaque-source.png',
  ]);
  assert.equal(
    imageControlNodes.find((item) => item.id === imageControl.roles.loadControlImage).data.params.file.value,
    'opaque-control.png',
  );

  const sealedImageControlState = studioStoreModule.useStudioStore.getState();
  const sealedImageControlBinding = structuredClone(sealedImageControlState.graphBinding);
  const sealedImageControlNodes = structuredClone(flowStoreModule.useFlowStore.getState().nodes);
  const sealedImageControlEdges = structuredClone(flowStoreModule.useFlowStore.getState().edges);
  const staleLayerForm = { ...imageControl.form, mode: 'layer_decomposition' };
  flowStoreModule.useFlowStore.setState({ edges: [] });
  studioStoreModule.useStudioStore.setState({
    form: staleLayerForm,
    graphBinding: { ...structuredClone(sealedImageControlBinding), finalizationProof: undefined },
    graphFinalization: null,
  });
  assert.equal(graphBridge.syncStudioGraphDefinition(staleLayerForm), false);
  assert.equal(flowStoreModule.useFlowStore.getState().edges.length, 0);
  assert.equal(studioStoreModule.useStudioStore.getState().graphBinding.finalizationProof, undefined);
  assert.match(graphBridge.getStudioGraphRunBlockingMessage(staleLayerForm), /graph changed/i);
  assert.match(
    graphBridge.getStudioGraphRunBlockingMessage({ ...staleLayerForm, modelType: 'FluxSchnellPipeline' }),
    /graph changed/i,
  );
  assert.equal(await graphBridge.waitForStudioGraphFinalization(500), false);
  assert.equal(studioStoreModule.useStudioStore.getState().graphFinalization.status, 'pending');
  assert.equal(flowStoreModule.useFlowStore.getState().edges.length, 0);

  flowStoreModule.useFlowStore.setState({ nodes: sealedImageControlNodes, edges: sealedImageControlEdges });
  studioStoreModule.useStudioStore.setState({
    form: imageControl.form,
    graphBinding: sealedImageControlBinding,
    graphFinalization: structuredClone(sealedImageControlState.graphFinalization),
  });
  const detachedOptionalIds = new Set([
    imageControl.roles.loadControlImage,
    imageControl.roles.controlnetModel,
    imageControl.roles.controlnet,
  ]);
  const detachedBindingNodes = { ...sealedImageControlBinding.nodes };
  delete detachedBindingNodes.loadControlImage;
  delete detachedBindingNodes.controlnetModel;
  delete detachedBindingNodes.controlnet;
  flowStoreModule.useFlowStore.setState((state) => ({
    edges: state.edges.filter((item) => !detachedOptionalIds.has(item.source) && !detachedOptionalIds.has(item.target)),
  }));
  studioStoreModule.useStudioStore.setState({
    graphBinding: {
      ...sealedImageControlBinding,
      nodes: detachedBindingNodes,
      finalizationProof: undefined,
    },
  });
  graphBridge.markStudioGraphDefinitionPending();
  assert.equal(graphBridge.syncStudioGraphDefinition(imageControl.form), false);
  const detachedState = studioStoreModule.useStudioStore.getState();
  assert.equal(detachedState.graphFinalization.status, 'pending');
  assert.equal(detachedState.graphBinding.finalizationProof, undefined);
  assert.match(graphBridge.getStudioGraphRunBlockingMessage(imageControl.form), /graph changed/i);
  assert.equal(await graphBridge.waitForStudioGraphFinalization(1_000), false);
  const detachedWaitState = studioStoreModule.useStudioStore.getState();
  assert.notEqual(detachedWaitState.graphFinalization.status, 'complete');
  assert.equal(detachedWaitState.graphBinding.finalizationProof, undefined);

  const controlInpaint = buildFixture('inpaint', {
    includeControl: true,
    routeHandles: true,
  });
  addParams(controlInpaint.roles.imageEncode, { mask_image: input('image') });
  addParams(controlInpaint.roles.controlnet, {
    route_state_in: input(route),
    route_state_out: output(route),
  });
  graphBridge.markStudioGraphDefinitionPending();
  assert.equal(graphBridge.syncStudioGraphDefinition(controlInpaint.form), true);
  assert.equal(hasEdge(controlInpaint.roles.loadImage, 'image', controlInpaint.roles.imageEncode, 'image'), true);
  assert.equal(hasEdge(controlInpaint.roles.loadMask, 'image', controlInpaint.roles.imageEncode, 'mask_image'), true);
  assert.equal(
    hasEdge(controlInpaint.roles.loadControlImage, 'image', controlInpaint.roles.controlnet, 'control_image'),
    true,
  );
  assert.equal(
    hasEdge(controlInpaint.roles.imageEncode, 'image_latents', controlInpaint.roles.denoise, 'image_latents'),
    true,
  );
  assert.equal(
    hasEdge(controlInpaint.roles.imageEncode, 'route_state_out', controlInpaint.roles.controlnet, 'route_state_in'),
    true,
  );
  assert.equal(
    hasEdge(controlInpaint.roles.controlnet, 'controlnet_bundle', controlInpaint.roles.denoise, 'controlnet_bundle'),
    true,
  );
  assert.equal(
    hasEdge(controlInpaint.roles.controlnet, 'route_state_out', controlInpaint.roles.denoise, 'route_state_in'),
    true,
  );
  assert.equal(
    hasEdge(controlInpaint.roles.denoise, 'route_state_out', controlInpaint.roles.decode, 'route_state_in'),
    true,
  );
  assert.equal(
    flowStoreModule.useFlowStore
      .getState()
      .edges.some(
        (edge) =>
          edge.source === controlInpaint.roles.applyMask ||
          edge.target === controlInpaint.roles.applyMask ||
          (edge.source === controlInpaint.roles.imageEncode &&
            edge.sourceHandle === 'route_state_out' &&
            edge.target === controlInpaint.roles.denoise),
      ),
    false,
  );
  const controlInpaintState = studioStoreModule.useStudioStore.getState();
  const controlInpaintNodes = flowStoreModule.useFlowStore.getState().nodes;
  assert.equal(controlInpaintState.graphFinalization.status, 'complete');
  assert.equal(controlInpaintState.graphBinding.finalizationProof.schemaVersion, 2);
  assert.match(controlInpaintState.graphBinding.finalizationProof.edgeSpecHash, /^graph-v1-/);
  assert.ok(controlInpaintState.graphBinding.managedNodeIds.includes(controlInpaint.roles.loadControlImage));
  assert.deepEqual(
    [...controlInpaintState.graphBinding.managedEdgeIds].sort(),
    flowStoreModule.useFlowStore
      .getState()
      .edges.map((edge) => edge.id)
      .sort(),
  );
  assert.deepEqual(
    controlInpaintNodes.find((item) => item.id === controlInpaint.roles.loadImage).data.params.file.value,
    ['opaque-source.png'],
  );
  assert.equal(
    controlInpaintNodes.find((item) => item.id === controlInpaint.roles.loadControlImage).data.params.file.value,
    'opaque-control.png',
  );
  assert.equal(
    controlInpaintNodes.find((item) => item.id === controlInpaint.roles.loadMask).data.params.file.value,
    'opaque-mask.png',
  );
  for (const nodeId of [
    controlInpaint.roles.imageEncode,
    controlInpaint.roles.controlnet,
    controlInpaint.roles.denoise,
  ]) {
    const params = controlInpaintNodes.find((item) => item.id === nodeId).data.params;
    assert.deepEqual(params.seed.value, { value: 321, isRandom: false });
  }

  nodesStoreModule.useNodesStore.setState({
    nodesRegistry: Object.fromEntries(
      controlInpaintNodes.map((item) => [`${item.data.module}.${item.data.action}`, structuredClone(item.data)]),
    ),
  });
  const removedControlLoaderId = controlInpaint.roles.loadControlImage;
  flowStoreModule.useFlowStore.setState((state) => ({
    nodes: state.nodes.filter((item) => item.id !== removedControlLoaderId),
    edges: state.edges.filter(
      (item) => item.source !== removedControlLoaderId && item.target !== removedControlLoaderId,
    ),
  }));
  const nativeWebSocket = globalThis.WebSocket;
  globalThis.WebSocket = undefined;
  try {
    await graphBridge.createOrUpdateStudioGraph(controlInpaint.form);
  } finally {
    globalThis.WebSocket = nativeWebSocket;
  }
  const rebuiltState = studioStoreModule.useStudioStore.getState();
  const rebuiltBinding = rebuiltState.graphBinding;
  const rebuiltControlLoaderId = rebuiltBinding.nodes.loadControlImage;
  const participatingControlRoles = [
    'models',
    'prompt',
    'denoise',
    'decode',
    'preview',
    'loadImage',
    'loadMask',
    'applyMask',
    'imageEncode',
    'loadControlImage',
    'controlnetModel',
    'controlnet',
  ];
  assert.notEqual(rebuiltControlLoaderId, removedControlLoaderId, 'a missing optional loader is reconstructed');
  assert.equal(rebuiltState.graphFinalization.status, 'complete');
  assert.match(rebuiltBinding.finalizationProof.shapeKey, /\|loadControlImage\|controlnetModel\|controlnet$/);
  assert.doesNotMatch(
    graphBridge.getStudioGraphShapeKey(controlInpaint.form),
    /loadControlImage|controlnetModel|controlnet/,
  );
  for (const role of participatingControlRoles) {
    assert.ok(rebuiltBinding.nodes[role], `${role} survives binding rebuild`);
    assert.ok(rebuiltBinding.managedNodeIds.includes(rebuiltBinding.nodes[role]), `${role} remains managed`);
  }
  assert.equal(
    flowStoreModule.useFlowStore.getState().nodes.find((item) => item.id === rebuiltControlLoaderId).data.params.file
      .value,
    'opaque-control.png',
  );

  const restoredProof = structuredClone(rebuiltBinding.finalizationProof);
  studioStoreModule.useStudioStore.setState({ graphFinalization: null });
  assert.equal(await graphBridge.waitForStudioGraphFinalization(2_000), true);
  assert.equal(studioStoreModule.useStudioStore.getState().graphFinalization.status, 'complete');
  assert.deepEqual(studioStoreModule.useStudioStore.getState().graphBinding.finalizationProof, restoredProof);

  const finalizedBinding = structuredClone(studioStoreModule.useStudioStore.getState().graphBinding);
  const finalizedNodes = structuredClone(flowStoreModule.useFlowStore.getState().nodes);
  const optionalRoleMutations = [
    ['loadControlImage', (data) => ({ ...data, module: 'modules.MutatedImage' })],
    ['controlnetModel', (data) => ({ ...data, action: 'MutatedLoader' })],
    [
      'controlnet',
      (data) => ({
        ...data,
        params: {
          ...data.params,
          control_image: { ...data.params.control_image, type: 'mutated_image' },
        },
      }),
    ],
  ];
  for (const [role, mutate] of optionalRoleMutations) {
    flowStoreModule.useFlowStore.setState({ nodes: structuredClone(finalizedNodes) });
    studioStoreModule.useStudioStore.setState({
      graphBinding: structuredClone(finalizedBinding),
      graphFinalization: { ...rebuiltState.graphFinalization },
    });
    const roleId = finalizedBinding.nodes[role];
    flowStoreModule.useFlowStore.setState((state) => ({
      nodes: state.nodes.map((item) => (item.id === roleId ? { ...item, data: mutate(item.data) } : item)),
    }));
    assert.match(
      graphBridge.getStudioGraphRunBlockingMessage(controlInpaint.form),
      /graph changed/i,
      `${role} schema mutations invalidate the combined graph proof`,
    );
    assert.equal(graphBridge.markStudioGraphDefinitionPending(), true);
    assert.equal(studioStoreModule.useStudioStore.getState().graphBinding.finalizationProof, undefined);
  }

  const bridgeSource = fs.readFileSync(path.join(ROOT, 'src', 'studio', 'graphBridge.ts'), 'utf8');
  const routeTopologySource = bridgeSource.match(
    /function modularRouteTopology[\s\S]*?\n\}\n\nfunction desiredBaseEdgeSpecs/,
  )?.[0];
  assert.ok(routeTopologySource);
  assert.doesNotMatch(routeTopologySource, /Qwen|SDXL|modelType/);
  assert.doesNotMatch(bridgeSource, /usesQwenDirect(?:TextToImage|Inpaint|Outpaint)/);
  assert.doesNotMatch(
    bridgeSource,
    /finalizeDirectQwen|desiredQwen(?:TextToImage|Inpaint|Outpaint)EdgeSpecs|usesQwenDirectInpaintPipeline/,
    'literal-false direct Qwen branches do not retain unreachable edge or finalization implementations',
  );

  const text = buildFixture('text_to_image', { includeImage: false });
  graphBridge.markStudioGraphDefinitionPending();
  assert.equal(graphBridge.syncStudioGraphDefinition(text.form), true);
  const textFallbackProof = studioStoreModule.useStudioStore.getState().graphBinding.finalizationProof.fieldSchemaHash;
  addParams(text.roles.denoise, { route_state_out: output(route) });
  graphBridge.markStudioGraphDefinitionPending();
  assert.equal(graphBridge.syncStudioGraphDefinition(text.form), false);
  assert.equal(hasEdge(text.roles.denoise, 'route_state_out', text.roles.decode, 'route_state_in'), false);
  addParams(text.roles.decode, { route_state_in: input(route) });
  graphBridge.markStudioGraphDefinitionPending();
  assert.equal(graphBridge.syncStudioGraphDefinition(text.form), true);
  assert.equal(hasEdge(text.roles.denoise, 'route_state_out', text.roles.decode, 'route_state_in'), true);
  assert.notEqual(
    studioStoreModule.useStudioStore.getState().graphBinding.finalizationProof.fieldSchemaHash,
    textFallbackProof,
    'late opaque text route handles mint a new proof only after both endpoints exist',
  );

  const textMismatch = buildFixture('text_to_image', { includeImage: false });
  assert.equal(graphBridge.syncStudioGraphDefinition(textMismatch.form), true);
  addParams(textMismatch.roles.denoise, { route_state_out: output('opaque_route_alpha') });
  addParams(textMismatch.roles.decode, { route_state_in: input('opaque_route_beta') });
  graphBridge.markStudioGraphDefinitionPending();
  assert.equal(graphBridge.syncStudioGraphDefinition(textMismatch.form), false);
  assert.equal(studioStoreModule.useStudioStore.getState().graphFinalization.status, 'pending');
  assert.equal(studioStoreModule.useStudioStore.getState().graphBinding.finalizationProof, undefined);
  assert.equal(
    hasEdge(textMismatch.roles.denoise, 'route_state_out', textMismatch.roles.decode, 'route_state_in'),
    false,
  );

  const malformed = buildFixture('inpaint');
  assert.equal(graphBridge.syncStudioGraphDefinition(malformed.form), true);
  const setCompleteRoute = (
    imageType,
    denoiseInputType,
    denoiseOutputType,
    decodeType,
    maskType = 'image',
    denoiseInputDisplay = 'input',
  ) => {
    addParams(malformed.roles.imageEncode, {
      mask_image: input(maskType),
      route_state_out: output(imageType),
    });
    addParams(malformed.roles.denoise, {
      route_state_in: { type: denoiseInputType, display: denoiseInputDisplay },
      route_state_out: output(denoiseOutputType),
    });
    addParams(malformed.roles.decode, { route_state_in: input(decodeType) });
    graphBridge.markStudioGraphDefinitionPending();
    return graphBridge.syncStudioGraphDefinition(malformed.form);
  };
  const assertMalformedPending = () => {
    assert.equal(studioStoreModule.useStudioStore.getState().graphFinalization.status, 'pending');
    assert.equal(studioStoreModule.useStudioStore.getState().graphBinding.finalizationProof, undefined);
    assert.equal(hasEdge(malformed.roles.loadImage, 'image', malformed.roles.applyMask, 'image'), true);
    assert.equal(
      hasEdge(malformed.roles.imageEncode, 'route_state_out', malformed.roles.denoise, 'route_state_in'),
      false,
    );
  };

  assert.equal(
    setCompleteRoute('opaque_route_alpha', 'opaque_route_alpha', 'opaque_route_beta', 'opaque_route_beta'),
    false,
  );
  assertMalformedPending();
  assert.equal(setCompleteRoute(' opaque_route', 'opaque_route', 'opaque_route', 'opaque_route'), false);
  assertMalformedPending();
  assert.equal(setCompleteRoute(['opaque_route'], 'opaque_route', 'opaque_route', 'opaque_route'), false);
  assertMalformedPending();
  assert.equal(
    setCompleteRoute('opaque_route', 'opaque_route', 'opaque_route', 'opaque_route', 'image', 'output'),
    false,
  );
  assertMalformedPending();
  assert.equal(setCompleteRoute('opaque_route', 'opaque_route', 'opaque_route', 'opaque_route', 'other_image'), false);
  assertMalformedPending();
  const partialBinding = studioStoreModule.useStudioStore.getState().graphBinding;
  const forgedProof = craftedFinalizationProof(partialBinding, [
    'models',
    'prompt',
    'denoise',
    'decode',
    'preview',
    'loadImage',
    'loadMask',
    'applyMask',
    'imageEncode',
  ]);
  studioStoreModule.useStudioStore.setState({
    graphBinding: {
      ...partialBinding,
      finalizationProof: { ...forgedProof, finalizedAt: Date.now() },
    },
    graphFinalization: {
      status: 'complete',
      bindingFingerprint: partialBinding.fingerprint,
      startedAt: null,
      timedOutGroups: [],
      managedEdgeCount: partialBinding.managedEdgeIds.length,
    },
  });
  assert.match(
    graphBridge.getStudioGraphRunBlockingMessage(malformed.form),
    /graph changed/i,
    'a recomputed checksum cannot authorize a semantically incomplete route contract',
  );
  assert.equal(setCompleteRoute('opaque_route', 'opaque_route', 'opaque_route', 'opaque_route'), true);
  assert.equal(studioStoreModule.useStudioStore.getState().graphFinalization.status, 'complete');
});

test('restored modular video groups require exact typed I2V and first-last-frame state routes', () => {
  const input = (type) => ({ type, display: 'input' });
  const output = (type) => ({ type, display: 'output' });
  const scalar = (display) => ({ type: 'int', ...(display ? { display } : {}) });
  let fixtureSequence = 0;
  const buildFixture = ({ flf = false, omit = null } = {}) => {
    fixtureSequence += 1;
    const prefix = `modular-video-${fixtureSequence}`;
    const routeType = 'opaque_video_route';
    const models = managedContractNode(prefix + '-models', 'models', 'modules.ModularDiffusers', 'ModelsLoader', {
      model_type: { type: 'string', value: 'opaque-modular-video' },
      text_encoders: output('diffusers_auto_models'),
      image_encoder: output('diffusers_auto_model'),
      unet_out: output('diffusers_auto_model'),
      scheduler: output('diffusers_auto_model'),
      vae_out: output('diffusers_auto_model'),
    });
    const prompt = managedContractNode(prefix + '-prompt', 'prompt', 'modules.ModularDiffusers', 'EncodePrompt', {
      text_encoders: input('diffusers_auto_models'),
      prompt: { type: 'string', display: 'textarea', value: '' },
      negative_prompt: { type: 'string', display: 'textarea', value: '' },
      embeddings: output('embeddings'),
    });
    const loadImage = managedContractNode(prefix + '-opening', 'loadImage', 'modules.Image', 'Load', {
      file: { type: 'string', value: ['opening.png'] },
      alpha_channel: { type: 'string', value: 'remove alpha' },
      image: output('image'),
    });
    const imageEmbeddings = managedContractNode(
      prefix + '-image-embeddings',
      'imageEmbeddings',
      'modules.ModularDiffusers',
      'ImageEmbeddings',
      {
        image: input('image'),
        last_image: input('image'),
        image_encoder: input('diffusers_auto_model'),
        width: scalar(),
        height: scalar(),
        image_embeds: output('image_embeds'),
        route_state_out: output(routeType),
      },
    );
    const imageEncode = managedContractNode(
      prefix + '-image-encode',
      'imageEncode',
      'modules.ModularDiffusers',
      'ImageEncode',
      {
        image: input('image'),
        last_image: input('image'),
        vae: input('diffusers_auto_model'),
        width: scalar(),
        height: scalar(),
        num_frames: scalar('slider'),
        seed: scalar('random'),
        route_state_in: input(routeType),
        image_condition_latents: output('video_condition_latents'),
        route_state_out: output(routeType),
      },
    );
    const denoise = managedContractNode(prefix + '-denoise', 'denoise', 'modules.ModularDiffusers', 'Denoise', {
      unet: input('diffusers_auto_model'),
      scheduler: input('diffusers_auto_model'),
      vae: input('diffusers_auto_model'),
      embeddings: input('embeddings'),
      image_embeds: input('image_embeds'),
      image_condition_latents: input('video_condition_latents'),
      width: scalar(),
      height: scalar(),
      num_frames: scalar('slider'),
      seed: scalar('random'),
      num_inference_steps: { type: 'int', display: 'slider' },
      guidance_scale: { type: 'float', display: 'slider' },
      route_state_in: input(routeType),
      latents: output('latents'),
      route_state_out: output(routeType),
    });
    const decode = managedContractNode(prefix + '-decode', 'decode', 'modules.ModularDiffusers', 'DecodeLatents', {
      vae: input('diffusers_auto_model'),
      latents: input('latents'),
      route_state_in: input(routeType),
      videos: output('video'),
    });
    const videoExport = managedContractNode(prefix + '-export', 'videoExport', 'modules.Video', 'Export', {
      video: input('video'),
      fps: { type: 'int', value: 16 },
      output: output('video'),
    });
    const nodes = [models, prompt, loadImage, imageEmbeddings, imageEncode, denoise, decode, videoExport];
    const roles = {
      models: models.id,
      prompt: prompt.id,
      loadImage: loadImage.id,
      imageEmbeddings: imageEmbeddings.id,
      imageEncode: imageEncode.id,
      denoise: denoise.id,
      decode: decode.id,
      videoExport: videoExport.id,
    };
    if (flf) {
      const loadLastImage = managedContractNode(prefix + '-ending', 'loadLastImage', 'modules.Image', 'Load', {
        file: { type: 'string', value: ['ending.png'] },
        alpha_channel: { type: 'string', value: 'remove alpha' },
        image: output('image'),
      });
      nodes.push(loadLastImage);
      roles.loadLastImage = loadLastImage.id;
    }
    if (omit) {
      const target = nodes.find((item) => item.data.studioRole === omit.role);
      delete target.data.params[omit.field];
    }
    const form = {
      ...studioStoreModule.useStudioStore.getState().form,
      mode: 'image_to_video',
      modelType: 'WanImageToVideoPipeline',
      resourceMode: 'expert',
      quantizationMode: 'none',
      referenceImages: ['opening-from-form.png'],
      width: 832,
      height: 480,
      numFrames: 81,
      seed: 1234,
      randomSeed: false,
      steps: 40,
      guidanceScale: 3.5,
      fps: 16,
    };
    const binding = {
      mode: form.mode,
      modelType: form.modelType,
      nodes: roles,
      managedNodeIds: nodes.map((item) => item.id),
      managedEdgeIds: [],
      fingerprint: `${form.mode}:${form.modelType}:${form.resourceMode}:${form.quantizationMode}`,
      createdAt: fixtureSequence,
      updatedAt: 1,
    };
    flowStoreModule.useFlowStore.setState({ nodes, edges: [] });
    studioStoreModule.useStudioStore.setState({
      form,
      graphBinding: binding,
      graphFinalization: null,
      autoFieldOverrides: {},
      autoResourcePlan: null,
    });
    return { binding, form, roles };
  };
  const replaceParam = (nodeId, field, param) => {
    const item = flowStoreModule.useFlowStore.getState().nodes.find((node) => node.id === nodeId);
    flowStoreModule.useFlowStore.getState().replaceNodeParams(nodeId, { ...item.data.params, [field]: param });
  };
  const ledger = () =>
    flowStoreModule.useFlowStore
      .getState()
      .edges.map((item) => `${item.source}:${item.sourceHandle}->${item.target}:${item.targetHandle}`)
      .sort();

  const i2v = buildFixture();
  assert.equal(graphBridge.markStudioGraphDefinitionPending(), true);
  assert.equal(graphBridge.syncStudioGraphDefinition(i2v.form), true);
  const i2vState = studioStoreModule.useStudioStore.getState();
  assert.equal(i2vState.graphFinalization.status, 'complete');
  assert.equal(i2vState.graphBinding.managedEdgeIds.length, 17);
  assert.equal(i2vState.graphBinding.finalizationProof.schemaVersion, 2);
  assert.match(i2vState.graphBinding.finalizationProof.shapeKey, /imageEmbeddings\|imageEncode/);
  assert.deepEqual(
    ledger(),
    [
      [i2v.roles.models, 'text_encoders', i2v.roles.prompt, 'text_encoders'],
      [i2v.roles.models, 'image_encoder', i2v.roles.imageEmbeddings, 'image_encoder'],
      [i2v.roles.models, 'vae_out', i2v.roles.imageEncode, 'vae'],
      [i2v.roles.models, 'unet_out', i2v.roles.denoise, 'unet'],
      [i2v.roles.models, 'scheduler', i2v.roles.denoise, 'scheduler'],
      [i2v.roles.models, 'vae_out', i2v.roles.denoise, 'vae'],
      [i2v.roles.models, 'vae_out', i2v.roles.decode, 'vae'],
      [i2v.roles.loadImage, 'image', i2v.roles.imageEmbeddings, 'image'],
      [i2v.roles.loadImage, 'image', i2v.roles.imageEncode, 'image'],
      [i2v.roles.prompt, 'embeddings', i2v.roles.denoise, 'embeddings'],
      [i2v.roles.imageEmbeddings, 'image_embeds', i2v.roles.denoise, 'image_embeds'],
      [i2v.roles.imageEmbeddings, 'route_state_out', i2v.roles.imageEncode, 'route_state_in'],
      [i2v.roles.imageEncode, 'image_condition_latents', i2v.roles.denoise, 'image_condition_latents'],
      [i2v.roles.imageEncode, 'route_state_out', i2v.roles.denoise, 'route_state_in'],
      [i2v.roles.denoise, 'latents', i2v.roles.decode, 'latents'],
      [i2v.roles.denoise, 'route_state_out', i2v.roles.decode, 'route_state_in'],
      [i2v.roles.decode, 'videos', i2v.roles.videoExport, 'video'],
    ]
      .map(([source, sourceHandle, target, targetHandle]) => `${source}:${sourceHandle}->${target}:${targetHandle}`)
      .sort(),
  );
  assert.equal(
    flowStoreModule.useFlowStore.getState().edges.some((item) => item.sourceHandle === 'first_last_frame_latents'),
    false,
  );
  const i2vNodes = flowStoreModule.useFlowStore.getState().nodes;
  assert.deepEqual(i2vNodes.find((item) => item.id === i2v.roles.loadImage).data.params.file.value, [
    'opening-from-form.png',
  ]);
  for (const role of ['imageEmbeddings', 'imageEncode', 'denoise']) {
    const params = i2vNodes.find((item) => item.id === i2v.roles[role]).data.params;
    assert.equal(params.width.value, 832);
    assert.equal(params.height.value, 480);
  }
  for (const role of ['imageEncode', 'denoise']) {
    const params = i2vNodes.find((item) => item.id === i2v.roles[role]).data.params;
    assert.equal(params.num_frames.value, 81);
    assert.deepEqual(params.seed.value, { value: 1234, isRandom: false });
  }
  managedControlSync.syncManagedNodeControlChange(i2v.roles.imageEmbeddings, 'width', 768);
  assert.equal(studioStoreModule.useStudioStore.getState().form.width, 768);
  for (const role of ['imageEmbeddings', 'imageEncode', 'denoise']) {
    assert.equal(
      flowStoreModule.useFlowStore.getState().nodes.find((item) => item.id === i2v.roles[role]).data.params.width.value,
      768,
    );
  }

  const sealedI2v = structuredClone(i2vState.graphBinding);
  const sealedI2vEdges = structuredClone(flowStoreModule.useFlowStore.getState().edges);
  replaceParam(i2v.roles.denoise, 'vae', input('mutated_vae'));
  assert.match(graphBridge.getStudioGraphRunBlockingMessage(i2v.form), /graph changed/i);
  graphBridge.markStudioGraphDefinitionPending();
  assert.equal(graphBridge.syncStudioGraphDefinition(i2v.form), false);
  assert.equal(studioStoreModule.useStudioStore.getState().graphFinalization.status, 'pending');
  assert.equal(studioStoreModule.useStudioStore.getState().graphBinding.finalizationProof, undefined);
  assert.deepEqual(
    ledger(),
    sealedI2vEdges.map((item) => `${item.source}:${item.sourceHandle}->${item.target}:${item.targetHandle}`).sort(),
  );
  replaceParam(i2v.roles.denoise, 'vae', input('diffusers_auto_model'));
  graphBridge.markStudioGraphDefinitionPending();
  assert.equal(graphBridge.syncStudioGraphDefinition(i2v.form), true);
  assert.notDeepEqual(
    studioStoreModule.useStudioStore.getState().graphBinding.finalizationProof,
    sealedI2v.finalizationProof,
  );

  const segmentedRoute = buildFixture();
  replaceParam(segmentedRoute.roles.imageEmbeddings, 'route_state_out', output('route_alpha'));
  replaceParam(segmentedRoute.roles.imageEncode, 'route_state_in', input('route_alpha'));
  replaceParam(segmentedRoute.roles.imageEncode, 'route_state_out', output('route_beta'));
  replaceParam(segmentedRoute.roles.denoise, 'route_state_in', input('route_beta'));
  replaceParam(segmentedRoute.roles.denoise, 'route_state_out', output('route_gamma'));
  replaceParam(segmentedRoute.roles.decode, 'route_state_in', input('route_gamma'));
  graphBridge.markStudioGraphDefinitionPending();
  assert.equal(graphBridge.syncStudioGraphDefinition(segmentedRoute.form), false);
  assert.equal(studioStoreModule.useStudioStore.getState().graphFinalization.status, 'pending');
  assert.equal(studioStoreModule.useStudioStore.getState().graphBinding.finalizationProof, undefined);
  assert.equal(
    flowStoreModule.useFlowStore.getState().edges.length,
    0,
    'pairwise-valid route segments cannot mint three unrelated route identities',
  );

  const malformedContracts = [
    ['imageEmbeddings', 'image_embeds', { type: 'image_embeds', display: 'input' }],
    ['imageEncode', 'image_condition_latents', output(' video_condition_latents')],
    ['imageEncode', 'seed', scalar('slider')],
    ['loadImage', 'image', input('image')],
    ['denoise', 'route_state_out', output('')],
  ];
  for (const [role, field, param] of malformedContracts) {
    const malformedContract = buildFixture();
    replaceParam(malformedContract.roles[role], field, param);
    graphBridge.markStudioGraphDefinitionPending();
    assert.equal(
      graphBridge.syncStudioGraphDefinition(malformedContract.form),
      false,
      `${role}.${field} malformed type/display remains pending`,
    );
    assert.equal(studioStoreModule.useStudioStore.getState().graphBinding.finalizationProof, undefined);
    assert.equal(flowStoreModule.useFlowStore.getState().edges.length, 0);
  }

  const duplicateRole = buildFixture();
  graphBridge.markStudioGraphDefinitionPending();
  assert.equal(graphBridge.syncStudioGraphDefinition(duplicateRole.form), true);
  const duplicate = managedContractNode(
    'duplicate-hidden-image-embeddings',
    'imageEmbeddings',
    'modules.ModularDiffusers',
    'ImageEmbeddings',
    {},
  );
  flowStoreModule.useFlowStore.setState((state) => ({ nodes: [...state.nodes, duplicate] }));
  assert.match(
    graphBridge.getStudioGraphRunBlockingMessage(duplicateRole.form),
    /graph changed/i,
    'an unsealed duplicate modular-video role invalidates the proof',
  );
  graphBridge.markStudioGraphDefinitionPending();
  assert.equal(graphBridge.syncStudioGraphDefinition(duplicateRole.form), false);
  assert.equal(studioStoreModule.useStudioStore.getState().graphBinding.finalizationProof, undefined);

  const missingCoreMap = buildFixture();
  const deletedCoreNodes = { ...missingCoreMap.binding.nodes };
  delete deletedCoreNodes.imageEmbeddings;
  studioStoreModule.useStudioStore.setState({
    graphBinding: { ...missingCoreMap.binding, nodes: deletedCoreNodes },
  });
  graphBridge.markStudioGraphDefinitionPending();
  assert.equal(graphBridge.syncStudioGraphDefinition(missingCoreMap.form), false);
  assert.equal(studioStoreModule.useStudioStore.getState().graphBinding.finalizationProof, undefined);
  assert.equal(flowStoreModule.useFlowStore.getState().edges.length, 0);
  assert.match(graphBridge.getStudioGraphRunBlockingMessage(missingCoreMap.form), /route pending/i);

  studioStoreModule.useStudioStore.setState({
    graphBinding: {
      ...missingCoreMap.binding,
      nodes: { ...missingCoreMap.binding.nodes, imageEmbeddings: missingCoreMap.roles.denoise },
    },
  });
  graphBridge.markStudioGraphDefinitionPending();
  assert.equal(graphBridge.syncStudioGraphDefinition(missingCoreMap.form), false);
  assert.equal(studioStoreModule.useStudioStore.getState().graphBinding.finalizationProof, undefined);
  assert.equal(flowStoreModule.useFlowStore.getState().edges.length, 0);
  assert.match(graphBridge.getStudioGraphRunBlockingMessage(missingCoreMap.form), /route pending/i);

  const flf = buildFixture({ flf: true, omit: { role: 'imageEncode', field: 'last_image' } });
  flf.form.referenceImages = ['opening-from-form.png', 'ending-from-form.png'];
  graphBridge.markStudioGraphDefinitionPending();
  assert.equal(graphBridge.syncStudioGraphDefinition(flf.form), false);
  assert.equal(studioStoreModule.useStudioStore.getState().graphFinalization.status, 'pending');
  assert.equal(studioStoreModule.useStudioStore.getState().graphBinding.finalizationProof, undefined);
  assert.equal(flowStoreModule.useFlowStore.getState().edges.length, 0, 'partial FLF never falls back to I2V edges');
  replaceParam(flf.roles.imageEncode, 'last_image', input('image'));
  graphBridge.markStudioGraphDefinitionPending();
  assert.equal(graphBridge.syncStudioGraphDefinition(flf.form), true);
  const flfState = studioStoreModule.useStudioStore.getState();
  assert.equal(flfState.graphBinding.managedEdgeIds.length, 19);
  assert.match(flfState.graphBinding.finalizationProof.shapeKey, /\|loadLastImage$/);
  assert.ok(ledger().includes(`${flf.roles.loadLastImage}:image->${flf.roles.imageEmbeddings}:last_image`));
  assert.ok(ledger().includes(`${flf.roles.loadLastImage}:image->${flf.roles.imageEncode}:last_image`));
  assert.deepEqual(
    flowStoreModule.useFlowStore.getState().nodes.find((item) => item.id === flf.roles.loadImage).data.params.file
      .value,
    ['opening-from-form.png'],
    'the first-frame loader receives exactly the first selected image',
  );
  assert.equal(
    flowStoreModule.useFlowStore.getState().nodes.find((item) => item.id === flf.roles.loadLastImage).data.params.file
      .value,
    'ending-from-form.png',
    'the last-frame loader receives exactly the second selected image',
  );

  const flfNodeIds = new Set([flf.roles.loadLastImage]);
  const strippedNodes = { ...flfState.graphBinding.nodes };
  delete strippedNodes.loadLastImage;
  flowStoreModule.useFlowStore.setState((state) => ({
    nodes: state.nodes.filter((item) => !flfNodeIds.has(item.id)),
    edges: state.edges.filter((item) => !flfNodeIds.has(item.source) && !flfNodeIds.has(item.target)),
  }));
  studioStoreModule.useStudioStore.setState({
    graphBinding: {
      ...flfState.graphBinding,
      nodes: strippedNodes,
      managedNodeIds: flfState.graphBinding.managedNodeIds.filter((id) => !flfNodeIds.has(id)),
      managedEdgeIds: flowStoreModule.useFlowStore.getState().edges.map((item) => item.id),
      finalizationProof: undefined,
    },
  });
  graphBridge.markStudioGraphDefinitionPending();
  assert.equal(graphBridge.syncStudioGraphDefinition(flf.form), false);
  assert.equal(studioStoreModule.useStudioStore.getState().graphFinalization.status, 'pending');
  assert.equal(studioStoreModule.useStudioStore.getState().graphBinding.finalizationProof, undefined);
  assert.match(graphBridge.getStudioGraphRunBlockingMessage(flf.form), /route pending/i);

  const partialLast = managedContractNode('partial-last-only', 'loadLastImage', 'modules.Image', 'Load', {
    file: { type: 'string', value: ['ending-only.png'] },
    image: output('image'),
  });
  const partialLastBinding = {
    mode: flf.form.mode,
    modelType: flf.form.modelType,
    nodes: {},
    managedNodeIds: [partialLast.id],
    managedEdgeIds: [],
    fingerprint: flfState.graphBinding.fingerprint,
    createdAt: 99_999,
    updatedAt: 1,
  };
  flowStoreModule.useFlowStore.setState({ nodes: [partialLast], edges: [] });
  studioStoreModule.useStudioStore.setState({ graphBinding: partialLastBinding, graphFinalization: null });
  assert.equal(
    graphBridge.markStudioGraphDefinitionPending(),
    true,
    'a live managed ending-image role is Modular evidence even without its binding map or route edges',
  );
  assert.equal(graphBridge.syncStudioGraphDefinition(flf.form), false);
  assert.equal(studioStoreModule.useStudioStore.getState().graphFinalization.status, 'pending');
  assert.equal(studioStoreModule.useStudioStore.getState().graphBinding.finalizationProof, undefined);
  assert.equal(flowStoreModule.useFlowStore.getState().edges.length, 0);
  assert.match(graphBridge.getStudioGraphRunBlockingMessage(flf.form), /route pending/i);

  const replacementWanPipeline = managedContractNode(
    'replacement-standard-pipeline',
    'wanPipeline',
    'modules.DiffusersVideo',
    'LoadPipeline',
    {},
  );
  const replacementGenerate = managedContractNode(
    'replacement-standard-generate',
    'wanGenerate',
    'modules.DiffusersVideo',
    'Generate',
    {},
  );
  const replacementExport = managedContractNode(flf.roles.videoExport, 'videoExport', 'modules.Video', 'Export', {});
  const replacementRecipe = managedContractNode(
    'replacement-standard-recipe',
    'diffusersRecipe',
    'modules.DiffusersRuntime',
    'DiffusersExecutionRecipe',
    {},
  );
  const replacementQuantization = managedContractNode(
    'replacement-standard-quantization',
    'diffusersQuantization',
    'modules.DiffusersRuntime',
    'PipelineQuantizationConfigV2',
    {},
  );
  const replacementNodes = [
    replacementQuantization,
    replacementRecipe,
    replacementWanPipeline,
    replacementGenerate,
    replacementExport,
  ];
  flowStoreModule.useFlowStore.setState({ nodes: replacementNodes, edges: [] });
  studioStoreModule.useStudioStore.setState({
    graphBinding: {
      mode: flfState.graphBinding.mode,
      modelType: flfState.graphBinding.modelType,
      nodes: {
        diffusersQuantization: replacementQuantization.id,
        diffusersRecipe: replacementRecipe.id,
        wanPipeline: replacementWanPipeline.id,
        wanGenerate: replacementGenerate.id,
        videoExport: replacementExport.id,
      },
      managedNodeIds: replacementNodes.map((item) => item.id),
      managedEdgeIds: [],
      fingerprint: flfState.graphBinding.fingerprint,
      createdAt: flfState.graphBinding.createdAt,
      updatedAt: flfState.graphBinding.updatedAt,
    },
    graphFinalization: null,
  });
  assert.equal(
    graphBridge.markStudioGraphDefinitionPending(),
    false,
    'a distinct standard-video node group cannot inherit the prior Modular/FLF latch',
  );
  assert.equal(graphBridge.getStudioGraphRunBlockingMessage(flf.form), null);

  const standardForm = {
    ...flf.form,
    modelType: 'WanTI2VPipeline',
    mode: 'image_to_video',
  };
  assert.match(graphBridge.getStudioGraphShapeKey(standardForm), /wanPipeline\|wanGenerate\|videoExport/);
  assert.doesNotMatch(graphBridge.getStudioGraphShapeKey(standardForm), /imageEmbeddings|loadLastImage/);
  const bridgeSource = fs.readFileSync(path.join(ROOT, 'src', 'studio', 'graphBridge.ts'), 'utf8');
  const modularVideoObservationSource = bridgeSource.match(
    /function modularVideoGroupObserved[\s\S]*?\n\}\n\nfunction participatingRoles/,
  )?.[0];
  const modularVideoTopologySource = bridgeSource.match(
    /const MODULAR_VIDEO_I2V_EDGE_HANDLES[\s\S]*?\n\}\n\nfunction modularTopologyPending/,
  )?.[0];
  assert.ok(modularVideoObservationSource);
  assert.ok(modularVideoTopologySource);
  assert.doesNotMatch(modularVideoObservationSource, /Wan|modelType|repo|pipelineClass/);
  assert.doesNotMatch(modularVideoTopologySource, /Wan|modelType|repo|pipelineClass/);
});

test('managed graph entry points wait for finalization and Auto only rebuilds when graph shape changes', () => {
  const bridgeSource = fs.readFileSync(path.join(ROOT, 'src', 'studio', 'graphBridge.ts'), 'utf8');
  const e2eHooksSource = fs.readFileSync(path.join(ROOT, 'src', 'utils', 'e2eHooks.ts'), 'utf8');
  const runActionsSource = fs.readFileSync(path.join(ROOT, 'src', 'studio', 'useStudioRunActions.ts'), 'utf8');
  const topBarSource = fs.readFileSync(path.join(ROOT, 'src', 'components', 'TopBar.tsx'), 'utf8');
  const handleFieldSource = fs.readFileSync(path.join(ROOT, 'src', 'fields', 'HandleField.tsx'), 'utf8');
  const numberFieldSource = fs.readFileSync(path.join(ROOT, 'src', 'fields', 'NumberField.tsx'), 'utf8');
  const issuesDialogSource = fs.readFileSync(path.join(ROOT, 'src', 'components', 'RunIssuesDialog.tsx'), 'utf8');
  const createGraph = bridgeSource.match(
    /export async function createOrUpdateStudioGraph[\s\S]*?\n\}\n\nexport async function waitForStudioGraphFinalization/,
  )?.[0];
  const waitForFinalization = bridgeSource.match(
    /export async function waitForStudioGraphFinalization[\s\S]*?\n\}\n\nexport function getStudioGraphRunBlockingMessage/,
  )?.[0];
  const autoRunPreparation = runActionsSource.match(
    /export async function ensureStudioAutoPlanReadyForRun[\s\S]*?\n\}\n\ntype MissingInstallTarget/,
  )?.[0];
  const topBarResourceModeChange = topBarSource.match(
    /const handleResourceModeChange = \(mode: StudioResourceMode\) => \{[\s\S]*?\n  \};/,
  )?.[0];

  assert.ok(createGraph);
  assert.ok(waitForFinalization);
  assert.ok(autoRunPreparation);
  assert.ok(topBarResourceModeChange);
  assert.equal((createGraph.match(/await waitForStudioGraphFinalization/g) ?? []).length, 1);
  assert.match(createGraph, /finalizationTimeout = 15_000/);
  assert.match(createGraph, /waitForStudioGraphFinalization\(finalizationTimeout, context\)/);
  const galleryApplyTemplate = e2eHooksSource.slice(
    e2eHooksSource.indexOf('async function applyTemplate('),
    e2eHooksSource.indexOf('async function applyControlledWorkflowBlockForTest('),
  );
  const galleryApplySkeleton = e2eHooksSource.slice(
    e2eHooksSource.indexOf('async function applyTaskTemplateSkeleton('),
    e2eHooksSource.indexOf('async function applyTemplate('),
  );
  assert.ok(galleryApplyTemplate);
  assert.ok(galleryApplySkeleton);
  assert.match(galleryApplySkeleton, /ensureStudioAutoPlanReadyForRun\(context\)/);
  assert.match(galleryApplySkeleton, /GALLERY_GRAPH_FINALIZATION_TIMEOUT_MS/);
  assert.match(galleryApplyTemplate, /ensureStudioAutoPlanReadyForRun\(context\)/);
  assert.match(galleryApplyTemplate, /GALLERY_GRAPH_FINALIZATION_TIMEOUT_MS/);
  assert.ok(
    galleryApplyTemplate.indexOf('createOrUpdateStudioGraph') <
      galleryApplyTemplate.indexOf('ensureStudioAutoPlanReadyForRun'),
    'Gallery Auto target validation must run only after the initial loader graph exists.',
  );
  assert.match(
    galleryApplyTemplate,
    /waitForStudioGraphFinalization\(GALLERY_GRAPH_FINALIZATION_TIMEOUT_MS, context\)/,
  );
  assert.match(galleryApplyTemplate, /workflowContext: context/);
  assert.doesNotMatch(galleryApplyTemplate, /Graph preparation is still running/);
  assert.match(waitForFinalization, /status === 'pending'[\s\S]*scheduleStudioGraphFinalization/);
  assert.match(
    autoRunPreparation,
    /autoPlanIsReady\(currentPlan, currentForm\)[\s\S]*return true;[\s\S]*Non-toolbar entry points/,
  );
  assert.match(
    autoRunPreparation,
    /previousShapeKey !== getStudioGraphShapeKey\(nextForm\)[\s\S]*await createOrUpdateStudioGraph\(nextForm, context\)/,
  );
  assert.doesNotMatch(topBarResourceModeChange, /setStudioViewMode/);
  assert.match(topBarResourceModeChange, /previousShapeKey = getStudioGraphShapeKey/);
  assert.match(
    topBarResourceModeChange,
    /previousShapeKey !== getStudioGraphShapeKey\(nextForm\)[\s\S]*createOrUpdateStudioGraph\(nextForm, context\)/,
  );
  assert.match(handleFieldSource, /consumeAutomaticSignalFieldActionSuppression\(nodeId, fieldKey, signal\)/);
  assert.match(numberFieldSource, /<GraphControlInput[\s\S]*?id=\{inputId\}/);
  assert.match(issuesDialogSource, /setWorkflowFocusRequest\(\{[\s\S]*nodeId: null/);
  assert.match(
    issuesDialogSource,
    /item\.action === 'detach_graph'[\s\S]*detachManagedGraph\(\)[\s\S]*Detach invalid receipt/,
    'an invalid persisted proof has an explicit operator recovery action',
  );
});

test('Studio exposes a distinct visible install action for its exact missing model', () => {
  const runActionsSource = fs.readFileSync(path.join(ROOT, 'src', 'studio', 'useStudioRunActions.ts'), 'utf8');
  const studioReadinessSource = fs.readFileSync(path.join(ROOT, 'src', 'studio', 'useStudioReadiness.ts'), 'utf8');
  const studioPanelSource = fs.readFileSync(path.join(ROOT, 'src', 'components', 'StudioPanel.tsx'), 'utf8');

  assert.match(runActionsSource, /const \[isInstallingMissingModel, setIsInstallingMissingModel\] = useState\(false\)/);
  assert.match(runActionsSource, /await installHfModel\(missingInstallTarget\.repo, sid/);
  assert.match(studioReadinessSource, /revision: exactCapabilityRevision/);
  assert.match(studioReadinessSource, /files: selectedCapability\.downloadFiles/);
  assert.match(runActionsSource, /handleInstallMissingModel,[\s\S]*isInstallingMissingModel,/);
  assert.match(studioPanelSource, /data-testid="studio-install-missing-model"/);
  assert.match(studioPanelSource, /disabled=\{isWorking \|\| isInstallingMissingModel\}/);
  assert.match(studioPanelSource, /\{isInstallingMissingModel[\s\S]*'Installing model\.\.\.'/);
});

test('model selector applies only backend class and id filters to opaque installed models', () => {
  const installed = [
    {
      id: 'org/opaque-alpha',
      class_names: ['ClassAlpha'],
      installed: true,
      complete: true,
    },
    {
      id: 'org/opaque-beta',
      class_names: ['ClassBeta'],
      installed: true,
      complete: true,
    },
    {
      id: 'org/opaque-incomplete',
      class_names: ['ClassAlpha'],
      installed: false,
      complete: false,
    },
    {
      id: 'another/installed-model',
      class_names: ['ClassGamma'],
    },
  ];

  assert.deepEqual(
    modelSelection.compatibleInstalledHubModels({
      classNameFilter: ['ClassAlpha'],
      idFilter: '^org/',
      items: installed,
    }),
    ['org/opaque-alpha'],
  );
  assert.deepEqual(
    modelSelection.compatibleInstalledHubModels({
      items: installed,
    }),
    ['another/installed-model', 'org/opaque-alpha', 'org/opaque-beta'],
  );
  assert.deepEqual(
    modelSelection.compatibleInstalledHubModels({
      classNameFilter: '[invalid',
      items: installed,
    }),
    [],
  );
  assert.deepEqual(
    modelSelection.compatibleInstalledHubModels({
      idFilter: '[invalid',
      items: installed,
    }),
    [],
  );
  for (const invalidFilter of [{}, 42, ['ClassAlpha', 42], ['']]) {
    assert.deepEqual(
      modelSelection.compatibleInstalledHubModels({
        classNameFilter: invalidFilter,
        items: installed,
      }),
      [],
    );
  }
  for (const invalidFilter of [{}, 42, ['org/opaque-alpha', 42], ['']]) {
    assert.deepEqual(
      modelSelection.compatibleInstalledHubModels({
        idFilter: invalidFilter,
        items: installed,
      }),
      [],
    );
  }
  assert.deepEqual(
    modelSelection.compatibleInstalledHubModels({
      idFilter: ['org/opaque-beta', 'org/opaque-alpha'],
      items: installed,
    }),
    ['org/opaque-alpha', 'org/opaque-beta'],
  );
  for (const noFilter of [undefined, null, '', '   ', []]) {
    assert.deepEqual(
      modelSelection.compatibleInstalledHubModels({
        classNameFilter: noFilter,
        idFilter: noFilter,
        items: installed,
      }),
      ['another/installed-model', 'org/opaque-alpha', 'org/opaque-beta'],
    );
  }
  assert.deepEqual(
    modelSelection.compatibleInstalledLocalModels({
      idFilter: 'alpha$',
      items: ['local/opaque-beta', 'local/opaque-alpha', 'local/opaque-alpha'],
    }),
    ['local/opaque-alpha'],
  );
  assert.deepEqual(
    modelSelection.compatibleInstalledLocalModels({
      classNameFilter: ['ClassAlpha'],
      idFilter: 'alpha$',
      items: ['local/opaque-beta', 'local/opaque-alpha'],
    }),
    [],
  );
  assert.deepEqual(
    modelSelection.compatibleInstalledLocalModels({
      idFilter: '[invalid',
      items: ['local/opaque-alpha'],
    }),
    [],
  );
  assert.deepEqual(
    modelSelection.compatibleInstalledLocalModels({
      idFilter: ['local/opaque-beta'],
      items: ['local/opaque-alpha', 'local/opaque-beta'],
    }),
    ['local/opaque-beta'],
  );
  for (const invalidFilter of [{}, 42, ['local/opaque-alpha', 42], ['']]) {
    assert.deepEqual(
      modelSelection.compatibleInstalledLocalModels({
        idFilter: invalidFilter,
        items: ['local/opaque-alpha'],
      }),
      [],
    );
  }
  for (const noFilter of [undefined, null, '', '   ', []]) {
    assert.deepEqual(
      modelSelection.compatibleInstalledLocalModels({
        classNameFilter: noFilter,
        items: ['local/opaque-beta', 'local/opaque-alpha'],
      }),
      ['local/opaque-alpha', 'local/opaque-beta'],
    );
  }
  for (const invalidClassFilter of [{}, 42, ['ClassAlpha', 42], ['']]) {
    assert.deepEqual(
      modelSelection.compatibleInstalledLocalModels({
        classNameFilter: invalidClassFilter,
        items: ['local/opaque-alpha'],
      }),
      [],
    );
  }

  for (const absentFilter of [undefined, null, {}, { hub: null, local: null }, { hub: {}, local: {} }]) {
    assert.deepEqual(modelSelection.parseModelSelectionFilters(absentFilter), {
      hub: { valid: true },
      local: { valid: true },
    });
  }
  for (const invalidRoot of [[], 42, 'hub']) {
    const parsed = modelSelection.parseModelSelectionFilters(invalidRoot);
    assert.deepEqual(parsed, { hub: { valid: false }, local: { valid: false } });
    assert.deepEqual(
      modelSelection.compatibleInstalledHubModels({
        ...parsed.hub,
        filterValid: parsed.hub.valid,
        items: installed,
      }),
      [],
    );
    assert.deepEqual(
      modelSelection.compatibleInstalledLocalModels({
        ...parsed.local,
        filterValid: parsed.local.valid,
        items: ['local/opaque-alpha'],
      }),
      [],
    );
  }
  for (const invalidHub of [[], 42, 'hub']) {
    const parsed = modelSelection.parseModelSelectionFilters({ hub: invalidHub });
    assert.deepEqual(parsed, {
      hub: { valid: false },
      local: { valid: true },
    });
    assert.deepEqual(
      modelSelection.compatibleInstalledHubModels({ filterValid: parsed.hub.valid, items: installed }),
      [],
    );
    assert.deepEqual(
      modelSelection.compatibleInstalledLocalModels({
        filterValid: parsed.local.valid,
        items: ['local/opaque-alpha'],
      }),
      ['local/opaque-alpha'],
    );
  }
  for (const invalidLocal of [[], 42, 'local']) {
    const parsed = modelSelection.parseModelSelectionFilters({ local: invalidLocal });
    assert.deepEqual(parsed, {
      hub: { valid: true },
      local: { valid: false },
    });
    assert.deepEqual(modelSelection.compatibleInstalledHubModels({ filterValid: parsed.hub.valid, items: installed }), [
      'another/installed-model',
      'org/opaque-alpha',
      'org/opaque-beta',
    ]);
    assert.deepEqual(
      modelSelection.compatibleInstalledLocalModels({
        filterValid: parsed.local.valid,
        items: ['local/opaque-alpha'],
      }),
      [],
    );
  }
  const parsedFilters = modelSelection.parseModelSelectionFilters({
    hub: { className: ['ClassAlpha'], id: '^org/' },
    local: { id: 'opaque-alpha$' },
  });
  assert.deepEqual(parsedFilters, {
    hub: { className: ['ClassAlpha'], id: '^org/', valid: true },
    local: { id: 'opaque-alpha$', valid: true },
  });
});

function customModelFieldFixture(component = 'image_annotator') {
  const field = `source__${component}__repo`;
  const pinField = `source__${component}__revision`;
  const repo = 'component-owner/reviewed-model';
  const revision = 'b'.repeat(40);
  const owner = node('component-loader');
  owner.data.module = 'custom.ReviewedBlock';
  owner.data.action = 'LoadModels';
  owner.data.params = {
    [field]: { display: 'modelselect', value: { source: 'hub', value: repo } },
    [pinField]: { type: 'string', value: revision },
    revision: { type: 'string', value: 'a'.repeat(40) },
  };
  flowStoreModule.useFlowStore.setState({ nodes: [owner], edges: [] });
  return {
    owner,
    repo,
    revision,
    field,
    pinField,
    props: {
      nodeId: owner.id,
      fieldKey: field,
      module: owner.data.module,
      action: owner.data.action,
    },
  };
}

test('custom component Install forwards its own immutable sibling pin, not a base revision', async () => {
  const fixture = customModelFieldFixture();
  const calls = [];
  await modelFieldInstall.installModelField(fixture.props, fixture.repo, 'test-session', async (...args) =>
    calls.push(args),
  );
  assert.deepEqual(calls, [[fixture.repo, 'test-session', { revision: fixture.revision }]]);
});

test('another cached revision cannot hide the custom component exact-pin Install action', () => {
  const fixture = customModelFieldFixture();
  assert.equal(
    modelFieldInstall.modelFieldIsInstalled(fixture.props, fixture.repo, [
      {
        id: fixture.repo,
        installed: true,
        complete: true,
        planned_revision: 'c'.repeat(40),
      },
    ]),
    false,
  );
});

test('custom component Install reads the current sibling and keeps independent components separate', async () => {
  const fixture = customModelFieldFixture();
  const otherField = 'source__processor__repo';
  const otherRevision = 'd'.repeat(40);
  flowStoreModule.useFlowStore.getState().setParam(fixture.owner.id, fixture.pinField, 'c'.repeat(40));
  const current = flowStoreModule.useFlowStore.getState().nodes[0];
  flowStoreModule.useFlowStore.setState({
    nodes: [
      {
        ...current,
        data: {
          ...current.data,
          params: {
            ...current.data.params,
            [otherField]: { display: 'modelselect', value: { source: 'hub', value: fixture.repo } },
            source__processor__revision: { value: otherRevision },
          },
        },
      },
    ],
  });
  const before = structuredClone(flowStoreModule.useFlowStore.getState().nodes);
  const calls = [];
  const install = async (...args) => calls.push(args);
  await modelFieldInstall.installModelField(fixture.props, fixture.repo, null, install);
  await modelFieldInstall.installModelField({ ...fixture.props, fieldKey: otherField }, fixture.repo, null, install);
  assert.deepEqual(calls, [
    [fixture.repo, null, { revision: 'c'.repeat(40) }],
    [fixture.repo, null, { revision: otherRevision }],
  ]);
  assert.deepEqual(
    flowStoreModule.useFlowStore.getState().nodes,
    before,
    'install inspection must not rewrite authored sources',
  );
});

test('custom component Install rejects absent, mutable, malformed and default-only revision pins', () => {
  for (const revisionParam of [
    undefined,
    {},
    { value: '' },
    { value: 'main' },
    { value: 'A'.repeat(40) },
    { value: ` ${'a'.repeat(40)}` },
    { value: { value: 'a'.repeat(40) } },
    { value: 123 },
    { default: 'a'.repeat(40) },
  ]) {
    const fixture = customModelFieldFixture();
    if (revisionParam === undefined) delete fixture.owner.data.params[fixture.pinField];
    else fixture.owner.data.params[fixture.pinField] = revisionParam;
    let calls = 0;
    assert.throws(
      () =>
        modelFieldInstall.installModelField(fixture.props, fixture.repo, null, () => {
          calls += 1;
        }),
      /exact lowercase 40-character revision/,
    );
    assert.equal(calls, 0);
    assert.equal(
      modelFieldInstall.modelFieldIsInstalled(fixture.props, fixture.repo, [{ id: fixture.repo, installed: true }]),
      false,
    );
  }
});

test('custom component Install rejects connected or dynamically supplied pins even with a stored fallback', () => {
  for (const supplied of [
    { isConnected: true },
    { sourceId: 'upstream' },
    { sourceKey: 'value' },
    { signal: { direction: 'input', value: 'a'.repeat(40) } },
  ]) {
    const fixture = customModelFieldFixture();
    Object.assign(fixture.owner.data.params[fixture.pinField], supplied);
    assert.throws(
      () =>
        modelFieldInstall.installModelField(fixture.props, fixture.repo, null, () => assert.fail('must not install')),
      /literal component repository and revision/,
    );
  }
  for (const field of ['source__image_annotator__repo', 'source__image_annotator__revision']) {
    const fixture = customModelFieldFixture();
    flowStoreModule.useFlowStore.setState({
      edges: [edge('connected', 'value-node', fixture.owner.id, 'output', field)],
    });
    assert.throws(
      () =>
        modelFieldInstall.installModelField(fixture.props, fixture.repo, null, () => assert.fail('must not install')),
      /literal component repository and revision/,
    );
  }
});

test('custom component Install verifies pins through a real created V2 Block and its public/crossing connections', async () => {
  const creation = await server.ssrLoadModule('/src/studio/userBlockCreationV2.ts');
  const runtime = await server.ssrLoadModule('/src/studio/blockRuntimeV2.ts');
  for (const connected of [false, 'public', 'crossing', 'internal']) {
    const fixture = customModelFieldFixture();
    fixture.owner.selected = true;
    fixture.owner.data.params[fixture.field].type = 'string';
    const valueNode = node('value-node', 0, 0, { params: { output: { display: 'output', type: 'string' } } });
    valueNode.selected = true;
    const draft = userBlocksModule.createUserBlockFromSelection(
      {
        nodes: connected === 'internal' ? [fixture.owner, valueNode] : [fixture.owner],
        edges:
          connected === 'internal'
            ? [edge('internal-pin', valueNode.id, fixture.owner.id, 'output', fixture.pinField)]
            : [],
      },
      'Pinned components',
    );
    assert.equal(draft.ok, true);
    const prepared = creation.prepareUserBlockCreationV2(draft, draft.block);
    const root = prepared.graph.nodes.find((node) => node.data.blockInstanceV2);
    let instance = root.data.blockInstanceV2;
    const modelControl = instance.effectiveInterface.controls.find(
      (control) => control.binding.fieldId === fixture.field,
    );
    assert.ok(modelControl);
    flowStoreModule.useFlowStore.setState(prepared.graph);
    assert.throws(
      () =>
        modelFieldInstall.installModelField(
          {
            nodeId: root.id,
            module: root.data.module,
            action: root.data.action,
            fieldKey: modelControl.controlId,
          },
          fixture.repo,
          null,
          () => assert.fail('must not install'),
        ),
      /Expand this Block/,
    );
    const semanticId = instance.effectiveGraph.nodes.find(
      (node) => node.data.module === fixture.owner.data.module,
    ).nodeId;
    instance = runtime.replaceBlockEffectiveInterfaceV2(instance, {
      controls: instance.effectiveInterface.controls,
      boundary: {
        ...instance.effectiveInterface.boundary,
        inputs: [
          {
            portId: 'revision-in',
            label: 'Revision',
            valueType: 'string',
            required: false,
            binding: { nodeId: semanticId, fieldOrPortId: fixture.pinField },
          },
        ],
      },
    });
    instance = runtime.setBlockPresentationV2(instance, { expanded: true });
    const graph = runtime.materializeBlockProjectionV2(runtime.createBlockRootNodeV2(instance));
    const projected = graph.nodes.find((node) => node.data.blockProjectionNodeId === semanticId);
    assert.ok(projected.data.params[fixture.field]);
    const visibleModelFields = Object.entries(projected.data.params).filter(
      ([, field]) => field.display === 'modelselect' && !field.hidden,
    );
    assert.equal(
      visibleModelFields.length,
      1,
      'exercise the actual visible model control, not only a hidden backing field',
    );
    if (connected && connected !== 'internal') {
      graph.nodes.push(valueNode);
      graph.edges.push(
        edge(
          'outside-pin',
          valueNode.id,
          instance.instanceId,
          'output',
          connected === 'public' ? 'revision-in' : `block-crossing:input:${semanticId}:${fixture.pinField}`,
        ),
      );
    }
    flowStoreModule.useFlowStore.setState(graph);
    const props = { ...fixture.props, nodeId: projected.id, fieldKey: visibleModelFields[0][0] };
    const calls = [];
    if (connected) {
      assert.throws(
        () => modelFieldInstall.installModelField(props, fixture.repo, null, () => assert.fail('must not install')),
        /literal component repository and revision/,
      );
    } else {
      await modelFieldInstall.installModelField(props, fixture.repo, null, async (...args) => calls.push(args));
      assert.deepEqual(calls, [[fixture.repo, null, { revision: fixture.revision }]]);
    }
  }
});

test('custom component Install rejects stale repository, owner and workflow controls', () => {
  const fixture = customModelFieldFixture();
  assert.throws(
    () =>
      modelFieldInstall.installModelField(fixture.props, 'other/repository', null, () =>
        assert.fail('must not install'),
      ),
    /component repository changed/,
  );
  assert.throws(
    () =>
      modelFieldInstall.installModelField({ ...fixture.props, module: 'custom.Other' }, fixture.repo, null, () =>
        assert.fail('must not install'),
      ),
    /model field changed/,
  );
  const context = studioStoreModule.captureWorkflowOperationContext();
  studioStoreModule.useStudioStore.setState({ activeWorkflowTabId: 'different-workflow' });
  assert.throws(
    () =>
      modelFieldInstall.installModelField({ ...fixture.props, workflowContext: context }, fixture.repo, null, () =>
        assert.fail('must not install'),
      ),
    /workflow changed/,
  );
});

test('custom component Install asks to expand a collapsed legacy control instead of guessing its pin', () => {
  const fixture = customModelFieldFixture();
  fixture.owner.selected = true;
  const draft = userBlocksModule.createUserBlockFromSelection(
    { nodes: [fixture.owner], edges: [] },
    'Legacy component',
  );
  assert.equal(draft.ok, true);
  const control = draft.block.exposedParams.find((item) => item.paramKey === fixture.field);
  assert.ok(control);
  flowStoreModule.useFlowStore.setState({ nodes: [draft.blockNode], edges: [] });
  assert.throws(
    () =>
      modelFieldInstall.installModelField(
        { ...fixture.props, nodeId: draft.blockNode.id, fieldKey: control.id },
        fixture.repo,
        null,
        () => assert.fail('must not install'),
      ),
    /Expand this Block/,
  );
});

test('nested legacy component controls require expansion rather than an unpinned fallback', () => {
  const fixture = customModelFieldFixture();
  fixture.owner.selected = true;
  const inner = userBlocksModule.createUserBlockFromSelection({ nodes: [fixture.owner], edges: [] }, 'Legacy inner');
  assert.equal(inner.ok, true);
  inner.blockNode.selected = true;
  const outer = userBlocksModule.createUserBlockFromSelection({ nodes: [inner.blockNode], edges: [] }, 'Legacy outer');
  assert.equal(outer.ok, true);
  const control = outer.block.exposedParams.find(
    (item) => item.display === 'modelselect' || outer.blockNode.data.params[item.id]?.display === 'modelselect',
  );
  assert.ok(control);
  flowStoreModule.useFlowStore.setState({ nodes: [outer.blockNode], edges: [] });
  const props = {
    nodeId: outer.blockNode.id,
    fieldKey: control.id,
    module: outer.blockNode.data.module,
    action: outer.blockNode.data.action,
  };
  assert.throws(
    () => modelFieldInstall.installModelField(props, fixture.repo, null, () => assert.fail('must not install')),
    /Expand this Block/,
  );
  assert.equal(
    modelFieldInstall.modelFieldIsInstalled(props, fixture.repo, [{ id: fixture.repo, installed: true }]),
    false,
  );
});

test('ordinary collapsed V2 model controls keep their catalog install and installed visibility', async () => {
  const creation = await server.ssrLoadModule('/src/studio/userBlockCreationV2.ts');
  const owner = node('ordinary-model', 0, 0, {
    params: {
      model: { display: 'modelselect', type: 'string', value: { source: 'hub', value: 'owner/ordinary-model' } },
    },
  });
  owner.selected = true;
  owner.data.module = 'custom.OrdinaryNode';
  owner.data.action = 'LoadOther';
  const draft = userBlocksModule.createUserBlockFromSelection({ nodes: [owner], edges: [] }, 'Ordinary model');
  assert.equal(draft.ok, true);
  const graph = creation.prepareUserBlockCreationV2(draft, draft.block).graph;
  const root = graph.nodes.find((node) => node.data.blockInstanceV2);
  const control = root.data.blockInstanceV2.effectiveInterface.controls.find(
    (item) => item.binding.fieldId === 'model',
  );
  flowStoreModule.useFlowStore.setState(graph);
  const props = { nodeId: root.id, module: root.data.module, action: root.data.action, fieldKey: control.controlId };
  const calls = [];
  await modelFieldInstall.installModelField(props, 'owner/ordinary-model', null, async (...args) => calls.push(args));
  assert.deepEqual(calls, [['owner/ordinary-model', null]]);
  assert.equal(
    modelFieldInstall.modelFieldIsInstalled(props, 'owner/ordinary-model', [
      { id: 'owner/ordinary-model', installed: true },
    ]),
    true,
  );
  const originalBinding = structuredClone(control.binding);
  const originalMirrors = control.mirrorBindings;
  for (const malformed of [undefined, {}, { nodeId: '', fieldId: 'model' }]) {
    control.binding = malformed;
    assert.throws(
      () =>
        modelFieldInstall.installModelField(props, 'owner/ordinary-model', null, () => assert.fail('must not install')),
      /Expand this Block/,
    );
    assert.equal(
      modelFieldInstall.modelFieldIsInstalled(props, 'owner/ordinary-model', [
        { id: 'owner/ordinary-model', installed: true },
      ]),
      false,
    );
  }
  control.binding = originalBinding;
  control.mirrorBindings = {};
  assert.throws(
    () =>
      modelFieldInstall.installModelField(props, 'owner/ordinary-model', null, () => assert.fail('must not install')),
    /Expand this Block/,
  );
  control.mirrorBindings = originalMirrors;
});

test('nested created V2 component model aliases cannot fall through to an unpinned install', async () => {
  const creation = await server.ssrLoadModule('/src/studio/userBlockCreationV2.ts');
  const runtime = await server.ssrLoadModule('/src/studio/blockRuntimeV2.ts');
  const fixture = customModelFieldFixture();
  fixture.owner.selected = true;
  fixture.owner.data.params[fixture.field].type = 'string';
  const innerDraft = userBlocksModule.createUserBlockFromSelection(
    { nodes: [fixture.owner], edges: [] },
    'Inner components',
  );
  assert.equal(innerDraft.ok, true);
  const inner = creation
    .prepareUserBlockCreationV2(innerDraft, innerDraft.block)
    .graph.nodes.find((node) => node.data.blockInstanceV2);
  inner.selected = true;
  const outerDraft = userBlocksModule.createUserBlockFromSelection({ nodes: [inner], edges: [] }, 'Outer components');
  assert.equal(outerDraft.ok, true);
  const outer = creation
    .prepareUserBlockCreationV2(outerDraft, outerDraft.block)
    .graph.nodes.find((node) => node.data.blockInstanceV2);
  const instance = runtime.setBlockPresentationV2(outer.data.blockInstanceV2, { expanded: true });
  const graph = runtime.materializeBlockProjectionV2(runtime.createBlockRootNodeV2(instance));
  const aliases = graph.nodes.flatMap((node) =>
    Object.entries(node.data.params ?? {})
      .filter(([field, param]) => field.startsWith('block-') && param.display === 'modelselect' && !param.hidden)
      .map(([field]) => ({ nodeId: node.id, module: node.data.module, action: node.data.action, fieldKey: field })),
  );
  assert.ok(aliases.length, 'exercise a real visible projected container alias');
  flowStoreModule.useFlowStore.setState(graph);
  for (const props of aliases) {
    const calls = [];
    assert.throws(
      () => modelFieldInstall.installModelField(props, fixture.repo, null, (...args) => calls.push(args)),
      /Expand this Block|component revision/,
    );
    assert.deepEqual(calls, []);
    assert.equal(
      modelFieldInstall.modelFieldIsInstalled(props, fixture.repo, [{ id: fixture.repo, installed: true }]),
      false,
    );
  }
});

async function nestedModelControlFixture(owner, localSurface) {
  const creation = await server.ssrLoadModule('/src/studio/userBlockCreationV2.ts');
  const runtime = await server.ssrLoadModule('/src/studio/blockRuntimeV2.ts');
  owner.selected = true;
  owner.data.params.test_input = { display: 'input', type: 'string' };
  const innerDraft = userBlocksModule.createUserBlockFromSelection({ nodes: [owner], edges: [] }, 'Inner model');
  assert.equal(innerDraft.ok, true);
  const inner = creation
    .prepareUserBlockCreationV2(innerDraft, innerDraft.block)
    .graph.nodes.find((item) => item.data.blockInstanceV2);
  let instance = inner.data.blockInstanceV2;
  let containerId;
  if (localSurface) {
    inner.selected = true;
    const sibling = node('composition-sibling', 300, 0, { params: { output: { display: 'output', type: 'string' } } });
    sibling.selected = true;
    const input = instance.effectiveInterface.boundary.inputs.find(
      (port) => port.binding.fieldOrPortId === 'test_input',
    );
    assert.ok(input);
    const outerDraft = creation.createUserBlockDraftV2(
      {
        nodes: [inner, sibling],
        edges: [
          {
            id: 'composition-wire',
            source: sibling.id,
            sourceHandle: 'output',
            target: inner.id,
            targetHandle: input.portId,
          },
        ],
      },
      [],
    );
    assert.equal(outerDraft.ok, true, JSON.stringify(outerDraft));
    const outer = creation
      .prepareUserBlockCreationV2(outerDraft, outerDraft.block)
      .graph.nodes.find((item) => item.data.blockInstanceV2);
    instance = outer.data.blockInstanceV2;
    containerId = instance.effectiveGraph.nodes.find((item) => item.containerInterface)?.nodeId;
    assert.ok(containerId, 'normal composition retains the embedded Block interface');
  } else {
    // Use the same structural-edit functions as native graph edits; no fabricated Block hash or alias.
    containerId = 'ordinary-container';
    instance = runtime.addBlockEffectiveGraphNodeV2(instance, {
      nodeId: containerId,
      nodeType: 'group',
      data: { label: 'Nested group', params: {} },
    });
    instance = runtime.replaceBlockEffectiveGraphV2(instance, {
      ...instance.effectiveGraph,
      nodes: instance.effectiveGraph.nodes.map((item) =>
        item.nodeId === owner.id ? { ...item, parentNodeId: containerId } : item,
      ),
    });
  }
  instance = runtime.setBlockPresentationV2(instance, { expanded: true, collapsedContainerNodeIds: [containerId] });
  const graph = runtime.materializeBlockProjectionV2(runtime.createBlockRootNodeV2(instance));
  const prefix = localSurface ? 'block-local-control:' : 'block-control:';
  const aliases = graph.nodes.flatMap((item) =>
    Object.entries(item.data.params ?? {})
      .filter(([field, param]) => field.startsWith(prefix) && param.display === 'modelselect' && !param.hidden)
      .map(([field]) => ({ nodeId: item.id, module: item.data.module, action: item.data.action, fieldKey: field })),
  );
  assert.ok(aliases.length, `normal projection creates visible ${prefix} aliases`);
  flowStoreModule.useFlowStore.setState(graph);
  return { graph, aliases };
}

for (const localSurface of [false, true]) {
  test(`nested V2 ${localSurface ? 'local-container' : 'root-bound'} model aliases preserve ordinary catalog behavior`, async () => {
    const owner = node('ordinary-nested-model', 0, 0, {
      params: {
        model: { display: 'modelselect', type: 'string', value: { source: 'hub', value: 'owner/ordinary-model' } },
      },
    });
    owner.data.module = 'custom.OrdinaryNode';
    owner.data.action = 'LoadOther';
    const { graph, aliases } = await nestedModelControlFixture(owner, localSurface);
    const before = structuredClone(graph);
    for (const props of aliases) {
      const calls = [];
      await modelFieldInstall.installModelField(props, 'owner/ordinary-model', null, async (...args) =>
        calls.push(args),
      );
      assert.deepEqual(calls, [['owner/ordinary-model', null]]);
      assert.equal(
        modelFieldInstall.modelFieldIsInstalled(props, 'owner/ordinary-model', [
          { id: 'owner/ordinary-model', installed: true },
        ]),
        true,
      );
    }
    assert.deepEqual(flowStoreModule.useFlowStore.getState().nodes, before.nodes);
  });

  test(`nested V2 ${localSurface ? 'local-container' : 'root-bound'} component aliases fail closed with malformed ownership`, async () => {
    const fixture = customModelFieldFixture();
    fixture.owner.data.params[fixture.field].type = 'string';
    const { graph, aliases } = await nestedModelControlFixture(fixture.owner, localSurface);
    for (const props of aliases) {
      const calls = [];
      assert.throws(
        () => modelFieldInstall.installModelField(props, fixture.repo, null, (...args) => calls.push(args)),
        /Expand this Block/,
      );
      assert.deepEqual(calls, []);
      assert.equal(
        modelFieldInstall.modelFieldIsInstalled(props, fixture.repo, [{ id: fixture.repo, installed: true }]),
        false,
      );
      const param = graph.nodes.find((item) => item.id === props.nodeId).data.params[props.fieldKey];
      const meta = localSurface ? param.fieldOptions.blockContainerControlV1 : param.fieldOptions.blockBindingV2;
      const ownerId = meta.ownerId;
      meta.ownerId = 'wrong-instance';
      assert.throws(
        () => modelFieldInstall.installModelField(props, fixture.repo, null, () => assert.fail('must not install')),
        /Expand this Block/,
      );
      meta.ownerId = ownerId;
      const metadataKey = localSurface ? 'blockContainerControlV1' : 'blockBindingV2';
      delete param.fieldOptions[metadataKey];
      assert.throws(
        () => modelFieldInstall.installModelField(props, fixture.repo, null, () => assert.fail('must not install')),
        /Expand this Block/,
      );
      param.fieldOptions[metadataKey] = meta;
    }
    const root = graph.nodes.find((item) => item.data.blockInstanceV2);
    const container = root.data.blockInstanceV2.effectiveGraph.nodes.find((item) => item.nodeType === 'group');
    assert.ok(container);
    container.parentNodeId = container.nodeId;
    assert.throws(
      () => modelFieldInstall.installModelField(aliases[0], fixture.repo, null, () => assert.fail('must not install')),
      /Cyclic|Expand this Block/,
    );
    assert.equal(
      modelFieldInstall.modelFieldIsInstalled(aliases[0], fixture.repo, [{ id: fixture.repo, installed: true }]),
      false,
    );
  });
}

test('custom component Install rejects malformed Hub choices and stale custom-owner metadata', () => {
  const fixture = customModelFieldFixture();
  for (const choice of [
    null,
    'owner/model',
    { source: 'local', value: fixture.repo },
    { source: 'hub', value: null },
  ]) {
    fixture.owner.data.params[fixture.field].value = choice;
    assert.throws(
      () =>
        modelFieldInstall.installModelField(fixture.props, fixture.repo, null, () => assert.fail('must not install')),
      /component repository changed/,
    );
  }
  fixture.owner.data.params[fixture.field].value = { source: 'hub', value: fixture.repo };
  for (const module of [null, {}, 'custom.OtherOwner']) {
    fixture.owner.data.module = module;
    assert.throws(
      () =>
        modelFieldInstall.installModelField(fixture.props, fixture.repo, null, () => assert.fail('must not install')),
      /model field changed/,
    );
  }
});

test('custom component cache visibility requires exact positive revision evidence', () => {
  const fixture = customModelFieldFixture();
  for (const record of [
    { id: fixture.repo, installed: true },
    { id: fixture.repo, complete: true },
    { id: fixture.repo, planned_revision: fixture.revision },
    { id: fixture.repo, complete: false, installed: false, planned_revision: fixture.revision },
    { id: fixture.repo, installed: true, complete: true, repair_required: true, planned_revision: fixture.revision },
  ]) {
    assert.equal(modelFieldInstall.modelFieldIsInstalled(fixture.props, fixture.repo, [record]), false);
  }
  assert.equal(
    modelFieldInstall.modelFieldIsInstalled(fixture.props, fixture.repo, [
      {
        id: fixture.repo,
        installed: true,
        complete: true,
        planned_revision: fixture.revision,
      },
    ]),
    true,
  );
  flowStoreModule.useFlowStore.getState().setParam(fixture.owner.id, fixture.pinField, 'c'.repeat(40));
  assert.equal(
    modelFieldInstall.modelFieldIsInstalled(fixture.props, fixture.repo, [
      {
        id: fixture.repo,
        installed: true,
        complete: true,
        planned_revision: fixture.revision,
      },
    ]),
    false,
    'changing only the sibling revision must expose Install again',
  );
});

test('ordinary unpinned model fields retain their existing catalog install and cache behavior', async () => {
  for (const [module, action, field] of [
    ['modules.DiffusersImage', 'LoadPipeline', 'model_id'],
    ['custom.OrdinaryNode', 'LoadOther', 'model'],
    ['modules.ModularDiffusers', 'AutoModelLoader', 'model_id'],
  ]) {
    const owner = node('ordinary-loader');
    Object.assign(owner.data, {
      module,
      action,
      params: { [field]: { display: 'modelselect', value: { source: 'hub', value: 'owner/model' } } },
    });
    flowStoreModule.useFlowStore.setState({ nodes: [owner], edges: [] });
    const props = { nodeId: owner.id, fieldKey: field, module, action };
    const calls = [];
    await modelFieldInstall.installModelField(props, 'owner/model', null, async (...args) => calls.push(args));
    assert.deepEqual(calls, [['owner/model', null]]);
    assert.equal(modelFieldInstall.modelFieldIsInstalled(props, 'owner/model', [{ id: 'owner/model' }]), true);
    assert.equal(
      modelFieldInstall.modelFieldIsInstalled(props, 'owner/model', [{ id: 'owner/model', installed: false }]),
      false,
    );
  }
});

test('model selector contains no client-owned model-family inference', () => {
  const selectionSource = fs.readFileSync(path.join(ROOT, 'src', 'studio', 'modelSelection.ts'), 'utf8');
  const fieldSource = fs.readFileSync(path.join(ROOT, 'src', 'fields', 'ModelSelectField.tsx'), 'utf8');
  assert.doesNotMatch(selectionSource, /ModelFamilyHint|modelFamilyHint|connectedModelFamilyHint/);
  assert.doesNotMatch(fieldSource, /getProfileForForm|useStudioStore|connectedModelFamilyHint|modelFamilyHint/);
  assert.match(fieldSource, /parseModelSelectionFilters\(props\.fieldOptions\?\.filter\)/);
  assert.match(fieldSource, /filterValid: hubFilter\.valid/);
  assert.match(fieldSource, /filterValid: localFilter\.valid/);
});

test('model selector subscribes to discovered indexes and preserves the selected value during refresh', () => {
  const source = fs.readFileSync(path.join(ROOT, 'src', 'fields', 'ModelSelectField.tsx'), 'utf8');
  assert.doesNotMatch(source, /useNodesStore\.getState\(\)/);
  assert.match(source, /hfCache: state\.hfCache/);
  assert.match(source, /localModels: state\.localModels/);
  assert.match(source, /await installModelField\(props, currentModelId, sid, installHfModel\)/);
  assert.match(source, /modelFieldIsInstalled\(props, currentModelId, hfCache, fieldGraph\)/);
  const refreshBody = source.match(/const handleRefresh = async \(\) => \{[\s\S]*?\n  \};/)?.[0] ?? '';
  assert.doesNotMatch(refreshBody, /updateStore\([^,]+,\s*\{[^}]*value/);
});

test('generic model nodes preserve backend-owned repository defaults without client rewriting', () => {
  const registryNode = node('registry-loader').data;
  registryNode.module = 'modules.ModularDiffusers';
  registryNode.action = 'AutoModelLoader';
  registryNode.params = {
    component_type: { value: 'ClassFuture' },
    model_id: {
      value: { source: 'hub', value: 'future/default-repository' },
      default: { source: 'hub', value: 'future/default-repository' },
    },
  };
  const created = nodeFactory.createNodeFromRegistry(
    'modules.ModularDiffusers.AutoModelLoader',
    { 'modules.ModularDiffusers.AutoModelLoader': registryNode },
    { x: 0, y: 0 },
  );
  assert.deepEqual(created.data.params.model_id.value, { source: 'hub', value: 'future/default-repository' });
  assert.deepEqual(created.data.params.model_id.default, { source: 'hub', value: 'future/default-repository' });

  const restored = {
    ...created,
    id: 'restored-loader',
    data: {
      ...created.data,
      params: JSON.parse(JSON.stringify(created.data.params)),
    },
  };
  flowStoreModule.useFlowStore.getState().replaceGraph({ nodes: [restored], edges: [] });
  const preserved = flowStoreModule.useFlowStore.getState().nodes.find((item) => item.id === restored.id);
  assert.deepEqual(preserved.data.params.model_id.value, { source: 'hub', value: 'future/default-repository' });
  assert.deepEqual(preserved.data.params.model_id.default, { source: 'hub', value: 'future/default-repository' });

  const websocketSource = fs.readFileSync(path.join(ROOT, 'src', 'stores', 'websocketMessageHandler.ts'), 'utf8');
  assert.doesNotMatch(websocketSource, /AutoModelLoader|normalizeGenericModelLoaderParams/);
});

test('managed Qwen ControlNet sync pins AutoModelLoader to the controlnet component kind', () => {
  const controlLoader = managedNode('control-loader', 'controlnetModel', {
    params: {
      model_type: {
        label: 'Model Type',
        value: 'QwenImageModularPipeline',
      },
      model_id: {
        label: 'Model ID',
        display: 'modelselect',
        value: { source: 'hub', value: 'InstantX/Qwen-Image-ControlNet-Union' },
      },
      dtype: { value: 'bfloat16' },
      trust_remote_code: { value: false },
      device: { value: 'cuda:0' },
      auto_offload: { value: true },
      offload_mode: { value: 'model_cpu' },
      model: {
        display: 'output',
        type: 'diffusers_auto_model',
        signal: {
          direction: 'output',
          origin: 'model_type',
          value: 'QwenImageModularPipeline',
        },
      },
    },
  });
  controlLoader.data.module = 'modules.ModularDiffusers';
  controlLoader.data.action = 'AutoModelLoader';
  flowStoreModule.useFlowStore.setState({ nodes: [controlLoader], edges: [] });
  const binding = {
    mode: 'control_image',
    modelType: 'QwenImageModularPipeline',
    nodes: { controlnetModel: controlLoader.id },
    managedNodeIds: [controlLoader.id],
    managedEdgeIds: [],
    fingerprint: 'qwen-control-loader-contract',
    createdAt: 1,
    updatedAt: 1,
  };
  const currentForm = studioStoreModule.useStudioStore.getState().form;
  studioStoreModule.useStudioStore.setState({ graphBinding: binding });

  assert.equal(
    graphBridge.syncStudioGraphValues({
      ...currentForm,
      mode: 'control_image',
      modelType: 'QwenImageModularPipeline',
      dtype: 'bfloat16',
      device: 'cuda:0',
      autoOffload: true,
      offloadMode: 'model_cpu',
    }),
    true,
  );

  const params = flowStoreModule.useFlowStore.getState().nodes[0].data.params;
  assert.equal(params.model_type.value, 'controlnet');
  assert.deepEqual(params.model_id.value, {
    source: 'hub',
    value: 'InstantX/Qwen-Image-ControlNet-Union',
  });
  assert.equal(params.model.signal.direction, 'output');
  assert.equal(params.model.signal.value, 'controlnet');
});

test('modular image finalization adopts the definitions published by its own field actions', () => {
  const source = fs.readFileSync(path.join(ROOT, 'src', 'studio', 'graphBridge.ts'), 'utf8');
  const branch = source.match(
    /else if \(!isVideoMode\(form\.mode\)\) \{[\s\S]*?\n    \} else \{\n      await finalizeVideoGraph/,
  )?.[0];
  assert.ok(branch);
  assert.match(
    branch,
    /await finalizeModularGraph\(binding, form, timedOutGroups, token\);\s*definitionRevision = graphDefinitionRevision;/,
  );
});

test('LoRA template construction reuses the core graph that its caller just finalized', () => {
  const controlled = fs.readFileSync(path.join(ROOT, 'src', 'studio', 'controlledWorkflows.ts'), 'utf8');
  const templates = fs.readFileSync(path.join(ROOT, 'src', 'studio', 'templateWorkflow.ts'), 'utf8');
  const e2e = fs.readFileSync(path.join(ROOT, 'src', 'utils', 'e2eHooks.ts'), 'utf8');
  const addLora = controlled.match(
    /export async function addLoraWorkflowBlock[\s\S]*?export async function addUpscaleWorkflowBlock/,
  )?.[0];

  assert.ok(addLora);
  assert.match(addLora, /if \(!options\.graphPrepared\) await createOrUpdateStudioGraph\(form, context\)/);
  assert.match(addLora, /await waitForStudioGraphDefinitionStability\(750, 5000, context\)/);
  assert.match(
    templates,
    /applyWorkflowBlock\(block, after, template, \{ graphPrepared: true, workflowContext: context \}\)/,
  );
  assert.match(
    e2e,
    /addLoraWorkflowBlock\(useStudioStore\.getState\(\)\.form, template\.workflowBlockSettings\?\.lora, \{\s*graphPrepared: true,/,
  );
  for (const call of [
    'addUpscaleWorkflowBlock',
    'addVideoSequenceWorkflowBlock',
    'addQualityVideoSequenceWorkflowBlock',
    'addSoundtrackWorkflowBlock',
    'addLyricVideoWorkflowBlock',
  ]) {
    assert.match(
      e2e,
      new RegExp(`${call}\\([\\s\\S]*?graphPrepared: true,`),
      `${call} must receive the prepared graph owned by the template bridge`,
    );
  }
});

test('every template workflow block reuses a caller-prepared core graph', () => {
  const source = fs.readFileSync(path.join(ROOT, 'src', 'studio', 'controlledWorkflows.ts'), 'utf8');
  for (const [name, formExpression] of [
    ['addLoraWorkflowBlock', 'form'],
    ['addUpscaleWorkflowBlock', 'form'],
    ['addVideoSequenceWorkflowBlock', 'form'],
    ['addQualityVideoSequenceWorkflowBlock', 'executionForm'],
    ['addSoundtrackWorkflowBlock', 'executionForm'],
    ['addLyricVideoWorkflowBlock', 'executionForm'],
  ]) {
    const start = source.indexOf(`export async function ${name}`);
    assert.notEqual(start, -1, `${name} must exist`);
    const next = source.indexOf('\nexport async function ', start + 1);
    const body = source.slice(start, next === -1 ? undefined : next);
    assert.match(
      body,
      new RegExp(`if \\(!options\\.graphPrepared\\) await createOrUpdateStudioGraph\\(${formExpression}, context\\)`),
      `${name} must not rebuild a graph its template caller already finalized`,
    );
  }
});

test('managed graph reconciliation preserves pinned Auto sample-rate overrides', () => {
  const audioGenerate = managedNode('audio-generate', 'audioGenerate', {
    params: {
      sample_rate: { label: 'Sample Rate', type: 'int', value: 44100 },
    },
  });
  const audioExport = managedNode('audio-export', 'audioExport', {
    params: {
      sample_rate: { label: 'Export Sample Rate', type: 'int', value: 44100 },
    },
  });
  flowStoreModule.useFlowStore.setState({ nodes: [audioGenerate, audioExport], edges: [] });

  const currentForm = studioStoreModule.useStudioStore.getState().form;
  const form = {
    ...currentForm,
    mode: 'audio_continuation',
    modelType: 'AceStepAudioPipeline',
    resourceMode: 'auto',
  };
  const binding = {
    mode: form.mode,
    modelType: form.modelType,
    nodes: {
      audioGenerate: audioGenerate.id,
      audioExport: audioExport.id,
    },
    managedNodeIds: [audioGenerate.id, audioExport.id],
    managedEdgeIds: [],
    fingerprint: 'audio-sample-rate-override-contract',
    createdAt: 1,
    updatedAt: 1,
  };
  const override = (nodeId) => ({
    schemaVersion: 1,
    nodeId,
    fieldKey: 'sample_rate',
    value: 44100,
    updatedAt: 1,
  });
  studioStoreModule.useStudioStore.setState({
    form,
    graphBinding: binding,
    autoFieldOverrides: {
      [studioStoreModule.autoFieldOverrideKey(audioGenerate.id, 'sample_rate')]: override(audioGenerate.id),
      [studioStoreModule.autoFieldOverrideKey(audioExport.id, 'sample_rate')]: override(audioExport.id),
    },
  });

  assert.equal(graphBridge.syncStudioGraphValues(form), true);
  const [generateAfterSync, exportAfterSync] = flowStoreModule.useFlowStore
    .getState()
    .nodes.map((item) => item.data.params.sample_rate.value);
  assert.equal(generateAfterSync, 44100);
  assert.equal(exportAfterSync, 44100);

  studioStoreModule.useStudioStore.setState({ autoFieldOverrides: {} });
  assert.equal(graphBridge.syncStudioGraphValues(form), true);
  const [generateAfterReset, exportAfterReset] = flowStoreModule.useFlowStore
    .getState()
    .nodes.map((item) => item.data.params.sample_rate.value);
  assert.equal(generateAfterReset, 48000);
  assert.equal(exportAfterReset, 48000);
});

test('managed audio synchronization preserves backend-owned field visibility', () => {
  const backendHidden = new Set([
    'lora_scale',
    'stable_audio_steps',
    'stable_audio_guidance',
    'num_waveforms',
    'negative_prompt',
    'extension_duration',
    'repainting_start',
    'repainting_end',
    'audio_cover_strength',
    'return_continuation_tail',
  ]);
  const audioGenerate = managedNode('audio-generate-visibility', 'audioGenerate', {
    params: Object.fromEntries(
      [
        'task_type',
        'prompt',
        'negative_prompt',
        'lyrics',
        'audio_duration',
        'extension_duration',
        'vocal_language',
        'num_inference_steps',
        'guidance_scale',
        'lora_scale',
        'shift',
        'seed',
        'bpm',
        'keyscale',
        'timesignature',
        'repainting_start',
        'repainting_end',
        'audio_cover_strength',
        'return_continuation_tail',
        'sample_rate',
        'stable_audio_steps',
        'stable_audio_guidance',
        'num_waveforms',
      ].map((key) => [key, { label: key, value: null, hidden: backendHidden.has(key) }]),
    ),
  });
  flowStoreModule.useFlowStore.setState({ nodes: [audioGenerate], edges: [] });

  const currentForm = studioStoreModule.useStudioStore.getState().form;
  const form = {
    ...currentForm,
    mode: 'text_to_audio',
    modelType: 'AceStepAudioPipeline',
    resourceMode: 'expert',
  };
  studioStoreModule.useStudioStore.setState({
    form,
    autoFieldOverrides: {},
    autoResourcePlan: null,
    graphBinding: {
      mode: form.mode,
      modelType: form.modelType,
      nodes: { audioGenerate: audioGenerate.id },
      managedNodeIds: [audioGenerate.id],
      managedEdgeIds: [],
      fingerprint: 'audio-field-visibility-contract',
      createdAt: 1,
      updatedAt: 1,
    },
  });

  const visibilityBeforeSync = Object.fromEntries(
    Object.entries(audioGenerate.data.params).map(([key, param]) => [key, param.hidden]),
  );
  assert.equal(graphBridge.syncStudioGraphValues(form), true);
  const params = flowStoreModule.useFlowStore.getState().nodes[0].data.params;
  assert.deepEqual(
    Object.fromEntries(Object.entries(params).map(([key, param]) => [key, param.hidden])),
    visibilityBeforeSync,
  );
});

test('Arrange graph is one undoable history action', async () => {
  const nodes = [
    node('a', 10, 20, {
      params: {
        output: { display: 'output', type: ['image', 'video'], value: 'immutable-output' },
      },
    }),
    node('b', 10, 20, {
      params: {
        input: { display: 'input', type: 'video', value: 'immutable-input' },
      },
    }),
  ];
  const edges = [
    {
      ...edge('ab', 'a', 'b'),
      data: { connectionType: 'video', immutableMetadata: 'preserve-me' },
      markerEnd: { color: '#06B6D4', type: 'arrowclosed' },
      style: { stroke: '#06B6D4', strokeWidth: 2 },
    },
  ];
  flowStoreModule.useFlowStore.setState({ nodes, edges });
  const beforeContent = structuredClone(graphContentSnapshot(flowStoreModule.useFlowStore.getState()));

  await flowStoreModule.useFlowStore.getState().arrangeGraph();
  let state = flowStoreModule.useFlowStore.getState();
  assert.equal(state.historyPast.length, 1);
  assert.equal(state.layoutRevision, 1);
  assert.deepEqual(graphContentSnapshot(state), beforeContent);
  assert.notDeepEqual(
    state.nodes.map((item) => item.position),
    nodes.map((item) => item.position),
  );

  state.undo();
  state = flowStoreModule.useFlowStore.getState();
  assert.deepEqual(
    state.nodes.map((item) => item.position),
    nodes.map((item) => item.position),
  );
  assert.deepEqual(graphContentSnapshot(state), beforeContent);
});

test('restoring a saved graph preserves its supplied positions until Arrange graph is requested', async () => {
  const nodes = [node('a', -940, 315), node('b', 875, -210)];
  flowStoreModule.useFlowStore.getState().replaceGraph({
    nodes,
    edges: [edge('ab', 'a', 'b')],
    viewport: { x: 73, y: -41, zoom: 0.72 },
  });

  let state = flowStoreModule.useFlowStore.getState();
  assert.deepEqual(
    state.nodes.map((item) => item.position),
    nodes.map((item) => item.position),
  );
  assert.deepEqual(state.viewport, { x: 73, y: -41, zoom: 0.72 });
  assert.equal(state.layoutRevision, 0);

  await state.arrangeGraph();
  state = flowStoreModule.useFlowStore.getState();
  assert.equal(state.layoutRevision, 1);
  assert.notDeepEqual(
    state.nodes.map((item) => item.position),
    nodes.map((item) => item.position),
  );
});

test('template creation arranges exactly once after finalization and measurement while its canvas is suspended', () => {
  const source = fs.readFileSync(path.join(ROOT, 'src', 'studio', 'templateWorkflow.ts'), 'utf8');
  const arrangeCalls = source.match(/\.arrangeGraph\(\{ history: false, fitNewNodeContents: true \}\)/g) ?? [];
  const finalizationIndex = source.indexOf('await waitForStudioGraphFinalization');
  const timeoutFailureIndex = source.indexOf('No incomplete graph was kept');
  const measurementIndex = source.indexOf('await waitForGraphNodeMeasurements');
  const arrangeIndex = source.indexOf('.arrangeGraph({ history: false, fitNewNodeContents: true })');
  const revealIndex = source.indexOf('setCanvasTransition(null)');

  assert.equal(arrangeCalls.length, 1);
  assert.ok(finalizationIndex >= 0 && finalizationIndex < measurementIndex);
  assert.ok(timeoutFailureIndex >= 0 && timeoutFailureIndex < measurementIndex);
  assert.ok(measurementIndex < arrangeIndex);
  assert.ok(arrangeIndex < revealIndex);
});

test('canonical workflow browser guards reject terminal renderer failures and bounded stalls', async () => {
  const session = () => {
    const page = new EventEmitter();
    const browser = new EventEmitter();
    browser.connected = true;
    browser.isConnected = () => browser.connected;
    browser.close = async () => {
      browser.connected = false;
      browser.emit('disconnected');
    };
    return { browser, page };
  };

  for (const [target, event, code] of [
    ['page', 'crash', 'page_crashed'],
    ['page', 'close', 'page_closed'],
    ['browser', 'disconnected', 'browser_disconnected'],
  ]) {
    const current = session();
    const guard = createWorkflowBrowserSessionGuard({ ...current, operationTimeoutMs: 1_000 });
    const pending = guard.run('building a test graph', () => new Promise(() => {}));
    current[target].emit(event);
    await assert.rejects(
      pending,
      (error) => error?.code === code && /canonical workflow/i.test(error.message),
      `${event} must reject the pending browser operation`,
    );
    assert.equal(guard.terminalError?.code, code);
    guard.dispose();
  }

  const stalled = session();
  const stalledGuard = createWorkflowBrowserSessionGuard({ ...stalled, operationTimeoutMs: 5 });
  await assert.rejects(
    stalledGuard.run('building a stalled graph', () => new Promise(() => {})),
    (error) => error?.code === 'operation_timeout' && /5 ms/.test(error.message),
  );
  stalledGuard.dispose();

  const intentional = session();
  const intentionalGuard = createWorkflowBrowserSessionGuard({ ...intentional });
  intentionalGuard.dispose();
  intentional.page.emit('close');
  intentional.browser.emit('disconnected');
  assert.equal(intentionalGuard.terminalError, null);
  await assert.rejects(
    intentionalGuard.run('using a disposed browser', async () => null),
    (error) => error?.code === 'session_disposed',
  );
});

test('canonical workflow browser launch retries stay finite and classify exhaustion', async () => {
  let attempts = 0;
  const browser = await launchWorkflowBrowser(
    async () => {
      attempts += 1;
      if (attempts < 3) throw new Error('transient SIGTRAP');
      return { id: 'browser' };
    },
    { attempts: 3, retryDelayMs: 0 },
  );
  assert.deepEqual(browser, { id: 'browser' });
  assert.equal(attempts, 3);

  await assert.rejects(
    launchWorkflowBrowser(
      async () => {
        throw new Error('persistent SIGTRAP');
      },
      { attempts: 2, retryDelayMs: 0 },
    ),
    (error) =>
      error?.code === 'browser_launch_failed' &&
      /after 2 attempts/.test(error.message) &&
      /persistent SIGTRAP/.test(error.message),
  );
});

test('canonical workflow data references remove only backend collision suffixes', () => {
  assert.equal(
    normalizePortableWorkflowDataReference('@data/audio/source_audio_9B6X5J.wav'),
    '@data/audio/source_audio.wav',
  );
  assert.equal(
    normalizePortableWorkflowDataReference('@data/images/reference_image_1__r8TJ-.webp'),
    '@data/images/reference_image_1.webp',
  );
  assert.equal(
    normalizePortableWorkflowDataReference('@data/videos/source_video_cM-tcU.mp4'),
    '@data/videos/source_video.mp4',
  );
  assert.equal(
    normalizePortableWorkflowDataReference('@data/images/already_portable.png'),
    '@data/images/already_portable.png',
  );
  assert.equal(
    normalizePortableWorkflowDataReference('https://example.test/image_A1b2C3.png'),
    'https://example.test/image_A1b2C3.png',
  );
});

test('canonical workflow connected fields have one stable disabled state', () => {
  assert.deepEqual(normalizePortableWorkflowFieldState({ type: 'image', isConnected: true, disabled: false }), {
    type: 'image',
    isConnected: true,
    disabled: true,
  });
  assert.deepEqual(normalizePortableWorkflowFieldState({ type: 'image', isConnected: false, disabled: false }), {
    type: 'image',
    isConnected: false,
    disabled: false,
  });
});

test('canonical workflow browser batches and closure stay bounded', async () => {
  assert.equal(parseWorkflowBrowserBatchSize(undefined), 20);
  assert.equal(parseWorkflowBrowserBatchSize('1'), 1);
  assert.equal(parseWorkflowBrowserBatchSize('100'), 100);
  for (const invalid of ['0', '101', '1.5', 'unbounded']) {
    assert.throws(() => parseWorkflowBrowserBatchSize(invalid), /integer from 1 through 100/);
  }

  const completedBatches = [];
  let completedInSession = 0;
  for (let workflow = 0; workflow < 41; workflow += 1) {
    if (shouldRecycleWorkflowBrowser(completedInSession, 20)) {
      completedBatches.push(completedInSession);
      completedInSession = 0;
    }
    completedInSession += 1;
  }
  completedBatches.push(completedInSession);
  assert.deepEqual(completedBatches, [20, 20, 1]);

  const closed = {
    connected: true,
    isConnected() {
      return this.connected;
    },
    async close() {
      this.connected = false;
    },
  };
  await closeWorkflowBrowser(closed, 50);
  assert.equal(closed.connected, false);
  await assert.rejects(
    closeWorkflowBrowser({ close: () => new Promise(() => {}), isConnected: () => true }, 5),
    (error) => error?.code === 'browser_close_timeout',
  );
  await assert.rejects(
    closeWorkflowBrowser({ close: async () => undefined, isConnected: () => true }, 50),
    (error) => error?.code === 'browser_close_incomplete',
  );
});

test('targeted generation drops stale pairs and retains only current unselected workflows', () => {
  const capabilities = [
    {
      modelType: 'BuiltinImageOperation',
      runnableModes: ['image_adjustment', 'image_upscale'],
    },
    {
      modelType: 'FluxDevPipeline',
      runnableModes: ['text_to_image'],
    },
  ];
  const records = [
    { id: 'stale', modelType: 'BuiltinImageOperation', mode: 'image_resize' },
    { id: 'selected', modelType: 'BuiltinImageOperation', mode: 'image_upscale' },
    { id: 'current', modelType: 'BuiltinImageOperation', mode: 'image_adjustment' },
    { id: 'variant', modelType: 'FluxDevPipeline', mode: 'text_to_image', variant: 'fast_lora' },
    { id: 'removed', modelType: 'RemovedPipeline', mode: 'text_to_image' },
  ];

  assert.deepEqual(
    retainUnselectedCurrentWorkflowRecords(records, capabilities, 'BuiltinImageOperation|image_upscale').map(
      (record) => record.id,
    ),
    ['current', 'variant'],
  );
  assert.deepEqual(retainUnselectedCurrentWorkflowRecords(records, capabilities, null), []);
});

test('pair-only canonical publication preserves codepoint order and unselected record contents', () => {
  const ids = [
    'Cosmos3OmniModularPipeline:text_to_image',
    'LTX2Pipeline:text_to_video',
    'LatentConsistencyModelPipeline:text_to_image',
    'LongCatAudioDiTPipeline:text_to_audio',
    'PRXPipeline:text_to_image',
    'PixArtSigmaPipeline:text_to_image',
  ];
  const records = ids.map((id) => {
    const [modelType, mode] = id.split(':');
    return { id, modelType, mode, graphHash: `original-${id}`, runtimeQualificationStatus: 'unqualified' };
  });
  const capabilities = records.map(({ modelType, mode }) => ({ modelType, runnableModes: [mode] }));
  const selected = { ...records[0], graphHash: 'reviewed-new-cosmos-graph' };
  const unselected = retainUnselectedCurrentWorkflowRecords(
    records,
    capabilities,
    'Cosmos3OmniModularPipeline|text_to_image',
  );
  const published = [...unselected, selected].sort(compareCanonicalWorkflowRecordIds);

  assert.deepEqual(
    published.map(({ id }) => id),
    ids,
  );
  assert.equal(published[0], selected);
  assert.deepEqual(published.slice(1), records.slice(1));
  for (let index = 1; index < records.length; index++) assert.equal(published[index], records[index]);
  assert.equal(compareCanonicalWorkflowRecordIds(selected, { ...selected }), 0);
});

test('canonical workflow generation persists the final layout and library open does not rearrange it', () => {
  const generator = fs.readFileSync(path.join(ROOT, 'scripts', 'workflow-library-generator.mjs'), 'utf8');
  const graphList = fs.readFileSync(path.join(ROOT, 'src', 'components', 'GraphList.tsx'), 'utf8');
  const verifier = fs.readFileSync(path.join(ROOT, 'scripts', 'workflow-library-verify.mjs'), 'utf8');

  const ephemeralStorageIndex = generator.indexOf('installEphemeralWorkflowStorage(currentPage)');
  const navigationIndex = generator.indexOf("currentPage.goto(FRONTEND_URL, { waitUntil: 'domcontentloaded' })");
  const prepareIndex = generator.indexOf('prepareWorkflowGraphForExport');
  const preCanonicalArrangeIndex = generator.indexOf('const arrangedBeforeCanonicalIds = await arrangeSnapshot(graph)');
  const canonicalizeIndex = generator.indexOf(
    'canonicalizeGraphIds(arrangedBeforeCanonicalIds, remapOperationAuthoring)',
  );
  const metadataIndex = generator.indexOf('addLayoutMetadata(repeated)');
  assert.match(generator, /installEphemeralWorkflowStorage/);
  assert.match(generator, /listTaskTemplateSkeletons/);
  assert.match(generator, /refreshTaskTemplateContracts/);
  assert.match(generator, /applyTaskTemplateSkeleton/);
  assert.match(generator, /applyTemplate\(templateId, \{ resourceMode: 'expert' \}\)/);
  assert.match(generator, /selectCanonicalWorkflowSources\(templates, taskTemplates, retainedTemplateIds\)/);
  assert.match(generator, /shouldRecycleWorkflowBrowser\(completedWorkflowsInSession, WORKFLOW_BROWSER_BATCH_SIZE\)/);
  assert.match(generator, /launchWorkflowBrowser\(\(\) => chromium\.launch\(browserLaunchOptions\)\)/);
  assert.match(generator, /if \(isWorkflowBrowserSessionError\(error\)\) throw error/);
  assert.match(generator, /completedWorkflowsInSession \+= 1/);
  assert.match(generator, /browserSession\?\.guard\.assertHealthy\('publishing the canonical workflow manifest'\)/);
  assert.match(generator, /capability\.modeOutputKinds\?\.\[mode\] \?\? capability\.mediaKind/);
  assert.match(generator, /capability\.modeOutputKinds\?\.\[template\.mode\] \?\? capability\.mediaKind/);
  assert.equal((generator.match(/buildTemplateGraphWithRecovery\(/g) ?? []).length, 2);
  assert.ok(ephemeralStorageIndex >= 0 && ephemeralStorageIndex < navigationIndex);
  assert.ok(prepareIndex >= 0);
  assert.ok(preCanonicalArrangeIndex >= 0 && canonicalizeIndex > preCanonicalArrangeIndex);
  assert.ok(metadataIndex > canonicalizeIndex);
  assert.doesNotMatch(graphList, /isCanonicalGraphPath|arrangeGraph\(\{ history: false \}\)/);
  assert.match(verifier, /ssrLoadModule\('\/src\/workflow\/graphLayout\.ts'\)/);
  assert.match(verifier, /does not equal a deterministic re-layout/);
  assert.match(verifier, /LAYOUT_HORIZONTAL_GAP = 140/);
  assert.match(verifier, /LAYOUT_VERTICAL_GAP = 72/);
  assert.match(verifier, /modules\.Video.*UpscaleVideo/);
  assert.match(verifier, /nateraw\/real-esrgan\/RealESRGAN_x2plus\.pth/);
  assert.match(verifier, /video-upscale graph is missing its exact reviewed artifact or route/);
});

test('canonical generation suppresses workspace checkpoints in both browser storage scopes', async () => {
  let initialize;
  await installEphemeralWorkflowStorage({
    addInitScript: async (script) => {
      initialize = script;
    },
    route: async () => {},
  });
  class MemoryStorage {
    values = new Map();
    getItem(key) {
      return this.values.get(key) ?? null;
    }
    setItem(key, value) {
      this.values.set(key, String(value));
    }
    removeItem(key) {
      this.values.delete(key);
    }
  }
  const shared = new MemoryStorage();
  const session = new MemoryStorage();
  const workspaceKeys = ['modiff.studio', 'modiff.flow'];
  for (const target of [shared, session]) {
    for (const key of workspaceKeys) target.setItem(key, 'previous test workspace');
    target.setItem('modiff.settings', 'preserved preferences');
  }
  shared.setItem('studio', 'legacy recovery retained');
  shared.setItem('reactflow', 'legacy flow retained');
  runInNewContext(`(${initialize.toString()})()`, {
    Storage: MemoryStorage,
    localStorage: shared,
    sessionStorage: session,
  });
  for (const target of [shared, session]) {
    for (const key of workspaceKeys) {
      assert.equal(target.getItem(key), null, 'remove prior owned-test workspace bytes');
      target.setItem(key, 'generated graph must stay ephemeral');
      assert.equal(target.getItem(key), null, 'block generated workspace writes in both scopes');
    }
    assert.equal(target.getItem('modiff.settings'), 'preserved preferences');
    target.setItem('modiff.settings', 'updated preferences');
    assert.equal(target.getItem('modiff.settings'), 'updated preferences');
  }
  assert.equal(shared.getItem('studio'), 'legacy recovery retained');
  assert.equal(shared.getItem('reactflow'), 'legacy flow retained');
});

test('canonical generation isolates browser and backend workflow persistence', async () => {
  const initScripts = [];
  const routes = [];
  await installEphemeralWorkflowStorage({
    addInitScript: async (script) => initScripts.push(script),
    route: async (pattern, handler) => routes.push({ pattern, handler }),
  });

  assert.equal(initScripts.length, 1);
  assert.deepEqual(
    routes.map(({ pattern }) => pattern),
    ['**/workflows**'],
  );

  const handler = createEphemeralWorkflowRouteHandler();
  const request = async (method, url, payload) => {
    let response;
    await handler({
      request: () => ({
        method: () => method,
        postDataJSON: () => payload,
        url: () => url,
      }),
      fulfill: async (result) => {
        response = { ...result, json: JSON.parse(result.body) };
      },
    });
    return response;
  };

  const baseUrl = 'http://127.0.0.1:8088/workflows';
  assert.deepEqual((await request('GET', baseUrl)).json, { workflows: [] });
  const first = await request('PUT', `${baseUrl}/generated%20workflow`, {
    title: 'Generated workflow',
    snapshot: { nodes: [], edges: [] },
    source: 'template',
    createdAt: 42,
  });
  assert.equal(first.status, 200);
  assert.equal(first.json.id, 'generated workflow');
  assert.equal(first.json.createdAt, 42);
  assert.equal(first.json.revision, 1);
  assert.deepEqual((await request('GET', baseUrl)).json.workflows, [first.json]);
  assert.deepEqual((await request('GET', `${baseUrl}/generated%20workflow`)).json, first.json);
  assert.equal((await request('DELETE', `${baseUrl}/generated%20workflow`)).status, 200);
  assert.deepEqual((await request('GET', baseUrl)).json, { workflows: [] });
});

test('workflow verification permits only the exact disabled soundtrack export fallback', () => {
  const managedNode = (id, studioRole, module, action, disabled = false) => ({
    id,
    data: {
      module,
      action,
      studioRole,
      studioOwned: true,
      ...(disabled ? { uiState: { disabled: true } } : {}),
    },
  });
  const nodes = [
    managedNode('video', 'wanGenerate', 'modules.DiffusersVideo', 'Generate'),
    managedNode('base-export', 'videoExport', 'modules.Video', 'Export', true),
    managedNode(
      'soundtrack-quantization',
      'soundtrackQuantization',
      'modules.DiffusersRuntime',
      'PipelineQuantizationConfigV2',
    ),
    managedNode('soundtrack-recipe', 'soundtrackRecipe', 'modules.DiffusersRuntime', 'DiffusersExecutionRecipe'),
    managedNode('soundtrack-pipeline', 'soundtrackPipeline', 'modules.DiffusersAudio', 'LoadPipeline'),
    managedNode('soundtrack-generate', 'soundtrackGenerate', 'modules.DiffusersAudio', 'Generate'),
    managedNode('soundtrack-fit', 'soundtrackAudioFit', 'modules.Audio', 'FitDuration'),
    managedNode('mux-export', 'exportWithAudio', 'modules.Video', 'ExportWithAudio'),
  ];
  const edge = (source, sourceHandle, target, targetHandle) => ({ source, sourceHandle, target, targetHandle });
  const edges = [
    edge('soundtrack-quantization', 'quantization_config', 'soundtrack-recipe', 'quantization_config'),
    edge('soundtrack-recipe', 'execution_recipe', 'soundtrack-pipeline', 'execution_recipe'),
    edge('soundtrack-pipeline', 'pipeline', 'soundtrack-generate', 'pipeline'),
    edge('soundtrack-generate', 'audio', 'soundtrack-fit', 'audio'),
    edge('soundtrack-fit', 'output', 'mux-export', 'audio'),
    edge('video', 'video_out', 'mux-export', 'video'),
  ];
  const workflow = { id: 'soundtrack-contract' };
  const graph = { nodes, edges };

  assert.doesNotThrow(() => verifyNoDeadWorkflowNodes(workflow, graph));
  const layeredGraph = {
    nodes: [
      ...nodes,
      managedNode('bed', 'soundtrackLayerInput', 'modules.Audio', 'Load'),
      managedNode('mix', 'soundtrackLayerMix', 'modules.Audio', 'MixLayer'),
    ],
    edges: [
      ...edges.filter((wire) => wire.source !== 'soundtrack-fit'),
      edge('soundtrack-fit', 'output', 'mix', 'main'),
      edge('bed', 'audio', 'mix', 'layer'),
      edge('mix', 'output', 'mux-export', 'audio'),
    ],
  };
  assert.doesNotThrow(() => verifyNoDeadWorkflowNodes(workflow, layeredGraph));
  assert.throws(
    () =>
      verifyNoDeadWorkflowNodes(workflow, {
        ...layeredGraph,
        edges: layeredGraph.edges.filter((wire) => wire.targetHandle !== 'layer'),
      }),
    /disabled nodes.*base-export/,
  );
  assert.throws(
    () =>
      verifyNoDeadWorkflowNodes(workflow, {
        nodes: [...nodes, managedNode('arbitrary-disabled', 'other', 'modules.Image', 'Preview', true)],
        edges,
      }),
    /disabled nodes.*arbitrary-disabled/,
  );
  assert.throws(
    () =>
      verifyNoDeadWorkflowNodes(workflow, {
        nodes: nodes.map((node) =>
          node.id === 'base-export' ? { ...node, data: { ...node.data, studioOwned: false } } : node,
        ),
        edges,
      }),
    /disabled nodes.*base-export/,
  );
  assert.throws(
    () => verifyNoDeadWorkflowNodes(workflow, { nodes, edges: edges.filter((item) => item.targetHandle !== 'audio') }),
    /disabled nodes.*base-export/,
  );
  assert.throws(
    () =>
      verifyNoDeadWorkflowNodes(workflow, {
        nodes,
        edges: [...edges, edge('video', 'video_out', 'base-export', 'video')],
      }),
    /disabled nodes.*base-export/,
  );
  assert.throws(
    () =>
      verifyNoDeadWorkflowNodes(workflow, {
        nodes: nodes.map((node) =>
          node.id === 'video' ? { ...node, data: { ...node.data, action: 'UnreviewedVideoSource' } } : node,
        ),
        edges,
      }),
    /disabled nodes.*base-export/,
  );
});
