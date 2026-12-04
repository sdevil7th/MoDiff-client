import { expect, test, type Page } from '@playwright/test';
import { emptyCanvasPoint } from '../canvasBackground';
import { dragWireToCanvas } from '../dragWireToCanvas';

async function openEmptyWorkflow(page: Page) {
  await page.goto(process.env.MODIFF_PRODUCTION_UI_URL || '/');
  await page.getByRole('button', { name: 'Empty workflow', exact: true }).click();
}

async function openPicker(page: Page) {
  const point = await emptyCanvasPoint(page);
  await page.mouse.dblclick(point.x, point.y);
  return page.getByRole('combobox', { name: 'Search nodes' });
}

test('canvas picker keeps keyboard results visible and inserts a compatible wire destination', async ({ page }) => {
  await openEmptyWorkflow(page);
  const search = await openPicker(page);
  const results = page.getByRole('listbox', { name: 'Matching nodes' });
  await expect(results.getByRole('option', { name: /Media Input/ }).first()).toBeVisible();
  await expect(search).toBeFocused();
  await expect(search).toHaveAttribute('aria-controls', (await results.getAttribute('id'))!);
  await search.press('ArrowUp');
  const selected = results.getByRole('option', { selected: true });
  await expect(selected).toBeInViewport({ ratio: 1 });
  await expect(selected).toHaveText(/Export/);
  await expect(search).toHaveAttribute('aria-activedescendant', (await selected.getAttribute('id'))!);
  await search.press('ArrowDown');
  await expect(selected).toHaveText(/Model Setup/);
  await expect(selected).toBeInViewport({ ratio: 1 });

  await search.fill('WorkflowHunyuanVideo15Denoise');
  await expect(results.getByRole('option', { name: /Select a compatible model/ })).toBeDisabled();
  await expect(search).not.toHaveAttribute('aria-activedescendant');
  await search.press('Enter');
  await expect(page.locator('.react-flow__node')).toHaveCount(0);
  await search.fill('Load Image');
  await expect(selected).toHaveText(/Media Input/);
  await search.press('Enter');
  await expect(page.locator('.react-flow__node')).toHaveCount(1);
  const sourceNode = page.locator('.react-flow__node').first();
  await expect(sourceNode.getByRole('button', { name: 'Draw sketch' })).toBeVisible();
  await expect(sourceNode.locator('[data-node-layout-pending]')).toHaveCount(0);
  await expect
    .poll(() =>
      sourceNode.evaluate((element) => {
        const card = element.getBoundingClientRect();
        const pane = element.closest('.react-flow')!.querySelector('.react-flow__pane')!.getBoundingClientRect();
        return card.left >= pane.left && card.top >= pane.top && card.right <= pane.right && card.bottom <= pane.bottom;
      }),
    )
    .toBe(true);
  const imagePort = page.locator('.react-flow__handle.source[data-handleid="image"]');
  await expect
    .poll(() =>
      imagePort.evaluate((port) => {
        const bounds = port.getBoundingClientRect();
        return document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2) === port;
      }),
    )
    .toBe(true);
  const viewport = page.locator('.react-flow__viewport');

  await dragWireToCanvas(page, imagePort);
  await expect(search).toBeFocused();
  await search.press('Escape');
  await expect(results).toHaveCount(0);
  await expect(page.locator('.react-flow__edge')).toHaveCount(0);
  await dragWireToCanvas(page, imagePort);
  await search.fill('Preview Image');
  await expect(selected).toContainText('Preview Image');
  const viewBeforeAddingPreview = await viewport.evaluate((element) => getComputedStyle(element).transform);
  await search.press('Enter');
  await expect(page.locator('.react-flow__node')).toHaveCount(2);
  await expect(page.locator('.react-flow__edge')).toHaveCount(1);
  await expect(viewport).toHaveCSS('transform', viewBeforeAddingPreview);
});

test('node search fits a narrow screen and keeps typing focus after clearing a query', async ({ page }) => {
  await openEmptyWorkflow(page);
  const search = await openPicker(page);
  await search.fill('Export');
  await page.setViewportSize({ width: 340, height: 640 });
  const dialog = page.getByRole('dialog', { name: 'Search nodes' });
  await expect(dialog).toBeInViewport({ ratio: 1 });
  await dialog.getByRole('button', { name: 'Clear search' }).click();
  await expect(search).toBeFocused();
  await page.keyboard.type('Preview');
  await expect(search).toHaveValue('Preview');
  await search.press('Escape');

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByRole('button', { name: 'Node library', exact: true }).click();
  const librarySearch = page.getByPlaceholder('Search names or actions');
  await librarySearch.fill('Export Video');
  const clear = page.getByRole('button', { name: 'Clear search' });
  await clear.focus();
  await clear.press('Enter');
  await expect(librarySearch).toBeFocused();
  await page.keyboard.type('Load Image');
  await expect(page.getByTestId('stage-add-media-input')).toContainText('Load Image');
});

test('panning during first-node loading keeps the chosen view', async ({ page }) => {
  await openEmptyWorkflow(page);
  const search = await openPicker(page);
  await search.fill('Load Image');
  const lazyControl = /\/SourceBackup\.(?:js|tsx)(?:\?|$)/;
  const download = page.waitForRequest(lazyControl);
  let resume!: () => void;
  const gate = new Promise<void>((resolve) => {
    resume = resolve;
  });
  await page.route(lazyControl, async (route) => {
    await gate;
    await route.continue();
  });
  try {
    await search.press('Enter');
    await download;
    const viewport = page.locator('.react-flow__viewport');
    const previous = await viewport.evaluate((element) => getComputedStyle(element).transform);
    const { x, y } = await emptyCanvasPoint(page);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 65, y + 45, { steps: 8 });
    await page.mouse.up();
    await expect(viewport).not.toHaveCSS('transform', previous);
    const chosen = await viewport.evaluate((element) => getComputedStyle(element).transform);
    resume();
    await expect(page.locator('.react-flow__node').getByRole('button', { name: 'Transfer source' })).toBeVisible();
    await viewport.evaluate(
      () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
    );
    await expect(viewport).toHaveCSS('transform', chosen);
  } finally {
    resume();
  }
});
