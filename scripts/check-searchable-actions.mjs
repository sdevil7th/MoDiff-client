// Exercise the entire public action catalogue in a packaged, offline, disposable worker.
// Each shard includes both ordinary mode insertion and typed-media dispatch.
import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { chromium, expect } from '@playwright/test';
import { selectReviewedExperimentalWorkflows } from './workflow-library-manifest-state.mjs';
import { canonicalWorkflowContract } from './release-contract-core.mjs';

const backend = process.env.MODIFF_BACKEND_DIR ?? '../MoDiff';
const base = process.env.MODIFF_LIVE_BACKEND_URL;
if (process.env.MODIFF_NODE_UX_ISOLATED !== '1' || !/^http:\/\/127\.0\.0\.1:\d+$/.test(base ?? '')) {
  throw new Error('Supply an isolated loopback worker with MODIFF_NODE_UX_ISOLATED=1 and MODIFF_LIVE_BACKEND_URL.');
}
const count = Number(process.env.SHARD_COUNT || 1);
const shard = Number(process.env.SHARD || 1);
assert(Number.isInteger(shard) && Number.isInteger(count) && shard >= 1 && shard <= count);
const selected = (_, index) => index % count === shard - 1;
const json = async (file) => JSON.parse(await readFile(path.join(backend, file), 'utf8'));
const { stages } = await json('modiff/visual_node_catalog.v1.json');
const actions = stages.flatMap((stage) => stage.modes.map((mode) => ({ ...mode, stage: stage.id })));
const actionKey = (node) => node.data.module + '.' + node.data.action;
const settingsOf = (node) =>
  Object.fromEntries(
    Object.entries(node.data.params)
      .filter(([, p]) => p.display !== 'output' && (p.value ?? p.default) != null)
      .map(([key, p]) => [key, p.value ?? p.default]),
  );
const hasPreset = (node, mode) => {
  const values = settingsOf(node);
  return (
    actionKey(node) === mode.node && Object.entries(mode.settings ?? {}).every(([key, value]) => values[key] === value)
  );
};
const identity = (mode) => [mode.stage, mode.label, mode.node].join(' / ');
assert.equal(new Set(actions.map(identity)).size, actions.length);
assert(actions.length >= 192 && stages.length >= 35, 'Unexpected loss of public stages or choices');

// Changing a preset must not transfer coverage between named shortcuts.
// CI uses only the shipped catalogue. Private release receipts stay on the review machine.
const manifest = await json('data/workflow-library-manifest.json');
const variants = JSON.parse(
  await readFile(new URL('../config/canonical-template-variants.v1.json', import.meta.url), 'utf8'),
);
const eligible = [
  ...manifest.workflows,
  ...selectReviewedExperimentalWorkflows(manifest.experimentalWorkflows, variants),
];
const covered = new Set();
assert(eligible.length >= 220 && new Set(eligible.map((w) => w.id)).size === eligible.length);
for (const row of eligible) {
  const graph = await json('data/graphs/' + row.graphPath);
  canonicalWorkflowContract(row, graph);
  const mapped = actions.filter((mode) => graph.nodes.some((n) => actionKey(n) === mode.node && hasPreset(n, mode)));
  assert(mapped.length, row.id);
  for (const m of mapped) covered.add(identity(m));
}
assert(covered.size >= 91, 'Fewer matching stage operations than the release baseline');
console.log(covered.size, 'matching action presets across', eligible.length, 'qualified graphs');
const routes = [
  ['Load Image', 'image', 'upscale', 'Upscale with model'],
  ['Load Video', 'video', 'upscale', 'Upscale Video'],
  ['Load Image', 'image', 'preview', 'Preview Image'],
  ['Load Audio', 'audio', 'preview', 'Preview Audio'],
  ['Load Video', 'video', 'preview', 'Preview Video'],
  ['Load Image', 'width', 'preview', 'Data Viewer'],
  ['Load Image', 'image', 'export', 'Save Image'],
  ['Load Audio', 'audio', 'export', 'Export Audio'],
  ['Load Video', 'video', 'export', 'Save clip as MP4'],
  ['Load Image', 'height', 'export', 'Export Data'],
  ['Load Image', 'image', 'control-map', 'Canny Edge Detection'],
  ['Load Video', 'video', 'control-map', 'Video Edge / Sketch Preprocessor'],
  ['Export Retained Video Asset', 'asset', 'upscale', 'Upscale Video'],
  ['Export Retained Video Asset', 'asset', 'preview', 'Preview Video'],
  ['Export Retained Video Asset', 'asset', 'export', 'Save clip as MP4'],
  ['Export Retained Video Asset', 'asset', 'control-map', 'Edges from a retained clip'],
];
const pending = actions.filter((m) => m.node === 'modules.Primitive.ConnectedMedia');
assert.deepEqual(new Set(pending.map((m) => m.stage)), new Set(routes.map((r) => r[2])));
function modeFor(stage, label) {
  const found = actions.filter((m) => m.stage === stage && m.label === label);
  assert.equal(found.length, 1, stage + ' ' + label);
  return found[0];
}

