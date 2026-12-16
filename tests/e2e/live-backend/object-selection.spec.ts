import { test, expect, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

test.setTimeout(180000);
const url = process.env.MODIFF_LIVE_BACKEND_URL ?? 'http://127.0.0.1:8088';
const packaged = process.env.MODIFF_TEST_PACKAGED === '1';

async function open(page: Page, file: string, action: string) {
  test.skip(process.env.MODIFF_NODE_UX_ISOLATED !== '1', 'Writes only to disposable media storage');
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(packaged ? url : '/');
  const launcher = page.getByTestId('task-launcher');
  await launcher.getByRole('button', { name: 'Close', exact: true }).click({ timeout: 90000 });
  await page.getByRole('button', { name: 'Node library', exact: true }).click();
  await page.getByTestId('stage-add-media-input').click();
  const card = page.locator('.react-flow__node').filter({ hasText: 'Media Input' }).first();
  const chooser = page.waitForEvent('filechooser');
  await card.getByRole('button', { name: 'Upload files' }).click();
  const upload = page.waitForResponse((r) => r.url().endsWith('/file') && r.request().method() === 'POST', {
    timeout: 30000,
  });
  await (await chooser).setFiles(file);
  expect((await upload).ok()).toBeTruthy();
  const edit = card.getByRole('button', { name: action, exact: true });
  await edit.click();
  const dialog = page.getByTestId('source-editor');
  const btn = (name: string) => dialog.getByRole('button', { name, exact: true });
  return { edit, dialog, btn };
}
const fixture = (file: string, input: string, photo?: string) => {
  const py =
    process.env.MODIFF_BACKEND_PYTHON ??
    path.resolve('../MoDiff', process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python');
  const ffmpeg = execFileSync(py, ['-c', 'import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())'], {
    encoding: 'utf8',
  }).trim();
  execFileSync(ffmpeg, [
    '-v',
    'error',
    ...(photo
      ? ['-loop', '1', '-i', photo, '-t', '1', '-r', '12', '-pix_fmt', 'yuv420p']
      : ['-f', 'lavfi', '-i', input]),
    ...(file.endsWith('.png') ? ['-frames:v', '1'] : ['-c:v', 'libx264']),
    '-y',
    file,
  ]);
};

test('Pick a moving subject, discard, accept and reopen the video correction', async ({ page }, info) => {
  test.skip(process.env.MODIFF_NODE_UX_ISOLATED !== '1', 'Isolated motion tests');
  const file = info.outputPath('moving.mp4');
  fixture(
    file,
    'color=c=black:size=320x180:rate=12:duration=1[bg];color=c=white:size=64x76:rate=12:duration=1[box];[bg][box]overlay=x=40+2*n:y=50',
  );
  const { edit, dialog, btn } = await open(page, file, 'Edit clip');
  await btn('Track a region').click();
  await btn('Mark an object to track').click();
  await btn('Correction shape').click();
  await page.getByRole('option', { name: 'Magic Select', exact: true }).click();
  const overlay = dialog.getByLabel('Clip region overlay', { exact: true });
  await expect(overlay).toBeVisible();
  const pick = async () => {
    const b = await overlay.boundingBox();
    if (!b) throw Error('Missing video');
    await overlay.click({ position: { x: b.width * 0.24, y: b.height * 0.5 } });
    await expect(dialog.getByLabel('Proposed outline')).toBeVisible();
    await expect(btn('Apply to source')).toBeDisabled();
  };
  await pick();
  await btn('Discard').click();
  await expect(dialog.getByLabel('Proposed outline')).toHaveCount(0);
  await pick();
  await page.screenshot({ path: info.outputPath('video-proposal.png') });
  await btn('Use selection').click();
  await expect(dialog.getByText(/^Anchor ·/)).toHaveCount(1);
  const save = page.waitForResponse((r) => r.url().endsWith('/media/source-edit') && r.request().method() === 'POST');
  await btn('Apply to source').click();
  const response = await save;
  expect(response.ok(), await response.text()).toBeTruthy();
  const result = await response.json();
  const region = result.recipe.videoRegions[0];
  expect(region.matchOutline).toBe(true);
  expect(region.keys[0].contour.length).toBeGreaterThanOrEqual(6);
  expect(region.keys[0].rect[2]).toBeLessThan(0.42);
  await expect(dialog).toHaveCount(0);
  await edit.click();
  await btn('Track a region').click();
  await expect(dialog.getByText(/^Anchor ·/)).toHaveCount(1);
  await btn('Cancel').click();
});

test('Find by name brings the video outline and its actions into view on a short screen', async ({ page }, info) => {
  const photo = process.env.MODIFF_SELECTION_TEST_IMAGE;
  test.skip(!photo || process.env.MODIFF_NODE_UX_ISOLATED !== '1', 'Requires the test photo and both object models');
  const file = info.outputPath('photo.mp4');
  fixture(file, '', photo);
  const { edit, dialog, btn } = await open(page, file, 'Edit clip');
  await btn('Track a region').click();
  await btn('Mark an object to track').click();
  await btn('Correction shape').click();
  await page.getByRole('option', { name: 'Smart Object', exact: true }).click();
  await dialog.getByPlaceholder('e.g. blue jug').fill('jug');
  await btn('Find object').click();
  await expect(dialog.getByLabel('Proposed outline')).toBeVisible({ timeout: 90000 });
  await expect(dialog.getByLabel('Clip region overlay', { exact: true })).toBeInViewport({ ratio: 0.97 });
  await expect(btn('Use selection')).toBeInViewport({ ratio: 1 });
  await expect(btn('Discard')).toBeInViewport({ ratio: 1 });
  await expect(btn('Apply to source')).toBeDisabled();
  await page.screenshot({ path: info.outputPath('video-subject.png') });
  await btn('Use selection').click();
  await btn('Apply to source').click();
  await expect(dialog).toHaveCount(0);
  await edit.click();
  await btn('Track a region').click();
  await expect(dialog.getByText(/^Anchor ·/)).toHaveCount(1);
  await btn('Cancel').click();
});

test('Editing models arrive in an open selection panel and preserve the chosen checkpoint', async ({ page }, info) => {
  test.skip(packaged, 'Requires Vite source modules and a real backend registry');
  test.skip(process.env.MODIFF_NODE_UX_ISOLATED !== '1', 'Isolated image tests');
  const file = info.outputPath('selection.png');
  fixture(file, 'color=c=black:size=320x180');
  const { dialog, btn } = await open(page, file, 'Edit image and guides');
  // When a run is restored the editor can open before capability discovery finishes.
  await page.evaluate(async () => {
    const { useNodesStore } = await import('/src/stores/useNodeStore.ts');
    useNodesStore.setState({ pipelineSupport: [], operationContracts: [] });
  });
  await btn('Select a region').click();
  await btn('Edit with a model').click();
  await btn('Editing model').click();
  const menu = page.getByRole('listbox');
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('option')).toHaveCount(0);
  await page.keyboard.press('Escape');
  const refresh = () =>
    page.evaluate(async () => {
      const { useNodesStore } = await import('/src/stores/useNodeStore.ts');
      await useNodesStore.getState().fetchStudioModelCapabilities();
    });
  await refresh();
  await btn('Editing model').click();
  await menu.getByRole('option', { name: /^FLUX 3 Image Klein( · Downloaded)?$/ }).click({ timeout: 15000 });
  await dialog.getByRole('textbox', { name: 'Edit instruction' }).fill('Make the selection blue');
  await refresh();
  await expect(btn('Editing model')).toContainText('FLUX 3 Image Klein');
  await expect(btn('Open edit workflow')).toBeEnabled();
  await btn('Editing mode').click();
  await page.getByRole('option', { name: 'Use as guidance' }).click();
  await expect(btn('Open edit workflow')).toBeDisabled();
  await btn('Editing mode').click();
  await page.getByRole('option', { name: /Automatic ·/ }).click();
  await expect(btn('Editing model')).toContainText('FLUX 3 Image Klein');
  await btn('Cancel').click();
});

test('Reopen a masked edit as an editable FLUX workflow with no generation', async ({ page }, info) => {
  test.skip(process.env.MODIFF_NODE_UX_ISOLATED !== '1', 'Isolated image tests');
  const file = info.outputPath('shape.png');
  fixture(file, 'color=c=black:size=320x180,drawbox=x=60:y=20:w=120:h=140:color=white:t=fill');
  const { dialog, btn } = await open(page, file, 'Edit image and guides');
  await btn('Select a region').click();
  await btn('Magic Select').click();
  const area = dialog.locator('svg[aria-label^="Magic Select"]');
  await expect(area).toBeVisible();
  const b = await area.boundingBox();
  if (!b) throw Error('Missing source picture');
  await area.click({ position: { x: b.width * 0.4, y: b.height * 0.5 } });
  await btn('Edit with a model').click();
  await btn('Editing model').click();
  await page.getByRole('option', { name: /^FLUX 3 Image Klein( · Downloaded)?$/ }).click();
  await dialog.getByRole('textbox', { name: 'Edit instruction' }).fill('Paint the rectangle teal');
  await btn('Editing mode').click();
  await page.getByRole('option', { name: 'Use as guidance' }).click();
  await expect(btn('Open edit workflow')).toBeDisabled();
  await btn('Editing mode').click();
  await page.getByRole('option', { name: /Automatic ·/ }).click();
  await btn('Open edit workflow').scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('edit-options.png'), animations: 'disabled' });
  await btn('Open edit workflow').click();
  await expect(dialog).toHaveCount(0);
  const nodes = page.locator('.react-flow__node');
  await expect(nodes.filter({ hasText: 'keep outside pixels' })).toHaveCount(1);
  await expect(nodes.filter({ hasText: 'Edit mask' })).toHaveCount(1);
  await expect(nodes.filter({ hasText: 'Source Image' })).toHaveCount(1);
  await page.reload();
  await expect(nodes.filter({ hasText: 'keep outside pixels' })).toHaveCount(1, { timeout: 90000 });
  await nodes.filter({ hasText: 'Source Image' }).getByRole('button', { name: 'Edit image and guides' }).click();
  await expect(btn('Region 1')).toBeVisible();
  await btn('Cancel').click();
});

