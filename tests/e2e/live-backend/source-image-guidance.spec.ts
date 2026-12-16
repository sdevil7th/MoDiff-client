import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

for (const origin of ['fresh starter', 'saved Architecture template'] as const) {
  test('eight image tools edit and reopen a ' + origin, async ({ page, request }, testInfo) => {
    test.skip(process.env.MODIFF_NODE_UX_ISOLATED !== '1', 'Writes editable sources on an isolated worker');
    const runDepth = process.env.MODIFF_NODE_UX_RUN_DEPTH === '1' && origin === 'fresh starter';
    test.setTimeout(runDepth ? 780_000 : 300_000);
    const backend = process.env.MODIFF_LIVE_BACKEND_URL ?? 'http://127.0.0.1:8088';
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await expect(page.getByTestId('startup-workspace-gate')).toHaveCount(0, { timeout: 90000 });
    const encoded = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 128;
      canvas.height = 96;
      const ctx = canvas.getContext('2d')!;
      const ramp = ctx.createLinearGradient(0, 0, 128, 0);
      ramp.addColorStop(0, 'black');
      ramp.addColorStop(1, 'white');
      ctx.fillStyle = ramp;
      ctx.fillRect(0, 0, 128, 96);
      ctx.fillStyle = 'white';
      ctx.fillRect(20, 15, 35, 50);
      return canvas.toDataURL().split(',')[1];
    });
    const sample = { name: 'source-guidance-qa.png', mimeType: 'image/png', buffer: Buffer.from(encoded, 'base64') };
    const uploaded = await request.post(backend + '/file', { multipart: { type: 'images', file: sample } });
    expect(uploaded.ok()).toBeTruthy();
    const { path: imported } = await uploaded.json();
    const file = Array.isArray(imported) ? imported[0] : imported;
    let graph;
    if (origin === 'fresh starter') {
      const response = await request.post(backend + '/operations/starter', {
        data: { pipelineClass: 'StableDiffusionXLModularPipeline', task: 'image_to_image' },
      });
      expect(response.ok()).toBeTruthy();
      const starter = await response.json();
      graph = await page.evaluate(async (raw) => {
        const { useNodesStore } = await import('/src/stores/useNodeStore.ts');
        const { parseOperationStarter } = await import('/src/workflow/operationStarterRequest.ts');
        const { createWorkflowDraft } = await import('/src/workflow/workflowDraft.ts');
        const registry = useNodesStore.getState();
        const starter = parseOperationStarter(
          raw,
          'StableDiffusionXLModularPipeline',
          'image_to_image',
          registry.operationContracts,
        );
        return createWorkflowDraft(starter, registry.nodesRegistry).graph;
      }, starter);
    } else {
      const root = process.env.MODIFF_BACKEND_ROOT ?? path.resolve(process.cwd(), '..', 'MoDiff');
      graph = JSON.parse(
        await readFile(path.join(root, 'data/graphs/studio/flux-canny-pipeline/control-image.json'), 'utf8'),
      );
    }
    const node = graph.nodes.find(
      (n: { data: { module: string; action: string } }) =>
        n.data.module === 'modules.Image' && n.data.action === 'Load',
    );
    expect(node).toBeTruthy();
    node.data.params.file.value = [file];
    const choose = page.waitForEvent('filechooser');
    await page.getByTestId('task-launcher').getByRole('button', { name: 'Import workflow file' }).click();
    await (
      await choose
    ).setFiles({
      name: 'connected-guidance.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(graph)),
    });
    const card = page.locator('.react-flow__node[data-id="' + node.id + '"]');
    const open = card.getByRole('button', { name: /Edit image and guides/ });
    await open.click({ timeout: 90000 });
    const dialog = page.getByTestId('source-editor');
    const tool = (name: string) => dialog.getByRole('button', { name, exact: true }).click();
    async function stroke() {
      const surface = dialog.getByLabel('Draw on the source');
      await expect(surface).toBeVisible();
      const b = (await surface.boundingBox())!;
      await page.mouse.move(b.x + b.width * 0.2, b.y + b.height * 0.2);
      await page.mouse.down();
      await page.mouse.move(b.x + b.width * 0.65, b.y + b.height * 0.64, { steps: 5 });
      await page.mouse.up();
    }
    async function upload(label: string) {
      const pick = page.waitForEvent('filechooser');
      await tool(label);
      await (await pick).setFiles(sample);
    }
    await tool('Draw or paint');
    await stroke();
    await tool('Create an outline');
    await expect(dialog.getByRole('img', { name: 'Outline comparison' })).toBeVisible();
    const pixelRequest = page.waitForResponse(
      (r) => r.url().endsWith('/media/source-preview') && Boolean(r.request().postDataJSON()?.pixelWindow),
    );
    await tool('1:1');
    expect((await pixelRequest).ok()).toBeTruthy();
    await tool('Fit');
    await page.screenshot({ path: testInfo.outputPath('outline-comparison.png') });
    await tool('Select a region');
    await expect(dialog.getByRole('button', { name: 'Region 1', exact: true })).toBeVisible();
    await stroke();
    await tool('Region prompts');
    await dialog.getByLabel('Regional prompt', { exact: true }).fill('Warm stone');
    await dialog.getByLabel('Also expose layout boxes').click();
    await tool('Depth map');
    if (origin === 'fresh starter') {
      await upload('Import depth map');
    } else {
      await tool('Choose from saved images');
      const browser = page.getByTestId('file-browser-dialog');
      await browser.getByLabel('Select ' + file.split('/').pop(), { exact: true }).click();
      await browser.getByRole('button', { name: 'Select', exact: true }).click();
    }
    await expect(dialog.getByRole('img', { name: 'Depth comparison' })).toBeVisible();
    await tool('Pose joints');
    await tool('Add body pose');
    const pose = dialog.getByLabel('Place pose joints on the source image');
    await expect(pose.locator('circle')).toHaveCount(18);
    const joint = pose.locator('circle').nth(3);
    const b = (await joint.boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + 12, b.y + 8, { steps: 3 });
    await page.mouse.up();
    await tool('References');
    await upload('Add reference');
    await expect(dialog.getByLabel('Name', { exact: true })).toBeVisible();
    await tool('Combine guides');
    await upload('Add control image');
    await expect(dialog.getByLabel('Control strength')).toBeVisible();
    const finished = page.waitForResponse(
      (r) => r.url().endsWith('/media/source-edit') && r.request().method() === 'POST',
    );
    await tool('Apply to source');
    const response = await finished;
    expect(response.ok(), await response.text()).toBeTruthy();
    const payload = await response.json();
    const record = payload.revision ?? payload;
    expect(record.outputs).toMatchObject({
      mask: expect.any(String),
      pose: expect.any(String),
      depth: expect.any(String),
      guide: expect.any(String),
      region0: expect.any(String),
      layout: expect.any(String),
    });
    expect(record.recipe.references).toHaveLength(1);
    expect(record.recipe.controlStack).toHaveLength(1);
    await expect(dialog).toHaveCount(0);
    await page.reload();
    await open.click({ timeout: 90000 });
    await tool('Region prompts');
    await expect(dialog.getByLabel('Regional prompt', { exact: true })).toHaveValue('Warm stone');
    await tool('Combine guides');
    await expect(dialog.getByLabel('Control strength')).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('applied-and-reopened.png') });
    await tool('Depth map');
    const originalTab = await page.locator('[data-workflow-tab-id] [aria-selected="true"]').getAttribute('data-testid');
    const before = await page.getByRole('tab', { name: /^Depth from source/ }).count();
    await tool('Estimate with Predict Map');
    await tool('Back');
    await expect(page.getByRole('tab', { name: /^Depth from source/ })).toHaveCount(before);
    await tool('Estimate with Predict Map');
    const mode = () =>
      page.evaluate(
        async () => (await import('/src/stores/useStudioStore.ts')).useStudioStore.getState().form.resourceMode,
      );
    const originalMode = await mode();
    await tool('Open with editable copy');
    await expect(page.getByRole('tab', { name: /^Depth from source/, selected: true })).toBeVisible({ timeout: 15000 });
    await expect(dialog).toHaveCount(0);
    expect(await mode()).toBe('expert');
    const handoff = await page.evaluate(async () => {
      const { useFlowStore } = await import('/src/stores/useFlowStore.ts');
      const { nodes, edges } = useFlowStore.getState();
      const source = nodes.find((n) => n.data.module === 'modules.Image' && n.data.action === 'Load')!;
      const predict = nodes.find((n) => n.data.action === 'PredictMap')!;
      const save = nodes.find((n) => n.data.module === 'modules.Image' && n.data.action === 'Save')!;
      return {
        files: source.data.params.file.value,
        name: save.data.params.filename.value,
        imageConnected: edges.some(
          (e) =>
            e.source === source.id &&
            e.target === predict.id &&
            e.sourceHandle === 'image' &&
            e.targetHandle === 'image',
        ),
        outputConnected: edges.some(
          (e) =>
            e.source === predict.id &&
            e.target === save.id &&
            e.sourceHandle === 'preview_images' &&
            e.targetHandle === 'image',
        ),
      };
    });
    expect(handoff).toMatchObject({
      name: '{PATH:images}/depth_{HASH:6}.png',
      imageConnected: true,
      outputConnected: true,
    });
    const depthRevision = await request.get(backend + '/media/source-edit', { params: { file: handoff.files[0] } });
    expect((await depthRevision.json()).revision.recipe.regions[0].prompt).toBe('Warm stone');
    if (runDepth) {
      // Opt-in only. The offline worker needs the pinned depth model in its cache.
      const accepted = page.waitForResponse(
        (response) => response.request().method() === 'POST' && new URL(response.url()).pathname === '/graph',
        { timeout: 90000 },
      );
      await page.getByTestId('studio-run').click({ timeout: 60000 });
      const ticket = await (await accepted).json();
      expect(ticket.task_id).toBeTruthy();
      await expect
        .poll(
          async () => {
            const response = await request.get(backend + '/runs/' + ticket.task_id);
            const record = await response.json();
            if (['failed', 'cancelled', 'error'].includes(record.task.status))
              throw new Error('Depth prediction ' + record.task.status);
            return record.task.status;
          },
          // A cold ROCm run includes compilation for both encoder and decoder.
          { timeout: 600_000, intervals: [1000, 2000] },
        )
        .toBe('completed');
    }
    await page.getByTestId(originalTab!).click();
    expect(await mode()).toBe(originalMode);
    await open.click();
    await tool('Region prompts');
    await expect(dialog.getByLabel('Regional prompt', { exact: true })).toHaveValue('Warm stone');
    if (runDepth) {
      await tool('Depth map');
      await expect(dialog.getByRole('button', { name: 'Use depth result' })).toBeVisible({ timeout: 30000 });
      await tool('Use depth result');
      await expect(dialog.getByRole('img', { name: 'Depth comparison' })).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath('depth-return.png') });
      await tool('Apply to source');
      await expect(dialog).toHaveCount(0);
      await open.click();
      await tool('Depth map');
      await expect(dialog.getByRole('img', { name: 'Depth comparison' })).toBeVisible();
    }
    await tool('Cancel');
  });
}
