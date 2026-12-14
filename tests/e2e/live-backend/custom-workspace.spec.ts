import { test, expect, type APIRequestContext } from '@playwright/test';
import type { OperationStarter } from '../../../src/workflow/operationAuthoring';
import { starters } from '../../../src/studio/customStarters';
import { readdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

// A preview can be visible before the worker releases its last cache lease.
// Retry only a definite busy refusal, never a disconnected mutation.
async function disableFixture(request: APIRequestContext, name: string) {
  for (let attempt = 0; attempt < 60; attempt++) {
    const response = await request.post('/custom_modules/' + name + '/disable', { data: {} });
    if (response.status() !== 409) {
      expect(response.ok(), await response.text()).toBe(true);
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error('Worker stayed busy while disabling ' + name);
}

test.beforeEach(() => {
  test.skip(
    process.env.MODIFF_RUN_CUSTOM_LIFECYCLE !== '1',
    'Disposable backend with operator-approved first-party Python only.',
  );
});

test('review, test, place and recover a custom Python draft without changing the original graph', async ({
  page,
}, info) => {
  test.setTimeout(240000);
  const name = 'Draft' + Date.now();
  const screen = (id: string) => page.screenshot({ path: info.outputPath(id + '.png') });
  const dialog = page.getByTestId('custom-extensions-dialog');
  const button = (label: string) => dialog.getByRole('button', { name: label, exact: true });
  await page.setViewportSize({ width: 1280, height: 720 });
  const activated: string[] = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/custom_modules/activate')) activated.push(r.url());
  });
  try {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.__MODIFF_E2E__?.getState().studio.workflowCanvasHydrated), null, {
      timeout: 90000,
    });
    const launcher = page.getByTestId('task-launcher');
    await expect(launcher).toBeVisible({ timeout: 60000 });
    await launcher.getByLabel('Close').click();
    page.setDefaultTimeout(15000);
    await page.getByTestId('left-tab-nodes').click();
    await page.getByRole('button', { name: 'Add custom node', exact: true }).click();
    await dialog.getByLabel('Module name', { exact: true }).fill(name);
    await expect(dialog.getByTestId('draft-node')).toContainText('Prompt Style');
    const source = dialog.getByLabel('Python source');
    const original = await source.inputValue();
    await source.fill(original + '\nif');
    await expect(dialog.getByRole('alert')).toContainText('line');
    await expect(button('Test node')).toBeDisabled();
    await source.fill(original.replace('Prompt Style', 'Art direction · Sunrise'));
    await expect(dialog.getByTestId('draft-node')).toContainText('Art direction · Sunrise');
    await screen('create');
    await button('Minimum').click();
    await button('Connect source').click();
    await expect(dialog.getByLabel('Text when unwired')).toHaveCount(0);
    await screen('wired');
    await button('Disconnect').click();
    await expect(dialog.getByLabel('Text when unwired')).toHaveValue('a lighthouse at night');
    const before = await page.evaluate(() => window.__MODIFF_E2E__!.exportWorkflowGraph().nodes.length);
    await button('Test node').click();
    expect(activated).toEqual([]);
    await button('Enable and test').click();
    await expect(dialog).toContainText('Ink painting, a lighthouse at night', { timeout: 45000 });
    await screen('sample');
    await button('Connect source').click();
    await button('Run test').click();
    await expect(dialog).toContainText('Ink painting, waves at sunrise');
    expect(activated).toHaveLength(1);
    expect(await page.evaluate(() => window.__MODIFF_E2E__!.exportWorkflowGraph().nodes.length)).toBe(before);
    await button('Place on canvas').click();
    await expect(dialog).toBeHidden();
    await expect
      .poll(() => page.evaluate(() => window.__MODIFF_E2E__!.exportWorkflowGraph().nodes.length))
      .toBe(before + 1);
    await page.getByLabel('Search nodes', { exact: true }).fill('prompt prefix');
    await expect(page.getByTestId('node-group-custom-nodes')).toContainText('Art direction · Sunrise');
    await screen('placed');
    const item = (await (await page.request.post('/custom_modules/' + name + '/inspect', { data: {} })).json()).module;
    const file = resolve(item.path, 'main.py');
    expect(await realpath(file)).toBe(
      resolve(await realpath(process.env.MODIFF_BACKEND_DIR!), 'custom', name, 'main.py'),
    );
    const installed = await readFile(file, 'utf8');
    await writeFile(file, installed.replaceAll('"result"', '"other"'));
    await page.getByRole('button', { name: 'Add custom node', exact: true }).click();
    await button('Manage').click();
    await dialog.getByLabel('Find a custom node').fill(name);
    await dialog.getByRole('button').filter({ hasText: name }).click();
    await expect(dialog).toContainText('result was removed');
    await expect(button('Reload')).toBeDisabled();
    await screen('conflict');
    page.once('dialog', (d) => d.accept());
    await button('Restore approved copy').click();
    await expect(dialog).toContainText('Restored.');
    expect(await readFile(file, 'utf8')).toBe(installed);
    await button('Load').click();
    await expect(dialog).toContainText('is available in Custom nodes.');
    await button('Disable').click();
    await expect(dialog).toContainText('Files and wires are preserved');
    await button('Close').click();
    await expect(page.getByRole('button', { name: 'Review and load' })).toBeVisible();
    const files = await page.evaluateHandle(
      ({ original, name }) => {
        const data = new DataTransfer();
        data.items.add(new File([original], name + 'Drop.py', { type: 'text/x-python' }));
        return data;
      },
      { original, name },
    );
    await page
      .locator('.react-flow__pane')
      .first()
      .dispatchEvent('drop', { dataTransfer: files, clientX: 550, clientY: 280 });
    await expect(button('Enable and place')).toBeEnabled();
    expect(activated).toHaveLength(1);
    await screen('drop');
    await button('Cancel').click();
    await expect(dialog).toBeHidden();
    expect(
      (await (await page.request.get('/custom_modules')).json()).modules.some(
        (m: { name: string }) => m.name === name + 'Drop',
      ),
    ).toBe(false);
  } finally {
    await disableFixture(page.request, name);
  }
});

