import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

let activityModule;
let durationModule;
let modelInstallModule;
let outputContracts;
let flowStoreModule;
let issueStoreModule;
let settingsStoreModule;
let snackbarModule;
let studioStoreModule;
let taskStoreModule;
let server;
let originalFetch;

test('Queue terminal details supersede stale progress while retaining failure diagnostics', () => {
  const stale = {
    message: 'Running modules.Primitive.DataViewer',
    phase: 'executing',
    current_step: 2,
    total_steps: 4,
  };
  assert.equal(activityModule.runActivityDetailForTask({ ...stale, status: 'completed' }), 'Completed');
  assert.equal(activityModule.runActivityDetailForTask({ ...stale, status: 'cancelled' }), 'Cancelled');
  assert.equal(
    activityModule.runActivityDetailForTask({ ...stale, status: 'failed', error: 'Load failed' }),
    'Load failed',
  );
  assert.equal(
    activityModule.runActivityDetailForTask({ status: 'failed', message: 'Worker exited' }),
    'Worker exited',
  );
  assert.match(activityModule.runActivityDetailForTask({ ...stale, status: 'running' }), /Running|2/u);
});

test('Queue accepts batch upscale frame progress through the existing phase contract', () => {
  const detail = activityModule.runActivityDetailForTask({
    status: 'running',
    phase: 'upscaling',
    message: 'Upscaling frame 1/405',
    current_step: 1,
    total_steps: 405,
    elapsed_seconds: 0.4,
    average_step_seconds: 0.4,
    eta_seconds: 161.6,
  });
  assert.match(detail, /Upscaling frame 1\/405/u);
  assert.match(detail, /Phase: upscaling/u);
  assert.match(detail, /Step 1\/405/u);
  assert.match(detail, /ETA/u);
});

test('Session and queue duration labels carry rounded seconds and preserve short or missing values', () => {
  const { formatRunDuration } = durationModule;
  for (const [milliseconds, expected] of [
    [0, '0ms'],
    [425, '425ms'],
    [2500, '2.5s'],
    [60000, '1:00'],
    [1559499, '25:59'],
    [1559500, '26:00'],
    [3599499, '59:59'],
    [3599500, '60:00'],
    [undefined, '-'],
    [Number.NaN, '-'],
  ]) {
    assert.equal(formatRunDuration(milliseconds), expected);
  }
});

test('Run progress details and download estimates carry across minute and hour boundaries', () => {
  const detail = activityModule.runActivityDetailForTask({
    status: 'running',
    current_step: 1,
    total_steps: 2,
    elapsed_seconds: 1559.5,
    eta_seconds: 119.5,
    phase_timings: { component_loading: 3599.5 },
  });
  assert.match(detail, /Elapsed 26m 0s · ETA 2m 0s · Phase timings: component loading 60m 0s/u);
  assert.match(activityModule.runActivityDetailForTask({ status: 'running', elapsed_seconds: 0 }), /Elapsed 0s/u);
  assert.doesNotMatch(activityModule.runActivityDetailForTask({ status: 'running' }), /Elapsed/u);

  const { formatDownloadEta, formatDownloadDuration } = modelInstallModule;
  assert.equal(formatDownloadEta(7140), '1 hr 59 min');
  assert.equal(formatDownloadEta(7199.5), '2 hr 0 min');
  assert.equal(formatDownloadEta(7200), '2 hr 0 min');
  assert.equal(formatDownloadDuration(1, 7200.5), '2 hr 0 min');
  assert.equal(formatDownloadEta(0), '');
  assert.equal(formatDownloadEta(undefined), '');
});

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
  const sessionValues = new Map();
  globalThis.sessionStorage = {
    getItem: (key) => sessionValues.get(key) ?? null,
    setItem: (key, value) => sessionValues.set(key, String(value)),
    removeItem: (key) => sessionValues.delete(key),
  };
  globalThis.window = {
    localStorage: globalThis.localStorage,
    sessionStorage: globalThis.sessionStorage,
    location: { origin: 'http://127.0.0.1:5191' },
  };
  server = await createServer({
    root: ROOT,
    configFile: false,
    logLevel: 'silent',
    optimizeDeps: { entries: [], noDiscovery: true },
    server: { middlewareMode: true, watch: null },
    appType: 'custom',
  });
  activityModule = await server.ssrLoadModule('/src/studio/runActivity.ts');
  durationModule = await server.ssrLoadModule('/src/utils/formatExecutionTime.ts');
  modelInstallModule = await server.ssrLoadModule('/src/studio/modelInstall.ts');
  outputContracts = await server.ssrLoadModule('/src/studio/outputContracts.ts');
  flowStoreModule = await server.ssrLoadModule('/src/stores/useFlowStore.ts');
  issueStoreModule = await server.ssrLoadModule('/src/stores/useRunIssueStore.ts');
  settingsStoreModule = await server.ssrLoadModule('/src/stores/useSettingsStore.ts');
  snackbarModule = await server.ssrLoadModule('/src/ui/snackbar.ts');
  studioStoreModule = await server.ssrLoadModule('/src/stores/useStudioStore.ts');
  taskStoreModule = await server.ssrLoadModule('/src/stores/useTaskStore.ts');
  originalFetch = globalThis.fetch;
});

beforeEach(() => {
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ task: { task_id: 'fallback-task' }, outputs: [] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  studioStoreModule.useStudioStore.setState({
    outputs: [],
    currentRunContext: null,
    runContextsByClientRunId: {},
    runContextsByTaskId: {},
  });
  settingsStoreModule.useSettingsStore.setState({
    isRightPanelOpen: false,
    rightPanelTab: 'studio',
    mediaViewerOpener: null,
    workflowFocusRequest: null,
    runActivityPendingTaskId: null,
  });
  taskStoreModule.useTaskStore.setState({
    queuedTasks: {},
    currentTask: undefined,
    failedTasks: {},
    sessionRuns: [],
    focusedTaskId: null,
  });
  issueStoreModule.useRunIssueStore.setState({
    failure: null,
    failureDialogOpen: false,
    failuresByTaskId: {},
  });
  snackbarModule.closeSnackbar();
});

