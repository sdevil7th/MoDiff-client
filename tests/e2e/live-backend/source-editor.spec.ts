import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';

test.setTimeout(300000);

test('packaged Media Input restores an editable backup on a second worker', async ({ browser }, testInfo) => {
  const first = process.env.MODIFF_PACKAGED_SOURCE_URL;
  const second = process.env.MODIFF_PORTABLE_SOURCE_URL;
  test.skip(!first || !second || process.env.MODIFF_NODE_UX_ISOLATED !== '1', 'Needs two isolated packaged workers');
  const newSource = async (page: Page, url: string) => {
    page.setDefaultTimeout(30000);
    const launcher = page.getByTestId('task-launcher');
    await page.addLocatorHandler(launcher, () => launcher.getByRole('button', { name: 'Close', exact: true }).click());
    await page.goto(url);
    await expect(page.getByRole('button', { name: 'Node library', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Node library', exact: true }).click();
    await page.getByTestId('stage-add-media-input').click();
    return page.locator('.react-flow__node').filter({ hasText: 'Media Input' }).first();
  };
  const a = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const b = await browser.newContext({ viewport: { width: 1100, height: 800 } });
  try {
    const src = await a.newPage(),
      dst = await b.newPage();
    const input = await newSource(src, first!);
    await input.getByRole('button', { name: 'Draw sketch' }).click();
    const editor = src.getByRole('dialog', { name: 'Draw sketch' });
    await expect(editor.getByAltText('Source pixels')).toBeVisible();
    await editor.getByRole('button', { name: 'Apply to source' }).click();
    await input.getByRole('button', { name: 'Edit image and guides' }).waitFor();
    await input.getByRole('button', { name: 'Transfer source' }).click();
    const downloadPromise = src.waitForEvent('download');
    await input.getByRole('link', { name: 'Download editable backup' }).click();
    const archive = testInfo.outputPath('editable-source.zip');
    await (await downloadPromise).saveAs(archive);
    const other = await newSource(dst, second!);
    await other.getByRole('button', { name: 'Transfer source' }).click();
    await other.getByLabel('Editable source backup').setInputFiles(archive);
    await expect(other.getByRole('button', { name: 'Edit image and guides' })).toBeVisible();
    await dst.keyboard.press('Control+s');
    await dst.reload();
    await other.getByRole('button', { name: 'Edit image and guides' }).click();
    await expect(dst.getByAltText('Source pixels')).toBeVisible();
    await dst.screenshot({ path: testInfo.outputPath('restored-source.png'), animations: 'disabled' });
  } finally {
    await a.close();
    await b.close();
  }
});

test('a Source Image can draw, expose a protected mask and guide, and reopen its editable revision', async ({
  page,
}, testInfo) => {
  test.skip(process.env.MODIFF_NODE_UX_ISOLATED !== '1', 'Writes an isolated source revision');
  await page.goto('/');
  await expect(page.getByTestId('startup-workspace-gate')).toHaveCount(0, { timeout: 120000 });
  const launch = page.getByTestId('task-launcher');
  if (await launch.isVisible()) await launch.getByRole('button', { name: 'Close', exact: true }).click();
  const id = await page.evaluate(async () => {
    const { useFlowStore } = await import('/src/stores/useFlowStore.ts');
    const { useNodesStore } = await import('/src/stores/useNodeStore.ts');
    const { requestOperationStarter } = await import('/src/workflow/operationStarterRequest.ts');
    const { createWorkflowDraft } = await import('/src/workflow/workflowDraft.ts');
    const { prepareWorkflowForManualInsertion } = await import('/src/studio/manualGraphInsertion.ts');
    const registry = useNodesStore.getState();
    const starter = await requestOperationStarter(
      'StableDiffusionXLModularPipeline',
      'image_to_image',
      registry.operationContracts,
    );
    const { graph } = createWorkflowDraft(starter, registry.nodesRegistry);
    const src = graph.nodes.find((n) => n.data.module === 'modules.Image' && n.data.action === 'Load')!;
    src.position = { x: 45, y: 75 };
    prepareWorkflowForManualInsertion();
    useFlowStore.getState().replaceGraph({ nodes: [src], edges: [] });
    return src.id;
  });
  const card = page.locator('.react-flow__node[data-id="' + id + '"]');
  await card.getByRole('button', { name: 'Draw sketch' }).click();
  const dialog = page.getByRole('dialog', { name: 'Draw sketch' });
  await expect(dialog.getByAltText('Source pixels')).toBeVisible({ timeout: 90000 });
  const surface = dialog.getByLabel('Draw on the source');
  const draw = async () => {
    const b = await surface.boundingBox();
    if (!b) throw new Error('Canvas missing');
    await page.mouse.move(b.x + b.width * 0.2, b.y + b.height * 0.2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width * 0.6, b.y + b.height * 0.7, { steps: 6 });
    await page.mouse.up();
  };
  await draw();
  await dialog.getByRole('button', { name: 'Add region' }).click();
  await dialog.getByRole('button', { name: 'Drawing tool', exact: true }).click();
  await page.getByRole('option', { name: 'Find object in a box', exact: true }).click();
  await draw();
  await expect(dialog.getByRole('button', { name: 'Clear object estimate' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Structure guide', exact: true }).click();
  await expect(dialog.getByAltText('Structure guide')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('image-editor.png'), animations: 'disabled' });
  await dialog.getByRole('button', { name: 'Undo', exact: true }).click();
  await dialog.getByRole('button', { name: 'Redo', exact: true }).click();
  const saved = page.waitForResponse((r) => r.url().endsWith('/media/source-edit') && r.request().method() === 'POST');
  await dialog.getByRole('button', { name: 'Apply to source' }).click();
  const response = await saved;
  expect(await response.text()).toContain('@data/source-edits/');
  await expect(dialog).toHaveCount(0);
  await expect(card.getByRole('button', { name: 'Edit image and guides' })).toBeVisible();
  await card.getByRole('button', { name: 'Edit image and guides' }).click();
  const reopened = page.getByRole('dialog', { name: 'Edit image and guides' });
  await expect(reopened.getByRole('button', { name: 'Region 1', exact: true })).toBeVisible();
  await reopened.getByRole('button', { name: 'Cancel' }).click();
  await expect(reopened).toHaveCount(0);
  const targetId = await page.evaluate(async (sourceId) => {
    const { useFlowStore } = await import('/src/stores/useFlowStore.ts');
    const { useNodesStore } = await import('/src/stores/useNodeStore.ts');
    const { createNodeFromRegistry } = await import('/src/workflow/nodeFactory.ts');
    const state = useFlowStore.getState();
    const src = state.nodes.find((n) => n.id === sourceId)!;
    const target = createNodeFromRegistry('modules.Image.Preview', useNodesStore.getState().nodesRegistry, {
      x: src.position.x + 650,
      y: src.position.y,
    })!;
    state.replaceGraph({ nodes: [src, target], edges: [] });
    return target.id;
  }, id);
  await page.getByRole('button', { name: 'Fit workflow in view' }).click();
  const from = card.locator('.react-flow__handle.source[data-handleid="edit_mask"]');
  const to = page.locator(
    '.react-flow__node[data-id="' + targetId + '"] .react-flow__handle.target[data-handleid="image"]',
  );
  await from.click({ trial: true });
  await to.click({ trial: true });
  const a = (await from.boundingBox())!,
    b = (await to.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 14 });
  await page.mouse.up();
  await expect
    .poll(async () =>
      page.evaluate(async () => {
        const { useFlowStore } = await import('/src/stores/useFlowStore.ts');
        return useFlowStore.getState().edges.map((e) => e.sourceHandle);
      }),
    )
    .toContain('edit_mask');
});

for (const kind of ['audio', 'video'] as const) {
  test(
    kind + ' source edits use native timing and reopen their applied settings',
    async ({ page, request }, testInfo) => {
      test.skip(process.env.MODIFF_NODE_UX_ISOLATED !== '1', 'Writes isolated media fixtures');
      const ext = kind === 'video' ? 'mp4' : 'wav',
        file = testInfo.outputPath('source.' + ext);
      const py =
        process.env.MODIFF_BACKEND_PYTHON ??
        path.resolve('../MoDiff', process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python');
      const exe = execFileSync(py, ['-c', 'import imageio_ffmpeg;print(imageio_ffmpeg.get_ffmpeg_exe())'], {
        encoding: 'utf8',
      }).trim();
      execFileSync(exe, [
        '-v',
        'error',
        '-y',
        ...(kind === 'video' ? ['-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=24:duration=2'] : []),
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=440:sample_rate=48000:duration=2',
        ...(kind === 'video' ? ['-c:v', 'libx264', '-c:a', 'aac'] : []),
        file,
      ]);
      const response = await request.post('/file', {
        multipart: {
          type: kind === 'video' ? 'videos' : 'audio',
          file: {
            name: 'editor-fixture.' + ext,
            mimeType: kind === 'video' ? 'video/mp4' : 'audio/wav',
            buffer: readFileSync(file),
          },
        },
      });
      expect(response.ok()).toBeTruthy();
      const uploaded = (await response.json()).path;
      const source = Array.isArray(uploaded) ? uploaded[0] : uploaded;
      expect(typeof source).toBe('string');
      await page.goto('/');
      await expect(page.getByTestId('startup-workspace-gate')).toHaveCount(0, { timeout: 120000 });
      const launcher = page.getByTestId('task-launcher');
      if (await launcher.isVisible()) await launcher.getByRole('button', { name: 'Close', exact: true }).click();
      const id = await page.evaluate(
        async ({ kind, source }) => {
          const { useFlowStore } = await import('/src/stores/useFlowStore.ts');
          const { useNodesStore } = await import('/src/stores/useNodeStore.ts');
          const { createNodeFromRegistry } = await import('/src/workflow/nodeFactory.ts');
          const { prepareWorkflowForManualInsertion } = await import('/src/studio/manualGraphInsertion.ts');
          const node = createNodeFromRegistry(
            kind === 'audio' ? 'modules.Audio.Load' : 'modules.Video.Load',
            useNodesStore.getState().nodesRegistry,
            { x: 50, y: 70 },
          )!;
          node.data.params.file.value = [source];
          prepareWorkflowForManualInsertion();
          useFlowStore.getState().replaceGraph({ nodes: [node], edges: [] });
          return node.id;
        },
        { kind, source },
      );
      const card = page.locator('.react-flow__node[data-id="' + id + '"]');
      const title = kind === 'video' ? 'Edit clip' : 'Edit audio';
      await card.getByRole('button', { name: title }).click();
      const dialog = page.getByRole('dialog', { name: title });
      await expect(dialog.getByLabel('Window length (s)')).toBeVisible({ timeout: 90000 });
      const waveform = dialog.getByRole('img', { name: 'Waveform channel 1' });
      await waveform.scrollIntoViewIfNeeded();
      const wave = (await waveform.boundingBox())!;
      await page.mouse.move(wave.x + wave.width / 4, wave.y + wave.height / 2);
      await page.mouse.down();
      await page.mouse.move(wave.x + wave.width * 0.75, wave.y + wave.height / 2, { steps: 5 });
      await page.mouse.up();
      expect(Number(await dialog.getByLabel('In (s)', { exact: true }).inputValue())).toBeCloseTo(0.5, 1);
      expect(Number(await dialog.getByLabel('Out (s)', { exact: true }).inputValue())).toBeCloseTo(1.5, 1);
      await dialog.getByLabel('In (s)', { exact: true }).fill('0.25');
      await dialog.getByLabel('Out (s)', { exact: true }).fill('1.5');
      await dialog.getByLabel('Range name').fill('Middle passage');
      await dialog.getByRole('button', { name: 'Save selection as range' }).click();
      if (kind === 'audio') {
        await dialog.getByRole('button', { name: 'Range action' }).click();
        await page.getByRole('option', { name: 'Silence range', exact: true }).click();
        await expect(dialog.getByRole('img', { name: 'Waveform channel 1' })).toBeVisible();
      } else {
        await dialog.getByRole('checkbox', { name: 'Output opening and closing frames' }).click();
        await expect(dialog.getByRole('checkbox', { name: 'Keep picture and sound linked' })).toBeChecked();
      }
      await dialog.getByLabel('Cue name').fill('Entry');
      await dialog.getByRole('button', { name: 'Place cue at playhead' }).click();
      await page.screenshot({ path: testInfo.outputPath(kind + '-editor.png'), animations: 'disabled' });
      await dialog.getByRole('button', { name: 'Preview edit' }).click();
      await expect(dialog.getByLabel('Edited result')).toBeVisible();
      await dialog.getByRole('button', { name: 'Apply to source' }).click();
      await expect(dialog).toHaveCount(0);
      await card.getByRole('button', { name: title }).click();
      await expect(dialog.getByLabel('Out (s)', { exact: true })).toHaveValue('1.5');
      await expect(dialog.getByRole('button', { name: /^Entry ·/ })).toBeVisible();
      await expect(dialog.getByRole('button', { name: /^Middle passage ·/ })).toBeVisible();
      await dialog.getByRole('button', { name: 'Cancel' }).click();
      if (kind === 'video') {
        await card.getByRole('button', { name: 'Create clip from stills' }).click();
        const sequence = page.getByRole('dialog', { name: 'Create clip from stills' });
        await sequence.getByRole('button', { name: 'Draw a frame' }).click();
        const sketch = page.getByRole('dialog', { name: 'Draw sketch' });
        await expect(sketch.getByAltText('Source pixels')).toBeVisible();
        await sketch.getByRole('button', { name: 'Apply to source' }).click();
        await expect(sketch).toHaveCount(0);
        await sequence.getByRole('button', { name: 'Preview edit' }).click();
        await expect(sequence.getByLabel('Edited result')).toBeVisible();
        await expect(sequence.getByLabel('Window length (s)')).toBeVisible();
        await sequence.getByRole('button', { name: 'Apply to source' }).click();
        await expect(sequence).toHaveCount(0);
        await card.getByRole('button', { name: 'Edit clip' }).click();
        await expect(dialog.getByLabel('Frames for Sketch 1')).toHaveValue('24');
        await dialog.getByRole('button', { name: 'Cancel' }).click();
      }
    },
  );
}

test('recording starts on demand, stops on cancel and supplies a playable WAV', async ({ page }) => {
  test.skip(process.env.MODIFF_NODE_UX_ISOLATED !== '1', 'Writes an isolated recording');
  await page.addInitScript(() => {
    const captures: MediaStream[] = [];
    Object.assign(window, { sourceTestStreams: captures });
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      value: async () => {
        const ctx = new AudioContext(),
          tone = ctx.createOscillator(),
          dest = ctx.createMediaStreamDestination();
        tone.connect(dest);
        tone.start();
        await ctx.resume();
        captures.push(dest.stream);
        return dest.stream;
      },
    });
  });
  await page.goto('/');
  await expect(page.getByTestId('startup-workspace-gate')).toHaveCount(0, { timeout: 120000 });
  const launcher = page.getByTestId('task-launcher');
  if (await launcher.isVisible()) await launcher.getByRole('button', { name: 'Close', exact: true }).click();
  const id = await page.evaluate(async () => {
    const { useFlowStore } = await import('/src/stores/useFlowStore.ts');
    const { useNodesStore } = await import('/src/stores/useNodeStore.ts');
    const { createNodeFromRegistry } = await import('/src/workflow/nodeFactory.ts');
    const { prepareWorkflowForManualInsertion } = await import('/src/studio/manualGraphInsertion.ts');
    const node = createNodeFromRegistry('modules.Audio.Load', useNodesStore.getState().nodesRegistry, {
      x: 45,
      y: 70,
    })!;
    prepareWorkflowForManualInsertion();
    useFlowStore.getState().replaceGraph({ nodes: [node], edges: [] });
    return node.id;
  });
  const card = page.locator('.react-flow__node[data-id="' + id + '"]');
  const dialog = page.getByRole('dialog', { name: 'Record audio' });
  const states = () =>
    page.evaluate(() =>
      (window as Window & { sourceTestStreams: MediaStream[] }).sourceTestStreams.flatMap((s) =>
        s.getTracks().map((t) => t.readyState),
      ),
    );
  await card.getByRole('button', { name: 'Record audio' }).click();
  await expect(dialog.getByRole('button', { name: 'Start recording' })).toBeVisible({ timeout: 90000 });
  expect(await states()).toEqual([]);
  await dialog.getByRole('button', { name: 'Start recording' }).click();
  await expect(dialog.getByRole('button', { name: 'Stop recording' })).toBeVisible();
  await expect(dialog.getByRole('meter', { name: 'Input level', exact: false })).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect.poll(states).toEqual(['ended']);
  await card.getByRole('button', { name: 'Record audio' }).click();
  await dialog.getByRole('button', { name: 'Start recording' }).click();
  await expect.poll(states).toEqual(['ended', 'live']);
  // Allow the browser encoder to produce a short real recording.
  await page.waitForTimeout(420);
  await dialog.getByRole('button', { name: 'Stop recording' }).click();
  await dialog.getByRole('button', { name: 'Keep take' }).click();
  await expect.poll(states).toEqual(['ended', 'ended']);
  await expect(card.getByRole('button', { name: 'Edit audio' })).toBeVisible();
});