test('all starter declarations and real model-free sample receipts', async ({ request }) => {
  test.setTimeout(240000);
  const post = async (path: string, data: unknown) => {
    const r = await request.post('/custom_modules/' + path, { data, timeout: 60000 });
    expect(r.ok(), await r.text()).toBeTruthy();
    return r.json();
  };
  for (const starter of starters) {
    await test.step(starter.name, async () => {
      const name = starter.name + Date.now();
      const input = starter.content
        ? { kind: 'file', content: starter.content, name }
        : { kind: 'local', source: 'examples/custom_nodes/ModularPrompt', name };
      const review = await post('review', input);
      const codeHash = review.module.codeHash;
      const action = Object.keys(review.module.preview.nodes)[0]!;
      try {
        await post('activate', { codeHash, token: review.token, consent: true });
        const data = {
          name,
          codeHash,
          action,
          values: action === 'JoinPrompts' ? { first: 'sea', second: 'mist' } : {},
        };
        if (starter.name === 'ComponentInput') {
          const r = await request.post('/custom_modules/test', { data });
          expect(r.status()).toBe(400);
          expect(await r.text()).toContain('owner');
          // Refusing a sample without a model is only half of this starter's contract.
          const response = await request.post('/operations/starter', {
            data: {
              pipelineClass: 'ZImageModularPipeline',
              task: 'text_to_image',
              executionProfileId: 'z-image:modular',
            },
          });
          expect(response.ok()).toBeTruthy();
          const graph: OperationStarter = await response.json();
          const loader = graph.nodes.find(({ node }) => node.action === 'ModelsLoader')!.node;
          const decoder = loader.params.vae_out!;
          const vaeInput = review.module.preview.nodes[action].params.vae;
          expect(decoder.connectionRole).toBe('vae');
          expect(vaeInput).toMatchObject({
            display: 'input',
            type: decoder.type,
            signalCompatibility: { role: decoder.connectionRole },
          });
          expect(loader.params.unet_out!.connectionRole).not.toBe(vaeInput.signalCompatibility.role);
          return;
        }
        const { task_id } = await post('test', data);
        await expect(async () => {
          const { task, sample } = await (await request.get('/runs/' + task_id)).json();
          expect(task.status, JSON.stringify(sample)).toBe('completed');
          const results = sample.outputs;
          expect(Object.keys(results).length).toBeGreaterThan(0);
          if (action === 'PromptStyle') expect(results.result.value).toBe('Ink painting, a lighthouse at night');
          if (action === 'ScaleValue') expect(results.result.value).toBe(24);
          if (action === 'ReadJSONField') expect(results.result.value).toBe('Pune');
          if (action === 'JoinPrompts') expect(results.length.value).toBe(9);
          if (action === 'ImageContrast') expect(results.result.width).toBe(192);
          if (action === 'RegionMask') expect(results.mask.height).toBe(112);
          if (action === 'AudioGain') expect(results.result.seconds).toBe(1);
          if (action === 'ClipRange') expect(results.clip.frames).toBe(8);
          if (action === 'Block') expect(results.out_result.value).toContain('modular');
        }).toPass({ timeout: 20000, intervals: [200, 500, 1000] });
      } finally {
        await disableFixture(request, name);
      }
    });
  }
});

