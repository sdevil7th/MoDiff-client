import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';

const examples = process.env.MODIFF_MODEL_CARD_EXAMPLES ?? path.resolve('../MoDiff/data/graphs');
const canny = 'studio/flux-canny-pipeline/control-image.json';
const protectedImage =
  'experimental/flux3-modular-pipeline/edit-image--flux3-klein-base-fp8r512-multi-reference-edit.json';

async function fitCards(page: Page) {
  const button = page.getByRole('button', { name: 'Fit workflow in view', exact: true });
  await button.click();
  await expect(button).toHaveAttribute('aria-busy', 'false');
}

async function openCards(page: Page, file: string, ids: string[]) {
  const saved = JSON.parse(await readFile(path.join(examples, file), 'utf8'));
  const nodes = ids.map((id, i) => ({
    ...saved.nodes.find((n: { id: string }) => n.id === id),
    position: { x: i * 550, y: 0 },
  }));
  await importCards(page, nodes);
  await expect(page.locator('.react-flow__node')).toHaveCount(ids.length);
  if (file === canny && ids.includes('node-07')) {
    const preview = page.locator('[data-id="node-07"] img').first();
    await expect(preview).toBeVisible();
    await expect.poll(() => preview.evaluate((el) => (el as HTMLImageElement).complete)).toBe(true);
  }
  await fitCards(page);
}

async function importCards(page: Page, nodes: object[]) {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page
    .getByTestId('task-launcher')
    .getByLabel('Workflow JSON file')
    .setInputFiles({
      name: 'socket-clearance.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ nodes, edges: [], viewport: { x: 0, y: 0, zoom: 1 } })),
    });
}

