import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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

test('the glossary leads to a written explanation with or without the node catalog', () => {
  const catalog = JSON.parse(readFileSync(new URL('../../MoDiff/modiff/visual_node_catalog.v1.json', import.meta.url)));
  const matches = catalog.stages.map((stage) => ({
    stage,
    choices: stage.modes.map((mode) => ({ mode, definition: {} })),
  }));
  for (const language of ['en', 'es']) {
    const guides = localizedGuides(language);
    const topics = [...guides, ...stageTopics(matches, language)];
    const glossary = matchingTopics(guides, language === 'es' ? 'glosario' : 'glossary');
    for (const [query, id, explanation] of [
      ['CFG', 'images', /classifier.free guidance/i],
      ['Guidance Scale', 'images', /CFG/],
      ['conditioning', 'images', /conditioning|condicionamiento/i],
      ['seed', 'images', /seed|semilla/i],
      ['steps', 'images', /steps|pasos/i],
      ['strength', 'images', /strength/i],
      ['latents', 'nodes', /VAE/],
      ['VAE', 'nodes', /latent/i],
      ['scheduler', 'adapters', /scheduler/i],
    ]) {
      const guide = glossary.find((t) => t.id === id);
      assert.ok(guide, language + ' glossary missing ' + id);
      assert.match(guide.steps.map(([, detail]) => detail).join(' '), explanation);
      assert.equal(matchingTopics(guides, query)[0]?.id, id, language + ' ' + query);
      assert.ok(
        matchingTopics(topics, query).some((t) => t.id === id),
        query,
      );
    }
    // The exact published alias still opens the real action first.
    assert.equal(matchingTopics(topics, 'scheduler')[0]?.matchedAction, 'Configure Scheduler');
  }
  const spanish = localizedGuides('es');
  for (const query of ['condicionamiento', 'semilla', 'pasos', 'intensidad de guia', 'latentes', 'planificador']) {
    assert.ok(matchingTopics(spanish, query).length, query);
  }
});

test('beginner and advanced lessons name the actual controls and wiring in both languages', () => {
  for (const language of ['en', 'es']) {
    const topics = localizedGuides(language);
    const lesson = (id) =>
      topics
        .find((t) => t.id === id)
        .steps.flat()
        .join(' ');
    const first = lesson('first');
    assert.match(first, /Media Input.*Process Image.*Resize Width.*Resize Height.*Processed Image.*Preview Image/);
    assert.match(first, language === 'es' ? /derecha.*izquierda/ : /right.*left/);
    const tour = language === 'es' ? 'Cómo leer un nodo' : 'How to read a node';
    const locate = language === 'es' ? 'Mostrar en el lienzo' : 'Show on canvas';
    for (const query of [tour, locate, 'Show on canvas']) assert.equal(matchingTopics(topics, query)[0]?.id, 'nodes');
    const locating = topics.find((t) => t.id === 'nodes').steps.find(([, text]) => text.includes(locate));
    assert.match(locating?.[1], language === 'es' ? /varias.*selecciona una.*conector/ : /several.*select one.*socket/);
    assert.match(lesson('nodes'), /Encode Inputs.*Generate Image/);
    assert.match(lesson('nodes'), /Crop.*Resize.*Create Block.*Configure Interface.*Save as new Block.*Saved Blocks/);
    assert.match(lesson('mask'), /Edit mask.*Mask.*Alpha mask/);
    assert.match(lesson('references'), /Control Map.*Canny Edge Detection.*Control Image/);
    assert.match(lesson('references'), /Adapter Stack.*IP-Adapter Embeddings/);
    assert.match(lesson('adapters'), /Adapter Stack.*Lora.*LoRA adapters.*Previous LoRAs/);
  }
});

