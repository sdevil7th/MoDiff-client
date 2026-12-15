import assert from 'node:assert/strict';
import test from 'node:test';
import { guideLanguage, guideTopics, localizedGuides, matchingTopics, stageTopics } from '../src/studio/userGuide.ts';
import { stageActionHelp } from '../src/workflow/stageActionHelp.ts';

test('the guide works without a registry and explains common tasks before specialist tools', () => {
  assert.deepEqual(stageTopics([]), []);
  assert.equal(guideTopics[0].title, 'Your first workflow');
  assert.equal(new Set(guideTopics.map((topic) => topic.title)).size, guideTopics.length);
  for (const query of ['magic select', 'LoRA', 'Apple Silicon', 'Ctrl+K', 'stopped', 'audio', 'optional runtime']) {
    assert.ok(matchingTopics(guideTopics, query).length, query);
  }
  assert.deepEqual(matchingTopics(guideTopics, 'unlikely-unknown-action'), []);
  assert.deepEqual(matchingTopics(guideTopics, '   '), guideTopics);
});

test('node reference follows the available choices and aliases, even with a limited backend', () => {
  const topics = stageTopics([
    {
      stage: { label: 'Custom filters', summary: 'Filter an input', modes: [{ label: 'Hidden alias' }] },
      choices: [
        {
          mode: { label: 'Blur', node: 'modules.ImageFilters.GaussianBlur', terms: ['Soft-focus'] },
          definition: {},
        },
        {
          mode: { label: 'Preserve', node: 'other.Other', terms: ['海岸'] },
          definition: { description: 'Keep the original pixels.' },
        },
      ],
    },
  ]);
  assert.equal(topics.length, 1);
  assert.equal(topics[0].steps.length, 2);
  assert.match(topics[0].steps[0][1], /blur/i);
  assert.equal(topics[0].steps[1][1], 'Keep the original pixels.');
  for (const query of ['soft focus', '  BLUR  ', '海岸', 'original pixels', 'filters blur']) {
    assert.deepEqual(
      matchingTopics(topics, query).map((topic) => topic.title),
      ['Custom filters'],
    );
  }
  assert.deepEqual(matchingTopics(topics, 'hidden alias'), []);
  assert.equal(matchingTopics(topics, '海岸')[0].steps[0][0], 'Preserve');
  assert.equal(topics[0].steps[0][0], 'Blur');
});

test('an exact action ranks ahead of passing mentions and opens the right operation', () => {
  const mode = { node: 'modules.ImageOperations.ProcessImage' };
  const reference = stageTopics([
    {
      stage: { label: 'Process Image', summary: 'Crop, filter or resize.' },
      choices: ['Crop', 'Resize'].map((label, i) => ({
        mode: { ...mode, label, settings: { operation: i ? 'image_upscale' : 'image_crop' } },
        definition: { description: 'Implementation details.' },
      })),
    },
  ]);
  const [result] = matchingTopics([...guideTopics, ...reference], 'Ｒesize');
  assert.equal(result.title, 'Process Image');
  assert.equal(result.matchedAction, 'Resize');
  assert.match(result.steps[0][1], /dimensions/);
  assert.match(result.steps[1][1], /rectangle|rectangular/);
  assert.equal(stageActionHelp('custom.ProcessImage', 'image_upscale'), undefined);
});

test('stock action help is scoped to exact built-in identities', () => {
  assert.match(stageActionHelp('modules.Image.ApplyMask'), /transparen/i);
  assert.match(stageActionHelp('modules.WorkflowControl.CollectionFlatten'), /one level/i);
  assert.equal(stageActionHelp('custom.Image.ApplyMask'), undefined);
  assert.equal(stageActionHelp('constructor'), undefined);
});

test('guide language uses the local preference before browser language and falls back to English', () => {
  assert.equal(guideLanguage('en', 'es-MX'), 'en');
  assert.equal(guideLanguage('es', 'en'), 'es');
  assert.equal(guideLanguage(null, 'es'), 'es');
  assert.equal(guideLanguage(undefined, 'es-419'), 'es');
  assert.equal(guideLanguage(null, 'esoteric'), 'en');
  assert.equal(guideLanguage(null, 'hi-IN'), 'en');
  assert.equal(guideLanguage('bad', 'en-US'), 'en');
  assert.equal(guideLanguage(null), 'en');
});

test('Spanish guides cover all written steps, preserve app labels and support both search vocabularies', () => {
  const localized = localizedGuides('es');
  assert.equal(localized[0].title, 'Tu primer flujo de trabajo');
  assert.deepEqual(localizedGuides('en'), guideTopics);
  assert.equal(new Set(localized.map((t) => t.id)).size, guideTopics.length);
  for (const [i, original] of guideTopics.entries()) {
    const topic = localized[i];
    assert.equal(topic.id, original.id);
    assert.notEqual(topic.title, original.title);
    assert.notEqual(topic.summary, original.summary);
    assert.deepEqual(topic.path, original.path);
    assert.equal(topic.steps.length, original.steps.length);
    for (const [index, [heading, detail]] of topic.steps.entries()) {
      assert.ok(heading && detail.length > 30, heading);
      assert.notEqual(detail, original.steps[index][1]);
    }
    if (original.tip) assert.ok(topic.tip && topic.tip !== original.tip);
  }
  for (const query of [
    'mascara',
    'máscara',
    'MÁSCARA'.normalize('NFD'),
    'Magic Select',
    'atajos',
    'teclado',
    'shortcuts',
    'paquetes',
    'memoria',
    'descarga',
    'guardar',
    'vídeo',
    'transcripcion',
  ]) {
    assert.ok(matchingTopics(localized, query).length, query);
  }
});

test('Spanish reference retains searchable catalog names, translated action help and unknown backend descriptions', () => {
  const matches = [
    {
      stage: { id: 'process-image', label: 'Process Image', summary: 'Process media.' },
      choices: [
        {
          mode: {
            node: 'modules.ImageOperations.ProcessImage',
            label: 'Resize',
            settings: { operation: 'image_upscale' },
            terms: ['rescale'],
          },
          definition: { description: 'Process a picture.' },
        },
        {
          mode: { node: 'custom.ProcessImage', label: 'Solarize' },
          definition: { description: 'User-provided description.' },
        },
      ],
    },
  ];
  const topics = stageTopics(matches, 'es');
  assert.equal(topics[0].title, 'Process Image');
  assert.equal(topics[0].steps[1][1], 'User-provided description.');
  for (const query of ['redimensionar', 'cambiar tamaño', 'rescale', 'Resize']) {
    const [result] = matchingTopics(topics, query);
    assert.equal(result.matchedAction, 'Resize');
    assert.match(result.steps[0][1], /tamaño/);
  }
  assert.deepEqual(stageTopics([], 'es'), []);
});
