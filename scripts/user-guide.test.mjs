import assert from 'node:assert/strict';
import test from 'node:test';
import { guideTopics, matchingTopics, stageTopics } from '../src/studio/userGuide.ts';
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
