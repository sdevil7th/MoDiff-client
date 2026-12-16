import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createServer } from 'vite';
import { guideOutputFor } from '../src/studio/guideOutput.ts';
import { guideTopics } from '../src/studio/userGuide.ts';

const catalog = JSON.parse(readFileSync(new URL('../../MoDiff/modiff/visual_node_catalog.v1.json', import.meta.url)));
const examples = catalog.stages.flatMap(({ id, modes }) =>
  modes.map(({ label }) => guideOutputFor({ id: 'stage-' + id, matchedAction: label })).filter(Boolean),
);

test('Guide examples follow the selected action and exclude unrelated or private topics', () => {
  for (const id of ['magic-prompt', 'continue-editing', 'first', 'stage-generate-image', 'stage-preview']) {
    assert.equal(guideOutputFor({ id }), undefined);
  }
  assert.equal(guideOutputFor({ id: 'stage-generate-image', matchedAction: 'Sample image latents' }), undefined);
  assert.equal(guideOutputFor({ id: 'stage-generate-image', matchedAction: 'Text to image' }).task, 'text_to_image');
  assert.equal(
    guideOutputFor({ id: 'stage-generate-image', matchedAction: 'Generate with a control guide' }).task,
    'control_image',
  );
  assert.equal(guideOutputFor({ id: 'source-guides' }).task, 'control_image');
  assert.equal(guideOutputFor({ id: 'mask' }).task, 'inpaint');
  assert.equal(guideOutputFor({ id: 'video' }).kind, 'video');
  assert.equal(guideOutputFor({ id: 'audio' }).kind, 'audio');
});

test('Only the current reviewed Gallery entry supplies guide media after an explicit request', async (t) => {
  const server = await createServer({
    configFile: false,
    logLevel: 'silent',
    appType: 'custom',
    optimizeDeps: { entries: [], noDiscovery: true },
    server: { middlewareMode: true, watch: null },
  });
  t.after(() => server.close());
  const manifest = JSON.parse(readFileSync(new URL('../public/template-gallery/manifest.json', import.meta.url)));
  let response = manifest;
  const fetch = t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.match(url, /\/template-gallery\/manifest\.json$/u);
    assert.equal(init.credentials, 'omit');
    assert.equal(init.referrerPolicy, 'no-referrer');
    return Response.json(response);
  });
  const { loadGuideOutput } = await server.ssrLoadModule('/src/studio/guideOutput.ts');
  const image = guideOutputFor({ id: 'source-guides' });
  await assert.rejects(loadGuideOutput(image, AbortSignal.abort()), { name: 'AbortError' });
  assert.equal(fetch.mock.callCount(), 0);

  const signal = new AbortController().signal;
  const lessons = guideTopics.map(guideOutputFor).filter(Boolean);
  for (const item of new Set([...examples, ...lessons])) {
    assert.ok(item.en && item.es && item.en !== item.es);
    const media = await loadGuideOutput(item, signal);
    const expected = manifest.examples.find((entry) => entry.templateId === item.template);
    assert.ok(media?.title, item.template);
    assert.equal(expected.mediaType, item.kind);
    assert.ok(media.src.endsWith(expected.outputPath), item.template);
    if (item.compare) assert.ok(media.before.endsWith(expected.beforePath));
  }
  const entry = manifest.examples.find((row) => row.templateId === image.template);
  response = { ...manifest, examples: [{ ...entry, templateLockHash: 'stale' }] };
  assert.equal(await loadGuideOutput(image, signal), undefined);
  response = { ...manifest, examples: [{ ...entry, outputPath: 'https://example.org/not-a-gallery-file' }] };
  await assert.rejects(loadGuideOutput(image, signal), /unsafe outputPath/);
});
