import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { createServer } from 'vite';

let server, details, catalog;
before(async () => {
  server = await createServer({
    configFile: false,
    logLevel: 'silent',
    server: { middlewareMode: true, watch: null },
    appType: 'custom',
  });
  details = (await server.ssrLoadModule('/src/studio/guideNodeDetails.ts')).guideNodeDetails;
  catalog = await server.ssrLoadModule('/src/studio/visualNodeCatalog.ts');
});
after(async () => await server?.close());

function match(id, params, mode = {}) {
  const definition = { module: 'modules.Sample', action: id, params };
  const choice = { definition, mode: { node: 'modules.Sample.' + id, label: id, ...mode } };
  return { stage: { id, label: id, modes: [choice.mode] }, choices: [choice] };
}

test('inspection is inert and keeps the exact endpoint, visibility and conditional requirements', () => {
  const matches = [
    match('load', {
      file: { display: 'filebrowser', label: false, value: 'private/path.png' },
      preview: { display: 'ui_image' },
      image: { display: 'output', type: 'image', description: 'Loaded pixels.' },
      hidden: { display: 'output', type: 'image', hidden: true },
      disabled: { display: 'output', type: 'image', disabled: true },
      uncertain: { display: 'output', type: ['image', 'audio'] },
      pending: { display: 'output', type: 'any' },
    }),
    match('edit', {
      source: { display: 'input', type: 'audio' },
      other: { display: 'input', type: 'any' },
      image: { display: 'input', type: ['image', 'str'], requiredWhen: { field: 'mode', equals: 'paint' } },
      mode: { value: 'paint', default: 'text' },
    }),
  ];
  const original = structuredClone(matches);
  const [load, edit] = details(matches);
  assert.deepEqual(matches, original);
  assert.equal(JSON.stringify(load).includes('private/path'), false);
  assert.deepEqual(
    load.controls.map((c) => c.label),
    ['File'],
  );
  assert.deepEqual(
    load.outputs.map((p) => p.key),
    ['image', 'uncertain', 'pending'],
  );
  assert.equal(load.outputs[0].purpose, 'Loaded pixels.');
  assert.deepEqual(
    load.outputs.map((p) => p.examples.map((e) => e.portKey)),
    [['image'], [], []],
  );
  assert.deepEqual(
    edit.inputs.find((p) => p.key === 'image').examples.map((e) => e.actionLabel),
    ['load'],
  );
  assert.equal(edit.inputs.find((p) => p.key === 'image').required, true);
  assert.deepEqual(details([]), []);
});

test('examples respect signal contracts and do not guess an ambiguous automatic route', () => {
  const pipeline = {
    display: 'output',
    type: 'specific_pipeline',
    signal: { value: { actions: { Paint: ['edit'] } } },
  };
  const input = { display: 'input', type: pipeline.type, signalCompatibility: { action: '$node', required: true } };
  const [source] = details([
    match('source', { pipeline }),
    match('Paint', { input }),
    match('Listen', { input }),
    match('missing', { input: { display: 'input' } }),
  ]);
  assert.deepEqual(
    source.outputs[0].examples.map((example) => example.actionLabel),
    ['Paint'],
  );
  const [waiting] = details([
    match('source', { pipeline: { ...pipeline, signal: { value: null } } }),
    match('Paint', { input }),
  ]);
  assert.deepEqual(waiting.outputs[0].examples, []);
  const read = match('Read', { picture: { display: 'output', type: 'image' } });
  const sourceInput = { source: { display: 'input', type: 'image' } };
  const multi = match('Both', sourceInput, { awaitWire: 'source', wireTypes: ['image'] });
  for (const label of ['first', 'second']) {
    multi.choices.push(match(label, sourceInput, { fromWire: { input: 'source', types: ['image'] } }).choices[0]);
  }
  multi.stage.modes = multi.choices.map((c) => c.mode);
  assert.deepEqual(details([read, multi])[1].inputs[0].examples, []);
});

