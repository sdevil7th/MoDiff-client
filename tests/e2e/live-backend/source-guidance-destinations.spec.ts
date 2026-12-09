import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

test('a saved architecture source can replace just its Canny wire, cancel and undo', async ({ page, request }) => {
  test.skip(process.env.MODIFF_NODE_UX_ISOLATED !== '1', 'Writes only on an isolated worker');
  const root = process.env.MODIFF_BACKEND_ROOT ?? path.resolve('../MoDiff');
  const backend = process.env.MODIFF_LIVE_BACKEND_URL ?? 'http://127.0.0.1:8088';
  const graph = JSON.parse(
    await readFile(path.join(root, 'data/graphs/studio/flux-canny-pipeline/control-image.json'), 'utf8'),
  );
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/');
  await expect(page.getByTestId('startup-workspace-gate')).toHaveCount(0, { timeout: 90000 });
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 96;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = 'white';
    ctx.fillRect(20, 20, 50, 50);
    return c.toDataURL('image/png').split(',')[1];
  });
  const response = await request.post(backend + '/file', {
    multipart: {
      type: 'images',
      file: { name: 'wire-square.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') },
    },
  });
  expect(response.ok()).toBeTruthy();
  const { path: uploaded } = await response.json();
  const source = graph.nodes.find((n: { data: { action: string } }) => n.data.action === 'Load');
  source.data.params.file.value = Array.isArray(uploaded) ? uploaded : [uploaded];
  const pick = page.waitForEvent('filechooser');
  await page.getByTestId('task-launcher').getByRole('button', { name: 'Import workflow file' }).click();
  await (
    await pick
  ).setFiles({ name: 'control-wire.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(graph)) });
  const open = page
    .locator('.react-flow__node[data-id="' + source.id + '"]')
    .getByRole('button', { name: 'Edit image and guides' });
  const dialog = page.getByTestId('source-editor');
  const snapshot = () =>
    page.evaluate(async (id) => {
      const { useFlowStore } = await import('/src/stores/useFlowStore.ts');
      const s = useFlowStore.getState();
      return {
        file: s.nodes.find((n) => n.id === id)?.data.params.file.value,
        edges: s.edges.map((e) => [e.source, e.sourceHandle, e.target, e.targetHandle]).sort(),
      };
    }, source.id);
  await expect(open).toBeVisible();
  const initial = await snapshot();
  await open.click();
  await dialog.getByRole('button', { name: 'Depth map', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Apply to', exact: true })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Create an outline', exact: true }).click();
  await dialog.getByRole('button', { name: 'Apply to', exact: true }).click();
  await page.getByRole('option', { name: /Replace wire to.*Control image/i }).click();
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  expect(await snapshot()).toEqual(initial);
  await open.click();
  await dialog.getByRole('button', { name: 'Create an outline', exact: true }).click();
  await dialog.getByRole('button', { name: 'Apply to', exact: true }).click();
  await page.getByRole('option', { name: /Replace wire to.*Control image/i }).click();
  await dialog.getByRole('button', { name: 'Apply to source', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const applied = await snapshot();
  expect(applied.file).not.toEqual(initial.file);
  const targetEdge = initial.edges.find(([from, , , input]) => from === source.id && input === 'control_image')!;
  expect(applied.edges).toEqual(
    initial.edges.map((edge) => (edge === targetEdge ? [edge[0], 'structure_guide', edge[2], edge[3]] : edge)).sort(),
  );
  await page.evaluate(async () => {
    const { useFlowStore } = await import('/src/stores/useFlowStore.ts');
    useFlowStore.getState().undo();
  });
  expect(await snapshot()).toEqual(initial);
});
