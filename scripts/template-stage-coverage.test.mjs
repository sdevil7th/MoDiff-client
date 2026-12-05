import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createServer } from 'vite';

let server, templates, selections, retained;
before(async () => {
  const storage = new Map();
  globalThis.localStorage = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  };
  globalThis.window = {
    location: { origin: 'http://127.0.0.1:5191' },
    dispatchEvent: () => true,
    localStorage,
  };
  server = await createServer({
    configFile: false,
    logLevel: 'silent',
    optimizeDeps: { entries: [], noDiscovery: true },
    server: { middlewareMode: true, watch: null },
    appType: 'custom',
  });
  ({ STUDIO_TEMPLATES: templates } = await server.ssrLoadModule('/src/studio/templates.ts'));
  ({ RETAINED_GALLERY_TEMPLATES: retained } = await server.ssrLoadModule('/scripts/retained-gallery-recipes.ts'));
  selections = await server.ssrLoadModule('/src/studio/templateOperationSelections.ts');
});
after(async () => server?.close());

test('every fresh template has an explicit operation or retained standalone authoring route', async (t) => {
  assert.ok(templates.length >= 93, 'Audit the complete current catalogue, including later additions.');
  const nativeTemplates = new Set(retained.map(({ template }) => template));
  for (const template of templates) {
    await t.test(template.id, () => {
      if (selections.hasTemplateOperationRecipe(template)) return;
      assert.ok(nativeTemplates.has(template), `${template.label} still falls back to the legacy flat graph builder`);
      assert.equal(template.example.lockedSettings.resourceMode, 'expert');
      assert.ok(template.requiredBackendCapabilities.length > 0);
    });
  }
});

test('coverage reads normalized delivery operations rather than source literals', () => {
  for (const id of [
    'wan_vace_cinematic_text_to_video',
    'wan_vace_video_color_grade',
    'wan_vace_amber_glass_stabilized',
    'wan_vace_outpaint_reframe',
    'wan_vace_grayscale_control',
    'wan_vace_video_to_video',
    'wan_video_long_showcase',
    'ltx_video_animated_story',
  ]) {
    const template = templates.find((item) => item.id === id);
    assert.ok(template.workflowBlocks.includes('upscaler'), `${id}: actual delivery includes an upscaler`);
    assert.equal(template.workflowBlockSettings.upscaler.model.value, 'nateraw/real-esrgan/RealESRGAN_x2plus.pth');
  }
  for (const id of ['wan_22_i2v_seed_vault', 'wan_22_ti2v_5b_seed_vault']) {
    const template = templates.find((item) => item.id === id);
    assert.equal(template.videoDelivery, 'native');
    assert.ok(!template.workflowBlocks?.includes('upscaler'), `${id}: retain native delivery`);
  }
});

test('Amber Glass ships the stabilized recipe and keeps the retired orbit definition for saved graphs', async () => {
  const catalog = await server.ssrLoadModule('/src/studio/templates.ts');
  const retiredId = 'wan_vace_masked_object_replace';
  assert.equal(
    [...templates, ...catalog.PLANNING_STUDIO_TEMPLATES].some(({ id }) => id === retiredId),
    false,
  );
  assert.equal(
    catalog.RETIRED_STUDIO_TEMPLATES.find(({ id }) => id === retiredId)?.example.lockedSettings.numFrames,
    161,
  );
  assert.equal(templates.filter(({ id }) => id === 'wan_vace_amber_glass_stabilized').length, 1);
});
