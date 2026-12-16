import { expect, test } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { decodedImageStatistics } from './imageProofStatistics';
import { connect, save } from './qwenDemoGestures';

// Explicit opt-in: creates a uniquely named, reviewed first-party extension.
// It never overwrites an existing package, and disables its own copy afterward.
test('fresh documented custom package enables and reloads through the rendered UI and graph executor', async ({
  page,
}) => {
  test.skip(process.env.MODIFF_RUN_CUSTOM_LIFECYCLE !== '1', 'Requires explicit local custom-code lifecycle approval.');
  const nativeImage = process.env.MODIFF_CUSTOM_NATIVE_IMAGE === '1';
  const modelSwitches = nativeImage && process.env.MODIFF_CUSTOM_MODEL_SWITCHES === '1';
  test.setTimeout((modelSwitches ? 30 : nativeImage ? 20 : 5) * 60_000);
  page.setDefaultTimeout(15_000);
  const waitForCanvas = () =>
    page.waitForFunction(() => Boolean(window.__MODIFF_E2E__?.getState().studio.workflowCanvasHydrated), null, {
      timeout: 90_000,
    });
  const backend = resolve(process.env.MODIFF_BACKEND_DIR || '../MoDiff');
  const name = `PrototypingPrompt${Date.now()}`;
  const output = resolve(process.env.MODIFF_REVIEW_OUTPUT_DIR || 'artifacts/custom-prototyping', name);
  await mkdir(output, { recursive: true });
  const source = await readFile(resolve(backend, 'examples/custom_nodes/PromptTools/main.py'), 'utf8');
  expect(source).toContain('return {"result": f"{prefix} {prompt}".strip()}');
  await expect
    .poll(
      async () => {
        const response = await page.request.get('/health', { timeout: 5000 }).catch(() => null);
        return response?.ok() ?? false;
      },
      { timeout: 90_000 },
    )
    .toBe(true);
  const queue = await (await page.request.get('/queue')).json();
  expect(queue.current).toBeFalsy();
  expect(Object.keys(queue.queued || {})).toHaveLength(0);
  let staged = false;
  const receipts: unknown[] = [];
  const network: unknown[] = [];
  const startedAt = Date.now();
  page.on('request', (request) => {
    if (!request.url().includes('/src/') && request.method() === 'POST')
      network.push({ event: 'request', elapsedMs: Date.now() - startedAt, url: request.url() });
  });
  page.on('response', (response) => {
    if (response.request().method() === 'POST')
      network.push({
        event: 'response',
        elapsedMs: Date.now() - startedAt,
        url: response.url(),
        status: response.status(),
      });
  });
  try {
    await page.setViewportSize({ width: 1600, height: 1000 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await waitForCanvas();
    await expect(page.getByTestId('startup-workspace-gate')).toBeHidden({ timeout: 90_000 });
    const launcher = page.getByTestId('task-launcher');
    await launcher.getByLabel('Close').click();
    await expect.poll(() => page.evaluate(() => window.__MODIFF_E2E__!.exportWorkflowGraph().nodes.length)).toBe(0);
    await expect(page.getByTestId('startup-workspace-gate')).toBeHidden({ timeout: 90_000 });
    await page.getByTestId('left-tab-nodes').click();
    await page.getByRole('button', { name: 'Add custom node', exact: true }).click({ timeout: 60_000 });
    const dialog = page.getByTestId('custom-extensions-dialog');
    await dialog.getByRole('button', { name: 'Import', exact: true }).click();
    await dialog.getByRole('button', { name: 'Advanced options', exact: true }).click({ timeout: 60_000 });
    await dialog.getByLabel('Extension source', { exact: true }).fill('examples/custom_nodes/PromptTools');
    await dialog.getByLabel('Extension module name').fill(name);
    const packageKey = `custom.${name}.PromptPrefix`;
    const beforeAdd = await (await page.request.get('/nodes')).json();
    expect(beforeAdd.nodes[packageKey]).toBeUndefined();
    const installed = page.waitForResponse((response) => response.url().endsWith('/custom_modules/activate'));
    await dialog
      .getByTestId('extension-source-form')
      .getByRole('button', { name: 'Review source', exact: true })
      .click();
    await expect(dialog.getByText('Resource role')).toBeVisible();
    expect((await (await page.request.get('/nodes')).json()).nodes[packageKey]).toBeUndefined();
    await dialog.getByRole('button', { name: 'Enable in library' }).click();
    const installation = await (await installed).json();
    expect(installation.error).toBeFalsy();
    staged = true;
    receipts.push({ operation: 'stage', response: installation });
    await expect(dialog).toContainText('is available in Custom nodes.');
    const activation = await (await page.request.get('/custom_modules')).json();
    receipts.push({ operation: 'enable', response: activation });
    const activatedModule = activation.modules.find((item: { name: string }) => item.name === name);
    expect(activatedModule.enabled).toBe(true);
    const registered = await (await page.request.get('/nodes')).json();
    expect(registered.nodes[packageKey]).toMatchObject({
      label: 'Prompt Prefix',
      category: 'Text',
      params: {
        text: { label: 'Prompt', display: 'textarea' },
        prefix: { label: 'Prefix', display: 'textarea' },
        prompt_input: { label: 'Prompt Input', display: 'input', type: 'string', required: false },
        result: { label: 'Prompt', display: 'output', type: 'string' },
      },
    });
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    const search = page.getByLabel('Search nodes', { exact: true });
    const customGroup = page.getByTestId('node-group-custom-nodes');
    await search.fill('Text');
    const textCategory = customGroup.getByRole('group', { name: 'Text', exact: true });
    const customButton = textCategory.getByRole('button', {
      name: new RegExp('^Prompt Prefix(?: ' + name + '[.]PromptPrefix)?$', 'u'),
    });
    await expect(customButton).toBeVisible();
    await page.screenshot({ path: resolve(output, 'custom-category.png') });

    await customButton.click();
    await search.fill('modules.Primitive.TextValue');
    await page.getByTestId('node-row-modules-Primitive-TextValue').click();
    await search.fill('Export Data');
    await page.getByTestId('node-row-modules-Primitive-ExportData').click();
    await search.fill('');

    const readGraph = () => page.evaluate(() => window.__MODIFF_E2E__!.exportWorkflowGraph());
    await expect.poll(async () => (await readGraph()).nodes.length).toBe(3);
    const inserted = (await readGraph()).nodes;
    const ids = {
      text: inserted.find((node) => node.data.action === 'TextValue')!.id,
      custom: inserted.find((node) => node.data.module === `custom.${name}`)!.id,
      exported: inserted.find((node) => node.data.action === 'ExportData')!.id,
    };
    const node = (id: string) => page.locator(`.react-flow__node[data-id="${id}"]`);
    const handle = (id: string, field: string) => page.getByTestId(`node-handle-${id}-${field}`);
    const arrange = () => page.getByRole('button', { name: 'Arrange graph', exact: true }).click();
    const fill = async (id: string, label: string, value: string) => {
      const field = node(id).getByRole('textbox', { name: label, exact: true });
      await field.fill(value);
      await field.blur();
    };
    const inlinePrompt = 'an observatory behind a glass dome';
    await arrange();
    await fill(ids.text, 'Text', 'a lighthouse at night');
    await fill(ids.custom, 'Prompt', inlinePrompt);
    await fill(ids.custom, 'Prefix', 'Ink painting:');
    await fill(ids.exported, 'Output filename', `{PATH:data}/exports/${name}_{HASH:6}.txt`);
    await node(ids.exported).locator('[data-key="format"]').getByRole('button').click();
    await page.getByRole('option', { name: 'text', exact: true }).click();
    await expect(handle(ids.custom, 'prompt_input')).toHaveAttribute('aria-label', 'Input Prompt Input, string');
    await expect(handle(ids.custom, 'result')).toHaveAttribute('aria-label', 'Output Prompt, string');
    await expect(handle(ids.exported, 'value')).toHaveAttribute('aria-label', 'Input Data, any');
    // Opening a field or finishing a run may have focused a single stage.
    // Fit before taking connector coordinates and wait for the layout to settle.
    const fitForWiring = async () => {
      const fit = page.getByRole('button', { name: 'Fit workflow in view', exact: true });
      await fit.click();
      await expect(fit).toHaveAttribute('aria-busy', 'false');
    };
    await fitForWiring();
    await connect(page, handle(ids.custom, 'result'), handle(ids.exported, 'value'));
    await expect
      .poll(async () => (await readGraph()).edges)
      .toMatchObject([{ source: ids.custom, sourceHandle: 'result', target: ids.exported, targetHandle: 'value' }]);
    const connectPrompt = async () => {
      await fitForWiring();
      await connect(page, handle(ids.text, 'output'), handle(ids.custom, 'prompt_input'));
      await expect
        .poll(async () => (await readGraph()).edges)
        .toContainEqual(
          expect.objectContaining({
            source: ids.text,
            sourceHandle: 'output',
            target: ids.custom,
            targetHandle: 'prompt_input',
          }),
        );
    };
    const automatic = page.getByRole('button', { name: 'Memory policy: Automatic. Click to switch.', exact: true });
    if (await automatic.isVisible()) await automatic.click();
    let nativePreview: string | null = null;
    const imageHashes: string[] = [];
    if (nativeImage) {
      await connectPrompt();
      const response = await page.request.post('/operations/starter', {
        data: { pipelineClass: 'ZImageModularPipeline', task: 'text_to_image', executionProfileId: 'z-image:modular' },
        timeout: 60_000,
      });
      expect(response.ok()).toBe(true);
      const starter = await response.json();
      nativePreview = await page.evaluate(
        async ({ starter, customId }) => {
          const [{ useFlowStore }, { createOperationStarter }, { useNodesStore }, { createNodeFromRegistry }] =
            await Promise.all([
              import('/src/stores/useFlowStore.ts'),
              import('/src/workflow/operationAuthoring.ts'),
              import('/src/stores/useNodeStore.ts'),
              import('/src/workflow/nodeFactory.ts'),
            ]);
          const native = createOperationStarter(starter, { x: 1100, y: 100 });
          for (const node of native.nodes)
            for (const [field, param] of Object.entries(node.data.params)) {
              if (field === 'seed') param.value = { value: 271828, isRandom: false };
              if (field === 'width' || field === 'height') param.value = 512;
            }
          const prompt = native.nodes.find((node) => node.data.action === 'EncodePrompt');
          const decode = native.nodes.find((node) => node.data.action === 'DecodeLatents');
          if (!prompt?.data.params.prompt_input || !decode?.data.params.images)
            throw new Error('The reviewed native starter lacks its declared prompt/image boundary.');
          const preview = createNodeFromRegistry('modules.Image.Preview', useNodesStore.getState().nodesRegistry, {
            x: 2200,
            y: 100,
          });
          if (!preview) throw new Error('Preview Image is unavailable.');
          const flow = useFlowStore.getState();
          flow.replaceGraph({
            nodes: [...flow.nodes, ...native.nodes, preview],
            edges: [
              ...flow.edges,
              ...native.edges,
              {
                id: `${customId}-native`,
                source: customId,
                sourceHandle: 'result',
                target: prompt.id,
                targetHandle: 'prompt_input',
              },
              {
                id: `${decode.id}-preview`,
                source: decode.id,
                sourceHandle: 'images',
                target: preview.id,
                targetHandle: 'image',
              },
            ],
          });
          return preview.id;
        },
        { starter, customId: ids.custom },
      );
    }
    const run = async (expected: string) => {
      const clickedAt = Date.now();
      receipts.push({ operation: 'run requested', elapsedMs: clickedAt - startedAt });
      const submitted = page.waitForResponse(
        (response) => response.url().endsWith('/graph') && response.request().method() === 'POST',
        // Live browser restoration measured ~20 seconds from the Run request
        // to its HTTP acknowledgement. Keep this bounded independently of
        // the short locator timeout and retain request/response timing evidence.
        { timeout: 45_000 },
      );
      await expect(page.getByTestId('studio-run')).toBeEnabled();
      await page.getByTestId('studio-run').click();
      const submission = await (await submitted).json();
      receipts.push({ operation: 'submission', response: submission });
      expect(submission.task_id, submission.message || submission.error || 'No task identity').toBeTruthy();
      await expect
        .poll(
          async () => {
            const response = await page.request.get('/queue');
            const state = await response.json();
            const task = [state.current, ...Object.values(state.queued || {}), ...(state.recent || [])].find(
              (entry) => entry?.task_id === submission.task_id,
            );
            if (task && ['failed', 'error', 'cancelled'].includes(task.status))
              throw new Error(task.error || task.message);
            return task?.status;
          },
          { timeout: nativeImage ? 5 * 60_000 : 60_000 },
        )
        .toBe('completed');
      const value = await page.request.get(`/cache/${ids.custom}/result`);
      expect(value.ok()).toBe(true);
      expect(await value.text()).toBe(expected);
      const exportedValue = await page.request.get(`/cache/${ids.exported}/output`);
      expect(exportedValue.ok()).toBe(true);
      expect(await exportedValue.text()).toBe(expected);
      if (nativePreview) {
        const evidence = await (await page.request.get(`/runs/${submission.task_id}`)).json();
        // Retain mismatching evidence too; an assertion must not erase the
        // concrete backend receipt needed to diagnose a provenance defect.
        await writeFile(resolve(output, `native-${imageHashes.length}.run.json`), JSON.stringify(evidence, null, 2));
        expect(
          evidence.outputs.some(
            (item: { resolvedExecutionInputs?: { summary?: { prompt?: string } } }) =>
              item.resolvedExecutionInputs?.summary?.prompt === expected,
          ),
        ).toBe(true);
        const response = await page.request.get(`/cache/${nativePreview}/output/0?format=PNG`);
        expect(response.ok()).toBe(true);
        const bytes = await response.body();
        const image = await decodedImageStatistics(page, bytes);
        expect(image.width).toBe(512);
        expect(image.height).toBe(512);
        expect(image.maximum).toBeGreaterThan(1);
        const hash = createHash('sha256').update(bytes).digest('hex');
        await writeFile(resolve(output, `native-${imageHashes.length}.png`), bytes);
        imageHashes.push(hash);
        receipts.push({ operation: 'native image', taskId: submission.task_id, sha256: hash, image });
      }
      receipts.push({ operation: 'run', taskId: submission.task_id, expected, elapsedMs: Date.now() - clickedAt });
    };
    if (!nativeImage) {
      await run(`Ink painting: ${inlinePrompt}`);
      await expect(node(ids.exported).locator('pre code').first()).toHaveText('Ink painting: ' + inlinePrompt);
      await connectPrompt();
      await expect(node(ids.custom).getByRole('textbox', { name: 'Prompt', exact: true })).toHaveCount(0);
      await expect(node(ids.custom)).toContainText('from Text Value');
      await node(ids.custom).getByRole('button', { name: 'Disconnect', exact: true }).click();
      await expect(node(ids.custom).getByRole('textbox', { name: 'Prompt', exact: true })).toHaveValue(inlinePrompt);
      await connectPrompt();
    }
    await arrange();
    await page.screenshot({ path: resolve(output, 'connected.png') });
    const workflowName = `Custom authoring review ${name}`;
    await save(page, workflowName);
    await run('Ink painting: a lighthouse at night');
    const before = await readGraph();
    await writeFile(resolve(output, 'before.workflow.json'), JSON.stringify(before, null, 2));
    const installedPath = resolve(activatedModule.path, 'main.py');
    expect(await readFile(installedPath, 'utf8')).toBe(source);
    // Change only this test's freshly staged copy; the repository example and
    // every pre-existing installed extension stay untouched.
    await writeFile(installedPath, source.replace('f"{prefix} {prompt}"', 'f"RELOADED {prefix} {prompt}"'));
    await page.getByRole('button', { name: 'Add custom node', exact: true }).click();
    await dialog.getByRole('button', { name: 'Manage', exact: true }).click();
    // Selecting via the exact module text scopes the review to the owned copy.
    const inspected = await page.request.post(`/custom_modules/${name}/inspect`, { data: {} });
    const inspection = await inspected.json();
    expect(inspection.module.codeHash).not.toBe(activatedModule.codeHash);
    receipts.push({ operation: 'inspect edited installed copy', response: inspection });
    await dialog.getByLabel('Find a custom node').fill(name);
    await dialog.getByRole('button').filter({ hasText: name }).click();
    await expect(dialog).toContainText('RELOADED');
    const card = dialog;
    // Reload inspects and authorizes the current source hash in one action.
    const reloaded = page.waitForResponse((response) => response.url().endsWith(`/custom_modules/${name}/enable`));
    await card.getByRole('button', { name: 'Reload', exact: true }).click();
    const reload = await (await reloaded).json();
    receipts.push({ operation: 'reload', response: reload });
    expect(reload.modules.find((item: { name: string }) => item.name === name).enabled).toBe(true);
    await expect(dialog).toContainText('is available in Custom nodes.');
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    await run('RELOADED Ink painting: a lighthouse at night');
    if (nativeImage) expect(imageHashes[1]).not.toBe(imageHashes[0]);
    if (!nativeImage) {
      const disabled = await page.request.post('/custom_modules/' + name + '/disable', { data: {} });
      expect(disabled.ok()).toBe(true);
    }
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForCanvas();
    if (!nativeImage) {
      await expect(node(ids.custom).getByRole('button', { name: 'Review and load' })).toBeVisible({ timeout: 30000 });
      await page.screenshot({ path: resolve(output, 'disabled.png') });
      await node(ids.custom).getByRole('button', { name: 'Review and load' }).click();
      await dialog.getByRole('button', { name: 'Load', exact: true }).click();
      await expect(dialog).toContainText('is available in Custom nodes.');
      await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    }
    const restored = await readGraph();
    expect(restored.edges).toEqual(before.edges);
    expect(restored.nodes.map((node) => node.id)).toEqual(before.nodes.map((node) => node.id));
    await page.getByRole('button', { name: `Close ${workflowName}`, exact: true }).click();
    if (await launcher.isVisible()) await page.keyboard.press('Escape');
    await page.getByTestId('left-tab-workflows').click();
    await page.getByRole('button', { name: 'My workflows', exact: true }).click();
    await page.getByRole('button', { name: workflowName, exact: true }).click();
    await expect.poll(async () => (await readGraph()).edges).toEqual(before.edges);
    await expect
      .poll(async () => (await readGraph()).nodes.map((entry) => entry.id))
      .toEqual(before.nodes.map((entry) => entry.id));
    await expect(node(ids.custom).getByRole('textbox', { name: 'Prefix', exact: true })).toHaveValue('Ink painting:');
    await expect(handle(ids.custom, 'prompt_input')).toHaveAttribute('aria-label', 'Input Prompt Input, string');
    await run('RELOADED Ink painting: a lighthouse at night');
    if (nativeImage) expect(imageHashes[2]).toBe(imageHashes[1]);
    if (modelSwitches) {
      // A real native → native → ordinary whole-pipeline → native round trip.
      // Only the initial graph uses factories; every replacement below is the
      // rendered model picker and its atomic impact review.
      for (const [repository, pipeline] of [
        ['black-forest-labs/FLUX.2-klein-4B', 'Flux2KleinModularPipeline'],
        ['black-forest-labs/FLUX.1-schnell', 'FluxPipeline'],
        ['Tongyi-MAI/Z-Image-Turbo', 'ZImageModularPipeline'],
      ]) {
        await page.getByRole('button', { name: 'Arrange graph', exact: true }).click();
        let signature = '';
        let stable = 0;
        await expect
          .poll(
            async () => {
              const current = await page.evaluate(() => JSON.stringify(window.__MODIFF_E2E__!.exportWorkflowGraph()));
              stable = current === signature ? stable + 1 : 0;
              signature = current;
              return stable;
            },
            { timeout: 15_000, intervals: [100, 250, 500] },
          )
          .toBeGreaterThanOrEqual(3);
        const owner = await page.evaluate(
          () =>
            window
              .__MODIFF_E2E__!.exportWorkflowGraph()
              .nodes.find(
                (node) => node.data.operationAuthoring && ['ModelsLoader', 'LoadPipeline'].includes(node.data.action),
              )?.id,
        );
        expect(owner).toBeTruthy();
        await page
          .locator(`.react-flow__node[data-id="${owner}"]`)
          .getByRole('button', { name: 'Choose model', exact: true })
          .click();
        const picker = page.getByRole('dialog', { name: 'Choose model', exact: true });
        await picker.getByRole('searchbox', { name: 'Search compatible models' }).fill(repository);
        await picker.getByRole('button').filter({ hasText: repository }).click();
        await expect(picker.getByTestId('model-selection-review')).toBeVisible({ timeout: 60_000 });
        await picker.getByRole('button', { name: 'Apply model change', exact: true }).click();
        await expect(picker).toHaveCount(0);
        const changed = await page.evaluate(() => window.__MODIFF_E2E__!.exportWorkflowGraph());
        await writeFile(resolve(output, `switch-${pipeline}.workflow.json`), JSON.stringify(changed, null, 2));
        expect(changed.nodes.some((node) => node.id === ids.custom)).toBe(true);
        expect(changed.nodes.some((node) => node.id === nativePreview)).toBe(true);
        expect(changed.nodes.some((node) => node.data.operationAuthoring?.operation.pipelineClass === pipeline)).toBe(
          true,
        );
        expect(changed.edges.some((edge) => edge.source === ids.custom && edge.target !== ids.exported)).toBe(true);
        receipts.push({ operation: 'browser model switch', repository, pipeline });
        await run('RELOADED Ink painting: a lighthouse at night');
      }
      const returned = await page.evaluate(() => window.__MODIFF_E2E__!.exportWorkflowGraph());
      expect(returned.nodes.map((node) => node.id).sort()).toEqual(before.nodes.map((node) => node.id).sort());
      expect(imageHashes.at(-1)).toBe(imageHashes[2]);
    }
    await page.screenshot({ path: resolve(output, 'restored.png'), fullPage: true });
  } finally {
    if (staged) {
      const disabled = await page.request.post(`/custom_modules/${name}/disable`, { data: {}, timeout: 15_000 });
      receipts.push({ operation: 'disable own copy', status: disabled.status(), response: await disabled.json() });
    }
    await writeFile(
      resolve(output, 'receipt.json'),
      JSON.stringify(
        {
          name,
          modelSwitches,
          proofLevel: nativeImage
            ? 'live_browser_custom_lifecycle_with_native_image'
            : 'live_browser_custom_lifecycle_without_model',
          receipts,
          network,
        },
        null,
        2,
      ),
    );
  }
});
