import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';

for (const origin of ['saved workflow', 'fresh starter']) {
  test('all eight audio guidance tools author real assets in a ' + origin, async ({ page, request }, info) => {
    test.setTimeout(320000);
    test.skip(process.env.MODIFF_NODE_UX_ISOLATED !== '1', 'Uses isolated diagnostics');
    const root = process.env.MODIFF_BACKEND_ROOT ?? path.resolve('../MoDiff');
    const py =
      process.env.MODIFF_BACKEND_PYTHON ??
      path.join(root, process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python');
    const codec = execFileSync(py, ['-c', 'import imageio_ffmpeg;print(imageio_ffmpeg.get_ffmpeg_exe())'], {
      encoding: 'utf8',
    }).trim();
    const source = info.outputPath('source-guidance.wav'),
      layer = info.outputPath('sound-layer.wav'),
      picture = info.outputPath('linked-picture.mp4');
    for (const [file, signal] of [
      [source, 'aevalsrc=0.34*sin(2*PI*220*t)|0.28*sin(2*PI*440*t):s=16000:d=2'],
      [layer, 'sine=frequency=880:sample_rate=16000:duration=1'],
    ]) {
      execFileSync(codec, ['-v', 'error', '-f', 'lavfi', '-i', signal!, '-y', file!]);
    }
    execFileSync(codec, [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=size=96x64:rate=12:duration=2',
      '-c:v',
      'libx264',
      '-y',
      picture,
    ]);
    const example = path.join(root, 'data/graphs/studio/builtin-audio-operation/audio-trim.json');
    const doc = JSON.parse(readFileSync(example, 'utf8'));
    let id = doc.nodes.find(
      (node: { data: { module: string; action: string } }) =>
        node.data.module === 'modules.Audio' && node.data.action === 'Load',
    ).id;
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await expect(page.getByTestId('startup-workspace-gate')).toHaveCount(0, { timeout: 120000 });
    await expect(page.getByRole('button', { name: 'Node library', exact: true })).toBeVisible({ timeout: 120000 });
    const launch = page.getByTestId('task-launcher');
    if (await launch.isVisible()) await launch.getByRole('button', { name: 'Close', exact: true }).click();
    if (origin === 'saved workflow') {
      await page.evaluate(
        async (content) => {
          const { openWorkflowFile } = await import('/src/workflow/readWorkflowJson.ts');
          const { useSettingsStore } = await import('/src/stores/useSettingsStore.ts');
          const { useStudioStore } = await import('/src/stores/useStudioStore.ts');
          const opened = await openWorkflowFile(
            new File([content], 'audio-trim.json', { type: 'application/json' }),
            useSettingsStore.getState().edgeType,
            useStudioStore.getState().createWorkflowTab,
          );
          if (!opened) throw new Error('The saved audio workflow could not be opened.');
        },
        readFileSync(example, 'utf8'),
      );
    } else {
      const result = await request.post(
        (process.env.MODIFF_LIVE_BACKEND_URL ?? 'http://127.0.0.1:8088') + '/operations/starter',
        { data: { pipelineClass: 'AceStepPipeline', task: 'audio_repaint' } },
      );
      expect(result.ok(), await result.text()).toBeTruthy();
      id = await page.evaluate(
        async (raw) => {
          const { useFlowStore } = await import('/src/stores/useFlowStore.ts');
          const { useNodesStore } = await import('/src/stores/useNodeStore.ts');
          const { parseOperationStarter } = await import('/src/workflow/operationStarterRequest.ts');
          const { createWorkflowDraft } = await import('/src/workflow/workflowDraft.ts');
          const { prepareWorkflowForManualInsertion } = await import('/src/studio/manualGraphInsertion.ts');
          const registry = useNodesStore.getState();
          const starter = parseOperationStarter(raw, 'AceStepPipeline', 'audio_repaint', registry.operationContracts);
          const { graph } = createWorkflowDraft(starter, registry.nodesRegistry);
          prepareWorkflowForManualInsertion();
          useFlowStore.getState().replaceGraph(graph);
          return graph.nodes.find((n) => n.data.module === 'modules.Audio' && n.data.action === 'Load')!.id;
        },
        await result.json(),
      );
    }
    const card = page.locator('.react-flow__node[data-id="' + id + '"]');
    const fileInput = card.locator('input[type=file]');
    await expect(fileInput).toBeEnabled({ timeout: 30_000 });
    await fileInput.setInputFiles(source);
    await card.getByRole('button', { name: 'Edit audio' }).click();
    const dialog = page.getByRole('dialog', { name: 'Edit audio' });
    const btn = (name: string) => dialog.getByRole('button', { name, exact: true });
    const tool = async (name: string) => {
      await dialog
        .getByRole('navigation', { name: 'Source guidance tools' })
        .getByRole('button', { name, exact: true })
        .click();
    };
    const upload = async (label: string, file: string) => {
      const pick = page.waitForEvent('filechooser');
      await btn(label).click();
      await (await pick).setFiles(file);
    };
    await expect(dialog.getByLabel('Window length (s)')).toBeVisible({ timeout: 90000 });
    await tool('Layer sounds');
    await btn('Sound layers').click();
    await upload('Place sound at playhead', layer);
    await expect(dialog.getByRole('checkbox', { name: 'Lock timing and level' })).toBeVisible();
    await tool('Isolate a sound');
    await upload('Import isolated track', layer);
    await expect(dialog.getByRole('slider', { name: 'Passage playhead' })).toBeVisible();
    await dialog.getByRole('slider', { name: 'Passage playhead' }).press('ArrowRight');
    await btn('Play passage').click();
    await expect(btn('Pause')).toBeVisible();
    await btn('Pause').click();
    await tool('Melody');
    await btn('Melody source').click();
    await page.getByRole('option', { name: 'Enter notes', exact: true }).click();
    await btn('Add note at playhead').click();
    await expect(dialog.getByLabel('MIDI pitch')).toHaveValue('60');
    await tool('Beats and cues');
    await btn('Place beat').click();
    await expect(dialog.getByLabel('Cue label')).toHaveValue('Beat 1');
    await btn('Find onsets in this window').click();
    await expect(dialog.getByRole('status').filter({ hasText: 'candidate onsets' })).toBeVisible();
    await tool('Repaint a passage');
    await btn('Add repaint passage').click();
    await dialog.getByLabel('Repaint instruction').fill('Soften this diagnostic tone');
    await tool('Music reference');
    await btn('Use this recording').click();
    await tool('Repair speech');
    await btn('Mark phrase at playhead').click();
    await dialog.getByLabel('Phrase', { exact: true }).fill('Test phrase');
    await tool('Sound to picture');
    await upload('Link picture clip', picture);
    await expect(dialog.getByLabel('Sound ends in picture (s)')).toHaveValue('2');
    // A failed or in-flight file choice must never apply the fallback recording.
    const apply = btn('Apply to source');
    const preview = btn('Preview edit');
    await page.route(
      '**/file',
      (route) => route.fulfill({ status: 503, json: { error: 'Diagnostic upload interruption' } }),
      { times: 1 },
    );
    await upload('Import sound take', layer);
    await expect(btn('Keep current draft')).toBeVisible();
    await expect(apply).toBeDisabled();
    await expect(preview).toBeDisabled();
    await btn('Keep current draft').click();
    await expect(preview).toBeEnabled();
    const holdUpload = async () => {
      let release!: () => void;
      const gate = new Promise<void>((done) => {
        release = done;
      });
      await page.route(
        '**/file',
        async (route) => {
          await gate;
          await route.continue().catch(() => {});
        },
        { times: 1 },
      );
      return release;
    };
    const release = await holdUpload();
    await upload('Import sound take', layer);
    await expect(preview).toBeDisabled();
    await expect(apply).toBeDisabled();
    release();
    await expect(
      dialog.locator('[data-audio-tool="audio-foley"]').getByText('sound-layer.wav', { exact: true }),
    ).toBeVisible();
    const saved = page.waitForResponse(
      (r) => r.url().includes('/media/source-edit') && r.request().method() === 'POST',
    );
    await btn('Preview edit').click();
    const response = await saved;
    expect(response.ok(), await response.text()).toBeTruthy();
    const revision = await response.json();
    expect(Object.keys(revision.outputs)).toEqual(
      expect.arrayContaining(['selected_sound', 'melody_audio', 'reference_audio', 'edited_speech', 'sound_layer']),
    );
    expect(revision.audioGuides.melody_notes[0].pitch).toBe(60);
    expect(revision.audioGuides.repaint_ranges[0].instruction).toBe('Soften this diagnostic tone');
    expect(revision.recipe.cues[0].time).toBe(0);
    const importedHash = createHash('sha256').update(readFileSync(layer)).digest('hex');
    expect(revision.recipe.audioGuidance.foley.file).toBe('@data/source-originals/' + importedHash + '.wav');
    await expect(dialog.getByText('Picture with timed sound layer', { exact: true })).toBeVisible();
    await btn('Apply to source').click();
    await expect(dialog).toHaveCount(0);
    await card.getByRole('button', { name: 'Edit audio' }).click();
    await tool('Repair speech');
    await expect(dialog.getByLabel('Phrase', { exact: true })).toHaveValue('Test phrase');
    await tool('Sound to picture');
    const cancelUpload = await holdUpload();
    await upload('Import sound take', source);
    await expect(apply).toBeDisabled();
    await (origin === 'saved workflow' ? btn('Cancel') : btn('Close')).click();
    cancelUpload();
    await expect(dialog).toHaveCount(0);
    await card.getByRole('button', { name: 'Edit audio' }).click();
    await tool('Sound to picture');
    await expect(
      dialog.locator('[data-audio-tool="audio-foley"]').getByText('sound-layer.wav', { exact: true }),
    ).toBeVisible();
    await tool('Repair speech');
    await dialog.getByLabel('Phrase', { exact: true }).fill('Discarded');
    await btn('Cancel').click();
    await card.getByRole('button', { name: 'Edit audio' }).click();
    await tool('Repair speech');
    await expect(dialog.getByLabel('Phrase', { exact: true })).toHaveValue('Test phrase');
  });
}

test('a new Media Input isolates stereo and turns a clean hum into editable notes', async ({ page }, info) => {
  test.setTimeout(200000);
  test.skip(process.env.MODIFF_NODE_UX_ISOLATED !== '1', 'Uses isolated diagnostics');
  const root = process.env.MODIFF_BACKEND_ROOT ?? path.resolve('../MoDiff');
  const py =
    process.env.MODIFF_BACKEND_PYTHON ??
    path.join(root, process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python');
  const codec = execFileSync(py, ['-c', 'import imageio_ffmpeg;print(imageio_ffmpeg.get_ffmpeg_exe())'], {
    encoding: 'utf8',
  }).trim();
  const source = info.outputPath('stereo-tone.wav');
  execFileSync(codec, [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'aevalsrc=0.28*sin(2*PI*440*t)+0.1*sin(2*PI*240*t)|0.28*sin(2*PI*440*t)-0.1*sin(2*PI*240*t):s=16000:d=1',
    '-y',
    source,
  ]);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Node library', exact: true })).toBeVisible({ timeout: 120000 });
  const launcher = page.getByTestId('task-launcher');
  if (await launcher.isVisible()) await launcher.getByRole('button', { name: 'Close', exact: true }).click();
  const id = await page.evaluate(async () => {
    const { useFlowStore } = await import('/src/stores/useFlowStore.ts');
    const { useNodesStore } = await import('/src/stores/useNodeStore.ts');
    const { createNodeFromRegistry } = await import('/src/workflow/nodeFactory.ts');
    const { prepareWorkflowForManualInsertion } = await import('/src/studio/manualGraphInsertion.ts');
    const node = createNodeFromRegistry('modules.MediaSource.ReadLocalMedia', useNodesStore.getState().nodesRegistry, {
      x: 30,
      y: 80,
    })!;
    prepareWorkflowForManualInsertion();
    useFlowStore.getState().replaceGraph({ nodes: [node], edges: [] });
    return node.id;
  });
  const card = page.locator('.react-flow__node[data-id="' + id + '"]');
  const fileInput = card.locator('input[type=file]');
  await expect(fileInput).toBeEnabled({ timeout: 30_000 });
  await fileInput.setInputFiles(source);
  await card.getByRole('button', { name: 'Edit audio', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit audio' });
  const button = (name: string) => dialog.getByRole('button', { name, exact: true });
  await button('Isolate a sound').click();
  await button('Isolate from stereo field').click();
  await page.getByRole('option', { name: 'Center sound shared by both channels' }).click();
  await button('Melody').click();
  await button('Melody source').click();
  await page.getByRole('option', { name: 'Detect notes in a hum' }).click();
  const save = page.waitForResponse((r) => r.url().includes('/media/source-edit') && r.request().method() === 'POST');
  await button('Preview edit').click();
  const response = await save;
  expect(response.ok(), await response.text()).toBeTruthy();
  const revision = await response.json();
  expect(revision.audioGuides.melody_notes[0].pitch).toBe(69);
  expect(revision.outputs.remaining_sound).toBeTruthy();
  await expect(dialog.getByText('Mix without the selected sound', { exact: true })).toBeVisible();
  await button('Apply to source').click();
  await expect(dialog).toHaveCount(0);
  await card.getByRole('button', { name: 'Edit audio', exact: true }).click();
  await button('Melody').click();
  await expect(dialog.getByLabel('MIDI pitch')).toHaveValue('69');
  const notesView = info.outputPath('editable-notes.png');
  await page.screenshot({ path: notesView });
  await info.attach('editable-notes', { path: notesView, contentType: 'image/png' });
});