test('Magic Prompt and selection lead to distinct walkthroughs in both languages', () => {
  for (const language of ['en', 'es']) {
    const topics = localizedGuides(language);
    const prompts = matchingTopics(topics, 'Magic Prompt');
    assert.deepEqual(
      prompts.map((t) => t.id),
      ['magic-prompt'],
    );
    const selections = matchingTopics(topics, 'Magic Select');
    assert.equal(selections[0].id, 'mask');
    assert.ok(!selections.some(({ id }) => id === 'magic-prompt'));
    for (const [query, id] of [
      ['Continue editing', 'continue-editing'],
      ['Version history', 'continue-editing'],
      ['draw sketch', 'source-guides'],
      ['create outline', 'source-guides'],
      ['reset region', 'mask'],
      ['track a region', 'video'],
      ['beats and cues', 'audio'],
    ]) {
      assert.equal(matchingTopics(topics, query)[0]?.id, id, language + ' ' + query);
    }
    const labels = (topic) => topic.steps.flat().join(' ');
    assert.match(labels(prompts[0]), /Use Custom memory.*Preview.*Regenerate.*Apply prompt.*Restore original/);
    assert.match(labels(topics.find((t) => t.id === 'continue-editing')), /Use as source.*Open new edit/);
  }
  const spanish = localizedGuides('es');
  assert.equal(matchingTopics(spanish, 'mascara')[0].id, 'mask');
  assert.equal(matchingTopics(spanish, 'historial de versiones')[0].id, 'continue-editing');
  assert.equal(matchingTopics(spanish, 'mejorar el prompt')[0].id, 'magic-prompt');
});

test('exact titles and actions precede aliases and passing mentions without mixing unrelated steps', () => {
  const tutorial = {
    id: 'demo',
    group: 'Tutorials',
    title: 'Choose a view',
    summary: 'Test a local filter.',
    steps: [
      ['Filter', 'Set the resolution.'],
      ['Preview', 'Check the sound.'],
    ],
    terms: ['local pixels'],
  };
  const exact = { ...tutorial, id: 'exact', title: 'Local pixels' };
  const mention = { ...tutorial, id: 'mention', title: 'Inspect local pixels', terms: [] };
  const stage = {
    id: 'stage-views',
    group: 'Node reference',
    title: 'Custom views',
    summary: 'Apply a filter.',
    steps: [
      ['Filter', 'Change the colour.'],
      ['Detail', 'View the original image.'],
    ],
    actionAliases: [['Monochrome'], ['Local pixels']],
  };
  const topics = [mention, tutorial, stage, exact];
  const results = matchingTopics(topics, 'LoCaL-PIXELS');
  assert.deepEqual(
    results.map((t) => t.id),
    ['exact', 'stage-views', 'demo', 'mention'],
  );
  assert.equal(results[1].matchedAction, 'Detail');
  assert.equal(results[1].matchedActionIndex, 1);
  assert.deepEqual(results[1].actionAliases[0], ['Local pixels']);
  assert.deepEqual(stage.actionAliases[0], ['Monochrome']);
  assert.equal(matchingTopics([stage], 'views detail')[0]?.matchedAction, 'Detail');
  assert.deepEqual(matchingTopics(topics, 'resolution sound'), []);
  assert.deepEqual(matchingTopics(topics, 'colour original'), []);
  assert.deepEqual(matchingTopics(topics, 'monochrome pixels'), []);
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
  for (const query of ['soft focus', 'SoftFocus', '  BLUR  ', '海岸', 'original pixels', 'filters blur']) {
    assert.deepEqual(
      matchingTopics(topics, query).map((topic) => topic.title),
      ['Custom filters'],
    );
  }
  assert.deepEqual(matchingTopics(topics, 'hidden alias'), []);
  assert.equal(matchingTopics(topics, '海岸')[0].steps[0][0], 'Preserve');
  assert.equal(topics[0].steps[0][0], 'Blur');
});

test('every published action can be found by name in each guide language', () => {
  const catalog = JSON.parse(readFileSync(new URL('../../MoDiff/modiff/visual_node_catalog.v1.json', import.meta.url)));
  const matches = catalog.stages.map((stage) => ({
    stage,
    choices: stage.modes.map((mode) => ({ mode, definition: {} })),
  }));
  for (const language of ['en', 'es']) {
    const reference = stageTopics(matches, language);
    const topics = [...localizedGuides(language), ...reference];
    for (const stage of reference) {
      for (const [index, [label]] of stage.steps.entries()) {
        const result = matchingTopics(topics, label).find(({ id }) => id === stage.id);
        assert.ok(result, language + ' ' + label);
        if (label === stage.title) continue;
        assert.equal(result.matchedAction, label);
        assert.equal(result.matchedActionIndex, index);
      }
    }
    assert.equal(matchingTopics(topics, 'IPAdapter')[0]?.id, 'stage-adapter-stack');
    assert.equal(matchingTopics(topics, 'K Sampler')[0]?.matchedAction, 'Text to image');
    assert.deepEqual(
      matchingTopics(topics, 'Magic Prompt').map((topic) => topic.id),
      ['magic-prompt'],
    );
  }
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