// Read exactly what /nodes publishes, without creating a queue, loading custom
// Python, touching model files or running a field action.
function stockRegistry(backend) {
  const python =
    process.env.MODIFF_BACKEND_PYTHON ||
    path.join(backend, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
  const code = `
import contextlib, io, json
from unittest.mock import patch
from modiff.custom_extensions import ExtensionStore
with contextlib.redirect_stdout(io.StringIO()), patch.object(ExtensionStore, "load_enabled", return_value=None):
    from modules import MODULE_MAP
    from modiff.server import WebServer
    describer = object.__new__(WebServer)
    describer._available_runtime_devices = lambda: ["cpu", "cpu:0"]
    describer._optimization_runtime_context = lambda: (
        "schema-fixture", {"devices": [], "platform": "linux"},
        {"detected": "cpu", "status": "ready", "execution_ready": True},
    )
    with patch("modiff.NodeBase.NodeBase.__init__", side_effect=AssertionError("Constructed executable node")):
        nodes = {f"{m}.{a}": describer._describe_registered_node(m, a, n)
                 for m, actions in MODULE_MAP.items() if m.startswith("modules.")
                 for a, n in actions.items() if not n.get("hidden")}
print(json.dumps(nodes))
`;
  return JSON.parse(
    execFileSync(python, ['-B', '-c', code], {
      cwd: backend,
      encoding: 'utf8',
      maxBuffer: 32 * 1024 * 1024,
      timeout: 120_000,
      env: { ...process.env, CUDA_VISIBLE_DEVICES: '', HF_HUB_OFFLINE: '1', TRANSFORMERS_OFFLINE: '1' },
    }),
  );
}

test('all published actions describe the correct mode of their actual built-in schema', () => {
  const backend = process.env.MODIFF_BACKEND_DIR || path.resolve('../MoDiff');
  const stock = catalog.parseVisualCatalog(
    JSON.parse(readFileSync(path.join(backend, 'modiff/visual_node_catalog.v1.json'), 'utf8')),
  );
  const registry = stockRegistry(backend);
  const matches = catalog.visualStageMatches(stock, registry, '', { all: true });
  const actions = details(matches);
  assert.equal(matches.length, 35);
  assert.equal(actions.length, 192);
  assert.equal(new Set(actions.map((a) => a.modeKey)).size, actions.length);
  assert.deepEqual(
    actions.map((a) => a.label),
    stock.stages.flatMap((s) => s.modes.map((m) => m.label)),
  );
  for (const action of actions) {
    const { controls, inputs, outputs } = action;
    assert.ok(controls.length || inputs.length || outputs.length, action.label);
    for (const field of [...controls, ...inputs, ...outputs]) {
      assert.ok(field.label && !field.label.includes('_'), action.label + ' / ' + field.label);
      for (const e of field.examples ?? []) {
        const other = actions.find((a) => a.stageId === e.stageId && a.label === e.actionLabel);
        assert.ok((outputs.includes(field) ? other.inputs : other.outputs).some((p) => p.key === e.portKey));
      }
    }
  }
  const byLabel = (label) => actions.find((a) => a.label === label);
  const keys = (fields) => fields.map((field) => field.key);
  assert.ok(keys(byLabel('Crop').controls).includes('x'));
  assert.ok(!keys(byLabel('Resize').controls).includes('x'));
  assert.ok(!keys(byLabel('Trim audio').inputs).includes('reference'));
  assert.ok(keys(byLabel('Match loudness').inputs).includes('reference'));
  assert.ok(keys(byLabel('Extract last frame').outputs).includes('images'));
  assert.ok(!keys(byLabel('Extract last frame').outputs).includes('video'));
  for (const [media, lesson] of [
    ['Image', 'Resize'],
    ['Video', 'Trim clip'],
    ['Audio', 'Trim audio'],
  ]) {
    const file = byLabel('Load ' + media);
    const output = file.outputs.find((p) => p.key === media.toLowerCase());
    assert.equal(output.examples[0].actionLabel, lesson);
    assert.ok(
      output.examples.some((e) => e.actionLabel === 'Preview ' + media),
      file.label,
    );
    assert.ok(
      output.examples.some((e) => e.stageId === 'export'),
      file.label,
    );
    const automatic = actions.find((a) => a.stageId === 'export' && a.label === 'From connected media');
    assert.ok(
      automatic.inputs[0].examples.some((e) => e.actionLabel === file.label),
      file.label,
    );
  }
  const mask = byLabel('Load Image').outputs.find((p) => p.key === 'mask');
  assert.match(mask.purpose, /all-white.*Edit mask/u);
  assert.match(byLabel('Resize').controls.find((p) => p.key === 'resize_fit_mode').purpose, /Contain.*Cover.*Stretch/u);
  assert.match(byLabel('Mix sound layer').controls.find((p) => p.key === 'start_seconds').purpose, /main track/u);
  assert.ok(mask.examples.some((e) => e.portKey === 'mask_image' && e.actionLabel === 'Edit masked area'));
  const inpaint = byLabel('Edit masked area').inputs.find((p) => p.key === 'mask_image');
  assert.equal(inpaint.examples[0].portKey, 'mask');
  assert.ok(!keys(byLabel('Execution Settings').controls).includes('compile_mode'));
  for (const a of actions) {
    for (const p of [...a.inputs, ...a.outputs]) assert.ok(p.purpose, a.label + ' / ' + p.label);
  }
});
