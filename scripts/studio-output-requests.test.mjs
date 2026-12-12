import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

let originalFetch;
let server;
let studioStoreModule;
let previewStateModule;
let outputContracts;
let outputUtils;

const storageValues = new Map();
const sessionValues = new Map();
const localStorageMock = {
  clear: () => storageValues.clear(),
  getItem: (key) => storageValues.get(key) ?? null,
  key: (index) => [...storageValues.keys()][index] ?? null,
  get length() {
    return storageValues.size;
  },
  removeItem: (key) => storageValues.delete(key),
  setItem: (key, value) => storageValues.set(key, String(value)),
};

before(async () => {
  globalThis.localStorage = localStorageMock;
  globalThis.sessionStorage = {
    getItem: (key) => sessionValues.get(key) ?? null,
    setItem: (key, value) => sessionValues.set(key, String(value)),
    removeItem: (key) => sessionValues.delete(key),
  };
  globalThis.window = {
    dispatchEvent: () => true,
    location: { origin: 'http://127.0.0.1:5191' },
    localStorage: localStorageMock,
    sessionStorage: globalThis.sessionStorage,
  };
  server = await createServer({
    root: ROOT,
    configFile: false,
    logLevel: 'silent',
    optimizeDeps: { entries: [], noDiscovery: true },
    server: { middlewareMode: true, watch: null },
    appType: 'custom',
  });
  studioStoreModule = await server.ssrLoadModule('/src/stores/useStudioStore.ts');
  previewStateModule = await server.ssrLoadModule('/src/studio/previewState.ts');
  outputContracts = await server.ssrLoadModule('/src/studio/outputContracts.ts');
  outputUtils = await server.ssrLoadModule('/src/studio/outputUtils.ts');
  originalFetch = globalThis.fetch;
});

beforeEach(() => {
  storageValues.clear();
  sessionValues.clear();
  studioStoreModule.useStudioStore.setState({
    outputs: [],
    outputRevision: 0,
    previewSlots: {},
    previewStateRevision: 0,
    galleryBackendStatus: 'idle',
    galleryBackendError: null,
    galleryRequests: {
      history: { error: null, pending: 0 },
      mutation: { error: null, pending: 0 },
      sync: { error: null, pending: 0 },
    },
  });
});

after(async () => {
  globalThis.fetch = originalFetch;
  await server?.close();
});

