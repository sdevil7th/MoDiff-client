import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
const server = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true },
  // This is a single SSR import. Watching the local Gallery and test artifacts
  // can exhaust the module transport timeout before the fixture loads.
  server: { middlewareMode: true, ws: false, watch: null },
});
const { selectPoint, resetSelection, adjustClick, latestClick, operationFor, initialSelection } = await server
  .ssrLoadModule('/src/components/sourceEditor/magicSelection.ts')
  .finally(() => server.close());
const subject = {
  id: 'fruit',
  role: 'edit',
  name: 'Lemon',
  prompt: 'fresh lemon',
  objectBox: [
    [0, 0],
    [1, 1],
  ],
  objectMarks: [{ role: 'include', point: [0.5, 0.5] }],
  maskSource: '@data/file.png',
  maskChannel: 'alpha',
  invert: true,
  feather: 4,
  grow: 2,
};
const other = { id: 'fruit2', role: 'protect' };
const strokes = [
  { layer: 'paint', tool: 'brush' },
  { layer: 'fruit2', tool: 'fill' },
  { layer: 'fruit', tool: 'lasso' },
];
const original = { regions: [subject, other], strokes };
test('reset keeps the neighbouring region, source, protection and prompt and removes every source of selection', () => {
  const clean = resetSelection(original, 'fruit');
  assert.deepEqual(clean.strokes, strokes.slice(0, 2));
  assert.deepEqual(JSON.parse(JSON.stringify(clean.regions[0])), {
    id: 'fruit',
    name: 'Lemon',
    role: 'edit',
    prompt: 'fresh lemon',
    grow: 2,
    feather: 4,
    invert: false,
  });
  assert.equal(clean.regions[1], other);
  assert.equal(original.regions[0].maskChannel, 'alpha');
  assert.equal(original.strokes.length, 3);
});
test('settings affect the most recent click of this region only, including after serialization', () => {
  const first = selectPoint(original, 'fruit', [0.2, 0.4], initialSelection, 'replace');
  const second = selectPoint(first, 'fruit', [0.3, 0.4], initialSelection, 'subtract');
  const third = selectPoint(second, 'fruit2', [0.75, 0.3], initialSelection, 'add');
  const changed = adjustClick(JSON.parse(JSON.stringify(third)), 'fruit', { ...initialSelection, tolerance: 119 });
  assert.equal(changed.strokes.length, 5);
  assert.deepEqual(changed.strokes[2], first.strokes.at(-1));
  assert.deepEqual(changed.strokes[4], third.strokes.at(-1));
  assert.equal(changed.strokes[3].tolerance, 119);
  assert.equal(changed.strokes[3].subtract, true);
  assert.equal(latestClick(changed, 'fruit').tolerance, 119);
  assert.equal(first.regions[0].invert, false);
  assert.equal(adjustClick(original, 'fruit', initialSelection), original);
});
test('the modifier overrides only this click', () => {
  assert.equal(operationFor('replace', { altKey: true }), 'subtract');
  assert.equal(operationFor('subtract', { shiftKey: true }), 'add');
  assert.equal(operationFor('replace', {}), 'replace');
});
test('clicks on an inverted region operate on the highlighted side', () => {
  for (const [mode, subtract] of [
    ['add', true],
    ['subtract', false],
    ['replace', false],
  ]) {
    const next = selectPoint(original, 'fruit', [0.5, 0.5], initialSelection, mode);
    assert.equal(next.strokes.at(-1).subtract, subtract);
    assert.equal(next.regions[0].invert, mode !== 'replace');
  }
});
