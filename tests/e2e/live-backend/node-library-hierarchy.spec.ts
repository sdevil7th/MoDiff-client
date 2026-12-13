import { expect, test } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { ready } from './qwenDemoGestures';

let savedBlockId: string;

test.beforeEach(async ({ request }) => {
  // A clean installation has no personal library. Seed an owned, model-free
  // legacy fixture so this test covers its hierarchy without private user data.
  savedBlockId = `hierarchy-${randomUUID()}`;
  const response = await request.post('/studio/blocks', {
    data: {
      id: savedBlockId,
      name: 'Library hierarchy fixture',
      version: 1,
      nodes: [
        {
          id: 'text',
          position: { x: 0, y: 0 },
          data: { module: 'modules.Primitive', action: 'TextValue', label: 'Text Value', params: {} },
        },
      ],
      edges: [],
      inputs: [],
      outputs: [],
      exposedParams: [],
    },
  });
  expect(response.ok(), await response.text()).toBe(true);
});

test.afterEach(async ({ request }) => {
  if (savedBlockId) {
    const response = await request.delete(`/studio/blocks/${savedBlockId}`);
    expect(response.ok(), await response.text()).toBe(true);
  }
});

test('every node library segment exposes a nested browse hierarchy and search reaches its leaves', async ({ page }) => {
  test.setTimeout(120_000);
  page.setDefaultTimeout(25_000);
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.goto('/');
  await ready(page);
  const launcher = page.getByTestId('task-launcher');
  await expect(launcher).toBeVisible({ timeout: 60_000 });
  await launcher.getByLabel('Close').click();
  await expect(launcher).toBeHidden();
  await page.getByTestId('left-tab-nodes').click();
  // The everyday stage list and the optional implementation tree share a panel.
  const search = page.getByLabel('Search nodes', { exact: true });
  await expect(page.getByTestId('stage-add-media-input')).toBeVisible();
  await search.fill('Save Image');
  await expect(page.getByTestId('stage-add-export')).toContainText('Save Image');
  await search.clear();
  await page.getByRole('checkbox', { name: 'Show implementation nodes', exact: true }).check();
  await page.getByRole('checkbox', { name: 'Show experimental nodes', exact: true }).check();
  // Current catalogs expose media, model, data and 3D actions by stage.
  // The nested implementation tree remains available for library entries.
  const paths: Record<string, string[]> = {};
  await page.getByRole('button', { name: 'Show task stages', exact: true }).click();
  const library = page.getByRole('region', { name: 'Workflow stages', exact: true });
  for (const title of ['Setup & inputs', 'Generate', 'Process', 'Outputs', 'Specialist stages']) {
    const group = library.getByRole('region', { name: title, exact: true });
    const stages = group.locator('[data-testid^="stage-add-"]');
    await expect(stages.first()).toBeVisible();
    paths[title] = await stages.allTextContents();
  }
  for (const id of [
    'process-image',
    'process-audio',
    'model-component',
    'text-data',
    'render-3d',
    'generate-text',
    'process-video',
    'transcribe-audio',
  ]) {
    await expect(library.getByTestId('stage-add-' + id)).toBeVisible();
  }
  for (const segment of [
    'Diffusers-Blocks',
    'Transformers-Blocks',
    'Modular-Diffusers-implementation',
    'Diffusers-components',
    'User-Nodes',
  ]) {
    const group = page.getByTestId(`node-group-${segment}`);
    const button = group.getByRole('button').first();
    if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click();
    const branches = group.locator('[data-testid^="node-subgroup-"], [data-testid^="user-node-subgroup-"]');
    await expect.poll(() => branches.count()).toBeGreaterThan(0);
    paths[segment] = await branches.getByRole('button').allTextContents();
    await button.click();
  }
  await page.getByLabel('Search nodes').fill('Schedulers');
  const components = page.getByTestId('node-group-Diffusers-components');
  await expect(components.locator('[data-testid^="hugging-face-node-row-"]').first()).toBeVisible();
  await page.getByLabel('Search nodes').fill('Qwen');
  const modular = page.getByTestId('node-group-Modular-Diffusers-implementation');
  await expect(modular.locator('[data-testid^="hugging-face-node-row-"]').first()).toBeVisible();
  const directory = process.env.MODIFF_REVIEW_OUTPUT_DIR;
  if (directory) {
    await mkdir(directory, { recursive: true });
    await writeFile(`${directory}/node-library-browser-hierarchy.json`, JSON.stringify(paths, null, 2));
    await page.screenshot({ path: `${directory}/node-library-hierarchy.png` });
  }
});