async function hitCenter(element: Locator) {
  await expect
    .poll(() =>
      element.evaluate((el) => {
        const b = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2));
      }),
    )
    .toBe(true);
  const b = (await element.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

test('an open activity shelf leaves a real source socket draggable at 1280×720', async ({ page }, info) => {
  let finishSavedRun: (() => void) | undefined;
  await page.routeWebSocket('**/ws**', (socket) => {
    const sid = new URL(socket.url()).searchParams.get('sid');
    socket.send(JSON.stringify({ type: 'welcome', sid, instance: 'activity-test', current: null, queued: {} }));
    finishSavedRun = () =>
      socket.send(
        JSON.stringify({
          type: 'task_completed',
          sid,
          task_id: 'saved-work',
          workflow_tab_id: 'saved-workflow',
          name: 'Saved run',
          completed_at: Date.now() / 1000,
          current: null,
          queued: {},
        }),
      );
  });
  await openCards(page, canny, ['node-07', 'node-08']);
  await expect.poll(() => Boolean(finishSavedRun)).toBe(true);
  finishSavedRun!();
  const shelf = page.getByRole('region', { name: 'Session activity' });
  const assertDocked = async () => {
    const pane = (await page.locator('.react-flow__pane').boundingBox())!;
    const tools = (await page.getByRole('group', { name: 'Canvas view' }).boundingBox())!;
    expect(tools.y + tools.height).toBeLessThanOrEqual(pane.y + 1);
    expect((await shelf.boundingBox())!.y).toBeGreaterThanOrEqual(pane.y + pane.height - 1);
  };
  await expect(shelf).toBeVisible();
  const completion = shelf.getByRole('button', { name: /Open run details: .*saved-work/ });
  await hitCenter(completion);
  await assertDocked();
  await shelf.getByRole('button', { name: 'Show session activity' }).click();
  await assertDocked();
  await hitCenter(completion);
  const source = page.locator('[data-nodeid="node-07"].source[data-handleid="image"]');
  const target = page.locator('[data-nodeid="node-08"].target[data-handleid="image"]');
  await hitCenter(source);
  await hitCenter(target);
  await source.dragTo(target, { steps: 16 });
  await expect(page.locator('.react-flow__edge')).toHaveCount(1);
  await page.screenshot({ path: info.outputPath('connected-with-history.png') });
  await shelf.getByRole('button', { name: 'Hide session activity' }).click();
  await assertDocked();
  await page.getByTestId('topbar-export').click();
  const download = page.waitForEvent('download');
  await page.getByTestId('topbar-export-raw-workflow').click();
  const file = info.outputPath('wired.json');
  await (await download).saveAs(file);
  const graph = JSON.parse(await readFile(file, 'utf8'));
  expect(graph.edges).toEqual([
    expect.objectContaining({ source: 'node-07', sourceHandle: 'image', target: 'node-08', targetHandle: 'image' }),
  ]);
});

for (const [file, id, label] of [
  [canny, 'node-07', 'source file'],
  [canny, 'node-04', 'quantization'],
  [protectedImage, 'node-08', 'protected PNG'],
] as const) {
  test(`the saved ${label} card keeps its controls inside the resized frame`, async ({ page }, info) => {
    await openCards(page, file, [id]);
    const card = page.locator(`.react-flow__node[data-id="${id}"]`);
    const grip = card.getByTestId('node-resize-grip');
    const start = await hitCenter(grip);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(2, start.y, { steps: 12 });
    await page.mouse.up();
    if (label === 'quantization') await card.getByRole('button', { name: 'Advanced', exact: true }).click();
    const body = card.locator('[data-node-body]');
    await expect.poll(() => body.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(2);
    if (label === 'protected PNG') {
      expect(await card.evaluate((el) => (el as HTMLElement).offsetWidth)).toBe(360);
    } else if (label === 'source file') {
      const browse = card.getByRole('button', { name: 'Open file browser' });
      await hitCenter(browse);
      await browse.click();
      await expect(page.getByRole('heading', { name: 'File browser' })).toBeVisible();
      await page.keyboard.press('Escape');
    }
    await card.screenshot({ path: info.outputPath('minimum-width.png') });
  });
}

test('SDXL layer guidance stays editable at minimum width', async ({ page }, info) => {
  const response = await page.request.post('/operations/starter', {
    data: { pipelineClass: 'StableDiffusionXLModularPipeline', task: 'text_to_image' },
  });
  expect(response.ok()).toBe(true);
  const starter = await response.json();
  const { node } = starter.nodes.find((row: { node: { action: string } }) => row.node.action === 'Layers');
  const layer = 'mid_block.attentions.0.transformer_blocks';
  node.params.blocks_select.value = [layer];
  node.params[layer] = {
    label: layer,
    display: 'layerconfig',
    value: {
      enabled: true,
      indices: '0,1,2,3,4,5,6,7,8,9',
      dropout: 1,
      skip_attention: false,
      skip_attention_scores: true,
      skip_ff: false,
    },
  };
  await importCards(page, [{ id: 'saved-layers', type: 'custom', position: { x: 0, y: 0 }, width: 200, data: node }]);
  const card = page.locator('.react-flow__node[data-id="saved-layers"]');
  const slider = card.getByRole('slider', { name: layer + ' dropout' });
  await expect(slider).toBeVisible();
  const body = card.locator('[data-node-body]');
  await expect.poll(() => body.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(2);
  await slider.focus();
  await slider.press('ArrowLeft');
  await slider.press('Tab');
  await expect(slider).toHaveValue('99');
  const skip = card.getByRole('checkbox', { name: 'Skip feed-forward blocks' });
  await skip.check();
  await expect(skip).toBeChecked();
  await card.screenshot({ path: info.outputPath('sdxl-layer-controls.png') });
});

test('a reopened video graph identifies sampling and decoding by their jobs', async ({ page }) => {
  const file = path.join(examples, 'studio/wan-image2-video-modular-pipeline/image-to-video.json');
  const saved = JSON.parse(await readFile(file, 'utf8'));
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.getByTestId('task-launcher').getByLabel('Workflow JSON file').setInputFiles(file);
  for (const [action, label] of [
    ['Denoise', 'Denoise'],
    ['DecodeLatents', 'Decode Latents'],
  ]) {
    const source = saved.nodes.find((node: { data: { action: string } }) => node.data.action === action);
    const header = page.locator(`.react-flow__node[data-id="${source.id}"] header`);
    await expect(header).toContainText(label!);
    await expect(header).not.toContainText('Generate Image');
  }
});