const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || undefined });
async function freshPage(errors) {
  const page = await browser.newPage({
    viewport: { width: 1540, height: 950 },
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.status() + ' ' + new URL(r.url()).pathname);
  });
  await page.route('**/*', (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== base) return route.abort();
    if (request.method() !== 'GET' && /^\/(graph|queue|hf_download|execute|install|run)(\/|$)/.test(url.pathname)) {
      errors.push('Unexpected submission ' + url.pathname);
      return route.abort();
    }
    return route.continue();
  });
  await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.getByTestId('task-launcher').getByLabel('Close').click({ timeout: 60000 });
  await page.getByTestId('left-tab-nodes').click();
  await page.getByTestId('stage-add-media-input').waitFor();
  await page.getByRole('button', { name: 'Show task stages', exact: true }).click();
  await page.getByLabel('Show implementation nodes').click();
  await page.getByLabel('Show experimental nodes').click();
  return page;
}
const cards = (p) => p.locator('.react-flow__node');
async function add(page, mode) {
  await page.getByLabel('Search nodes', { exact: true }).fill(mode.label);
  const result = page.getByTestId('stage-add-' + mode.stage);
  await result.getByTestId('node-row-' + mode.node.replaceAll('.', '-')).waitFor();
  await expect(result).toContainText(mode.label, { ignoreCase: true });
  await result.click();
  await cards(page).first().waitFor({ state: 'attached' });
}
async function download(page) {
  await page.getByTestId('topbar-export').click();
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('topbar-export-raw-workflow').click(),
  ]);
  try {
    return JSON.parse(await readFile(await file.path(), 'utf8'));
  } finally {
    await file.delete();
  }
}
async function reopen(page, graph) {
  await page.getByTestId('workflow-tab-new').click();
  const launcher = page.getByTestId('task-launcher');
  await launcher
    .getByLabel('Workflow JSON file')
    .setInputFiles({ name: 'reopened.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(graph)) });
  await launcher.waitFor({ state: 'hidden' });
  await expect(cards(page)).toHaveCount(graph.nodes.length);
}
// Wait for late imports and field metadata. Observe the visible contract, not internal React state.
async function inspect(page, mode) {
  const card = cards(page).first();
  const required = { 'modules.MediaSource.ReadLocalMedia': 'file', 'modules.Video.ProcessVideo': 'videos' }[mode.node];
  if (required)
    await card
      .locator('[data-key="' + required + '"]')
      .first()
      .waitFor({ state: 'attached' });
  await card.getByRole('button', { name: 'Node help', exact: true }).waitFor();
  await page.waitForLoadState('networkidle');
  // An earlier page-level idle event can predate a lazy field on this card.
  // Comparing its placeholder with the mounted control would hide the real contract.
  // Keep visibility separate so Tailwind does not turn the test selector into shipped CSS.
  await expect(card.locator('[data-node-layout-pending]').filter({ visible: true })).toHaveCount(0, { timeout: 30000 });
  return card.evaluate((el) => {
    const controls = [...el.querySelectorAll('button,input:not([type="hidden"]),[role=switch],textarea,select')].filter(
      (x) => x.offsetWidth && x.offsetHeight,
    );
    return {
      title: el.querySelector('header')?.innerText.split('\n')[0],
      fields: [...new Set(controls.map((c) => c.closest('[data-key]')?.dataset.key).filter(Boolean))].sort(),
      ports: [...el.querySelectorAll('.react-flow__handle')]
        .filter((x) => x.offsetWidth && x.offsetHeight)
        .map((x) => (x.classList.contains('source') ? 'out:' : 'in:') + x.dataset.handleid)
        .sort(),
      unnamed: controls
        .filter(
          (x) =>
            !x.innerText.trim() &&
            !x.getAttribute('aria-label') &&
            !x.title &&
            !x.getAttribute('aria-labelledby') &&
            !x.labels?.length &&
            !x.getAttribute('placeholder'),
        )
        .map((x) => x.tagName),
    };
  });
}
async function verifyMode(page, mode) {
  await add(page, mode);
  await page.keyboard.press('Control+z');
  await expect(cards(page)).toHaveCount(0);
  await page.keyboard.press('Control+Shift+z');
  const card = cards(page).first();
  await card.getByRole('button', { name: 'Node help', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: / help$/i });
  await expect(dialog).toContainText('What this stage does');
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });
  await inspect(page, mode);
  const step = card.locator('button[aria-label^="Increase "]:enabled:visible').first();
  if (await step.count()) await step.click();
  const original = await download(page);
  assert.equal(original.nodes.length, 1);
  assert(hasPreset(original.nodes[0], mode), identity(mode));
  // A fast export can beat the loader's first server-side field action.
  // The reviewed built-in image, audio and video cards must already be pinned.
  if (/^modules\.Diffusers(?:Image|Audio|Video)\.LoadPipeline$/.test(mode.node)) {
    assert.match(settingsOf(original.nodes[0]).revision, /^[0-9a-f]{40}$/, identity(mode));
  }
  const before = await inspect(page, mode);
  assert.deepEqual(before.unnamed, []);
  await reopen(page, original);
  await expect.poll(() => inspect(page, mode), { timeout: 12000 }).toEqual(before);
  const restored = await download(page);
  assert.equal(restored.nodes.length, 1);
  assert.equal(actionKey(restored.nodes[0]), mode.node);
  assert.deepEqual(settingsOf(restored.nodes[0]), settingsOf(original.nodes[0]));
}
async function verifyWire(page, [source, handle, stage, output]) {
  const target = modeFor(stage, 'From connected media');
  const resolved = modeFor(stage, output);
  await add(page, modeFor(handle === 'asset' ? 'export' : 'media-input', source));
  await add(page, target);
  await expect(cards(page)).toHaveCount(2);
  // Arrange and Fit both animate. Wait for stable port positions before pointer input.
  const stable = async () => {
    let last;
    let since;
    await expect
      .poll(
        async () => {
          const positions = await cards(page).evaluateAll((nodes) =>
            nodes.map((node) => {
              const { x, y, width, height } = node.getBoundingClientRect();
              return [x, y, width, height];
            }),
          );
          const key = JSON.stringify(positions);
          if (key !== last) {
            last = key;
            since = Date.now();
          }
          return Date.now() - since;
        },
        { intervals: [80, 100, 120, 200], timeout: 15000 },
      )
      .toBeGreaterThan(350);
  };
  await stable();
  await page.getByRole('button', { name: 'Arrange graph', exact: true }).click();
  await stable();
  await page.getByRole('button', { name: 'Fit workflow in view', exact: true }).click();
  const from = page.locator('.react-flow__handle.source[data-handleid="' + handle + '"]').first();
  const to = page.locator('.react-flow__handle.target[data-handleid="source"]').last();
  const raw = await download(page);
  const id = raw.nodes.find((n) => actionKey(n) === target.node).id;
  async function verify(connected) {
    const graph = await download(page);
    assert.equal(graph.nodes.length, 2);
    const node = graph.nodes.find((n) => n.id === id) ?? graph.nodes.find((n) => actionKey(n) === resolved.node);
    assert.equal(actionKey(node), connected ? resolved.node : target.node);
    assert.equal(graph.edges.length, connected ? 1 : 0);
    if (connected) {
      assert.equal(graph.edges[0].sourceHandle, handle);
      assert.equal(graph.edges[0].target, node.id);
      assert.equal(graph.edges[0].targetHandle, resolved.fromWire.input);
    }
    return graph;
  }
  await stable();
  await from.dragTo(to, { steps: 22 });
  await expect(page.locator('.react-flow__edge')).toHaveCount(1);
  await verify(true);
  await page.keyboard.press('Control+z');
  await expect(page.locator('.react-flow__edge')).toHaveCount(0);
  await verify(false);
  await page.keyboard.press('Control+Shift+z');
  await expect(page.locator('.react-flow__edge')).toHaveCount(1);
  await reopen(page, await verify(true));
  await expect(page.locator('.react-flow__edge')).toHaveCount(1);
  await verify(true);
}
let page, current;
const errors = [];
try {
  const batch = actions.filter(selected);
  for (const [index, mode] of batch.entries()) {
    current = identity(mode);
    if (index % 8 === 0) {
      await page?.close();
      page = await freshPage(errors);
    } else {
      await page.getByTestId('workflow-tab-new').click();
      await page.getByTestId('task-launcher').getByLabel('Close').click();
    }
    await verifyMode(page, mode);
    await expect(page.getByRole('alert')).toHaveCount(0);
    assert.deepEqual(errors, []);
    console.log('PASS', current);
  }
  const wires = routes.filter(selected);
  for (const route of wires) {
    current = route.join(' / ');
    await page?.close();
    page = await freshPage(errors);
    await verifyWire(page, route);
    assert.deepEqual(errors, []);
    console.log('PASS wire', current);
  }
  console.log('Passed', batch.length, 'actions and', wires.length, 'wire routes for shard', shard, 'of', count);
} catch (error) {
  console.error('Failed', current, errors);
  await mkdir('test-results/actions', { recursive: true });
  if (page && !page.isClosed()) await page.screenshot({ path: 'test-results/actions/failure.png' }).catch(() => {});
  throw error;
} finally {
  await browser.close();
}
