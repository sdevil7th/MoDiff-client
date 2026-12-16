import { expect, test, type Page } from '@playwright/test';

async function freshLauncher(page: Page) {
  await page.goto('/', { waitUntil: 'domcontentloaded', timeout: 90000 });
  return page.getByRole('dialog', { name: 'Workflows', exact: true });
}

test('fresh image stages fit their open controls, preserve guidance settings and reopen at their saved sizes', async ({
  page,
}) => {
  test.skip(process.env.MODIFF_NODE_UX_ISOLATED !== '1', 'Uses the isolated native SDXL task starter.');
  await page.setViewportSize({ width: 1500, height: 1000 });
  const launcher = await freshLauncher(page);
  await launcher
    .getByRole('button', { name: /^Text to image /i })
    .first()
    .click();
  // Wait for starter creation and Auto planning before checking the editors.
  await expect(launcher).toHaveCount(0, { timeout: 60_000 });
  const encoder = page.locator('[data-testid^="encoding-controls-"]').first();
  // The side inspector may also expose the selected stage’s model picker.
  const owner = page.locator('.react-flow__node').getByRole('button', { name: 'Choose model', exact: true });
  await expect(owner).toContainText('Model');
  const frames = page.locator('[data-node-body]');
  await expect(frames).toHaveCount(4);
  await expect
    .poll(() => frames.evaluateAll((nodes) => Math.max(...nodes.map((n) => n.scrollHeight - n.clientHeight))))
    .toBeLessThanOrEqual(2);
  const rects = () =>
    frames.evaluateAll((nodes) =>
      nodes
        .map((n) => {
          const frame = n.closest<HTMLElement>('.react-flow__node')!;
          return { id: frame.dataset.id!, height: frame.offsetHeight, width: frame.offsetWidth };
        })
        .sort((a, b) => a.id.localeCompare(b.id)),
    );
  const before = await rects();
  const enabled = encoder.getByRole('switch', { name: 'Enabled', exact: true });
  const scale = encoder.getByRole('textbox', { name: 'Guidance Scale', exact: true });
  await expect(enabled).toBeChecked();
  const savedScale = await scale.inputValue();
  await enabled.click();
  await expect(enabled).not.toBeChecked();
  await expect(scale).toHaveCount(0);
  await enabled.click();
  await expect(scale).toHaveValue(savedScale);
  const inspector = page.getByTestId('studio-custom-graph-inspector');
  await expect(inspector.getByRole('textbox', { name: 'Guidance Scale', exact: true })).toHaveValue(savedScale);
  await expect(inspector.getByRole('textbox', { name: 'Negative Prompt', exact: true })).toBeVisible();
  await page.reload();
  await expect(owner).toBeVisible();
  await expect.poll(rects).toEqual(before);
});

for (const task of ['text to image', 'image to image']) {
  test(`connected ${task} starter keeps controls usable when implementation ports open`, async ({ page }) => {
    test.skip(process.env.MODIFF_NODE_UX_ISOLATED !== '1', 'Requires the isolated operation catalog.');
    await page.setViewportSize({ width: 1920, height: 1200 });
    const launcher = await freshLauncher(page);
    await launcher.getByRole('button', { name: 'Empty workflow', exact: true }).click();
    await page.getByTestId('left-tab-nodes').click();
    const panel = page.getByRole('region', { name: 'Diffusers operations' });
    const pipeline = 'StableDiffusionXLModularPipeline';
    await panel.getByLabel('Operation pipeline').click();
    await page.getByLabel('Search options', { exact: true }).fill(pipeline);
    await page.getByRole('option', { name: pipeline, exact: true }).click();
    await panel.getByLabel('Operation task').click();
    await page.getByRole('option', { name: task, exact: true }).click();
    await panel.getByRole('button', { name: 'Preview connected starter', exact: true }).click();
    await page
      .getByRole('dialog', { name: 'Connected starter', exact: true })
      .getByRole('button', { name: 'Add starter to canvas', exact: true })
      .click();
    await page.getByTestId('left-tab-nodes').click();
    const arrange = page.getByTestId('arrange-graph');
    await arrange.click();
    await expect(arrange).toHaveAttribute('aria-busy', 'false', { timeout: 40_000 });
    // The canvas fits the measured layout two frames after the commit.
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
        }),
    );
    const generate = page.locator('[data-testid^="generate-node-"]');
    await expect(generate).toBeVisible();
    await expect(generate.locator('[data-node-layout-pending]')).toHaveCount(0);
    const fits = () =>
      generate.evaluate((frame) => {
        const body = frame.querySelector<HTMLElement>('[data-node-body]')!;
        return (
          body.clientHeight >= 96 &&
          body.scrollHeight <= body.clientHeight + 2 &&
          frame.scrollHeight <= frame.clientHeight + 2
        );
      });
    await expect.poll(fits).toBe(true);
    await generate.getByRole('button', { name: /Show implementation ports/ }).click();
    await expect(generate.getByRole('button', { name: /Hide implementation ports/ })).toBeVisible();
    await expect.poll(fits).toBe(true);
    await generate.screenshot({ path: test.info().outputPath('starter-controls.png') });
  });
}

test('a newly added Python node fits both of its authored prompt fields on first insertion', async ({ page }) => {
  test.skip(
    process.env.MODIFF_NODE_UX_ISOLATED !== '1' || process.env.MODIFF_RUN_CUSTOM_LIFECYCLE !== '1',
    'Requires the isolated backend and its documented first-party example.',
  );
  const name = 'CanvasSizing' + Date.now();
  let staged = false;
  try {
    const launcher = await freshLauncher(page);
    await launcher.getByRole('button', { name: 'Empty workflow', exact: true }).click();
    await page.getByTestId('left-tab-nodes').click();
    await page.getByRole('button', { name: 'Add custom node', exact: true }).click();
    const dialog = page.getByTestId('custom-extensions-dialog');
    await dialog.getByRole('button', { name: 'Import', exact: true }).click();
    await dialog.getByRole('button', { name: 'Advanced options', exact: true }).click();
    await dialog.getByLabel('Extension source', { exact: true }).fill('examples/custom_nodes/PromptTools');
    await dialog.getByLabel('Extension module name').fill(name);
    await dialog.getByRole('button', { name: 'Review source', exact: true }).click();
    const installed = page.waitForResponse((r) => r.url().endsWith('/custom_modules/activate'));
    await dialog.getByRole('button', { name: 'Enable in library', exact: true }).click();
    const response = await installed;
    expect(response.ok()).toBe(true);
    expect((await response.json()).error).toBeFalsy();
    staged = true;
    await expect(dialog).toContainText('is available in Custom nodes.');
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    await page.getByLabel('Search nodes', { exact: true }).fill(name);
    await page
      .getByTestId('node-group-custom-nodes')
      .getByRole('button', { name: 'Prompt Prefix', exact: true })
      .click();
    const frame = page
      .locator('.react-flow__node')
      .filter({ has: page.getByRole('textbox', { name: 'Prefix', exact: true }) });
    await expect(frame.getByRole('textbox', { name: 'Prompt', exact: true })).toBeVisible();
    const body = frame.locator('[data-node-body]');
    await expect.poll(() => body.evaluate((n) => n.scrollHeight - n.clientHeight)).toBeLessThanOrEqual(2);
  } finally {
    if (staged) expect((await page.request.post('/custom_modules/' + name + '/disable', { data: {} })).ok()).toBe(true);
  }
});
