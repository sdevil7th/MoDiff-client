import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Locator, Page } from '@playwright/test';

test.setTimeout(300000);

// Chrome over macOS SSH can leave the audio clock stalled with no output device.
// Use its silent output sink. The source, level meter, recorder and decoder still run.
if (process.platform === 'darwin') test.use({ launchOptions: { args: ['--disable-audio-output'] } });

for (const [extension, fixture, action] of [
  ['png', 'color=c=blue:size=96x64', 'Edit image and guides'],
  ['mp4', 'testsrc2=size=96x64:rate=12:duration=1', 'Edit clip'],
  ['wav', 'sine=frequency=440:sample_rate=16000:duration=1', 'Edit audio'],
] as const) {
  test(`the ${extension} source edit action is reachable above its preview at 1280×720`, async ({ page }, info) => {
    test.skip(process.env.MODIFF_NODE_UX_ISOLATED !== '1', 'Uploads a small diagnostic file');
    await page.setViewportSize({ width: 1280, height: 720 });
    const py =
      process.env.MODIFF_BACKEND_PYTHON ??
      path.resolve('../MoDiff', process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python');
    const ffmpeg = execFileSync(py, ['-c', 'import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())'], {
      encoding: 'utf8',
    }).trim();
    const source = info.outputPath(`card-source.${extension}`);
    const options = extension === 'png' ? ['-frames:v', '1'] : extension === 'mp4' ? ['-c:v', 'libx264'] : [];
    execFileSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', fixture, ...options, '-y', source]);
    const launcher = page.getByTestId('task-launcher');
    await page.addLocatorHandler(launcher, () => launcher.getByRole('button', { name: 'Close', exact: true }).click());
    await page.goto('/');
    await page.getByRole('button', { name: 'Node library', exact: true }).click();
    await page.getByTestId('stage-add-media-input').click();
    const card = page.locator('.react-flow__node').filter({ hasText: 'Media Input' }).first();
    const input = card.locator('input[type=file]').first();
    await expect(input).toBeEnabled();
    await input.setInputFiles(source);
    const edit = card.getByRole('button', { name: action, exact: true });
    const sourceOptions = card.getByRole('button', { name: 'Source options', exact: true });
    const preview = card.getByRole('button', { name: 'Upload files', exact: true });
    await expect(edit).toBeVisible();
    await expect
      .poll(async () => {
        const bounds = await Promise.all([edit, sourceOptions, preview].map((item) => item.boundingBox()));
        const [primary, options, area] = bounds;
        return !!(
          primary &&
          options &&
          area &&
          Math.max(primary.y + primary.height, options.y + options.height) <= area.y
        );
      })
      .toBe(true);
    await edit.click();
    const dialog = page.getByRole('dialog', { name: action });
    await expect(dialog.getByRole('navigation', { name: 'Source guidance tools' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(dialog).toHaveCount(0);
  });
}

test('opening a receiving socket prepares its own draft and preserves authored layers', async ({ page }) => {
  await page.goto('/');
  const actual = await page.evaluate(async () => {
    const { newRecipe, newEditRegion, prepareRequestedOutput } = await import('/src/components/sourceEditor/types.ts');
    const photo = newRecipe('image');
    photo.regions = [{ ...newEditRegion(0), role: 'protect' }];
    const mask = prepareRequestedOutput(photo, 'mask');
    const clip = newRecipe('video');
    const videoMask = prepareRequestedOutput(clip, 'mask');
    return {
      roles: mask.regions.map((region) => region.role),
      reuse: prepareRequestedOutput(mask, 'mask') === mask,
      original: photo.regions.map((region) => region.role),
      guide: prepareRequestedOutput(photo, 'guide').guide,
      existingGuide: prepareRequestedOutput({ ...photo, guide: 'imported' }, 'guide').guide,
      videoRegions: videoMask.videoRegions?.map((region) => region.role),
      outline: prepareRequestedOutput(clip, 'guide').videoOutline,
      anchors: [prepareRequestedOutput(clip, 'first').anchors, prepareRequestedOutput(clip, 'last').anchors],
      originalClip: [clip.anchors ?? false, clip.videoOutline ?? false, clip.videoRegions?.length ?? 0],
      regularSource: prepareRequestedOutput(photo) === photo,
    };
  });
  expect(actual).toEqual({
    roles: ['protect', 'edit'],
    reuse: true,
    original: ['protect'],
    guide: 'outline',
    existingGuide: 'imported',
    videoRegions: ['edit'],
    outline: true,
    anchors: [true, true],
    originalClip: [false, false, 0],
    regularSource: true,
  });
});

async function checkNarrowEditor(page: Page, dialog: Locator) {
  const previous = page.viewportSize()!;
  await page.setViewportSize({ width: 390, height: 844 });
  try {
    const apply = dialog.getByRole('button', { name: 'Apply to source' });
    await apply.focus();
    await expect(apply).toBeInViewport({ ratio: 1 });
    const clipped = await dialog.evaluate((root) =>
      [...root.querySelectorAll('button,input,select')]
        .filter((item) => {
          const bounds = item.getBoundingClientRect();
          return bounds.width > 0 && (bounds.left < -1 || bounds.right > window.innerWidth + 1);
        })
        .map((item) => item.getAttribute('aria-label') ?? item.textContent?.trim()),
    );
    expect(clipped).toEqual([]);
  } finally {
    await page.setViewportSize(previous);
  }
}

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
    await input.getByText('Source options', { exact: true }).click();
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
  request,
}, testInfo) => {
  test.skip(process.env.MODIFF_NODE_UX_ISOLATED !== '1', 'Writes an isolated source revision');
  const response = await request.post(
    (process.env.MODIFF_LIVE_BACKEND_URL ?? 'http://127.0.0.1:8088') + '/operations/starter',
    {
      data: { pipelineClass: 'StableDiffusionXLModularPipeline', task: 'image_to_image' },
    },
  );
  expect(response.ok()).toBeTruthy();
  const savedStarter = await response.json();
  await page.goto('/');
  await expect(page.getByTestId('startup-workspace-gate')).toHaveCount(0, { timeout: 120000 });
  const launch = page.getByTestId('task-launcher');
  if (await launch.isVisible()) await launch.getByRole('button', { name: 'Close', exact: true }).click();
  const id = await page.evaluate(async (raw) => {
    const { useFlowStore } = await import('/src/stores/useFlowStore.ts');
    const { useNodesStore } = await import('/src/stores/useNodeStore.ts');
    const { parseOperationStarter } = await import('/src/workflow/operationStarterRequest.ts');
    const { createWorkflowDraft } = await import('/src/workflow/workflowDraft.ts');
    const { prepareWorkflowForManualInsertion } = await import('/src/studio/manualGraphInsertion.ts');
    const registry = useNodesStore.getState();
    const starter = parseOperationStarter(
      raw,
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
  }, savedStarter);
  const card = page.locator('.react-flow__node[data-id="' + id + '"]');
  await card.getByRole('button', { name: 'Draw sketch' }).click();
  const dialog = page.getByRole('dialog', { name: 'Draw sketch' });
  await expect(dialog.getByAltText('Source pixels')).toBeVisible({ timeout: 90000 });
  const surface = dialog.getByLabel('Draw on the source');
  const draw = async (points: number[][]) => {
    const b = await surface.boundingBox();
    if (!b) throw new Error('Canvas missing');
    await page.mouse.move(b.x + b.width * points[0]![0]!, b.y + b.height * points[0]![1]!);
    await page.mouse.down();
    for (const [x, y] of points.slice(1)) await page.mouse.move(b.x + b.width * x!, b.y + b.height * y!, { steps: 4 });
    await page.mouse.up();
  };
  await draw([
    [0.12, 0.57],
    [0.29, 0.29],
    [0.39, 0.44],
    [0.5, 0.22],
    [0.83, 0.59],
  ]);
  await draw([
    [0.12, 0.67],
    [0.32, 0.62],
    [0.46, 0.63],
    [0.67, 0.59],
    [0.84, 0.63],
  ]);
  await draw([
    [0.3, 0.77],
    [0.3, 0.55],
    [0.43, 0.44],
    [0.56, 0.55],
    [0.56, 0.77],
    [0.3, 0.77],
  ]);
  await draw([
    [0.42, 0.77],
    [0.42, 0.65],
    [0.47, 0.65],
    [0.47, 0.77],
  ]);
  await dialog.getByRole('button', { name: 'Select a region' }).click();
  await dialog.getByRole('button', { name: 'Drawing tool', exact: true }).click();
  await page.getByRole('option', { name: 'Find object in a box', exact: true }).click();
  await draw([
    [0.28, 0.41],
    [0.59, 0.81],
  ]);
  await expect(dialog.getByRole('button', { name: 'Clear object estimate' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Create an outline', exact: true }).click();
  await expect(dialog.getByRole('img', { name: 'Outline comparison' })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('image-editor.png'), animations: 'disabled' });
  await checkNarrowEditor(page, dialog);
  await dialog.getByRole('button', { name: 'Undo', exact: true }).click();
  await dialog.getByRole('button', { name: 'Redo', exact: true }).click();
  const saved = page.waitForResponse((r) => r.url().endsWith('/media/source-edit') && r.request().method() === 'POST');
  await dialog.getByRole('button', { name: 'Apply to source' }).click();
  const revisionResponse = await saved;
  expect(await revisionResponse.text()).toContain('@data/source-edits/');
  await expect(dialog).toHaveCount(0);
  await expect(card.getByRole('button', { name: 'Edit image and guides' })).toBeVisible();
  const divider = card.getByRole('slider', { name: 'Compare image and Outline' });
  await divider.focus();
  await divider.press('ArrowLeft');
  await expect(divider).toHaveValue('49');
  await card.getByRole('button', { name: 'Edit image and guides' }).click();
  const reopened = page.getByRole('dialog', { name: 'Edit image and guides' });
  await reopened.getByRole('button', { name: 'Select a region' }).click();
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
  const fit = page.getByRole('button', { name: 'Fit workflow in view' });
  await fit.click();
  await expect(fit).toHaveAttribute('aria-busy', 'false');
  const from = card.locator('.react-flow__handle.source[data-handleid="edit_mask"]');
  const to = page.locator(
    '.react-flow__node[data-id="' + targetId + '"] .react-flow__handle.target[data-handleid="image"]',
  );
  // Fit measures and animates the real canvas. Both sockets must actually
  // receive a pointer before beginning a drag using screen coordinates.
  for (const port of [from, to]) {
    await expect(port).toBeInViewport({ ratio: 0.99 });
    await expect
      .poll(() =>
        port.evaluate((el) => {
          const b = el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2));
        }),
      )
      .toBe(true);
  }
  await from.click({ trial: true });
  await page.screenshot({ path: testInfo.outputPath('source-mask-connection.png'), animations: 'disabled' });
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
  const editFromWire = page.getByRole('button', { name: 'Edit connected source for Image or latents', exact: true });
  await editFromWire.click();
  const fromDestination = page.getByRole('dialog', { name: 'Edit image and guides' });
  await expect(fromDestination.getByRole('button', { name: 'Region 1', exact: true })).toBeVisible();
  await expect(fromDestination.getByRole('button', { name: 'Clear object estimate' })).toBeVisible();
  await fromDestination.getByRole('button', { name: 'Cancel' }).click();
  await expect(editFromWire).toBeVisible();
  const readFile = () =>
    page.evaluate(async (nodeId) => {
      const { useFlowStore } = await import('/src/stores/useFlowStore.ts');
      return useFlowStore.getState().getParam(nodeId, 'file', 'value');
    }, id);
  const previous = await readFile();
  await editFromWire.click();
  await fromDestination.getByLabel('Region name').fill('Roof and door');
  await fromDestination.getByRole('button', { name: 'Apply to source' }).click();
  await expect(fromDestination).toHaveCount(0);
  await expect.poll(readFile).not.toEqual(previous);
  await page.keyboard.press('Control+z');
  await expect.poll(readFile).toEqual(previous);
});

for (const kind of ['audio', 'video'] as const) {
  test(kind + ' source edits use native timing and reopen their applied settings', async ({ page }, testInfo) => {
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
      ...(kind === 'video'
        ? [
            '-f',
            'lavfi',
            '-i',
            "color=c=0x303d4e:s=320x180:r=24:d=2,drawbox=x=0:y=116:w=320:h=64:c=0x92816a:t=fill,drawbox=x=35:y=50:w=50:h=66:c=0x778f8b:t=fill,drawbox=x=40:y=56:w=40:h=54:c=0xc4d6b2:t=fill[room];color=c=0xd69148:s=38x42:r=24:d=2[box];[room][box]overlay=x='95+45*t':y=86:shortest=1",
          ]
        : []),
      '-f',
      'lavfi',
      '-i',
      'aevalsrc=0.35*sin(2*PI*330*t)*(0.24+0.76*exp(-9*(t-0.36*floor(t/0.36))))|0.17*sin(2*PI*495*t)*(0.4+0.6*exp(-5*(t-0.5*floor(t/0.5)))):s=48000:d=2',
      ...(kind === 'video' ? ['-c:v', 'libx264', '-c:a', 'aac'] : []),
      file,
    ]);
    const backend = process.env.MODIFF_BACKEND_ROOT ?? path.resolve(process.cwd(), '..', 'MoDiff');
    const example = path.join(
      backend,
      'data/graphs/studio',
      kind === 'audio'
        ? 'builtin-audio-operation/audio-trim.json'
        : 'animate-diff-video-to-video-pipeline/video-to-video.json',
    );
    const nodes: { id: string; data: { module: string; action: string } }[] = JSON.parse(
      readFileSync(example, 'utf8'),
    ).nodes;
    const module = kind === 'audio' ? 'modules.Audio' : 'modules.Video';
    const id = nodes.find((node) => node.data.module === module && node.data.action === 'Load')!.id;
    await page.goto('/');
    await expect(page.getByTestId('startup-workspace-gate')).toHaveCount(0, { timeout: 120000 });
    const chooser = page.waitForEvent('filechooser');
    await page.getByTestId('task-launcher').getByRole('button', { name: 'Import workflow file' }).click();
    await (await chooser).setFiles(example);
    const card = page.locator('.react-flow__node[data-id="' + id + '"]');
    const sourceInput = card.locator('input[type=file]');
    await expect(sourceInput).toBeEnabled({ timeout: 90000 });
    await sourceInput.setInputFiles(file);
    const title = kind === 'video' ? 'Edit clip' : 'Edit audio';
    await card.getByRole('button', { name: title }).click();
    const dialog = page.getByRole('dialog', { name: title });
    await expect(dialog.getByLabel('Window length (s)')).toBeVisible({ timeout: 90000 });
    if (kind === 'audio') await dialog.getByRole('button', { name: 'Layer sounds', exact: true }).click();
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
      await dialog.getByText('Snap a sound boundary', { exact: true }).click();
      await dialog.getByRole('button', { name: 'Snap in point' }).click();
      await expect(dialog.getByRole('status').filter({ hasText: /In moved to/ })).toBeVisible();
      await dialog.getByRole('button', { name: 'Range action' }).click();
      await page.getByRole('option', { name: 'Delete range · close gap', exact: true }).click();
      await dialog.getByRole('spinbutton', { name: 'Crossfade at join (ms)' }).fill('25');
      await dialog.getByRole('spinbutton', { name: 'Crossfade at join (ms)' }).press('Tab');
      await dialog.getByRole('button', { name: 'Range action' }).click();
      await page.getByRole('option', { name: 'Silence range · keep timing', exact: true }).click();
      await expect(dialog.getByLabel('Crossfade at join (ms)')).toHaveCount(0);
      await expect(dialog.getByRole('img', { name: 'Waveform channel 1' })).toBeVisible();
    } else {
      const tools = dialog.getByRole('navigation', { name: 'Source guidance tools' });
      await tools.getByRole('button', { name: 'Reference frames', exact: true }).click();
      await dialog.getByRole('checkbox', { name: 'Output opening and closing frames' }).click();
      await expect(dialog.getByRole('checkbox', { name: 'Keep picture and sound linked' })).toBeChecked();
      await tools.getByRole('button', { name: 'Camera movement', exact: true }).click();
      await dialog.getByText('Clip framing', { exact: true }).click();
      await dialog.getByRole('spinbutton', { name: 'Crop left (%)' }).fill('10');
      await dialog.getByRole('spinbutton', { name: 'Crop left (%)' }).press('Tab');
      await dialog.getByRole('button', { name: 'Rotate picture' }).click();
      await page.getByRole('option', { name: '90° clockwise', exact: true }).click();
      await tools.getByRole('button', { name: 'Track a region', exact: true }).click();
      await dialog.getByRole('button', { name: /Mark an object to track|Add object region/ }).click();
      await dialog.getByRole('button', { name: 'Correction shape' }).click();
      await page.getByRole('option', { name: 'Freehand outline' }).click();
      const overlay = dialog.getByLabel('Clip region overlay', { exact: true });
      await overlay.scrollIntoViewIfNeeded();
      const bounds = (await overlay.boundingBox())!;
      const px = (v: number) => bounds.x + bounds.width * v,
        py = (v: number) => bounds.y + bounds.height * v;
      await page.mouse.move(px(0.365), py(0.475));
      await page.mouse.down();
      await page.mouse.move(px(0.485), py(0.475), { steps: 4 });
      await page.mouse.move(px(0.485), py(0.71), { steps: 4 });
      await page.mouse.move(px(0.365), py(0.71), { steps: 4 });
      await page.mouse.up();
      await expect(overlay.locator('polygon[aria-label="Object 1"]')).toBeVisible();
    }
    await dialog.getByLabel('Cue name').fill('Entry');
    await dialog.getByRole('button', { name: 'Place cue at playhead' }).click();
    if (kind === 'video') {
      await dialog.getByLabel('Source clip', { exact: true }).scrollIntoViewIfNeeded();
    }
    await page.screenshot({ path: testInfo.outputPath(kind + '-editor.png'), animations: 'disabled' });
    await checkNarrowEditor(page, dialog);
    await dialog.getByRole('button', { name: 'Preview edit' }).click();
    await expect(dialog.getByLabel('Edited result')).toBeVisible();
    await dialog.getByRole('button', { name: 'Apply to source' }).click();
    await expect(dialog).toHaveCount(0);
    await card.getByRole('button', { name: title }).click();
    await expect(dialog.getByLabel('Out (s)', { exact: true })).toHaveValue('1.5');
    if (kind === 'audio') await dialog.getByRole('button', { name: 'Layer sounds', exact: true }).click();
    await expect(dialog.getByRole('button', { name: /^Entry ·/ })).toBeVisible();
    await expect(dialog.getByRole('button', { name: /^Middle passage ·/ })).toBeVisible();
    if (kind === 'video') {
      await dialog
        .getByRole('navigation', { name: 'Source guidance tools' })
        .getByRole('button', { name: 'Camera movement' })
        .click();
      await dialog.getByText('Clip framing', { exact: true }).click();
      await expect(dialog.getByRole('spinbutton', { name: 'Crop left (%)' })).toHaveValue('10');
      await expect(dialog.getByRole('button', { name: 'Rotate picture' })).toHaveText('90° clockwise');
    }
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    if (kind === 'video') {
      await card.getByText('Source options', { exact: true }).click();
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
  });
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
  // Microphone access can precede the first audio packet, especially on a cold audio device.
  await expect
    .poll(() => dialog.getByRole('meter').evaluate((meter: HTMLMeterElement) => meter.value))
    .toBeGreaterThan(0);
  await page.waitForTimeout(420);
  await dialog.getByRole('button', { name: 'Stop recording' }).click();
  await expect(dialog.getByRole('button', { name: 'Keep take' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Keep take' }).click();
  await expect.poll(states).toEqual(['ended', 'ended']);
  await expect(card.getByRole('button', { name: 'Edit audio' })).toBeVisible();
});

test('an empty mask can use its picture source and leave another branch on the original', async ({ page, request }) => {
  test.skip(process.env.MODIFF_NODE_UX_ISOLATED !== '1', 'Writes an isolated source revision');
  const local = process.env.MODIFF_LIVE_BACKEND_URL!;
  const created = await request.post(local + '/media/source-edit', {
    data: {
      source: null,
      recipe: { version: 1, kind: 'image', width: 160, height: 120, background: '#669977', guide: 'none' },
    },
  });
  expect(created.ok()).toBeTruthy();
  const photo = (await created.json()).file as string;
  await page.goto('/');
  await expect(page.getByTestId('startup-workspace-gate')).toHaveCount(0, { timeout: 120000 });
  const launch = page.getByTestId('task-launcher');
  if (await launch.isVisible()) await launch.getByRole('button', { name: 'Close', exact: true }).click();
  const ids = await page.evaluate(async (file) => {
    const { useFlowStore } = await import('/src/stores/useFlowStore.ts');
    const { useNodesStore } = await import('/src/stores/useNodeStore.ts');
    const { createNodeFromRegistry } = await import('/src/workflow/nodeFactory.ts');
    const registry = useNodesStore.getState().nodesRegistry;
    const make = (key: string, x: number, y: number) => createNodeFromRegistry(key, registry, { x, y })!;
    const photo = make('modules.Image.Load', 30, 40);
    const mask = make('modules.Image.ApplyMask', 530, 40);
    const preview = make('modules.Image.Preview', 530, 480);
    const store = useFlowStore.getState();
    store.replaceGraph({ nodes: [photo, mask, preview], edges: [] });
    store.setParam(photo.id, 'file', [file]);
    for (const n of [mask, preview])
      store.onConnect({ source: photo.id, sourceHandle: 'image', target: n.id, targetHandle: 'image' });
    return { source: photo.id, target: mask.id, preview: preview.id };
  }, photo);
  await page.getByRole('button', { name: 'Fit workflow in view' }).click();
  const create = page.getByRole('button', { name: 'Create from source for Mask', exact: true });
  await create.click();
  const scope = page.getByRole('dialog', { name: 'Choose the source to edit' });
  await scope.getByRole('button', { name: 'Only this card' }).click();
  const ed = page.getByRole('dialog', { name: 'Edit image and guides' });
  await expect(ed.getByRole('button', { name: 'Import region mask' })).toBeVisible();
  const savedMask = await request.get(local + '/file', { params: { file: photo } });
  expect(savedMask.ok()).toBeTruthy();
  const chooser = page.waitForEvent('filechooser');
  await ed.getByRole('button', { name: 'Import region mask' }).click();
  await (await chooser).setFiles({ name: 'region.png', mimeType: 'image/png', buffer: await savedMask.body() });
  await expect(ed.getByRole('button', { name: 'Read mask from' })).toBeVisible();
  const surface = ed.getByLabel('Draw on the source');
  const box = (await surface.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  const save = page.waitForResponse((r) => r.url().endsWith('/media/source-edit') && r.request().method() === 'POST');
  await ed.getByRole('button', { name: 'Apply to source' }).click();
  const revision = await (await save).json();
  expect(revision.recipe.regions[0].maskSource).toMatch(/^@data\/source-originals\//);
  await expect(ed).toHaveCount(0);
  const graph = () =>
    page.evaluate(async (ids) => {
      const { useFlowStore } = await import('/src/stores/useFlowStore.ts');
      const { nodes, edges } = useFlowStore.getState();
      return {
        count: nodes.length,
        old: nodes.find((n) => n.id === ids.source)?.data.params.file.value,
        picture: edges.find((e) => e.target === ids.target && e.targetHandle === 'image')?.source,
        mask: edges.find((e) => e.target === ids.target && e.targetHandle === 'mask')?.source,
        preview: edges.find((e) => e.target === ids.preview)?.source,
      };
    }, ids);
  const changed = await graph();
  expect(changed.count).toBe(4);
  expect(changed.old).toEqual([photo]);
  expect(changed.mask).toBeTruthy();
  expect(changed.mask).toBe(changed.picture);
  expect(changed.picture).not.toBe(ids.source);
  expect(changed.preview).toBe(ids.source);
  await page.keyboard.press('Control+z');
  await expect.poll(graph).toMatchObject({ count: 3, old: [photo], picture: ids.source, preview: ids.source });
  expect((await graph()).mask).toBeUndefined();
  await expect(create).toBeVisible();
});
