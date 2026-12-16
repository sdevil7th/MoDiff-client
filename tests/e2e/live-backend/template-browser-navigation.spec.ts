import { expect, test } from '@playwright/test';

for (const width of [390, 1440]) {
  test(`Template details return to their card and search at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('task-launcher')).toBeVisible({ timeout: 90_000 });
    await page.getByTestId('task-launcher').getByLabel('Close').click();
    const templates = page.getByTestId('topbar-templates');
    if (!(await templates.isVisible())) await page.getByRole('button', { name: 'More toolbar actions' }).click();
    await templates.click();
    const browser = page.getByTestId('template-browser-dialog');
    await browser.getByTestId('template-browser-category-control').click();
    const card = browser.getByTestId('template-browser-card-flux_control_canny');
    const details = card.getByRole('button', { name: 'View details for Edge-Guided Architecture' });
    await expect(details).toHaveText('Details');
    await details.click();
    const panel = browser.getByTestId('template-detail-flux_control_canny');
    const back = panel.getByRole('button', { name: 'Back to templates', exact: true });
    await expect(back).toBeFocused();
    await expect(browser.getByTestId('template-browser-header')).toBeHidden();
    await expect(browser.getByTestId('template-browser-gallery-scroll')).toBeHidden();
    await expect(panel.getByTestId('template-browser-create-flux_control_canny')).toBeVisible();
    if (width >= 1280 && process.env.MODIFF_INSTALLED_TEMPLATE_GALLERY === '1') {
      const slider = panel.getByRole('slider');
      await expect(slider).toBeVisible();
      await slider.focus();
      const position = (await slider.getAttribute('aria-valuenow')) ?? (await slider.inputValue());
      await slider.press('ArrowRight');
      await expect
        .poll(async () => (await slider.getAttribute('aria-valuenow')) ?? (await slider.inputValue()))
        .not.toBe(position);
    }
    await back.press('Enter');
    await expect(details).toBeFocused();
    await details.press('Enter');
    await expect(panel).toBeVisible();
    await back.click();
    const search = browser.getByRole('searchbox', { name: 'Search templates' });
    await search.fill('no-such-architecture-template-q42');
    await expect(panel).toHaveCount(0);
    await expect(search).toBeFocused();
    await expect(browser.getByTestId('template-browser-gallery-scroll')).toBeVisible();
    await expect(browser.locator('article')).toHaveCount(0);
    await search.clear();
    await expect(card).toBeVisible();
    if (process.env.MODIFF_INSTALLED_TEMPLATE_GALLERY === '1') {
      const slider = card.getByRole('slider');
      await expect(slider).toBeVisible();
      await slider.focus();
      await slider.press('End');
      await expect(slider).toHaveAttribute('aria-valuenow', '100');
      const image = await slider.boundingBox();
      const featured = await card.getByText('Featured', { exact: true }).boundingBox();
      expect(featured!.y).toBeGreaterThanOrEqual(image!.y + image!.height);
    }
  });
}