test('file picker reviews every definition, blocks unmet dependencies and reports a bad output without inserting a card', async ({
  page,
}) => {
  test.setTimeout(180000);
  const name = 'Picker' + Date.now();
  const dialog = page.getByTestId('custom-extensions-dialog');
  const button = (name: string) => dialog.getByRole('button', { name, exact: true });
  const file = dialog.getByLabel('Choose Python node file');
  const source =
    starters[0]!.content.replace('return {"result":', 'return {"wrong":') +
    '\n' +
    starters.find((x) => x.name === 'ScaleValue')!.content;
  const pick = async (content: string) => {
    await file.setInputFiles({ name: name + '.py', mimeType: 'text/x-python', buffer: Buffer.from(content) });
    await button('Review source').click();
  };
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.getByTestId('task-launcher').getByLabel('Close').click({ timeout: 90000 });
  await page.getByTestId('left-tab-nodes').click();
  await page.getByRole('button', { name: 'Add custom node', exact: true }).click();
  await button('Import').click();
  try {
    await pick(source + '\nMODIFF_REQUIREMENTS = ["modiff-no-such-dependency==0.0.1"]');
    await expect(dialog).toContainText('modiff-no-such-dependency');
    await expect(button('Enable in library')).toBeDisabled();
    await pick(source);
    await expect(button('Enable in library')).toBeEnabled();
    await expect(button('Enable and place')).toBeDisabled();
    await dialog.getByLabel('Action to place').click();
    await page.getByRole('option', { name: /Prompt Style/ }).click();
    await button('Test').click();
    await button('Enable and test').click();
    await expect(dialog).toContainText('Output keys do not match', { timeout: 30000 });
    await button('Import').click();
    await dialog.getByLabel('Action to place').click();
    await page.getByRole('option', { name: /Scale Value/ }).click();
    await button('Test').click();
    await button('Run test').click();
    await expect(dialog).toContainText('New sample');
    await expect(dialog).toContainText('24');
    expect(await page.evaluate(() => window.__MODIFF_E2E__!.exportWorkflowGraph().nodes.length)).toBe(0);
  } finally {
    await disableFixture(page.request, name);
  }
});

