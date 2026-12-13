import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

let server;
let inspect;
let projectionId;
before(async () => {
  server = await createServer({
    root: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'),
    configFile: false,
    logLevel: 'silent',
    appType: 'custom',
    optimizeDeps: { entries: [], noDiscovery: true },
    server: { middlewareMode: true, watch: null },
  });
  ({ inspectBlockMediaInputsV2: inspect } = await server.ssrLoadModule('/src/studio/blockMediaReadinessV2.ts'));
  ({ blockProjectionNodeIdV2: projectionId } = await server.ssrLoadModule('/src/studio/blockRuntimeV2.ts'));
});
after(async () => {
  await server?.close();
});

function fixture(value, overrides = {}) {
  const port = {
    portId: 'mask_image',
    label: 'Mask image',
    valueType: 'image',
    required: true,
    binding: { nodeId: 'loadMask', fieldOrPortId: 'file' },
    ...overrides,
  };
  const instance = {
    instanceId: 'root',
    effectiveInterface: { boundary: { inputs: [port] } },
    effectiveGraph: { nodes: [] },
  };
  const root = { id: 'root', data: { blockInstanceV2: instance }, hidden: false };
  const leaf = {
    id: projectionId('root', 'loadMask'),
    data: {
      module: 'modules.Image',
      action: 'Load',
      params: { file: { display: 'filebrowser', type: 'str', fieldOptions: { fileTypes: ['image'] }, value } },
    },
  };
  return { roots: [root], graph: { nodes: [leaf], edges: [] }, root, leaf, port, instance };
}

test('required empty file boundary is actionable before execution; inspection does not mutate the draft', () => {
  const f = fixture('');
  const before = structuredClone(f);
  const issues = inspect(f.roots, f.graph);
  assert.equal(issues.length, 1);
  assert.equal(issues[0].code, 'block_media_input_missing');
  assert.equal(issues[0].nodeId, 'root');
  assert.equal(issues[0].fieldId, 'mask_image');
  assert.equal(issues[0].blocking, true);
  assert.match(issues[0].message, /Mask image/);
  assert.match(issues[0].details, /loadMask.file/);
  assert.deepEqual(f, before);
});

test('media inspection respects the selected execution closure, not unrelated visible drafts', () => {
  const f = fixture('');
  const before = structuredClone(f);
  assert.equal(inspect(f.roots, { nodes: [], edges: [] }).length, 0);
  // When the same leaf is an upstream dependency, it remains required.
  assert.equal(inspect(f.roots, f.graph).length, 1);
  assert.deepEqual(f, before);
});

test('blank strings, undefined, null and empty picker arrays are missing, not an upstream tensor diagnosis', () => {
  for (const value of [undefined, null, '', '  ', [], ['', null, ' ']]) {
    const f = fixture(value);
    assert.equal(inspect(f.roots, f.graph).length, 1, JSON.stringify(value));
  }
  for (const value of ['@data/images/mask.png', ['@data/images/mask.png'], { futureValue: true }]) {
    const f = fixture(value);
    assert.equal(inspect(f.roots, f.graph).length, 0);
  }
});

test('connected inputs, optional inputs and disabled roots or leaves are not falsely blocked', () => {
  for (const mode of ['connection', 'optional', 'root-disabled', 'leaf-disabled']) {
    const f = fixture('');
    if (mode === 'connection') {
      f.graph.nodes.push({ id: 'producer', data: {} });
      f.graph.edges.push({ source: 'producer', target: f.leaf.id, targetHandle: 'file' });
    }
    if (mode === 'optional') f.port.required = false;
    if (mode === 'root-disabled') f.root.data.uiState = { disabled: true };
    if (mode === 'leaf-disabled') f.leaf.data.uiState = { disabled: true };
    assert.equal(inspect(f.roots, f.graph).length, 0, mode);
  }
});

