import { expect, test } from '@playwright/test';

// Uses only rendered UI, including in an emitted production bundle.
for (const [task, label] of [
  ['image_to_image', 'Load Image'],
  ['audio_variation', 'Load Audio'],
]) {
  test(`fresh ${task} blocks an empty source in Auto and Custom memory modes`, async ({ page }) => {
    test.skip(process.env.MODIFF_NODE_UX_ISOLATED !== '1', 'Requires isolated backend state');
    await page.setViewportSize({ width: 1920, height: 1200 });
    await page.goto('/');
    await expect(page.getByTestId('startup-workspace-gate')).toHaveCount(0, { timeout: 120_000 });
    const launcher = page.getByTestId('task-launcher');
    if (task!.startsWith('audio')) await launcher.getByRole('button', { name: 'Audio', exact: true }).click();
    await launcher.getByTestId(`workflow-task-${task}`).click();
    const loader = page
      .locator('.react-flow__node')
      .filter({ has: page.getByTitle(`Media Input · ${label}`, { exact: true }) });
    await expect(loader.locator('input[type=file]')).toHaveCount(1, { timeout: 45_000 });
    const policy = page.getByTestId('topbar-resource-policy');
    if ((await policy.getAttribute('aria-pressed')) !== 'true') await policy.click();
    await expect(page.getByTestId('studio-run')).toBeDisabled();
    await expect(page.getByTestId('studio-run-readiness')).toContainText(/Run blocked/u);
    await expect(
      page
        .getByTestId('workflow-stages')
        .getByRole('button', { name: /Focus Media Input · Choose/u })
        .first(),
    ).toBeVisible();
    await policy.click();
    await expect(policy).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByTestId('studio-run')).toBeDisabled();
    await page.reload();
    await expect(loader).toBeVisible({ timeout: 45_000 });
    await expect(page.getByTestId('studio-run')).toBeDisabled();
    await page.screenshot({ path: test.info().outputPath(`${task}-custom-readiness.png`) });
  });
}

test('Inpaint counts each socket once and offers the correct editor at laptop height', async ({ page }) => {
  test.skip(process.env.MODIFF_NODE_UX_ISOLATED !== '1', 'Writes disposable PNGs into an isolated worker');
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  const submissions: string[] = [];
  await page.route('**/graph', async (route) => {
    if (route.request().method() === 'POST') {
      submissions.push('graph');
      await route.abort();
    } else await route.continue();
  });
  await page.goto('/', { waitUntil: 'domcontentloaded', timeout: 90000 });
  const launcher = page.getByTestId('task-launcher');
  await expect(launcher).toBeVisible({ timeout: 60_000 });
  await launcher.getByLabel('Close').click();
  await page.getByRole('button', { name: 'Workflow library', exact: true }).click();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page
    .getByRole('button', { name: /^Inpaint /u })
    .first()
    .click();
  const stages = page.getByTestId('workflow-stages');
  await expect(stages.getByRole('button', { name: /Focus Inpaint Image/u })).toBeVisible({ timeout: 60_000 });
  const status = page.getByTestId('studio-run-readiness');
  await expect(status).toContainText(/Run blocked/u);
  const count = await stages.getByRole('button', { name: /Choose model/u }).count();
  await expect(status).toContainText(`${count + 2} issues`);
  // A centred tall card can leave too little room on either side of the
  // selection, forcing the action bar over the last row of socket labels.
  const toolbar = page.getByTestId('selection-toolbar');
  await expect(toolbar).toBeVisible();
  await expect
    .poll(
      () =>
        toolbar.evaluate((element) => {
          const bar = element.getBoundingClientRect();
          const selected = [...document.querySelectorAll('.react-flow__node.selected')];
          return (
            selected.length > 0 &&
            selected.every((node) => {
              const card = node.getBoundingClientRect();
              return (
                bar.bottom <= card.top || bar.top >= card.bottom || bar.right <= card.left || bar.left >= card.right
              );
            })
          );
        }),
      { timeout: 5000 },
    )
    .toBe(true);
  await status.click();
  const issues = page.getByTestId('run-issues-dialog');
  const source = issues.getByRole('button', { name: 'Choose source image', exact: true });
  await expect(source).toBeVisible();
  await expect(issues.getByRole('button', { name: 'Choose mask', exact: true })).toHaveCount(1);
  expect(
    await issues
      .locator('article')
      .evaluateAll((cards) => cards.filter((el) => el.scrollHeight > el.clientHeight + 1).map((el) => el.innerText)),
  ).toEqual([]);
  await source.click();
  await expect(page.getByTestId('file-browser-dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  const files = page.locator('.react-flow__node input[type="file"]');
  await expect(files).toHaveCount(2);
  const encoded = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'white';
    ctx.fillRect(10, 10, 20, 20);
    return canvas.toDataURL().split(',')[1]!;
  });
  for (const i of [0, 1]) {
    await files
      .nth(i)
      .setInputFiles({ name: `fixture-${i}.png`, mimeType: 'image/png', buffer: Buffer.from(encoded, 'base64') });
    const remaining = count + 1 - i;
    await expect(status).toContainText(remaining ? `${remaining} issue` : /Graph ready|Ready/u, { timeout: 30_000 });
  }
  await expect(stages).toHaveCount(1);
  await expect(stages.getByRole('button', { name: /Focus Preview/u })).toBeVisible();
  if (count) {
    await status.click();
    await issues.getByRole('button', { name: 'Choose model', exact: true }).click();
    await expect(page.getByRole('searchbox', { name: 'Search compatible models' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('studio-run')).toBeDisabled();
  }
  expect(submissions).toEqual([]);
});