after(async () => {
  globalThis.fetch = originalFetch;
  await server?.close();
});

function output(overrides = {}) {
  const form = studioStoreModule.useStudioStore.getState().form;
  return {
    id: 'output-one',
    clientRunId: 'client-one',
    workflowTabId: 'closed-workflow',
    nodeId: 'preview-node',
    fieldKey: 'image',
    value: '/cache/output.png',
    url: '/cache/output.png',
    mode: form.mode,
    modelType: form.modelType,
    modelLabel: 'Test model',
    repo: 'test/model',
    taskId: 'task-one',
    prompt: '',
    negativePrompt: '',
    seed: 1,
    width: 64,
    height: 64,
    steps: 1,
    guidanceScale: 1,
    referenceImages: [],
    formSnapshot: form,
    createdAt: 1,
    favorite: false,
    displayType: 'image',
    ...overrides,
  };
}

test('run outputs preserve declared JSON with backend file URLs and structured, null and zero values', () => {
  for (const value of [{ message: '<img src=x onerror="alert(1)">', values: [false, 'हैलो'] }, null, 0]) {
    for (const withMediaItem of [false, true]) {
      const url = '/file?file=%40data%2Fstudio%2Foutputs%2Frecorded.json';
      const record = output({
        displayType: 'json',
        url,
        value,
        mediaItems: withMediaItem ? [{ index: 0, displayType: 'json', url, value }] : undefined,
      });
      const items = activityModule.mediaViewerItemsForRun([record]);
      assert.equal(items.length, 1);
      assert.equal(items[0].kind, 'text');
      assert.equal(items[0].text, JSON.stringify(value, null, 2));
      assert.equal(items[0].url, undefined);
    }
  }
});

test('run outputs retain explicit null from parsed JSON history and per-item captures', () => {
  const url = '/file?file=recorded.json';
  for (const withMediaItem of [false, true]) {
    const record = outputContracts.coerceStudioOutput({
      id: 'parsed-json',
      displayType: 'json',
      url,
      value: withMediaItem ? { legacy: 'fallback' } : null,
      mediaItems: withMediaItem ? [{ index: 0, displayType: 'json', url, value: null }] : undefined,
    });
    assert.equal(activityModule.mediaViewerItemsForRun([record])[0].text, 'null');
  }
});

