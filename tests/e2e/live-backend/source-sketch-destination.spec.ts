import { test, expect } from '@playwright/test';
import path from 'node:path';
import { readFile } from 'node:fs/promises';

test('a sketch can replace or extend the shipped architecture source without changing its wires', async ({
  page,
}, testInfo) => {
  test.setTimeout(300000);
  test.skip(process.env.MODIFF_NODE_UX_ISOLATED !== '1', 'Writes isolated source revisions');
  const backend = process.env.MODIFF_BACKEND_ROOT ?? path.resolve(process.cwd(), '..', 'MoDiff');
  await page.goto('/');
  const chooser = page.waitForEvent('filechooser');
  await page.getByTestId('task-launcher').getByRole('button', { name: 'Import workflow file' }).click();
  await (await chooser).setFiles(path.join(backend, 'data/graphs/studio/flux-canny-pipeline/control-image.json'));
  const card = page
    .locator('.react-flow__node')
    .filter({ has: page.getByRole('button', { name: 'Edit image and guides' }) })
    .first();
  await expect(card).toBeVisible({ timeout: 90000 });
  const id = (await card.getAttribute('data-id'))!;
  const read = async () => {
    await page.getByTestId('topbar-export').click();
    const download = page.waitForEvent('download');
    await page.getByTestId('topbar-export-raw-workflow').click();
    const graph: {
      nodes: { id: string; data: { params: { file: { value: string | string[] } } } }[];
      edges: { source: string; sourceHandle: string; target: string; targetHandle: string }[];
    } = JSON.parse(await readFile((await (await download).path())!, 'utf8'));
    const value = graph.nodes.find((node) => node.id === id)!.data.params.file.value;
    return {
      files: Array.isArray(value) ? value : [value],
      wires: graph.edges
        .filter((edge) => edge.source === id)
        .map((edge) => [edge.sourceHandle, edge.target, edge.targetHandle]),
    };
  };
  const original = await read();
  expect(original.files).toHaveLength(1);
  expect(original.wires.length).toBeGreaterThan(0);
  await card.getByRole('button', { name: 'Edit image and guides' }).click();
  const editor = page.getByRole('dialog', { name: 'Edit image and guides' });
  await editor.getByRole('button', { name: 'Create an outline', exact: true }).click();
  await expect(editor.getByRole('img', { name: 'Outline comparison' })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('architecture-outline.png') });
  await editor.getByRole('button', { name: 'Cancel', exact: true }).click();
  expect(await read()).toEqual(original);
  const sketch = page.getByRole('dialog', { name: 'Draw sketch' });
  const draw = async () => {
    const action = card.getByRole('button', { name: 'Draw sketch' });
    if (!(await action.isVisible())) await card.getByText('Source options', { exact: true }).click();
    await action.click();
  };
  await draw();
  await expect(sketch.getByAltText('Source pixels')).toBeVisible();
  const sourcePixels = sketch.getByAltText('Source pixels');
  const blank = await sourcePixels.getAttribute('src');
  const surface = sketch.getByLabel('Draw on the source');
  await surface.click({ trial: true });
  const bounds = (await surface.boundingBox())!;
  await page.mouse.move(bounds.x + bounds.width * 0.2, bounds.y + bounds.height * 0.6);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * 0.46, bounds.y + bounds.height * 0.28, { steps: 6 });
  await page.mouse.move(bounds.x + bounds.width * 0.7, bounds.y + bounds.height * 0.6, { steps: 6 });
  await page.mouse.up();
  await expect(sketch.getByRole('button', { name: 'Undo', exact: true })).toBeEnabled();
  await expect.poll(() => sourcePixels.getAttribute('src')).not.toBe(blank);
  await page.screenshot({ path: testInfo.outputPath('sketch-destination.png') });
  const destination = sketch.getByRole('button', { name: 'Sketch destination' });
  await expect(destination).toContainText('Replace');
  await sketch.getByRole('button', { name: 'Cancel', exact: true }).click();
  expect(await read()).toEqual(original);
  await draw();
  await destination.click();
  await page.getByRole('option', { name: 'Add another image' }).click();
  await sketch.getByRole('button', { name: 'Add sketch', exact: true }).click();
  await expect(sketch).toHaveCount(0);
  const added = await read();
  expect(added.files).toHaveLength(2);
  expect(added.files[0]).toBe(original.files[0]);
  expect(added.files[1]).toMatch(/^@data\/source-edits\//);
  expect(added.wires).toEqual(original.wires);
  await draw();
  await expect(destination).toContainText('Add another image');
  await destination.click();
  await page.getByRole('option', { name: /^Replace image 1/ }).click();
  await sketch.getByRole('button', { name: 'Replace image', exact: true }).click();
  await expect(sketch).toHaveCount(0);
  const replaced = await read();
  expect(replaced.files[0]).toMatch(/^@data\/source-edits\//);
  expect(replaced.files[1]).toBe(added.files[1]);
  expect(replaced.wires).toEqual(original.wires);
  await page.reload();
  await expect(card.getByRole('button', { name: 'Edit image and guides · 1', exact: true })).toBeVisible();
  expect(await read()).toEqual(replaced);
  await card.getByRole('button', { name: 'Edit image and guides · 1', exact: true }).click();
  await editor.getByRole('button', { name: 'Create an outline', exact: true }).click();
  await expect(editor.getByRole('img', { name: 'Outline comparison' })).toBeVisible();
  await expect(editor.getByText(/each image needs a guide/i)).toBeVisible();
  await editor.getByRole('button', { name: 'Cancel', exact: true }).click();
  expect(await read()).toEqual(replaced);
});