test('Offline point and phrase proposals keep the accepted mask after reopening', async ({ page }, info) => {
  const photo = process.env.MODIFF_SELECTION_TEST_IMAGE;
  test.skip(!photo, 'Requires the local test picture and both verified model snapshots');
  const { edit, dialog, btn } = await open(page, photo!, 'Edit image and guides');
  await btn('Select a region').click();
  await btn('Smart Object').click();
  const svg = dialog.locator('svg[aria-label^="Smart Object"]');
  await expect(svg).toBeVisible();
  const b = await svg.boundingBox();
  if (!b) throw Error('Missing picture');
  await svg.click({ position: { x: b.width * 0.42, y: b.height * 0.5 } });
  await btn('Exclude point').click();
  await svg.click({ position: { x: b.width * 0.82, y: b.height * 0.61 } });
  await btn('Find object').click();
  await expect(btn('Use selection')).toBeVisible({ timeout: 90000 });
  await expect(btn('Apply to source')).toBeDisabled();
  await btn('Discard').click();
  await btn('Clear marks').click();
  await dialog.getByRole('textbox', { name: 'Find by name' }).fill('jug');
  await btn('Find object').click();
  await expect(btn('Use selection')).toBeVisible({ timeout: 90000 });
  await page.screenshot({ path: info.outputPath('smart.png') });
  await btn('Use selection').click();
  await expect(btn('Use selection')).toHaveCount(0);
  const save = page.waitForResponse((r) => r.url().endsWith('/media/source-edit') && r.request().method() === 'POST');
  await btn('Apply to source').click();
  const result = await (await save).json();
  expect(result.recipe.strokes[0].tool).toBe('accepted-mask-v1');
  expect(result.outputs.mask).toBeTruthy();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await edit.click({ timeout: 90000 });
  await expect(btn('Region 1')).toBeVisible();
  await dialog.getByRole('checkbox', { name: 'Inspect exact mask' }).click();
  await expect(dialog.getByAltText('Exact edit mask')).toBeVisible();
  await page.screenshot({ path: info.outputPath('reopened.png') });
  await btn('Cancel').click();
});

