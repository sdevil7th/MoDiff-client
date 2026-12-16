import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

for (const entry of ['Media Input', 'saved Architecture template'] as const) {
  test('Magic Select edits, previews and reopens a ' + entry, async ({ page, request }, info) => {
    test.skip(process.env.MODIFF_NODE_UX_ISOLATED !== '1', 'Uploads test images into an isolated worker');
    const packaged = process.env.MODIFF_TEST_PACKAGED === '1';
    const url = process.env.MODIFF_LIVE_BACKEND_URL ?? 'http://127.0.0.1:8088';
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto(packaged ? url : '/');
    const launcher = page.getByTestId('task-launcher');
    await expect(launcher).toBeVisible({ timeout: 90000 });
    const image = await page.evaluate(() => {
      const el = document.createElement('canvas');
      el.width = 400;
      el.height = 260;
      const ctx = el.getContext('2d')!;
      ctx.fillStyle = 'beige';
      ctx.fillRect(0, 0, 400, 260);
      ctx.fillStyle = 'navy';
      ctx.fillRect(30, 40, 100, 160);
      ctx.fillRect(245, 40, 100, 160);
      ctx.fillStyle = 'blue';
      ctx.fillRect(130, 40, 40, 160);
      return el.toDataURL().split(',')[1];
    });
    const sample = { name: 'magic.png', mimeType: 'image/png', buffer: Buffer.from(image, 'base64') };
    const nodes = page.locator('.react-flow__node');
    let card = nodes.filter({ hasText: 'Media Input' }).first();
    if (entry === 'Media Input') {
      await launcher.getByRole('button', { name: 'Close', exact: true }).click();
      await page.getByRole('button', { name: 'Node library', exact: true }).click();
      await page.getByTestId('stage-add-media-input').click();
      const chooser = page.waitForEvent('filechooser');
      await card.getByRole('button', { name: 'Upload files' }).click();
      const uploaded = page.waitForResponse((r) => r.url().endsWith('/file') && r.request().method() === 'POST');
      await (await chooser).setFiles(sample);
      expect((await uploaded).ok()).toBeTruthy();
    } else {
      const upload = await request.post(url + '/file', { multipart: { type: 'images', file: sample } });
      expect(upload.ok()).toBeTruthy();
      const { path: paths } = await upload.json();
      const root = process.env.MODIFF_BACKEND_ROOT ?? path.resolve('..', 'MoDiff');
      const graph = JSON.parse(
        await readFile(path.join(root, 'data/graphs/studio/flux-canny-pipeline/control-image.json'), 'utf8'),
      );
      const node = graph.nodes.find(
        (n: { data: { module: string; action: string } }) =>
          n.data.module === 'modules.Image' && n.data.action === 'Load',
      );
      node.data.params.file.value = [Array.isArray(paths) ? paths[0] : paths];
      const chooser = page.waitForEvent('filechooser');
      await launcher.getByRole('button', { name: 'Import workflow file' }).click();
      await (
        await chooser
      ).setFiles({
        name: 'saved-magic.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(graph)),
      });
      card = page.locator('.react-flow__node[data-id="' + node.id + '"]');
    }
    const open = card.getByRole('button', { name: 'Edit image and guides', exact: true });
    await open.click({ timeout: 90000 });
    const dialog = page.getByTestId('source-editor');
    const btn = (name: string) => dialog.getByRole('button', { name, exact: true });
    await btn('Select a region').click();
    await btn('Magic Select').click();
    const area = dialog.locator('svg[aria-label^="Magic Select"]');
    const inspect = dialog.getByRole('checkbox', { name: 'Inspect exact mask' });
    const tap = async (x: number, modifiers: ('Alt' | 'Shift')[] = []) => {
      const b = await area.boundingBox();
      if (!b) throw Error('Missing selected canvas');
      await area.click({ position: { x: b.width * x, y: b.height * 0.5 }, modifiers });
    };
    await expect(area).toBeVisible();
    await expect(inspect).toBeInViewport({ ratio: 1 });
    await expect(btn('Add')).toHaveAttribute('aria-pressed', 'true');
    await tap(0.2);
    await tap(0.75);
    await tap(0.75, ['Alt']);
    await btn('Subtract').click();
    await tap(0.75, ['Shift']);
    await btn('Add').click();
    const tolerance = dialog.getByRole('spinbutton', { name: 'Colour tolerance value' });
    await btn('Selection method').click();
    await page.getByRole('option', { name: 'Colour', exact: true }).click();
    await expect(dialog.getByText('Include disconnected areas')).toBeVisible();
    await tolerance.fill('19');
    await tolerance.press('Tab');
    await inspect.click();
    async function pixels() {
      return dialog.getByAltText('Exact edit mask').evaluate(async (el: HTMLImageElement) => {
        // The preview can be replaced while a previous image is decoding.
        // Sample a stable copy, then let expect.poll compare the actual pixels.
        const sample = new Image();
        sample.src = el.src;
        await sample.decode();
        const canvas = document.createElement('canvas');
        canvas.width = 400;
        canvas.height = 260;
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(sample, 0, 0);
        return [10, 80, 140, 300].map((x) => ctx.getImageData(x, 120, 1, 1).data[0]);
      });
    }
    await expect.poll(pixels).toEqual([0, 255, 0, 255]);
    const slider = dialog.getByRole('slider', { name: 'Colour tolerance', exact: true });
    const track = await slider.boundingBox();
    if (!track) throw Error('Missing tolerance slider');
    await page.mouse.move(track.x + 24, track.y + track.height / 2);
    await page.mouse.down();
    await page.mouse.move(track.x + track.width * 0.8, track.y + track.height / 2, { steps: 9 });
    await page.mouse.up();
    expect(Number(await tolerance.inputValue())).toBeGreaterThan(150);
    await btn('Undo').click();
    await expect(tolerance).toHaveValue('19');
    await btn('Replace').click();
    await area.focus();
    await area.press('ArrowRight');
    await area.press('Enter');
    await expect.poll(pixels).toEqual([255, 0, 0, 0]);
    await btn('Undo').click();
    await expect.poll(pixels).toEqual([0, 255, 0, 255]);
    await btn('Add').click();
    await btn('Reset region').click();
    await expect.poll(pixels).toEqual([0, 0, 0, 0]);
    await btn('Undo').click();
    await expect.poll(pixels).toEqual([0, 255, 0, 255]);
    await btn('Redo').click();
    await expect.poll(pixels).toEqual([0, 0, 0, 0]);
    await btn('Undo').click();
    await inspect.click();
    await expect
      .poll(() =>
        dialog
          .getByRole('img', { name: 'Editable selection' })
          .evaluate((el: HTMLCanvasElement) => el.getContext('2d')!.getImageData(300, 120, 1, 1).data[3]),
      )
      .toBeGreaterThan(0);
    await page.screenshot({ path: info.outputPath('selected.png') });
    const posted = page.waitForResponse(
      (r) => r.url().endsWith('/media/source-edit') && r.request().method() === 'POST',
    );
    await btn('Apply to source').click();
    const response = await posted;
    expect(response.ok(), await response.text()).toBeTruthy();
    const record = await response.json();
    expect(record.recipe.strokes.map((s: { subtract: boolean }) => s.subtract)).toEqual([false, false, true, false]);
    expect(record.recipe.strokes.map((s: { tolerance: number }) => s.tolerance)).toEqual([84, 84, 84, 19]);
    expect(record.outputs.mask).toBeTruthy();
    expect(record.outputs.selection).toBeUndefined();
    await expect(dialog).toHaveCount(0);
    await expect(open).toBeVisible();
    await page.reload();
    await open.click({ timeout: 90000 });
    await expect(tolerance).toHaveValue('19');
    await inspect.click();
    await expect.poll(pixels).toEqual([0, 255, 0, 255]);
    if (entry === 'Media Input') {
      await btn('Add region').click();
      await btn('Role').click();
      await page.getByRole('option', { name: 'Protect original' }).click();
      await tap(0.75);
      await expect.poll(pixels).toEqual([0, 255, 0, 0]);
      await btn('Reset region').click();
      await expect.poll(pixels).toEqual([0, 255, 0, 255]);
      await btn('Region 1').click();
      await expect(tolerance).toHaveValue('19');
      await btn('Brush').click();
      const drawing = dialog.locator('svg[aria-label="Draw on the source"]');
      const rect = await drawing.boundingBox();
      if (!rect) throw Error('Missing brush canvas');
      await drawing.click({ position: { x: rect.width * 0.35, y: rect.height * (120 / 260) } });
      await expect.poll(pixels).toEqual([0, 255, 255, 255]);
      await btn('Undo').click();
      await expect.poll(pixels).toEqual([0, 255, 0, 255]);
      await btn('Magic Select').click();
    }
    await btn('Reset region').click();
    await btn('Cancel').click();
    await open.click();
    await expect(tolerance).toHaveValue('19');
    await page.setViewportSize({ width: 680, height: 780 });
    await expect(btn('Reset region')).toBeVisible();
    expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: info.outputPath('narrow.png') });
    await btn('Cancel').click();
    expect(errors).toEqual([]);
  });
}