test('a disabled producer cannot satisfy a required file boundary', () => {
  const f = fixture('');
  f.graph.nodes.push({ id: 'producer', data: { uiState: { disabled: true } } });
  f.graph.edges.push({ source: 'producer', target: f.leaf.id, targetHandle: 'file' });
  assert.equal(inspect(f.roots, f.graph).length, 1);
});

test('resolved leaf default values count; non-file fields and conditional tensor/state ports are left alone', () => {
  const f = fixture(undefined);
  f.leaf.data.params.file.default = '@data/images/default-mask.png';
  assert.equal(inspect(f.roots, f.graph).length, 0);
  delete f.leaf.data.params.file.default;
  f.leaf.data.params.file.display = 'input';
  assert.equal(inspect(f.roots, f.graph).length, 0);
});

test('same contract supports audio and video without model-specific branches', () => {
  for (const media of ['audio', 'video']) {
    const f = fixture('', { valueType: media });
    f.leaf.data.params.file.fieldOptions.fileTypes = [media];
    assert.equal(inspect(f.roots, f.graph).length, 1, media);
  }
});

test('nested boundaries deduplicate the same leaf and target its visible node when expanded', () => {
  const f = fixture('');
  f.instance.effectiveGraph.nodes.push({ nodeId: 'nested', containerInterface: { boundary: { inputs: [f.port] } } });
  const visible = { ...f.leaf, data: { ...f.leaf.data, blockProjectionOwnerId: 'root' } };
  f.roots.push(visible);
  const issues = inspect(f.roots, f.graph);
  assert.equal(issues.length, 1);
  assert.equal(issues[0].nodeId, f.leaf.id);
  assert.equal(issues[0].fieldId, 'file');
});

test('an unexposed nested required file is diagnosed, and only the missing mirrored binding is reported', () => {
  const f = fixture('');
  f.instance.effectiveInterface.boundary.inputs = [];
  f.instance.effectiveGraph.nodes.push({ nodeId: 'nested', containerInterface: { boundary: { inputs: [f.port] } } });
  assert.equal(inspect(f.roots, f.graph).length, 1);
  assert.equal(inspect(f.roots, f.graph)[0].fieldId, undefined, 'do not highlight an unexposed root socket');
  f.roots.push({ id: projectionId('root', 'nested'), data: { blockProjectionOwnerId: 'root' } });
  assert.equal(inspect(f.roots, f.graph)[0].nodeId, projectionId('root', 'nested'));
  assert.equal(inspect(f.roots, f.graph)[0].fieldId, 'mask_image');
  f.instance.effectiveInterface.boundary.inputs = [
    { ...f.port, binding: { nodeId: 'supplied', fieldOrPortId: 'file' }, mirrorBindings: [f.port.binding] },
  ];
  f.instance.effectiveGraph.nodes = [];
  assert.equal(inspect(f.roots, f.graph).length, 1);
});