function deferred() {
  let resolve;
  const promise = new Promise((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

function jsonResponse(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function output(id, favorite = false) {
  return {
    id,
    url: `http://127.0.0.1:5191/${id}.png`,
    nodeId: 'node-1',
    fieldKey: 'image',
    prompt: id,
    negativePrompt: '',
    favorite,
    createdAt: id.charCodeAt(0),
  };
}

function previewSlot(currentOutputId, revision = 1) {
  return {
    schemaVersion: 1,
    workflowTabId: 'workflow-a',
    nodeId: 'node-1',
    fieldKey: 'image',
    currentOutputId,
    pendingClientRunId: null,
    pendingTaskId: null,
    generation: revision,
    attemptIndex: 0,
    status: currentOutputId ? 'ready' : 'pending',
    updatedAt: revision,
  };
}

async function flushPromises() {
  await Promise.resolve();
  await new Promise((resolve) => setImmediate(resolve));
  await Promise.resolve();
}

test('a delayed output-history response cannot overwrite a newer local output revision', async () => {
  const call = deferred();
  globalThis.fetch = () => call.promise;
  const fetching = studioStoreModule.useStudioStore.getState().fetchBackendOutputs();
  studioStoreModule.useStudioStore.setState((state) => ({
    outputs: [output('local')],
    outputRevision: state.outputRevision + 1,
  }));
  call.resolve(jsonResponse({ error: false, outputs: [output('stale')] }));
  await fetching;

  const state = studioStoreModule.useStudioStore.getState();
  assert.deepEqual(
    state.outputs.map((item) => item.id),
    ['local'],
  );
  assert.equal(state.galleryBackendStatus, 'idle');
  assert.equal(state.galleryRequests.history.pending, 0);
});

test('an invalid backend output rejects the whole response instead of partially merging it', async () => {
  globalThis.fetch = async () => jsonResponse({ error: false, outputs: [output('valid'), { id: 'missing-url' }] });
  await studioStoreModule.useStudioStore.getState().fetchBackendOutputs();

  const state = studioStoreModule.useStudioStore.getState();
  assert.deepEqual(state.outputs, []);
  assert.equal(state.galleryBackendStatus, 'error');
  assert.match(state.galleryBackendError, /invalid output/);
});

test('backend-owned output history is not duplicated into the page checkpoint', async () => {
  globalThis.fetch = async () => jsonResponse({ error: false, outputs: [output('backend')] });
  await studioStoreModule.useStudioStore.getState().fetchBackendOutputs();

  assert.deepEqual(
    studioStoreModule.useStudioStore.getState().outputs.map((item) => item.id),
    ['backend'],
  );
  const persisted = JSON.parse(sessionValues.get('modiff.studio'));
  assert.equal(Object.hasOwn(persisted.state, 'outputs'), false);
});

test('refresh hydrates the durable current preview separately from previous outputs', async () => {
  const current = { ...output('current'), workflowTabId: 'workflow-a' };
  const previous = { ...output('previous'), workflowTabId: 'workflow-a' };
  globalThis.fetch = async () =>
    jsonResponse({
      error: false,
      outputs: [current, previous],
      previewSlots: [previewSlot('current', 4)],
      revision: 4,
    });

  await studioStoreModule.useStudioStore.getState().fetchBackendOutputs();
  const state = studioStoreModule.useStudioStore.getState();
  const key = studioStoreModule.studioPreviewSlotKey('node-1', 'image', 'workflow-a');
  assert.equal(state.previewSlots[key].currentOutputId, 'current');
  assert.deepEqual(
    previewStateModule
      .previousOutputsForPreview(
        state.outputs,
        'workflow-a',
        'node-1',
        'image',
        state.previewSlots[key].currentOutputId,
      )
      .map((item) => item.id),
    ['previous'],
  );
});

test('preview history never borrows an unscoped or another workflow output with reused node ids', () => {
  const records = [
    { ...output('local'), workflowTabId: 'workflow-a' },
    { ...output('other'), workflowTabId: 'workflow-b' },
    output('legacy'),
  ];
  const previous = (workflow) =>
    previewStateModule.previousOutputsForPreview(records, workflow, 'node-1', 'image', null).map((item) => item.id);
  assert.deepEqual(previous('workflow-a'), ['local']);
  assert.deepEqual(previous('fresh-workflow'), []);
  assert.deepEqual(previous(null), ['legacy']);
  assert.equal(records.length, 3, 'Unscoped historical outputs remain available in the gallery.');
});

test('Gallery restore resolves the selected result, not a stale graph cache or the newest run', () => {
  const older = {
    ...output('older'),
    workflowTabId: 'original',
    displayType: 'image_collection',
    value: ['/cache/overwritten'],
    mediaItems: [0, 1].map((index) => ({
      index,
      url: '/file?file=older-' + index,
      backendPath: '@data/studio/outputs/older-' + index,
    })),
  };
  const newer = { ...older, id: 'newer', workflowTabId: 'workflow-a' };
  const resolve = (slot, id = 'older', records = [newer, older]) =>
    previewStateModule.resolvePreviewOutput(records, slot, id, 'node-1', 'image');
  assert.equal(resolve(null), older);
  assert.deepEqual(previewStateModule.previewValue(older), ['/file?file=older-0', '/file?file=older-1']);
  assert.equal(resolve(null, 'older', []), null, 'withhold cache while history loads or after removal');
  assert.equal(resolve(null, null), undefined, 'ordinary tabs keep their own field');
  for (const other of [{ nodeId: 'different' }, { fieldKey: 'other' }]) {
    assert.equal(resolve(null, 'older', [{ ...older, ...other }]), undefined);
  }
  assert.equal(resolve(previewSlot('newer')), newer);
  assert.equal(resolve(previewSlot('older')), null, 'a live slot cannot borrow another tab’s output');
  for (const status of ['pending', 'failed', 'cancelled', 'empty', 'completed_without_output']) {
    assert.equal(resolve({ ...previewSlot('newer'), status }), null);
  }
});

test('retained single media uses the file URL while text and JSON keep their actual values', () => {
  for (const displayType of ['image', 'video', 'audio']) {
    const record = {
      ...output('saved'),
      displayType,
      url: '/file?file=saved',
      backendMediaPath: '@data/studio/outputs/saved',
      value: ['/cache/gone'],
    };
    assert.equal(previewStateModule.previewValue(record), record.url);
    assert.equal(previewStateModule.previewValue({ ...record, mediaItems: [] }), record.url);
    assert.deepEqual(previewStateModule.previewValue({ ...record, mediaItems: [{ url: '/file?file=item' }] }), [
      '/file?file=item',
    ]);
  }
  for (const displayType of ['text', 'json']) {
    const value = displayType === 'text' ? 'a caption' : { caption: 'a caption' };
    assert.equal(
      previewStateModule.previewValue({ displayType, value, mediaItems: [{ url: '/file?file=export' }] }),
      value,
    );
  }
});

test('a slower history response cannot replace a newer preview-state revision', async () => {
  const call = deferred();
  globalThis.fetch = () => call.promise;
  const fetching = studioStoreModule.useStudioStore.getState().fetchBackendOutputs();
  studioStoreModule.useStudioStore.getState().mergePreviewState([previewSlot('new-current', 9)], 9);
  call.resolve(
    jsonResponse({
      error: false,
      outputs: [{ ...output('old-current'), workflowTabId: 'workflow-a' }],
      previewSlots: [previewSlot('old-current', 8)],
      revision: 8,
    }),
  );
  await fetching;

  const state = studioStoreModule.useStudioStore.getState();
  const key = studioStoreModule.studioPreviewSlotKey('node-1', 'image', 'workflow-a');
  assert.equal(state.previewStateRevision, 9);
  assert.equal(state.previewSlots[key].currentOutputId, 'new-current');
});

test('obsolete output copies in a page checkpoint are discarded during hydration', async () => {
  const state = studioStoreModule.useStudioStore.getState();
  sessionValues.set(
    'modiff.studio',
    JSON.stringify({
      state: {
        selectedMode: state.selectedMode,
        form: state.form,
        outputs: [output('legacy')],
      },
      version: 0,
    }),
  );

  await studioStoreModule.useStudioStore.persist.rehydrate();

  assert.deepEqual(studioStoreModule.useStudioStore.getState().outputs, []);
});

test('workflow snapshots drop obsolete per-tab user-block copies', () => {
  const state = studioStoreModule.useStudioStore.getState();
  state.mergeBackendWorkflow({
    id: 'legacy-user-block-workflow',
    title: 'Legacy user block workflow',
    createdAt: 1,
    updatedAt: 1,
    dirty: false,
    source: 'manual',
    snapshot: {
      nodes: [],
      edges: [],
      viewport: { x: 0, y: 0, zoom: 1 },
      studioForm: state.form,
      studioGraphBinding: null,
      selectedMode: state.selectedMode,
      activeTemplateId: null,
      sourceOutputId: null,
      pinnedGraphInputIds: [],
      userBlocks: [
        {
          id: 'legacy-copy',
          name: 'Legacy copy',
          version: 1,
          nodes: [],
          edges: [],
          inputs: [],
          outputs: [],
          exposedParams: [],
        },
      ],
    },
  });

  const snapshot = studioStoreModule.useStudioStore
    .getState()
    .workflowTabs.find((tab) => tab.id === 'legacy-user-block-workflow')?.snapshot;
  assert.ok(snapshot);
  assert.equal(Object.hasOwn(snapshot, 'userBlocks'), false);
});

test('a failed favorite mutation rolls back only the affected optimistic value', async () => {
  studioStoreModule.useStudioStore.setState({ outputs: [output('a', false)], outputRevision: 1 });
  const call = deferred();
  globalThis.fetch = () => call.promise;
  studioStoreModule.useStudioStore.getState().toggleFavoriteOutput('a');
  assert.equal(studioStoreModule.useStudioStore.getState().outputs[0].favorite, true);
  call.resolve(jsonResponse({ error: true, message: 'Favorite rejected.' }, 409));
  await flushPromises();

  const state = studioStoreModule.useStudioStore.getState();
  assert.equal(state.outputs[0].favorite, false);
  assert.equal(state.galleryRequests.mutation.pending, 0);
  assert.equal(state.galleryBackendError, 'Favorite rejected.');
});

test('favorite requests contain only editable metadata and preserve captured identity', async () => {
  const receipt = {
    schemaVersion: 1,
    source: 'backend-execution',
    taskId: 'task',
    attemptIndex: 0,
    nodeId: 'node-1',
    nodes: [],
    summary: {},
    ambiguousFields: [],
    unavailableFields: [],
    uncapturedNodeIds: [],
    truncated: false,
  };
  const captured = { ...output('a'), taskId: 'task', attemptIndex: 0, resolvedExecutionInputs: receipt };
  studioStoreModule.useStudioStore.setState({ outputs: [captured], outputRevision: 1 });
  const requests = [];
  globalThis.fetch = async (url, init) => {
    requests.push({ url: String(url), method: init.method, body: JSON.parse(init.body) });
    return jsonResponse({ error: false, outputs: [{ ...captured, favorite: true }], revision: 2 });
  };
  studioStoreModule.useStudioStore.getState().toggleFavoriteOutput('a');
  await flushPromises();
  assert.equal(requests.length, 1);
  assert.match(requests[0].url, /\/studio_outputs\/a$/);
  assert.equal(requests[0].method, 'PATCH');
  assert.deepEqual(requests[0].body, { favorite: true });
  const updated = studioStoreModule.useStudioStore.getState().outputs[0];
  assert.equal(updated.favorite, true);
  assert.equal(updated.taskId, 'task');
  assert.equal(updated.nodeId, 'node-1');
  assert.equal(updated.attemptIndex, 0);
  assert.deepEqual(updated.resolvedExecutionInputs, receipt);
});

test('an older favorite failure cannot undo or report over a newer successful toggle', async () => {
  studioStoreModule.useStudioStore.setState({ outputs: [output('a', false)], outputRevision: 1 });
  const calls = [];
  globalThis.fetch = () => {
    const call = deferred();
    calls.push(call);
    return call.promise;
  };

  studioStoreModule.useStudioStore.getState().toggleFavoriteOutput('a');
  studioStoreModule.useStudioStore.getState().toggleFavoriteOutput('a');
  calls[1].resolve(jsonResponse({ error: false, outputs: [output('a', false)] }));
  await flushPromises();
  calls[0].resolve(jsonResponse({ error: true, message: 'Stale failure.' }, 409));
  await flushPromises();

  const state = studioStoreModule.useStudioStore.getState();
  assert.equal(state.outputs[0].favorite, false);
  assert.equal(state.galleryBackendError, null);
  assert.equal(state.galleryRequests.mutation.pending, 0);
});

test('a failed output delete restores its target without removing a concurrent output', async () => {
  studioStoreModule.useStudioStore.setState({ outputs: [output('a'), output('b')], outputRevision: 1 });
  const call = deferred();
  globalThis.fetch = () => call.promise;
  studioStoreModule.useStudioStore.getState().deleteOutput('a');
  studioStoreModule.useStudioStore.setState((state) => ({
    outputs: [output('c'), ...state.outputs],
    outputRevision: state.outputRevision + 1,
  }));
  call.resolve(jsonResponse({ error: true, message: 'Delete rejected.' }, 409));
  await flushPromises();

  const state = studioStoreModule.useStudioStore.getState();
  assert.deepEqual(new Set(state.outputs.map((item) => item.id)), new Set(['a', 'b', 'c']));
  assert.equal(state.galleryBackendError, 'Delete rejected.');
});

function encodedVideoOutput(
  metadata = { source: 'encoded-file', width: 592, height: 832, frame_count: 129, fps: 24, duration_seconds: 5.38 },
) {
  return outputContracts.coerceStudioOutput({
    ...output('encoded-video'),
    url: '/file?file=video.mp4',
    displayType: 'video',
    width: 640,
    height: 800,
    formSnapshot: { width: 640, height: 800, numFrames: 132, fps: 24 },
    mediaItems: [{ index: 0, url: '/file?file=video.mp4', displayType: 'video', mediaMetadata: metadata }],
  });
}

test('encoded video metadata survives the output boundary without rewriting generation controls', () => {
  const value = encodedVideoOutput();
  assert.deepEqual(value.mediaItems[0].mediaMetadata, {
    source: 'encoded-file',
    width: 592,
    height: 832,
    frame_count: 129,
    fps: 24,
    duration_seconds: 5.38,
  });
  assert.equal(value.width, 640);
  assert.equal(value.height, 800);
  assert.equal(value.formSnapshot.numFrames, 132);
  assert.equal(value.formSnapshot.width, 640);
});

test('encoded video metadata rejects unsupported sources and invalid numeric claims', () => {
  for (const metadata of [
    null,
    [],
    { source: 'requested', width: 592 },
    { source: 'encoded-file', width: -1, height: '832', frame_count: 1.5, fps: Infinity, duration_seconds: NaN },
  ]) {
    assert.equal(encodedVideoOutput(metadata).mediaItems[0].mediaMetadata, undefined);
  }
  assert.deepEqual(
    encodedVideoOutput({ source: 'encoded-file', width: 592, height: 832, fps: '24' }).mediaItems[0].mediaMetadata,
    { source: 'encoded-file', width: 592, height: 832 },
  );
});

test('encoded video labels prefer the primary measured item and distinguish legacy requested settings', () => {
  const value = encodedVideoOutput();
  const before = structuredClone(value);
  value.mediaItems.unshift({
    index: 1,
    url: '/other.mp4',
    displayType: 'video',
    mediaMetadata: { source: 'encoded-file', width: 32, height: 32 },
  });
  assert.equal(outputUtils.videoOutputSummary(value), '592x832 | 129 frames | 24fps');
  value.mediaItems.shift();
  assert.deepEqual(value, before);
  assert.equal(outputUtils.videoOutputSummary(encodedVideoOutput(undefined)), '592x832 | 129 frames | 24fps');
  assert.equal(outputUtils.videoOutputSummary(encodedVideoOutput(null)), 'Requested 640x800 | 132 frames | 24fps');
  assert.equal(
    outputUtils.videoOutputSummary(encodedVideoOutput({ source: 'encoded-file', width: 592, height: 832 })),
    '592x832',
  );
});