function deferredResponse() {
  let resolve;
  const promise = new Promise((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

test('queue and shelf rows derive the same run activity target', () => {
  assert.deepEqual(
    activityModule.runActivityTargetForTask(
      {
        id: 'session-id',
        task_id: 'task-id',
        client_run_id: 'client-id',
        workflow_tab_id: 'workflow-id',
        current_node: 'node-id',
        status: 'completed',
        name: 'Named workflow run',
      },
      'fallback-id',
      'queued',
    ),
    {
      taskId: 'task-id',
      clientRunId: 'client-id',
      workflowTabId: 'workflow-id',
      nodeId: 'node-id',
      status: 'completed',
      name: 'Named workflow run',
    },
  );
  assert.deepEqual(activityModule.runActivityTargetForTask({ name: 'Failed run' }, 'failed-map-key', 'failed'), {
    taskId: 'failed-map-key',
    clientRunId: undefined,
    workflowTabId: undefined,
    nodeId: undefined,
    status: 'failed',
    name: 'Failed run',
  });
});

test('run activity rows prefer the workflow title over the generic execution name', () => {
  assert.equal(
    activityModule.runActivityLabelForTask({
      name: 'Graph execution',
      workflow_title: 'Qwen product relight',
    }),
    'Qwen product relight',
  );
  assert.equal(activityModule.runActivityLabelForTask({ name: 'Named qualification' }), 'Named qualification');
  assert.equal(activityModule.runActivityLabelForTask({ name: 'Graph execution' }, 'task-id'), 'task-id');
});

test('session activity lists the newest run first without mutating store order', () => {
  const stored = [
    { id: 'old', status: 'completed', createdAtMs: 100, completedAtMs: 200 },
    { id: 'active', status: 'running', createdAtMs: 250, startedAtMs: 300 },
    { id: 'newest', status: 'completed', createdAtMs: 150, completedAtMs: 400 },
  ];
  assert.deepEqual(
    activityModule.sortSessionRunsNewestFirst(stored).map((run) => run.id),
    ['newest', 'active', 'old'],
  );
  assert.deepEqual(
    stored.map((run) => run.id),
    ['old', 'active', 'newest'],
  );
});

test('task matching is strict before client-run fallback and media collections remain viewable', () => {
  const records = [
    output(),
    output({ id: 'wrong-task', taskId: 'task-two', clientRunId: 'client-one', url: '/cache/wrong.png' }),
    output({
      id: 'conflicting-client',
      clientRunId: 'other-client',
      mediaItems: [
        {
          index: 0,
          taskId: 'task-one',
          clientRunId: 'client-one',
          url: '/cache/conflict.png',
          displayType: 'image',
        },
      ],
    }),
  ];
  const matched = activityModule.outputsForRun(records, 'task-one', 'client-one');
  assert.deepEqual(
    matched.map((item) => item.id),
    ['output-one'],
  );
  assert.deepEqual(activityModule.outputsForRun([records[1]], 'task-one', 'client-one'), []);
  assert.deepEqual(activityModule.outputsForRun([records[2]], 'task-one', 'client-one'), []);
  assert.deepEqual(
    activityModule
      .outputsForRun(
        [output({ id: 'legacy-client-only', taskId: null, clientRunId: 'client-one' })],
        'task-one',
        'client-one',
      )
      .map((item) => item.id),
    ['legacy-client-only'],
  );

  const items = activityModule.mediaViewerItemsForRun([
    output({
      mediaItems: [
        { index: 0, url: '/cache/clip.mp4', displayType: 'video', label: 'Clip' },
        { index: 1, url: '/cache/audio.wav', displayType: 'audio', label: 'Soundtrack' },
      ],
    }),
  ]);
  assert.deepEqual(
    items.map((item) => [item.kind, item.label]),
    [
      ['video', 'Clip'],
      ['audio', 'Soundtrack'],
    ],
  );
});

test('same-text run notifications remain individually actionable by task', () => {
  snackbarModule.enqueueSnackbar('Generation completed', {
    action: { type: 'open_task_run', taskId: 'task-one', outcome: 'completed' },
  });
  snackbarModule.enqueueSnackbar('Generation completed', {
    action: { type: 'open_task_run', taskId: 'task-two', outcome: 'completed' },
  });
  assert.deepEqual(
    snackbarModule.getToastItems().map((item) => item.action.taskId),
    ['task-one', 'task-two'],
  );
});

test('a completion burst cannot evict an actionable failure or extend the notification limit indefinitely', () => {
  snackbarModule.enqueueSnackbar('Inspect this failure', {
    persist: true,
    variant: 'error',
    action: { type: 'open_task_run', taskId: 'retained-failure', outcome: 'failed' },
  });
  for (let index = 0; index < 14; index++) {
    snackbarModule.enqueueSnackbar('Generation completed', {
      action: { type: 'open_task_run', taskId: `burst-${index}`, outcome: 'completed' },
    });
  }
  const items = snackbarModule.getToastItems();
  assert.equal(items.length, 11);
  assert.equal(items[0].action.taskId, 'retained-failure');
  assert.equal(items.at(-1).action.taskId, 'burst-13');
  snackbarModule.closeRunCompletions();
  assert.deepEqual(snackbarModule.getToastItems(), [items[0]]);
});

test('the browser checkpoint preserves every dirty document beyond twelve tabs', () => {
  const tabs = Array.from({ length: 15 }, (_, index) => ({
    id: `unsaved-${index}`,
    title: `Unsaved ${index}`,
    createdAt: index,
    updatedAt: index,
    dirty: true,
    source: 'manual',
    snapshot: {
      nodes: [
        {
          id: `text-${index}`,
          position: { x: index, y: 0 },
          type: 'custom',
          data: { module: 'modules.Primitive', action: 'Text', params: { value: { value: `Keep ${index}` } } },
        },
      ],
      edges: [{ id: `wire-${index}`, source: `text-${index}`, target: `viewer-${index}` }],
    },
  }));
  const checkpoint = studioStoreModule.workflowTabsForLocalCheckpoint(tabs, 'unsaved-14');
  assert.deepEqual(checkpoint, tabs);
  const store = studioStoreModule.useStudioStore;
  const before = store.getState();
  try {
    store.setState({ workflowTabs: tabs, activeWorkflowTabId: 'unsaved-14' });
    assert.deepEqual(JSON.parse(sessionStorage.getItem('modiff.studio')).state.workflowTabs, tabs);
  } finally {
    store.setState(before);
  }
});

test('checkpoint quota failure visibly requests preservation and clears only after a successful write', () => {
  const write = sessionStorage.setItem;
  const warn = console.warn;
  const store = studioStoreModule.useStudioStore;
  const messages = [];
  try {
    console.warn = (...args) => messages.push(args);
    sessionStorage.setItem = () => {
      throw new DOMException('Full', 'QuotaExceededError');
    };
    store.setState({ launcherDismissed: true });
    store.setState({ launcherDismissed: false });
    const warnings = snackbarModule.getToastItems().filter((item) => item.id === 'studio-checkpoint-write-failed');
    assert.equal(warnings.length, 1);
    assert.equal(warnings[0].persist, true);
    assert.match(warnings[0].message, /Save or export unsaved workflows before refreshing/);
    sessionStorage.setItem = write;
    store.setState({ launcherDismissed: true });
    assert.equal(
      snackbarModule.getToastItems().some((item) => item.id === 'studio-checkpoint-write-failed'),
      false,
    );
  } finally {
    sessionStorage.setItem = write;
    console.warn = warn;
    store.setState({ launcherDismissed: false });
  }
});

for (const label of ['flow', 'settings']) {
  test(`${label} mutations survive checkpoint quota failures with a visible preservation warning`, () => {
    const store = label === 'flow' ? flowStoreModule.useFlowStore : settingsStoreModule.useSettingsStore;
    const before = store.getState();
    const targetStorage = label === 'flow' ? sessionStorage : localStorage;
    const write = targetStorage.setItem;
    const warn = console.warn;
    const mutation = label === 'flow' ? { viewport: { x: 17, y: 19, zoom: 0.75 } } : { isRightPanelOpen: false };
    try {
      console.warn = () => {};
      targetStorage.setItem = () => {
        throw new DOMException('Full', 'QuotaExceededError');
      };
      assert.doesNotThrow(() => store.setState(mutation));
      for (const [key, value] of Object.entries(mutation)) assert.deepEqual(store.getState()[key], value);
      assert.equal(
        snackbarModule.getToastItems().filter((item) => item.id === 'studio-checkpoint-write-failed').length,
        1,
      );
    } finally {
      targetStorage.setItem = write;
      console.warn = warn;
      store.setState(before);
    }
  });
}

test('checkpoint warning clears only after every failed namespace has recovered', () => {
  const flow = flowStoreModule.useFlowStore;
  const settings = settingsStoreModule.useSettingsStore;
  const studio = studioStoreModule.useStudioStore;
  const before = [flow.getState(), settings.getState(), studio.getState()];
  const localWrite = localStorage.setItem;
  const sessionWrite = sessionStorage.setItem;
  const warn = console.warn;
  const failed = new Set(['modiff.flow', 'modiff.settings']);
  try {
    console.warn = () => {};
    const failingWrite = (storage, write) => (name, value) => {
      if (failed.has(name)) throw new DOMException('Full', 'QuotaExceededError');
      return write.call(storage, name, value);
    };
    localStorage.setItem = failingWrite(localStorage, localWrite);
    sessionStorage.setItem = failingWrite(sessionStorage, sessionWrite);
    assert.doesNotThrow(() => flow.setState({ viewport: { x: 17, y: 19, zoom: 0.75 } }));
    assert.doesNotThrow(() => settings.setState({ isRightPanelOpen: false }));
    studio.setState({ launcherDismissed: true });
    assert.equal(
      snackbarModule.getToastItems().filter((item) => item.id === 'studio-checkpoint-write-failed').length,
      1,
    );
    failed.delete('modiff.flow');
    flow.setState(before[0]);
    assert.equal(
      snackbarModule.getToastItems().some((item) => item.id === 'studio-checkpoint-write-failed'),
      true,
    );
    failed.delete('modiff.settings');
    settings.setState(before[1]);
    assert.equal(
      snackbarModule.getToastItems().some((item) => item.id === 'studio-checkpoint-write-failed'),
      false,
    );
  } finally {
    localStorage.setItem = localWrite;
    sessionStorage.setItem = sessionWrite;
    console.warn = warn;
    [flow, settings, studio].forEach((store, index) => store.setState(before[index]));
  }
});

test('the browser crash checkpoint bounds saved tabs and retains every dirty and active workflow', () => {
  const tabs = Array.from({ length: 40 }, (_, index) => ({
    id: `workflow-${index}`,
    title: `Workflow ${index}`,
    createdAt: index,
    updatedAt: index,
    dirty: index % 3 === 0,
    source: 'manual',
    snapshot: { nodes: [], edges: [] },
  }));
  const checkpoint = studioStoreModule.workflowTabsForLocalCheckpoint(tabs, 'workflow-2');

  assert.equal(checkpoint.length, 15);
  assert.ok(checkpoint.some((tab) => tab.id === 'workflow-2'));
  assert.ok(tabs.filter((tab) => tab.dirty).every((tab) => checkpoint.includes(tab)));
  const savedTabs = tabs.map((tab) => ({ ...tab, dirty: false }));
  const savedCheckpoint = studioStoreModule.workflowTabsForLocalCheckpoint(savedTabs, 'workflow-2');
  assert.equal(savedCheckpoint.length, 12);
  assert.ok(savedCheckpoint.some((tab) => tab.id === 'workflow-2'));
  assert.deepEqual(
    checkpoint,
    tabs.filter((tab) => checkpoint.includes(tab)),
  );
  assert.equal(new Set(checkpoint.map((tab) => tab.id)).size, checkpoint.length);
  const duplicateIds = tabs.map((tab) => ({ ...tab, id: 'duplicate' }));
  assert.equal(studioStoreModule.workflowTabsForLocalCheckpoint(duplicateIds, null).length, 12);
  assert.equal(studioStoreModule.workflowTabsForLocalCheckpoint(Array(40).fill(tabs[0]), null).length, 12);
});

for (const intent of ['saved', 'draft']) {
  test(`large inactive ${intent} graphs cannot crowd the active workflow out of its browser checkpoint`, () => {
    const store = studioStoreModule.useStudioStore;
    const before = store.getState();
    const originalWrite = sessionStorage.setItem;
    const originalWarn = console.warn;
    const tabs = Array.from({ length: 4 }, (_, index) => ({
      id: `large-saved-${index}`,
      title: `Large saved ${index}`,
      createdAt: index,
      updatedAt: index,
      dirty: false,
      intent,
      backendRevision: 1,
      snapshot: { nodes: [{ text: 'x'.repeat(700_000) }], edges: [] },
    }));
    const dirty = { ...tabs[0], id: 'unsaved-edit', dirty: true, snapshot: { nodes: [{ text: 'keep' }], edges: [] } };
    tabs.push(dirty);
    try {
      // Deterministic quota fault, without allocating or filling physical browser storage.
      sessionStorage.setItem = (key, value) => {
        if (key === 'modiff.studio' && value.length > 2_000_000) throw new Error('UNIT checkpoint quota');
        originalWrite(key, value);
      };
      console.warn = () => {};
      store.setState({ workflowTabs: tabs, activeWorkflowTabId: 'large-saved-3' });
      const saved = JSON.parse(sessionStorage.getItem('modiff.studio')).state;
      assert.equal(saved.activeWorkflowTabId, 'large-saved-3');
      assert.ok(saved.workflowTabs.some((tab) => tab.id === 'large-saved-3'));
      assert.deepEqual(
        saved.workflowTabs.find((tab) => tab.id === dirty.id),
        dirty,
      );
      assert.equal(
        store.getState().workflowTabs,
        tabs,
        'cache trimming must not close live tabs or change their documents',
      );
      assert.ok(saved.workflowTabs.length < tabs.length);
    } finally {
      sessionStorage.setItem = originalWrite;
      console.warn = originalWarn;
      store.setState(before);
    }
  });
}

test('checkpoint size trimming preserves dirty, active and unacknowledged documents', () => {
  const base = {
    title: 'Large',
    createdAt: 0,
    updatedAt: 0,
    dirty: false,
    intent: 'saved',
    backendRevision: 1,
    snapshot: { nodes: [{ text: 'x'.repeat(1_200_000) }], edges: [] },
  };
  const tabs = [
    { ...base, id: 'old-saved' },
    { ...base, id: 'active' },
    { ...base, id: 'dirty', dirty: true },
    { ...base, id: 'unacknowledged', backendRevision: undefined },
    { ...base, id: 'draft', intent: 'draft' },
  ];
  const checkpoint = studioStoreModule.workflowTabsForLocalCheckpoint(tabs, 'active');
  assert.deepEqual(checkpoint, tabs.slice(1, 4));
});

test('reordering tabs changes only their order and persists that order', () => {
  const store = studioStoreModule.useStudioStore;
  store.getState().ensureWorkflowTabs();
  store.getState().createWorkflowTab('Reorder A');
  store.getState().createWorkflowTab('Reorder B');
  const before = store.getState();
  const flow = flowStoreModule.useFlowStore.getState();
  const source = before.workflowTabs.at(-1);
  const target = before.workflowTabs[0];
  before.moveWorkflowTab(source.id, target.id, 'before');
  const after = store.getState();
  assert.deepEqual(after.workflowTabs, [source, ...before.workflowTabs.slice(0, -1)]);
  for (const key of Object.keys(before)) {
    if (key !== 'workflowTabs') assert.equal(after[key], before[key], key);
  }
  assert.equal(flowStoreModule.useFlowStore.getState(), flow);
  assert.deepEqual(
    JSON.parse(sessionStorage.getItem('modiff.studio')).state.workflowTabs.map((tab) => tab.id),
    after.workflowTabs.map((tab) => tab.id),
  );
  after.moveWorkflowTab(source.id, target.id, 'after');
  assert.equal(store.getState().workflowTabs[1], source);
  const unchanged = store.getState();
  unchanged.moveWorkflowTab(source.id, target.id, 'after');
  unchanged.moveWorkflowTab('missing', target.id, 'before');
  unchanged.moveWorkflowTab(source.id, 'removed', 'before');
  unchanged.moveWorkflowTab(source.id, source.id, 'before');
  assert.equal(store.getState(), unchanged);
});

test('an explicit request to inspect the originating workflow selects the run node', async () => {
  const studio = studioStoreModule.useStudioStore.getState();
  studio.ensureWorkflowTabs();
  const originId = studioStoreModule.useStudioStore.getState().activeWorkflowTabId;
  studio.createWorkflowTab('Other workflow');
  assert.notEqual(studioStoreModule.useStudioStore.getState().activeWorkflowTabId, originId);

  const result = await activityModule.openRunActivity({
    taskId: 'task-open',
    preferWorkflow: true,
    workflowTabId: originId,
    nodeId: 'origin-node',
    status: 'completed',
  });

  assert.equal(result, 'workflow');
  assert.equal(studioStoreModule.useStudioStore.getState().activeWorkflowTabId, originId);
  assert.equal(settingsStoreModule.useSettingsStore.getState().rightPanelTab, 'studio');
  assert.deepEqual(settingsStoreModule.useSettingsStore.getState().workflowFocusRequest, {
    workflowTabId: originId,
    nodeId: 'origin-node',
    requestId: settingsStoreModule.useSettingsStore.getState().workflowFocusRequest.requestId,
    requestedAt: settingsStoreModule.useSettingsStore.getState().workflowFocusRequest.requestedAt,
  });
});

test('a workflow restoration error is contained and reveals the exact Queue task instead of rejecting', async () => {
  const studio = studioStoreModule.useStudioStore.getState();
  studio.ensureWorkflowTabs();
  const originId = studioStoreModule.useStudioStore.getState().activeWorkflowTabId;
  const switchWorkflowTab = studioStoreModule.useStudioStore.getState().switchWorkflowTab;
  studioStoreModule.useStudioStore.setState({
    switchWorkflowTab: () => {
      throw new DOMException('Browser storage quota exceeded.', 'QuotaExceededError');
    },
  });

  try {
    const result = await activityModule.openRunActivity({
      taskId: 'quota-failure-task',
      workflowTabId: originId,
      status: 'running',
    });

    assert.equal(result, 'queue');
    assert.equal(taskStoreModule.useTaskStore.getState().focusedTaskId, 'quota-failure-task');
    assert.equal(settingsStoreModule.useSettingsStore.getState().rightPanelTab, 'queue');
    assert.equal(settingsStoreModule.useSettingsStore.getState().runActivityPendingTaskId, null);
    assert.match(String(snackbarModule.getToastItems().at(-1)?.message), /Could not restore that workflow/);
  } finally {
    studioStoreModule.useStudioStore.setState({ switchWorkflowTab });
  }
});

test('a completed run previews its exact output even when its workflow is still open', async () => {
  const studio = studioStoreModule.useStudioStore.getState();
  studio.ensureWorkflowTabs();
  const workflowTabId = studioStoreModule.useStudioStore.getState().activeWorkflowTabId;
  studioStoreModule.useStudioStore.setState({ outputs: [output()] });
  assert.equal(
    await activityModule.openRunActivity({
      taskId: 'task-one',
      clientRunId: 'client-one',
      workflowTabId,
      status: 'completed',
    }),
    'preview',
  );
  assert.equal(settingsStoreModule.useSettingsStore.getState().mediaViewerOpener.items[0].url, '/cache/output.png');
});

test('a completed closed workflow opens exact run output without recreating its tab', async () => {
  studioStoreModule.useStudioStore.setState({ outputs: [output()] });
  const beforeIds = studioStoreModule.useStudioStore.getState().workflowTabs.map((tab) => tab.id);

  const result = await activityModule.openRunActivity({
    taskId: 'task-one',
    clientRunId: 'client-one',
    workflowTabId: 'closed-workflow',
    status: 'completed',
    name: 'Closed render',
  });

  assert.equal(result, 'preview');
  assert.deepEqual(
    studioStoreModule.useStudioStore.getState().workflowTabs.map((tab) => tab.id),
    beforeIds,
  );
  assert.equal(
    settingsStoreModule.useSettingsStore.getState().mediaViewerOpener.title,
    'Output preview - Closed render',
  );
  assert.equal(settingsStoreModule.useSettingsStore.getState().mediaViewerOpener.items[0].url, '/cache/output.png');
  assert.deepEqual(settingsStoreModule.useSettingsStore.getState().mediaViewerOpener.workflow, {
    taskId: 'task-one',
    clientRunId: 'client-one',
    workflowTabId: 'closed-workflow',
    nodeId: null,
    name: 'Closed render',
  });
});

test('a completed closed workflow recovers its output from the exact backend run after local state loss', async () => {
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        task: { task_id: 'backend-task', client_run_id: 'backend-client', status: 'completed' },
        workflow_id: 'closed-workflow',
        workflow_title: 'Recovered render',
        outputs: [
          output({
            id: 'backend-output',
            taskId: 'backend-task',
            clientRunId: 'backend-client',
            url: '/cache/backend-output.png',
          }),
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );

  const result = await activityModule.openRunActivity({
    taskId: 'backend-task',
    clientRunId: 'backend-client',
    workflowTabId: 'closed-workflow',
    status: 'completed',
  });

  assert.equal(result, 'preview');
  assert.equal(
    settingsStoreModule.useSettingsStore.getState().mediaViewerOpener.title,
    'Output preview - Recovered render',
  );
  assert.equal(
    settingsStoreModule.useSettingsStore.getState().mediaViewerOpener.items[0].url,
    '/cache/backend-output.png',
  );
});

test('a mismatched backend output never opens for another completed run', async () => {
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        task: { task_id: 'requested-task', client_run_id: 'requested-client', status: 'completed' },
        outputs: [
          output({
            id: 'wrong-backend-output',
            taskId: 'different-task',
            clientRunId: 'requested-client',
          }),
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );

  const result = await activityModule.openRunActivity({
    taskId: 'requested-task',
    clientRunId: 'requested-client',
    workflowTabId: 'closed-workflow',
    status: 'completed',
  });

  assert.equal(result, 'queue');
  assert.equal(settingsStoreModule.useSettingsStore.getState().mediaViewerOpener, null);
  assert.equal(
    snackbarModule.getToastItems().at(-1)?.message,
    'Run completed, but no previewable output was generated. Showing its Queue details.',
  );
});

test('the output preview action restores a completed workflow from its durable output after backend restart', async () => {
  const studio = studioStoreModule.useStudioStore.getState();
  const restoredNode = {
    id: 'completed-preview-node',
    type: 'custom',
    position: { x: 80, y: 40 },
    data: {
      module: 'modules.Image',
      action: 'Preview',
      type: 'custom',
      label: 'Preview Image',
      category: 'image',
      description: '',
      resizable: true,
      skipParamsCheck: false,
      style: {},
      params: {},
      time: [0, 0, 0],
      memory: [0, 0, 0],
      cache: false,
    },
  };
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        task: {
          task_id: 'completed-task',
          client_run_id: 'completed-client',
          workflow_tab_id: 'completed-workflow',
          status: 'completed',
        },
        workflow_id: null,
        workflow_title: null,
        workflow_snapshot: null,
        outputs: [
          output({
            id: 'completed-output',
            taskId: 'completed-task',
            clientRunId: 'completed-client',
            workflowTabId: 'completed-workflow',
            apiGraphSnapshot: {
              runtimeHints: {
                workflowTabId: 'completed-workflow',
                workflowTitle: 'Completed workflow',
                workflowSnapshot: {
                  nodes: [restoredNode],
                  edges: [],
                  viewport: { x: 0, y: 0, zoom: 1 },
                  studioForm: studio.form,
                  studioGraphBinding: null,
                  selectedMode: studio.selectedMode,
                  activeTemplateId: null,
                  sourceOutputId: null,
                  pinnedGraphInputIds: [],
                },
              },
            },
          }),
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );

  const result = await activityModule.openRunActivity({
    taskId: 'completed-task',
    clientRunId: 'completed-client',
    workflowTabId: 'completed-workflow',
    status: 'completed',
    preferWorkflow: true,
  });

  assert.equal(result, 'workflow');
  assert.equal(studioStoreModule.useStudioStore.getState().activeWorkflowTabId, 'completed-workflow');
  assert.ok(flowStoreModule.useFlowStore.getState().nodes.some((node) => node.id === 'completed-preview-node'));
});

test('a failed closed workflow selects the task-specific error instead of a newer failure', async () => {
  const issues = issueStoreModule.useRunIssueStore.getState();
  issues.reportFailure({ taskId: 'older-failure', message: 'Exact older failure' }, false);
  issues.reportFailure({ taskId: 'newer-failure', message: 'Different newer failure' }, false);

  const result = await activityModule.openRunActivity({
    taskId: 'older-failure',
    workflowTabId: 'closed-workflow',
    status: 'failed',
  });

  assert.equal(result, 'failure');
  assert.equal(issueStoreModule.useRunIssueStore.getState().failure.taskId, 'older-failure');
  assert.equal(issueStoreModule.useRunIssueStore.getState().failure.message, 'Exact older failure');
  assert.equal(issueStoreModule.useRunIssueStore.getState().failureDialogOpen, true);
});

test('stored failure provenance reveals its open workflow and failed node when the notification omits them', async () => {
  const studio = studioStoreModule.useStudioStore.getState();
  studio.ensureWorkflowTabs();
  const originId = studioStoreModule.useStudioStore.getState().activeWorkflowTabId;
  studio.createWorkflowTab('Other workflow');
  assert.notEqual(studioStoreModule.useStudioStore.getState().activeWorkflowTabId, originId);
  issueStoreModule.useRunIssueStore
    .getState()
    .reportFailure(
      { taskId: 'stored-failure', workflowTabId: originId, nodeId: 'failed-node', message: 'Exact stored failure' },
      false,
    );

  const result = await activityModule.openRunActivity({
    taskId: 'stored-failure',
    status: 'failed',
  });

  assert.equal(result, 'failure');
  assert.equal(studioStoreModule.useStudioStore.getState().activeWorkflowTabId, originId);
  assert.deepEqual(settingsStoreModule.useSettingsStore.getState().workflowFocusRequest, {
    workflowTabId: originId,
    nodeId: 'failed-node',
    requestId: settingsStoreModule.useSettingsStore.getState().workflowFocusRequest.requestId,
    requestedAt: settingsStoreModule.useSettingsStore.getState().workflowFocusRequest.requestedAt,
  });
  assert.equal(issueStoreModule.useRunIssueStore.getState().failureDialogOpen, true);
});

test('a reloaded failure recovers actionable backend metadata for its exact open workflow', async () => {
  const studio = studioStoreModule.useStudioStore.getState();
  studioStoreModule.useStudioStore.setState({
    workflowTabs: [
      {
        id: 'failure-workflow',
        title: 'Failure workflow',
        createdAt: 1,
        updatedAt: 1,
        dirty: false,
        source: 'manual',
        snapshot: {
          nodes: [],
          edges: [],
          viewport: { x: 0, y: 0, zoom: 1 },
          studioForm: studio.form,
          studioGraphBinding: null,
          selectedMode: studio.selectedMode,
          activeTemplateId: null,
          sourceOutputId: null,
          pinnedGraphInputIds: [],
        },
      },
    ],
    activeWorkflowTabId: 'failure-workflow',
    workflowCanvasHydrated: true,
  });
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        task: {
          task_id: 'reloaded-failure',
          client_run_id: 'reloaded-client',
          run_input_hash: 'reloaded-hash',
          workflow_tab_id: 'failure-workflow',
          status: 'failed',
          node: 'loader-node',
          node_name: 'Load Models',
          message: 'CUDA out of memory while loading',
          exception_type: 'OutOfMemoryError',
          category: 'oom',
          error_code: 'cuda_oom',
          recovery_hint: 'Apply the Low-VRAM preset and retry.',
          oom: true,
        },
        workflow_id: 'failure-workflow',
        outputs: [],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );

  const result = await activityModule.openRunActivity({
    taskId: 'reloaded-failure',
    status: 'failed',
  });

  assert.equal(result, 'failure');
  const failure = issueStoreModule.useRunIssueStore.getState().failure;
  assert.equal(failure.taskId, 'reloaded-failure');
  assert.equal(failure.clientRunId, 'reloaded-client');
  assert.equal(failure.workflowTabId, 'failure-workflow');
  assert.equal(failure.runInputHash, 'reloaded-hash');
  assert.equal(failure.nodeId, 'loader-node');
  assert.equal(failure.nodeName, 'Load Models');
  assert.equal(failure.exceptionType, 'OutOfMemoryError');
  assert.equal(failure.category, 'oom');
  assert.equal(failure.errorCode, 'cuda_oom');
  assert.equal(failure.recoveryHint, 'Apply the Low-VRAM preset and retry.');
  assert.equal(failure.oom, true);
  assert.equal(
    issueStoreModule.runtimeFailureTargetsActiveWorkflow(failure, null, {
      activeWorkflowTabId: 'failure-workflow',
      currentRunContext: null,
      workflowCanvasHydrated: true,
      workflowTabs: [{ id: 'failure-workflow' }],
    }),
    true,
  );
});

test('a running closed workflow with no output falls back to its queue entry', async () => {
  const result = await activityModule.openRunActivity({
    taskId: 'running-task',
    workflowTabId: 'closed-workflow',
    status: 'running',
  });

  assert.equal(result, 'queue');
  assert.equal(taskStoreModule.useTaskStore.getState().focusedTaskId, 'running-task');
  assert.equal(settingsStoreModule.useSettingsStore.getState().rightPanelTab, 'queue');
});

test('an active run from another client restores its workflow snapshot and running node', async () => {
  const studio = studioStoreModule.useStudioStore.getState();
  const remoteNode = {
    id: 'remote-running-node',
    type: 'custom',
    position: { x: 120, y: 80 },
    data: {
      module: 'modules.Image',
      action: 'Preview',
      type: 'custom',
      label: 'Preview Image',
      category: 'image',
      description: 'Preview an image',
      resizable: true,
      skipParamsCheck: false,
      style: {},
      params: {},
      time: [0, 0, 0],
      memory: [0, 0, 0],
      cache: false,
      studioRole: 'preview',
      studioOwned: true,
    },
  };
  globalThis.fetch = async (input) => {
    if (String(input).includes('/workflows/')) {
      return new Response(JSON.stringify({ error: true }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(
      JSON.stringify({
        task: {
          task_id: 'remote-running-task',
          client_run_id: 'remote-running-client',
          workflow_tab_id: 'remote-running-workflow',
          status: 'running',
          progress: 63,
          node_progress: 37,
          current_node: remoteNode.id,
          phase: 'denoising',
          message: 'Denoising 3/8',
        },
        workflow_id: 'remote-running-workflow',
        workflow_title: 'Remote running workflow',
        workflow_snapshot: {
          nodes: [remoteNode],
          edges: [],
          viewport: { x: 0, y: 0, zoom: 1 },
          studioForm: studio.form,
          studioGraphBinding: null,
          selectedMode: studio.selectedMode,
          activeTemplateId: null,
          sourceOutputId: null,
          pinnedGraphInputIds: [],
        },
        outputs: [],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };

  const result = await activityModule.openRunActivity({
    taskId: 'remote-running-task',
    clientRunId: 'remote-running-client',
    workflowTabId: 'remote-running-workflow',
    nodeId: remoteNode.id,
    status: 'running',
  });

  assert.equal(result, 'workflow');
  assert.equal(studioStoreModule.useStudioStore.getState().activeWorkflowTabId, 'remote-running-workflow');
  assert.equal(settingsStoreModule.useSettingsStore.getState().rightPanelTab, 'studio');
  assert.equal(
    settingsStoreModule.useSettingsStore.getState().workflowFocusRequest.workflowTabId,
    'remote-running-workflow',
  );
  const restoredNode = flowStoreModule.useFlowStore.getState().nodes.find((node) => node.id === remoteNode.id);
  assert.equal(restoredNode.data.activeTaskId, 'remote-running-task');
  assert.equal(restoredNode.data.executionStatus, 'running');
  assert.equal(restoredNode.data.executionPhase, 'denoising');
  assert.equal(restoredNode.data.progress, 37);
});

test('an active queue snapshot navigates without waiting for a run lookup during model loading', async () => {
  const studio = studioStoreModule.useStudioStore.getState();
  const remoteNode = {
    id: 'queue-snapshot-node',
    type: 'custom',
    position: { x: 80, y: 60 },
    data: {
      module: 'modules.DiffusersAudio',
      action: 'LoadPipeline',
      type: 'custom',
      label: 'Load Pipeline',
      category: 'audio',
      description: '',
      resizable: true,
      skipParamsCheck: false,
      style: {},
      params: {},
      time: [0, 0, 0],
      memory: [0, 0, 0],
      cache: false,
    },
  };
  taskStoreModule.useTaskStore.setState({
    currentTask: {
      name: 'Graph execution',
      task_id: 'queue-snapshot-task',
      workflow_tab_id: 'queue-snapshot-workflow',
      workflow_title: 'Queued snapshot workflow',
      workflow_snapshot: {
        nodes: [remoteNode],
        edges: [],
        viewport: { x: 0, y: 0, zoom: 1 },
        studioForm: studio.form,
        studioGraphBinding: null,
        selectedMode: studio.selectedMode,
        activeTemplateId: null,
        sourceOutputId: null,
        pinnedGraphInputIds: [],
      },
      status: 'running',
      progress: 16,
      node_progress: 0,
      current_node: remoteNode.id,
      phase: 'loading',
      message: 'Loading pipeline',
    },
  });
  let fetchCount = 0;
  globalThis.fetch = async () => {
    fetchCount += 1;
    throw new Error('The busy backend should not be consulted for navigation.');
  };

  const result = await activityModule.openRunActivity({
    taskId: 'queue-snapshot-task',
    workflowTabId: 'queue-snapshot-workflow',
    nodeId: remoteNode.id,
    status: 'running',
  });

  assert.equal(result, 'workflow');
  assert.equal(fetchCount, 0);
  assert.equal(studioStoreModule.useStudioStore.getState().activeWorkflowTabId, 'queue-snapshot-workflow');
  const restoredNode = flowStoreModule.useFlowStore.getState().nodes.find((node) => node.id === remoteNode.id);
  assert.equal(restoredNode.data.executionStatus, 'running');
  assert.equal(restoredNode.data.executionPhase, 'loading');
});

test('a slower earlier lookup cannot replace the result of the latest activity click', async () => {
  const requests = [];
  globalThis.fetch = () => {
    const response = deferredResponse();
    requests.push(response);
    return response.promise;
  };

  const earlier = activityModule.openRunActivity({
    taskId: 'earlier-task',
    clientRunId: 'earlier-client',
    workflowTabId: 'closed-earlier',
    status: 'completed',
  });
  const latest = activityModule.openRunActivity({
    taskId: 'latest-task',
    clientRunId: 'latest-client',
    workflowTabId: 'closed-latest',
    status: 'completed',
  });
  assert.equal(settingsStoreModule.useSettingsStore.getState().runActivityPendingTaskId, 'latest-task');

  requests[1].resolve(
    new Response(
      JSON.stringify({
        workflow_title: 'Latest output',
        outputs: [
          output({
            id: 'latest-output',
            taskId: 'latest-task',
            clientRunId: 'latest-client',
            workflowTabId: 'closed-latest',
            url: '/cache/latest.png',
          }),
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    ),
  );
  assert.equal(await latest, 'preview');

  requests[0].resolve(
    new Response(
      JSON.stringify({
        workflow_title: 'Earlier output',
        outputs: [
          output({
            id: 'earlier-output',
            taskId: 'earlier-task',
            clientRunId: 'earlier-client',
            workflowTabId: 'closed-earlier',
            url: '/cache/earlier.png',
          }),
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    ),
  );
  assert.equal(await earlier, 'superseded');
  assert.equal(
    settingsStoreModule.useSettingsStore.getState().mediaViewerOpener.title,
    'Output preview - Latest output',
  );
  assert.equal(settingsStoreModule.useSettingsStore.getState().mediaViewerOpener.items[0].url, '/cache/latest.png');
  assert.equal(settingsStoreModule.useSettingsStore.getState().runActivityPendingTaskId, null);
});

test('gallery uses the saved workflow name before live tab names, with fallbacks for older outputs', () => {
  const output = { prompt: 'Paint an amber cube', templateLabel: 'Image edit' };
  assert.equal(
    outputContracts.outputWorkflowTitle(
      { ...output, apiGraphSnapshot: { runtimeHints: { workflowTitle: 'Amber study' } } },
      'Renamed tab',
    ),
    'Amber study',
  );
  assert.equal(outputContracts.outputWorkflowTitle(output, 'Saved filter'), 'Saved filter');
  assert.equal(outputContracts.outputWorkflowTitle(output), 'Image edit');
  assert.equal(
    outputContracts.outputWorkflowTitle({ prompt: 'Paint an amber cube', apiGraphSnapshot: [] }),
    'Paint an amber cube',
  );
  assert.equal(outputContracts.outputWorkflowTitle({ prompt: '' }), 'Workflow result');
});