async function operationFixtures() {
  const { spawnSync } = await import('node:child_process');
  const backend = path.resolve('..', 'MoDiff');
  const python =
    process.env.MODIFF_BACKEND_PYTHON ||
    path.join(backend, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
  const script = path.resolve('scripts/operation-starter-fixtures.py');
  const result = spawnSync(
    process.platform === 'win32' ? python : path.join(backend, 'scripts/with-runtime-env.sh'),
    process.platform === 'win32' ? [script] : [python, script],
    { cwd: backend, encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } },
  );
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

function operationGraph(starter) {
  return {
    nodes: starter.nodes.map(({ node, operation }) => ({
      id: operation.operationId,
      data: {
        ...structuredClone(node),
        operationAuthoring: { schemaVersion: 1, operation: structuredClone(operation), defaults: {}, retained: [] },
      },
    })),
    edges: starter.edges.map((e, i) => ({ ...e, id: `edge-${i}` })),
  };
}

let starters;
test('ordinary required media pickers block connected empty loaders and retain historical snapshots', () => {
  for (const media of ['image', 'audio']) {
    const file = { display: 'filebrowser', type: 'str', required: true, fieldOptions: { fileTypes: [media] } };
    const loader = {
      id: 'loader',
      data: { module: 'custom.Media', action: 'Load', label: 'Load media', params: { file: { ...file } } },
    };
    const consumer = { id: 'consumer', data: { params: {} } };
    const graph = {
      nodes: [loader, consumer],
      edges: [{ source: 'loader', sourceHandle: media, target: 'consumer', targetHandle: media }],
    };
    const before = structuredClone(graph);
    assert.equal(inspect(graph.nodes, graph)[0]?.code, 'media_file_input_missing');
    assert.deepEqual(graph, before);
    delete loader.data.params.file.required;
    const registry = { 'custom.Media.Load': { params: { file } } };
    assert.equal(inspect(graph.nodes, graph, [], registry)[0]?.nodeId, 'loader');
    loader.data.params.file.value = ['@data/example'];
    assert.equal(inspect(graph.nodes, graph, [], registry).length, 0);
    loader.data.params.file.value = [];
    graph.edges.push({ source: 'consumer', sourceHandle: 'path', target: 'loader', targetHandle: 'file' });
    assert.equal(inspect(graph.nodes, graph, [], registry).length, 0);
    consumer.data.uiState = { disabled: true };
    assert.equal(inspect(graph.nodes, graph, [], registry).length, 1);
    assert.equal(inspect(graph.nodes, { nodes: [consumer], edges: [] }, [], registry).length, 0);
  }
});

test('backend-declared required media on ordinary generic nodes blocks before execution, without demanding optional masks or blank prompts', async () => {
  starters = await operationFixtures();
  for (const starter of starters) {
    const graph = operationGraph(starter);
    const before = structuredClone(graph);
    const expected = starter.requiredInputs.filter(({ operationId, field }) =>
      starter.nodes
        .find((n) => n.operation.operationId === operationId)
        .operation.ports.some((p) => p.name === field && p.required && p.semantics?.kind === 'media'),
    );
    const issues = inspect(graph.nodes, graph);
    assert.deepEqual(
      issues
        .map((i) => ({ operationId: i.nodeId, field: i.fieldId }))
        .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
      expected.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
      `${starter.pipelineClass}/${starter.task}`,
    );
    assert.ok(issues.every((i) => i.blocking && i.code === 'operation_media_input_missing'));
    assert.deepEqual(graph, before);
  }
});

test('required operation media honors enabled compatible sources, exact selected scope and visible Block owners', () => {
  const starter = starters.find((s) => s.pipelineClass === 'StableDiffusionXLModularPipeline' && s.task === 'inpaint');
  const graph = operationGraph(starter);
  const issues = inspect(graph.nodes, graph);
  assert.equal(issues.length, 2);
  const target = graph.nodes.find((n) => n.id === issues[0].nodeId);
  const source = { id: 'image-source', data: { params: { image: { display: 'output', type: 'image' } } } };
  graph.nodes.push(source);
  for (const issue of issues)
    graph.edges.push({
      id: issue.fieldId,
      source: source.id,
      sourceHandle: 'image',
      target: issue.nodeId,
      targetHandle: issue.fieldId,
    });
  assert.equal(inspect(graph.nodes, graph).length, 0);
  source.data.uiState = { disabled: true };
  assert.equal(inspect(graph.nodes, graph).length, 2, 'disabled producer cannot satisfy required media');
  delete source.data.uiState;
  source.data.params.image.type = 'string';
  assert.equal(inspect(graph.nodes, graph).length, 2, 'incompatible wire cannot satisfy required media');
  source.data.params.image.type = 'image';
  source.data.params.image.display = 'input';
  assert.equal(inspect(graph.nodes, graph).length, 2, 'input handles cannot supply another input');
  assert.equal(
    inspect(graph.nodes, { nodes: [], edges: [] }).length,
    0,
    'other selected execution scopes remain runnable',
  );
  graph.edges = [];
  const nestedId = projectionId('root', target.id);
  const root = {
    id: 'root',
    data: {
      blockInstanceV2: {
        instanceId: 'root',
        effectiveInterface: { boundary: { inputs: [] } },
        effectiveGraph: { nodes: [{ nodeId: target.id }] },
      },
    },
  };
  const leaf = { ...target, id: nestedId };
  const nested = { nodes: [leaf], edges: [] };
  const hidden = inspect([root], nested);
  assert.equal(hidden.length, 2);
  assert.ok(hidden.every((i) => i.nodeId === root.id && i.fieldId === undefined));
  assert.ok(hidden.every((i) => i.details.includes(target.id)));
  const visible = inspect([root, leaf], nested);
  assert.ok(visible.every((i) => i.nodeId === nestedId && i.fieldId));
  leaf.data.uiState = { disabled: true };
  assert.equal(inspect([root], nested).length, 0);
});

test('missing operation media ignores invalid imported hints and accepts present literals without rewriting them', () => {
  const graph = operationGraph(
    starters.find((s) => s.pipelineClass === 'FluxKontextModularPipeline' && s.task === 'edit_image'),
  );
  const initial = inspect(graph.nodes, graph);
  assert.ok(initial.length > 0);
  for (const issue of initial)
    graph.nodes.find((n) => n.id === issue.nodeId).data.params[issue.fieldId].value = ['@data/images/reference.webp'];
  const before = structuredClone(graph);
  assert.equal(inspect(graph.nodes, graph).length, 0);
  assert.deepEqual(graph, before);
  const invalid = structuredClone(before);
  for (const n of invalid.nodes) {
    n.data.operationAuthoring.operation.nodeKey = 'unrelated.Action';
    for (const p of Object.values(n.data.params)) delete p.value;
  }
  assert.equal(inspect(invalid.nodes, invalid).length, 0);
});

test('current backend declarations refresh stale saved requirements without changing graph values', () => {
  const starter = starters.find((s) => s.pipelineClass === 'StableDiffusionXLModularPipeline' && s.task === 'inpaint');
  const graph = operationGraph(starter);
  const current = structuredClone(starter.nodes.map((n) => n.operation));
  for (const node of graph.nodes)
    for (const port of node.data.operationAuthoring.operation.ports)
      if (port.name === 'mask_image') port.required = false;
  const before = structuredClone(graph);
  assert.equal(inspect(graph.nodes, graph).length, 1);
  assert.equal(inspect(graph.nodes, graph, current).length, 2);
  assert.deepEqual(graph, before);
});

test('connected built-in loaders need files only when supplying declared required media', () => {
  const starter = starters.find((s) => s.pipelineClass === 'FluxKontextModularPipeline' && s.task === 'edit_image');
  for (const [module, media] of [
    ['modules.Image', 'image'],
    ['modules.Audio', 'audio'],
  ]) {
    const graph = operationGraph(starter);
    const target = graph.nodes.find((node) =>
      node.data.operationAuthoring.operation.ports.some((p) => p.required && p.semantics?.kind === 'media'),
    );
    const port = target.data.operationAuthoring.operation.ports.find(
      (p) => p.required && p.semantics?.kind === 'media',
    );
    target.data.params[port.name].type = media;
    const loader = {
      id: 'source',
      data: {
        module,
        action: 'Load',
        label: `Load ${media}`,
        params: {
          file: { display: 'filebrowser', type: 'str', value: [] },
          output: { display: 'output', type: media },
        },
      },
    };
    graph.nodes.push(loader);
    graph.edges.push({ source: loader.id, sourceHandle: 'output', target: target.id, targetHandle: port.name });
    const before = structuredClone(graph);
    const missing = () => inspect(graph.nodes, graph).filter((i) => i.code === 'media_file_input_missing');
    assert.equal(missing().length, 1);
    assert.equal(missing()[0].nodeId, 'source');
    assert.deepEqual(graph, before);
    loader.data.params.file.value = ['@data/selected'];
    assert.equal(missing().length, 0);
    loader.data.params.file.value = [];
    port.required = false;
    assert.equal(missing().length, 0, 'preserve empty optional branches');
    port.required = true;
    loader.data.module = 'custom.GeneratedMedia';
    assert.equal(missing().length, 0, 'do not infer arbitrary custom execution from a file widget');
  }
});

test('required files name their Source Image and Mask while preserving custom names and targets', async () => {
  const { inspectRequiredGraphInputs } = await server.ssrLoadModule('/src/studio/requiredGraphInputs.ts');
  for (const [role, caption] of [
    ['loadImage', 'Source Image'],
    ['loadMask', 'Mask'],
  ]) {
    const f = fixture('', { required: false });
    f.instance.effectiveGraph.nodes = [{ nodeId: 'loadMask' }];
    Object.assign(f.leaf.data, { label: 'Load Image', studioRole: role });
    Object.assign(f.leaf.data.params.file, { required: true, label: 'file' });
    const checks = [
      [(visible) => inspectRequiredGraphInputs(visible, f.graph, {}), 'needs file before running.'],
      [(visible) => inspect(visible, f.graph), 'needs a file before running.'],
    ];
    const before = structuredClone(f);
    for (const [check, message] of checks) {
      const [visible] = check([...f.roots, f.leaf]);
      assert.equal(visible.message, caption + ' ' + message);
      assert.equal(visible.nodeId, f.leaf.id);
      assert.equal(visible.fieldId, 'file');
      const [collapsed] = check(f.roots);
      assert.equal(collapsed.message, visible.message);
      assert.equal(collapsed.nodeId, f.root.id);
      assert.equal(collapsed.fieldId, undefined);
    }
    assert.deepEqual(f, before);
    f.leaf.data.label = 'My studio reference';
    for (const [check, message] of checks)
      assert.equal(check([...f.roots, f.leaf])[0].message, 'My studio reference ' + message);
  }
});

test('required model inputs use current registry contracts inside collapsed Blocks', async () => {
  const { inspectRequiredGraphInputs } = await server.ssrLoadModule('/src/studio/requiredGraphInputs.ts');
  const { roots, graph, leaf, instance } = fixture('');
  leaf.data.module = 'modules.ModularDiffusers';
  leaf.data.action = 'EncodePrompt';
  leaf.data.params = { models: { type: 'models', display: 'input' }, optional: { type: 'image', display: 'input' } };
  instance.effectiveGraph.nodes = [{ nodeId: 'loadMask' }];
  const registry = {
    'modules.ModularDiffusers.EncodePrompt': {
      params: { models: { type: 'models', display: 'input', required: true } },
    },
  };
  const missing = inspectRequiredGraphInputs(roots, graph, registry);
  assert.equal(missing.length, 1);
  assert.equal(missing[0].blocking, true);
  assert.equal(missing[0].nodeId, 'root');
  const source = {
    id: 'loader',
    data: {
      module: 'modules.Test',
      action: 'Load',
      params: { models: { type: 'models', display: 'output' } },
    },
  };
  graph.nodes.push(source);
  graph.edges.push({ id: 'wire', source: source.id, sourceHandle: 'models', target: leaf.id, targetHandle: 'models' });
  assert.deepEqual(inspectRequiredGraphInputs(roots, graph, registry), []);
  source.data.uiState = { disabled: true };
  assert.equal(inspectRequiredGraphInputs(roots, graph, registry).length, 1);
  delete source.data.uiState;
  for (const literal of [0, false, 'provided']) {
    leaf.data.params.models.value = literal;
    assert.deepEqual(inspectRequiredGraphInputs(roots, { nodes: [leaf], edges: [] }, registry), []);
  }
});

test('structural stage file aliases do not mask valid nested loaders or duplicate their missing-input errors', async () => {
  const { inspectRequiredGraphInputs } = await server.ssrLoadModule('/src/studio/requiredGraphInputs.ts');
  for (const kind of ['image', 'audio', 'video']) {
    const f = fixture([`@data/${kind}/first`, `@data/${kind}/second`]);
    f.instance.effectiveGraph.nodes = [{ nodeId: 'loadMask' }];
    const container = {
      id: 'stage-container',
      data: {
        type: 'group',
        module: '',
        action: 'stage-container',
        label: `${kind} input`,
        params: {
          'load:file': { display: 'filebrowser', type: 'str', value: [], required: true },
        },
      },
    };
    f.graph.nodes.push(container);
    const before = structuredClone(f);
    assert.deepEqual(inspectRequiredGraphInputs(f.roots, f.graph, {}), [], kind);
    assert.deepEqual(f, before, 'Readiness must not repair containers or rewrite selected files.');
    f.leaf.data.params.file.value = [];
    const missing = inspectRequiredGraphInputs(f.roots, f.graph, {});
    assert.equal(missing.length, 1, kind);
    assert.equal(missing[0].nodeId, 'root');
    assert(missing[0].id.startsWith(`required-input:${f.leaf.id}:`));
    container.data.params.file_out = { display: 'output', type: 'str' };
    f.graph.edges.push({ source: container.id, sourceHandle: 'file_out', target: f.leaf.id, targetHandle: 'file' });
    assert.equal(
      inspectRequiredGraphInputs(f.roots, f.graph, {}).length,
      1,
      'A structural alias cannot supply a real file.',
    );
    f.leaf.data.uiState = { disabled: true };
    assert.deepEqual(inspectRequiredGraphInputs(f.roots, f.graph, {}), [], kind);
  }
});

test('selected backend block contracts own required inputs; authored hints and computed selectors do not', async () => {
  const { inspectRequiredGraphInputs } = await server.ssrLoadModule('/src/studio/requiredGraphInputs.ts');
  const key = 'modules.ModularDiffusers.WorkflowImageEncode';
  const registry = {
    [key]: {
      params: {
        image: { type: 'image', display: 'input', required: true },
        state_in: { type: 'modular_workflow_state', display: 'input', required: true },
      },
    },
  };
  const node = {
    id: 'encode',
    data: {
      module: 'modules.ModularDiffusers',
      action: 'WorkflowImageEncode',
      params: {
        pipeline_class: { value: 'SelectedPipeline' },
        workflow_id: { value: 'image_conditioned' },
        block_path: { value: 'vae_encoder' },
        image: { ...registry[key].params.image, required: false },
        state_in: { ...registry[key].params.state_in, value: 'sealed state' },
      },
    },
  };
  const operation = {
    nodeKey: key,
    pipelineClass: 'SelectedPipeline',
    decomposition: 'block',
    binding: {
      pipelineClass: 'SelectedPipeline',
      values: {
        pipeline_class: 'SelectedPipeline',
        workflow_id: 'image_conditioned',
        block_path: 'vae_encoder',
      },
    },
    ports: [{ name: 'state_in', direction: 'input', required: true, hidden: false, types: ['modular_workflow_state'] }],
  };
  const graph = { nodes: [node], edges: [] };
  const issues = (operations = [operation]) => inspectRequiredGraphInputs([node], graph, registry, operations);
  assert.deepEqual(issues(), [], 'a prepared-state encoder must not require a nonexistent direct image socket');
  assert.deepEqual(issues([operation, structuredClone(operation)]), [], 'identical declarations across tasks agree');
  node.data.params.state_in.value = undefined;
  assert.deepEqual(
    issues().map((i) => i.id),
    ['required-input:encode:state_in'],
  );
  node.data.params.state_in.value = 'sealed state';
  const direct = structuredClone(operation);
  direct.ports.push({ name: 'image', direction: 'input', required: true, hidden: false, types: ['image'] });
  assert.equal(issues([direct]).length, 1, 'direct-image encoders remain required');
  assert.equal(issues([operation, direct]).length, 1, 'conflicting declarations fall back conservatively');
  node.data.operationAuthoring = { operation };
  assert.equal(issues([]).length, 1, 'saved operation hints cannot override the backend registry');
  for (const field of ['pipeline_class', 'workflow_id', 'block_path']) {
    node.data.params[field].isConnected = true;
    assert.equal(issues().length, 1, `computed ${field} is not a literal selection`);
    delete node.data.params[field].isConnected;
    graph.edges = [{ source: 'computed', target: node.id, targetHandle: field }];
    assert.equal(issues().length, 1);
    graph.edges = [];
  }
});

test('missing file reports join on the executable socket, never on a shared label or owner', async () => {
  const { orderedRunIssues } = await server.ssrLoadModule('/src/studio/runIssuePresentation.ts');
  const { inspectRequiredGraphInputs } = await server.ssrLoadModule('/src/studio/requiredGraphInputs.ts');
  const f = fixture('');
  f.instance.effectiveInterface.boundary.inputs = [];
  f.instance.effectiveGraph.nodes = [{ nodeId: 'loadMask' }, { nodeId: 'other' }];
  f.leaf.data.params.file.required = true;
  f.graph.nodes.push({ ...structuredClone(f.leaf), id: projectionId('root', 'other') });
  const generic = inspectRequiredGraphInputs(f.roots, f.graph, {});
  const media = inspect(f.roots, f.graph);
  const info = { id: 'preflight', message: 'Check at run', severity: 'info', blocking: false };
  const warning = { id: 'warning', message: 'Check memory', severity: 'warning', blocking: false };
  assert.equal(generic.length, 2);
  assert.equal(media.length, 2);
  const all = [info, ...generic, warning, ...media];
  const joined = orderedRunIssues(all);
  assert.deepEqual(
    joined.map((x) => x.id),
    [media[0].id, media[1].id, warning.id, info.id],
  );
  assert.equal(all[0], info);
  f.leaf.data.params.file.value = ['sample.png'];
  assert.equal(
    orderedRunIssues([...inspectRequiredGraphInputs(f.roots, f.graph, {}), ...inspect(f.roots, f.graph)]).length,
    1,
  );
});

test('an unbound starter keeps its required model even with an optional registry selector', async () => {
  const { inspectRequiredGraphInputs: check } = await server.ssrLoadModule('/src/studio/requiredGraphInputs.ts');
  const param = { display: 'modelselect', type: 'str', required: true, value: { source: 'hub', value: '' } };
  const loader = {
    id: 'owner',
    data: { module: 'modules.ModularDiffusers', action: 'ModelsLoader', params: { repo_id: param } },
  };
  const registry = { 'modules.ModularDiffusers.ModelsLoader': { params: { repo_id: { ...param, required: false } } } };
  const supplier = {
    id: 'supplier',
    data: { module: 'test', action: 'Model', params: { model: { display: 'output', type: 'str' } } },
  };
  const graph = { nodes: [loader, supplier], edges: [] };
  const issues = () => check(graph.nodes, graph, registry);
  assert.equal(issues()[0]?.code, 'required_model_missing');
  graph.edges.push({ source: 'supplier', target: 'owner', sourceHandle: 'model', targetHandle: 'repo_id' });
  assert.deepEqual(issues(), []);
  supplier.data.uiState = { disabled: true };
  assert.equal(issues()[0]?.fieldId, 'repo_id');
  param.value.value = 'publisher/checkpoint';
  assert.deepEqual(issues(), []);
  param.value.value = '';
  param.required = false;
  assert.deepEqual(issues(), []);
});