test('a workflow transferred from another machine stays inert until matching source is approved', async ({
  page,
}, info) => {
  const path = process.env.MODIFF_CUSTOM_TRANSFER_FILE;
  test.skip(!path, 'Requires a known, model-free PromptTools workflow from the paired lifecycle suite.');
  test.setTimeout(180000);
  const text = await readFile(path!, 'utf8');
  const imported = JSON.parse(text);
  const moduleKey = imported.nodes.find((x: { data: { action: string } }) => x.data.action === 'PromptPrefix').data
    .module;
  expect(moduleKey).toMatch(/^custom\.PrototypingPrompt[0-9]+$/u);
  const name = moduleKey.slice(7);
  const installed = async () =>
    (await (await page.request.get('/custom_modules')).json()).modules.some((m: { name: string }) => m.name === name);
  expect(await installed()).toBe(false);
  const dialog = page.getByTestId('custom-extensions-dialog');
  const button = (label: string) => dialog.getByRole('button', { name: label, exact: true });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.getByTestId('task-launcher').getByLabel('Close').click({ timeout: 90000 });
  const dataTransfer = await page.evaluateHandle((source) => {
    const values = new DataTransfer();
    values.items.add(new File([source], 'transfer.json', { type: 'application/json' }));
    return values;
  }, text);
  await page.locator('.react-flow__pane').first().dispatchEvent('drop', { dataTransfer, clientX: 500, clientY: 300 });
  const read = () => page.evaluate(() => window.__MODIFF_E2E__!.exportWorkflowGraph());
  const locate = page.getByRole('button', { name: 'Locate source' });
  await expect(locate).toBeVisible({ timeout: 30000 });
  await page.screenshot({ path: info.outputPath('missing.png') });
  expect(await installed()).toBe(false);
  await locate.click();
  await button('Advanced options').click();
  await expect(dialog.getByLabel('Extension module name')).toHaveValue(name);
  await dialog.getByLabel('Extension source', { exact: true }).fill('examples/custom_nodes/PromptTools');
  await button('Review source').click();
  await expect(button('Enable and restore')).toBeEnabled();
  expect(await installed()).toBe(false);
  try {
    await button('Enable and restore').click();
    await expect(dialog).toContainText('is available in Custom nodes.');
    await button('Close').click();
    await expect(locate).toHaveCount(0);
    const graph = await read();
    expect(graph.nodes.map((n) => n.id)).toEqual(imported.nodes.map((x: { id: string }) => x.id));
    expect(graph.edges).toEqual(imported.edges);
    // Imported cards can show their last retained result before execution.
    // Require a fresh task and this import's uniquely named export on disk.
    const directory = resolve(process.env.MODIFF_BACKEND_DIR!, 'data', 'exports');
    const exportsForModule = async () =>
      (await readdir(directory).catch(() => [] as string[])).filter(
        (file) => file.startsWith(name + '_') && file.endsWith('.txt'),
      );
    expect(await exportsForModule()).toEqual([]);
    const submitted = page.waitForResponse((r) => r.url().endsWith('/graph') && r.request().method() === 'POST', {
      timeout: 90000,
    });
    await page.getByTestId('studio-run').click();
    const { task_id } = await (await submitted).json();
    expect(task_id).toBeTruthy();
    await expect
      .poll(async () => (await (await page.request.get('/runs/' + task_id)).json()).task?.status, { timeout: 90000 })
      .toBe('completed');
    const files = await exportsForModule();
    expect(files).toHaveLength(1);
    expect((await readFile(resolve(directory, files[0]!), 'utf8')).trim()).toBe('Ink painting: a lighthouse at night');
    await expect(page.locator('.react-flow__node pre code').first()).toContainText(
      'Ink painting: a lighthouse at night',
      { timeout: 40000 },
    );
    await page.screenshot({ path: info.outputPath('transferred.png') });
  } finally {
    await disableFixture(page.request, name);
  }
});