test('Every offered editor wires the live selection and keeps two masked passes independent', async ({ page }) => {
  test.skip(packaged, 'Requires Vite source modules and a real backend registry');
  await page.goto('/');
  await expect(page.getByTestId('task-launcher')).toBeVisible({ timeout: 90000 });
  const result = await page.evaluate(async () => {
    const { useNodesStore } = await import('/src/stores/useNodeStore.ts');
    const { workflowChoices } = await import('/src/workflow/workflowChoices.ts');
    const { routes, selectionGraph, nativeMask } = await import('/src/components/sourceEditor/selectionWorkflow.ts');
    const { requestOperationStarter } = await import('/src/workflow/operationStarterRequest.ts');
    const { unpackVisualOperationGroups } = await import('/src/workflow/visualOperationGroups.ts');
    const s = useNodesStore.getState();
    const all = workflowChoices(
      s.pipelineSupport,
      s.studioModelCapabilities,
      s.hfCache,
      s.localModels,
      s.modelCacheDiagnostics,
      s.workflowModelDescriptors,
    );
    const choices = routes(all, 'auto');
    const failed: string[] = [];
    const folder = '@data/source-edits/' + 'a'.repeat(32) + '/';
    const input = {
      file: folder + 'image.png',
      outputs: { mask: folder + 'mask.png', region0: folder + 'region0.png', region1: folder + 'region1.png' },
      selectionSize: [351, 251] as [number, number],
    };
    for (const c of choices) {
      try {
        const starter = await requestOperationStarter(
          c.pipeline,
          c.task,
          s.operationContracts,
          undefined,
          c.profileId,
          c.authoringRecipeId,
        );
        for (const count of [1, 2]) {
          const steps = Array.from({ length: count }, (_, i) => ({
            prompt: 'red-' + i,
            negative: '',
            name: 'item' + i,
            key: count === 1 ? 'mask' : 'region' + i,
          }));
          const draft = selectionGraph(starter, s.nodesRegistry, input, steps, 'auto');
          const flat = unpackVisualOperationGroups(draft).graph;
          const ids = new Set(flat.nodes.map((n) => n.id));
          if (ids.size !== flat.nodes.length || flat.edges.some((e) => !ids.has(e.source) || !ids.has(e.target)))
            throw Error('Unlinked edit');
          const merges = flat.nodes.filter((n) => n.data.action === 'MaskComposite');
          if (merges.length !== count) throw Error('Missing strict composite');
          for (const [i, step] of steps.entries()) {
            if (flat.nodes.filter((n) => n.data.params.prompt?.value === step.prompt).length !== 1)
              throw Error('Missing instruction');
            const source = flat.nodes.find(
              (n) =>
                n.data.action === 'Load' &&
                n.data.params.file?.value?.[0] === (count === 1 ? input.file : folder + step.key + '.png'),
            );
            const matte = flat.edges.filter(
              (e) => source && e.source === source.id && e.sourceHandle === (count === 1 ? 'edit_mask' : 'image'),
            );
            if (!matte.some((e) => e.target === merges[i].id && e.targetHandle === 'mask')) throw Error('Wrong mask');
            if (nativeMask(c.task) && matte.length < 2) throw Error('Missing native mask');
            if (
              i &&
              !flat.edges.some(
                (e) => e.source === merges[i - 1].id && e.target === merges[i].id && e.targetHandle === 'background',
              )
            )
              throw Error('Disconnected region');
          }
        }
      } catch (e) {
        failed.push(c.label + ' ' + String(e));
      }
    }
    return { count: choices.length, failed };
  });
  expect(result.count).toBeGreaterThan(0);
  expect(result.failed).toEqual([]);
});
