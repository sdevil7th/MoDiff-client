import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { test } from 'node:test';
import { basename, dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Linter } from 'eslint';
import globals from 'globals';
import { loadTemplateRuntime } from './template-gallery-harness.mjs';
import {
  applyGalleryTemplate,
  argsForTemplateInputs,
  acquireRunnerLock,
  backendProcessEnv,
  clearRuntimeBetweenRuns,
  withCompletedOutputGraph,
  completedVideoExport,
  terminalGalleryMedia,
  assertTerminalGalleryBytes,
  createGalleryBrowserSessionGuard,
  executionReceiptForProvenance,
  executionReceiptsForRun,
  ensureFrontend,
  expectedOutputContractForCapture,
  failureMessageForRun,
  formOverridesForTemplate,
  galleryCaptureOperationTimeoutMs,
  preferredOutputRoleForTemplate,
  runtimeFingerprintForProvenance,
  galleryGenerateInvocation,
  galleryRunExitCode,
  installEphemeralGalleryStorage,
  isGalleryBrowserLifecycleFailure,
  isGalleryInfrastructureFailure,
  orderTemplatesForRuntimeReuse,
  parseArgs,
  prepareRuntimeForTemplate,
  requireAppDownloadsIdle,
  verifyRequestedResourceSettings,
  runWithGalleryBrowserRecovery,
  shouldPrepareRuntimeForTemplate,
  taskProgressFingerprint,
  templateQualificationArgs,
  waitForQueueIdle,
  waitForTaskTerminal,
} from './template-gallery-runner.mjs';
import {
  copyOutput,
  destinationStem,
  expertFallbackResourceOverrides,
  extensionForCampaignOutput,
  fixtureOverrides,
  isCampaignImagePayload,
  isCampaignSkeletonRunnable,
  parseCampaignArgs,
  qualityBlockedWorkflowsFromResearch,
} from './review-generation-campaign.mjs';
import {
  assertRetainedExecutionIdentity,
  retainedGalleryMediaFiles,
  retainedTemplateBinding,
} from './template-gallery-repair-contract.mjs';
import { canonicalGraphIdentity, stableStringify } from './live-proof-provenance.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const portablePath = (value) => value.split(sep).join('/');
// Unit tests check fixture selection without requiring local review media.
const availableFixtureOverrides = (workflowId, media) => fixtureOverrides(workflowId, media, () => true);
const fetchWithoutRunReceipt = (url) =>
  String(url).includes('/runs/') ? Promise.resolve(new Response(null, { status: 404 })) : fetch(url);

test('Gallery backend launch preserves operator settings and leaves SDK selection to Python', () => {
  for (const environment of [
    {},
    { MODIFF_RUNTIME_PROFILE: 'cpu' },
    { MODIFF_RUNTIME_PROFILE: 'amd-instinct-rocm-linux' },
    {
      MODIFF_RUNTIME_PROFILE: 'amd-rocm-linux',
      ROCM_PATH: '/operator/sdk',
      LD_LIBRARY_PATH: '/operator/sdk/lib',
      TORCH_ROCM_AOTRITON_ENABLE_EXPERIMENTAL: '0',
      PYTORCH_HIP_ALLOC_CONF: '',
    },
  ]) {
    assert.deepEqual(backendProcessEnv(Object.freeze(environment)), { ...environment, PYTHONUNBUFFERED: '1' });
  }
});

function retainedRepairFixture() {
  const settings = { mode: 'text_to_image', modelType: 'ExamplePipeline', prompt: 'original brief', seed: 73 };
  const template = { id: 'original_template' };
  const revision = 'original-model-revision';
  const runtime = {
    lockedSettingsForTemplate: () => ({ ...settings }),
    promptSettingsHash: () => `prompt:${stableStringify(settings)}`,
    templateLockHash: (_template, modelRevision = 'catalog') =>
      `template:${modelRevision}:${stableStringify(settings)}`,
  };
  const apiGraphSnapshot = {
    nodes: { denoise: { module: 'modules.Diffusers', action: 'Denoise', params: { seed: { value: 73 } } } },
    paths: [['denoise']],
  };
  const graph = canonicalGraphIdentity(apiGraphSnapshot);
  const original = {
    taskId: 'original-task',
    capturedAt: '2026-10-06T12:00:00.000Z',
    template: {
      id: template.id,
      lockedSettings: { ...settings },
      promptSettingsHash: runtime.promptSettingsHash(template),
      catalogTemplateLockHash: runtime.templateLockHash(template),
      resolvedTemplateLockHash: runtime.templateLockHash(template, revision),
    },
    models: { revisionLock: revision },
    graphHash: graph.hash,
    graph,
    inputs: { items: [] },
  };
  const output = { taskId: original.taskId, templateId: template.id, formSnapshot: { ...settings }, apiGraphSnapshot };
  const events = [
    { type: 'executed', task_id: original.taskId, node: 'denoise', status: 'succeeded', hasChanged: true },
    { type: 'graph_completed', task_id: original.taskId },
    { type: 'task_completed', task_id: original.taskId },
  ];
  return {
    runtime,
    template,
    original,
    output,
    run: { taskId: original.taskId },
    events,
    inputArtifacts: [],
    settings,
  };
}

test('retained proof repair preserves original template and capture identities after exact recipe corroboration', () => {
  const fixture = retainedRepairFixture();
  assert.deepEqual(retainedTemplateBinding(fixture), {
    ...fixture.original.template,
    capturedAt: fixture.original.capturedAt,
  });
});

test('retained proof repair rejects changed creator defaults before relabelling a historical graph', () => {
  const fixture = retainedRepairFixture();
  fixture.settings.prompt = 'a different creative brief';
  assert.throws(() => retainedTemplateBinding(fixture), /creator setting prompt changed/);
});

test('equal retained settings cannot establish parity for a changed workflow admission', () => {
  const fixture = retainedRepairFixture();
  fixture.original.template.catalogTemplateLockHash = 'legacy-template-admission';
  assert.throws(() => retainedTemplateBinding(fixture), /catalogTemplateLockHash differs/);
});

test('retained hashes alone cannot hide different submitted graph contents or consumed values', () => {
  const graphFixture = retainedRepairFixture();
  graphFixture.output.apiGraphSnapshot.nodes.denoise.params.seed.value = 999;
  assert.throws(() => retainedTemplateBinding(graphFixture), /executed graph does not match/);
  const formFixture = retainedRepairFixture();
  formFixture.output.formSnapshot.seed = 999;
  assert.throws(() => retainedTemplateBinding(formFixture), /consumed form setting seed differs/);
});

test('retained proof repair rejects mismatched tasks and missing executed-node receipts', () => {
  const taskFixture = retainedRepairFixture();
  taskFixture.run.taskId = 'another-task';
  assert.throws(() => retainedTemplateBinding(taskFixture), /do not identify the retained task/);
  const eventFixture = retainedRepairFixture();
  eventFixture.events = eventFixture.events.filter((event) => event.type !== 'executed');
  assert.throws(() => retainedTemplateBinding(eventFixture), /execution receipt is missing for graph node/);
});

test('retained proof repair correlates original pinned media, allowing only proven source bindings', () => {
  const fixture = retainedRepairFixture();
  fixture.settings.sourceVideo = '';
  fixture.original.template = {
    ...fixture.original.template,
    lockedSettings: { ...fixture.settings },
    promptSettingsHash: fixture.runtime.promptSettingsHash(fixture.template),
    catalogTemplateLockHash: fixture.runtime.templateLockHash(fixture.template),
    resolvedTemplateLockHash: fixture.runtime.templateLockHash(fixture.template, fixture.original.models.revisionLock),
  };
  fixture.output.formSnapshot.sourceVideo = 'retained-video';
  fixture.inputArtifacts = [
    { role: 'source_video', path: 'retained-video', contentHash: 'sha256:original', byteSize: 5 },
  ];
  fixture.original.inputs.items = [{ ...fixture.inputArtifacts[0] }];
  assert.equal(retainedTemplateBinding(fixture).capturedAt, fixture.original.capturedAt);
  fixture.inputArtifacts[0].contentHash = 'sha256:replacement';
  assert.throws(() => retainedTemplateBinding(fixture), /input media does not match/);
});

test('retained proof repair requires the original authority instead of recovering it from current hashes', () => {
  const fixture = retainedRepairFixture();
  fixture.original = null;
  assert.throws(() => retainedTemplateBinding(fixture), /original template locked settings are missing/);
});

test('repeat retained-media discovery excludes repair backups, sidecars and directories and preserves item order', () => {
  const mediaDir = mkdtempSync(resolve(tmpdir(), 'modiff-repair-media-discovery-'));
  const base = 'high_quality.run1';
  try {
    const images = [`${base}.item10.png`, `${base}.item2.png`, `${base}.item1.webp`];
    for (const name of images) writeFileSync(resolve(mediaDir, name), 'retained-media');
    const expected = [`${base}.item1.webp`, `${base}.item2.png`, `${base}.item10.png`];
    assert.deepEqual(retainedGalleryMediaFiles(mediaDir, base), expected);
    const evidenceDir = resolve(mediaDir, 'evidence');
    mkdirSync(evidenceDir);
    mkdirSync(resolve(mediaDir, `${base}.directory.png`));
    for (const directory of [mediaDir, evidenceDir]) {
      for (const name of [
        `${base}.provenance.json`,
        `${base}.websocket-events.json.before-repair-original`,
        `${base}.before-repair-original.png`,
        `${base}.before.png`,
        `${base}.recomposed.png`,
        `${base}.debug.log`,
      ])
        writeFileSync(resolve(directory, name), 'metadata');
    }
    assert.deepEqual(retainedGalleryMediaFiles(mediaDir, base), expected);
    assert.deepEqual(retainedGalleryMediaFiles(mediaDir, base), expected);
  } finally {
    rmSync(mediaDir, { recursive: true, force: true });
  }
});

test('retained proof repair preserves reference order through indexed input roles', () => {
  const fixture = retainedRepairFixture();
  fixture.inputArtifacts = [
    { role: 'reference_image_1', contentHash: 'sha256:first', byteSize: 5 },
    { role: 'reference_image_2', contentHash: 'sha256:second', byteSize: 6 },
  ];
  fixture.original.inputs.items = structuredClone(fixture.inputArtifacts);
  assert.equal(retainedTemplateBinding(fixture).id, fixture.template.id);
  fixture.inputArtifacts = [
    { ...fixture.inputArtifacts[1], role: 'reference_image_1' },
    { ...fixture.inputArtifacts[0], role: 'reference_image_2' },
  ];
  assert.throws(() => retainedTemplateBinding(fixture), /input media does not match/);
});

test('retained proof repair forbids runtime or source substitution while permitting metadata reconstruction', () => {
  const original = {
    taskId: 'original-task',
    capturedAt: '2026-10-06T12:00:00.000Z',
    backendSourceFingerprint: 'original-source',
    backendContractFingerprint: 'original-contract',
    runtimeFingerprint: 'original-runtime',
    graphHash: 'original-graph',
    modelRevision: 'original-model',
    modelCommit: 'original-commit',
    inputArtifactsHash: 'original-inputs',
    runtime: { backendSource: { fingerprint: 'original-source', gitCommit: 'original-commit', files: ['original'] } },
    model: { repoId: 'original-model', fingerprint: 'original-artifacts' },
    models: { items: [{ repoId: 'original-model', fingerprint: 'original-artifacts' }] },
    output: {
      count: 2,
      collectionHash: 'original-output-collection',
      backendCollectionHash: 'original-backend-collection',
      items: [
        { index: 0, mediaType: 'image', encodedSha256: 'first-bytes', decodedSha256: 'first-pixels' },
        { index: 1, mediaType: 'image', encodedSha256: 'second-bytes', decodedSha256: 'second-pixels' },
      ],
    },
  };
  assert.doesNotThrow(() => assertRetainedExecutionIdentity(original, structuredClone(original)));
  assert.throws(
    () => assertRetainedExecutionIdentity(original, { ...original, runtimeFingerprint: 'current-runtime' }),
    /execution identity runtimeFingerprint/,
  );
  const replacement = structuredClone(original);
  replacement.runtime.backendSource.files = ['replacement'];
  assert.throws(() => assertRetainedExecutionIdentity(original, replacement), /original backend source inventory/);
  const wrongWeights = structuredClone(original);
  wrongWeights.model.fingerprint = 'different-artifacts';
  assert.throws(() => assertRetainedExecutionIdentity(original, wrongWeights), /original model artifact identity/);
  const differentImage = structuredClone(original);
  differentImage.output.items[0].encodedSha256 = 'unrelated-image-bytes';
  differentImage.output.items[0].decodedSha256 = 'unrelated-image-pixels';
  assert.throws(() => assertRetainedExecutionIdentity(original, differentImage), /original ordered output identities/);
  const reversedOutput = structuredClone(original);
  reversedOutput.output.items.reverse();
  reversedOutput.output.items = reversedOutput.output.items.map((item, index) => ({ ...item, index }));
  assert.throws(() => assertRetainedExecutionIdentity(original, reversedOutput), /original ordered output identities/);
  const missingOriginalBytes = structuredClone(original);
  delete missingOriginalBytes.output.items[0].encodedSha256;
  assert.throws(
    () => assertRetainedExecutionIdentity(missingOriginalBytes, structuredClone(missingOriginalBytes)),
    /requires the original ordered output identities/,
  );
});

test('gallery capture and resume paths have no unresolved variables', () => {
  const messages = new Linter().verify(readFileSync(resolve(ROOT, 'scripts/template-gallery-runner.mjs'), 'utf8'), {
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: { ...globals.node, ...globals.browser } },
    rules: { 'no-undef': 'error' },
  });
  assert.deepEqual(
    messages.map(({ line, message }) => ({ line, message })),
    [],
  );
});

test('campaign keeps raw executions out of the human-review shortlist', () => {
  const destination = destinationStem('AnimateDiffPipeline:text_to_video');
  assert.match(portablePath(destination), /review-pending\/raw-campaign\/AnimateDiffPipeline__text_to_video\//);
});

test('campaign excludes workflows whose reviewed research dossier marks quality blocked', () => {
  const blocked = qualityBlockedWorkflowsFromResearch([
    {
      kind: 'generation_recipe_research',
      workflowId: 'CogView4Pipeline:text_to_image',
      status: 'quality_blocked_bounded_attempts_exhausted',
    },
    {
      kind: 'generation_recipe_research',
      workflowId: 'ReadyPipeline:text_to_image',
      status: 'researched_one_attempt_authorized',
    },
    {
      kind: 'unrelated_document',
      workflowId: 'IgnoredPipeline:text_to_image',
      status: 'quality_blocked',
    },
  ]);

  assert.deepEqual([...blocked], ['CogView4Pipeline:text_to_image']);
});

test('campaign refuses generic two-second audio fixtures for showcase workflows', () => {
  assert.throws(
    () => fixtureOverrides('ExampleAudioPipeline:audio_variation', [{ field: 'sourceAudio', minimumCount: 1 }]),
    /reviewed workflow-specific sourceAudio fixture/,
  );
  const reviewedFixture = resolve(
    process.env.MODIFF_BACKEND_DIR || resolve(ROOT, '..', 'MoDiff'),
    'web',
    'template-gallery',
    'ace_step_text_to_audio.current.wav',
  );
  const overrides = availableFixtureOverrides('AceStepAudioPipeline:audio_variation', [
    { field: 'sourceAudio', minimumCount: 1 },
  ]);
  assert.equal(overrides.sourceAudio, reviewedFixture);
  assert.throws(
    () =>
      fixtureOverrides(
        'AceStepAudioPipeline:audio_variation',
        [{ field: 'sourceAudio', minimumCount: 1 }],
        () => false,
      ),
    /reviewed workflow-specific sourceAudio fixture/,
  );
});

test('image upscaling uses its detailed provenance-tracked low-resolution fixture', () => {
  const overrides = availableFixtureOverrides('SpandrelImageUpscale:image_upscale', [
    { field: 'referenceImages', minimumCount: 1 },
  ]);
  assert.equal(overrides.referenceImages.length, 1);
  assert.match(
    portablePath(overrides.referenceImages[0]),
    /input-fixtures\/upscaling\/aura-rain-stop-lowres-q72\.jpg$/,
  );
});

test('Sana Sprint editing uses the reviewed full-resolution AuraFlow source', () => {
  const overrides = availableFixtureOverrides('SanaSprintPipeline:edit_image', [
    { field: 'referenceImages', minimumCount: 1 },
  ]);
  assert.equal(overrides.referenceImages.length, 1);
  assert.match(
    portablePath(overrides.referenceImages[0]),
    /AuraFlowPipeline__text_to_image\/campaign-auraflowpipeline__text_to_image-gpu-v1\.png$/,
  );
});

test('SmolVLM image understanding uses the user-approved detailed AuraFlow source', () => {
  const overrides = availableFixtureOverrides('HuggingFaceImageTextToTextModel:image_to_text', [
    { field: 'referenceImages', minimumCount: 1 },
  ]);
  assert.equal(overrides.referenceImages.length, 1);
  assert.match(
    portablePath(overrides.referenceImages[0]),
    /AuraFlowPipeline__text_to_image\/campaign-auraflowpipeline__text_to_image-gpu-v1\.png$/,
  );
});

test('JoyAI editing uses the shortlisted native violin workshop source', () => {
  const overrides = availableFixtureOverrides('JoyImageEditPipeline:edit_image', [
    { field: 'referenceImages', minimumCount: 1 },
  ]);
  assert.equal(overrides.referenceImages.length, 1);
  assert.match(
    portablePath(overrides.referenceImages[0]),
    /JoyImageEditPipeline__text_to_image\/campaign-joyimageeditpipeline__text_to_image-gpu-v1\.webp$/,
  );
});

test('OmniGen editing uses the reviewed full-resolution LongCat tram source', () => {
  const overrides = availableFixtureOverrides('OmniGenPipeline:edit_image', [
    { field: 'referenceImages', minimumCount: 1 },
  ]);
  assert.equal(overrides.referenceImages.length, 1);
  assert.match(
    portablePath(overrides.referenceImages[0]),
    /LongCatImagePipeline__text_to_image\/campaign-longcatimagepipeline__text_to_image-gpu-v1\.png$/,
  );
});

test('OmniGen multi-reference generation preserves both reviewed source roles in order', () => {
  const overrides = availableFixtureOverrides('OmniGenPipeline:multi_image_reference_edit', [
    { field: 'referenceImages', minimumCount: 2 },
  ]);
  assert.equal(overrides.referenceImages.length, 2);
  assert.match(
    portablePath(overrides.referenceImages[0]),
    /QwenImageModularPipeline__text_to_image\/campaign-qwenimagemodularpipeline__text_to_image-gpu-v1\.png$/,
  );
  assert.match(
    portablePath(overrides.referenceImages[1]),
    /FluxSchnellPipeline__text_to_image__gguf_q4_0\/campaign-fluxschnellpipeline__text_to_image__gguf_q4_0-gpu-v1\.webp$/,
  );
});

test('video upscaling uses its motion-rich provenance-tracked low-resolution fixture', () => {
  const overrides = availableFixtureOverrides('SpandrelVideoUpscale:video_upscale', [
    { field: 'sourceVideo', minimumCount: 1 },
  ]);
  assert.match(portablePath(overrides.sourceVideo), /input-fixtures\/upscaling\/sana-greenhouse-motion-lowres\.mp4$/);
});

test('reviewed media selection fails closed when a required local source is missing', () => {
  for (const workflowId of [
    'SpandrelImageUpscale:image_upscale',
    'SanaSprintPipeline:edit_image',
    'HuggingFaceImageTextToTextModel:image_to_text',
    'JoyImageEditPipeline:edit_image',
    'OmniGenPipeline:edit_image',
    'OmniGenPipeline:multi_image_reference_edit',
    'SpandrelVideoUpscale:video_upscale',
  ]) {
    const field = workflowId.startsWith('SpandrelVideo') ? 'sourceVideo' : 'referenceImages';
    assert.throws(
      () => fixtureOverrides(workflowId, [{ field, minimumCount: 1 }], () => false),
      /requires the reviewed workflow-specific/,
    );
  }
  assert.throws(
    () =>
      fixtureOverrides(
        'OmniGenPipeline:multi_image_reference_edit',
        [{ field: 'referenceImages', minimumCount: 2 }],
        (path) => path.includes('QwenImageModularPipeline'),
      ),
    /requires the reviewed workflow-specific referenceImages fixture/,
  );
});

test('gallery runner waits for the same background graph finalizer after a caller timeout', async () => {
  const calls = [];
  let evaluateCount = 0;
  const page = {
    evaluate: async (_callback, payload) => {
      evaluateCount += 1;
      calls.push({ type: 'evaluate', payload });
      if (evaluateCount === 1) {
        throw new Error(
          'Graph preparation is still running after 120000 ms. It will continue in the background; retry Queue when the graph is ready.',
        );
      }
      return { status: 'complete', message: 'Graph ready.' };
    },
    waitForFunction: async (_callback, _argument, options) => {
      calls.push({ type: 'waitForFunction', options });
    },
  };

  await applyGalleryTemplate(page, 'ltx_video_text_to_video', { numFrames: 9 }, 240_000);

  assert.deepEqual(calls, [
    {
      type: 'evaluate',
      payload: {
        selectedTemplateId: 'ltx_video_text_to_video',
        selectedFormOverrides: { numFrames: 9 },
      },
    },
    { type: 'waitForFunction', options: { timeout: 240_000 } },
    { type: 'evaluate', payload: undefined },
  ]);
});

test('gallery runner does not reinterpret an operation-context cancellation as a graph timeout', async () => {
  const page = {
    evaluate: async () => {
      throw new Error('WorkflowOperationCancelledError: The workflow changed before this operation completed.');
    },
    waitForFunction: async () => {
      throw new Error('unexpected wait');
    },
  };

  await assert.rejects(
    () => applyGalleryTemplate(page, 'qwen_low_vram_product_concept'),
    /WorkflowOperationCancelledError/,
  );
});

test('gallery:run forwards npm arguments directly to the targeted app runner', () => {
  const packageJson = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8'));
  assert.equal(packageJson.scripts['gallery:run'], 'node scripts/template-gallery-runner.mjs');
});

test('review campaign names fetched WebP bytes from the response MIME type', () => {
  assert.equal(
    extensionForCampaignOutput(
      { displayType: 'image' },
      'http://127.0.0.1:8088/file?file=%40data%2Fstudio%2Foutputs%2Frun-output.webp',
      'image/webp; charset=binary',
    ),
    '.webp',
  );
});

test('review campaign writes extensionless Studio image output with its fetched WebP extension', async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'modiff-review-campaign-'));
  try {
    const bytes = Buffer.alloc(8_192);
    bytes.write('RIFF', 0, 'ascii');
    bytes.write('WEBP', 8, 'ascii');
    const output = {
      url: `data:image/webp;base64,${bytes.toString('base64')}`,
      displayType: 'image',
      taskId: 'task-webp',
    };
    const page = { evaluate: async () => output };

    const { filePath } = await copyOutput(
      page,
      { taskId: 'task-webp', startedAt: Date.now() },
      'http://127.0.0.1:5192',
      resolve(root, 'campaign-output'),
      'image',
      { fetchImpl: fetchWithoutRunReceipt },
    );

    assert.equal(filePath, resolve(root, 'campaign-output.webp'));
    assert.deepEqual(readFileSync(filePath), bytes);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('review campaign accepts compact native-resolution images and rejects non-image payloads', () => {
  const compactWebp = Buffer.alloc(954);
  compactWebp.write('RIFF', 0, 'ascii');
  compactWebp.write('WEBP', 8, 'ascii');
  assert.equal(isCampaignImagePayload(compactWebp), true);
  assert.equal(isCampaignImagePayload(Buffer.from('backend error: model unavailable')), false);
});

test('review campaign writes inline text output without treating its payload as a file suffix', async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'modiff-review-campaign-text-'));
  try {
    const text = JSON.stringify({ generated_text: 'A bounded local result.' });
    const output = {
      url: `data:text/plain,${encodeURIComponent(text)}`,
      displayType: 'text',
      taskId: 'task-text',
    };
    const page = { evaluate: async () => output };

    const { filePath } = await copyOutput(
      page,
      { taskId: 'task-text', startedAt: Date.now() },
      'http://127.0.0.1:5192',
      resolve(root, 'campaign-output'),
      'json',
      { fetchImpl: fetchWithoutRunReceipt },
    );

    assert.equal(filePath, resolve(root, 'campaign-output.txt'));
    assert.equal(readFileSync(filePath, 'utf8'), text);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('review campaign recovers a late Studio output from the authoritative run receipt', async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'modiff-review-campaign-receipt-'));
  try {
    const bytes = Buffer.alloc(8_192);
    bytes.write('RIFF', 0, 'ascii');
    bytes.write('WEBP', 8, 'ascii');
    const mediaUrl = `data:image/webp;base64,${bytes.toString('base64')}`;
    const mediaHash = `sha256:bytes:${createHash('sha256').update(bytes).digest('hex')}`;
    const runtimeFingerprint = {
      fingerprint: `sha256:${'1'.repeat(64)}`,
      resourceFingerprint: `sha256:${'2'.repeat(64)}`,
    };
    const workflowSnapshot = { nodes: [{ id: 'export' }], edges: [] };
    const fetchImpl = async (input) => {
      if (String(input) === 'http://127.0.0.1:8088/runs/task-late') {
        return new Response(
          JSON.stringify({
            task: {
              task_id: 'task-late',
              status: 'completed',
              runtimeFingerprint,
              workflow_snapshot: workflowSnapshot,
            },
            workflow_snapshot: workflowSnapshot,
            outputs: [{ url: mediaUrl, displayType: 'image', taskId: 'task-late', mediaHash }],
          }),
          { headers: { 'content-type': 'application/json' } },
        );
      }
      return fetch(input);
    };

    const result = await copyOutput(
      { evaluate: async () => ({ taskId: 'other-newer-run', url: mediaUrl, displayType: 'image' }) },
      { taskId: 'task-late', startedAt: Date.now() },
      'http://127.0.0.1:5192',
      resolve(root, 'campaign-output'),
      'image',
      { fetchImpl, outputWaitMs: 20, server: 'http://127.0.0.1:8088' },
    );

    assert.equal(result.filePath, resolve(root, 'campaign-output.webp'));
    assert.equal(result.mediaHash, mediaHash);
    assert.deepEqual(result.runtimeFingerprint, runtimeFingerprint);
    assert.match(result.workflowSnapshotHash, /^sha256:campaign-workflow-snapshot:/);
    assert.deepEqual(readFileSync(result.filePath), bytes);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('review campaign rejects a mismatched receipt, invalid snapshot or changed media before saving', async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'modiff-review-campaign-identity-'));
  const fixture = {
    task: { task_id: 'task-exact', status: 'completed' },
    workflow_snapshot: { nodes: [{ id: 'export' }], edges: [] },
    outputs: [
      {
        url: 'data:text/plain,original',
        displayType: 'text',
        taskId: 'task-exact',
        mediaHash: `sha256:bytes:${createHash('sha256').update('original').digest('hex')}`,
      },
    ],
  };
  try {
    for (const [change, message] of [
      [
        (receipt) => {
          receipt.task.task_id = 'unrelated-task';
        },
        /does not match completed task/,
      ],
      [
        (receipt) => {
          receipt.workflow_snapshot = { graph: [] };
        },
        /snapshot/,
      ],
      [
        (receipt) => {
          receipt.task.runtimeFingerprint = 'sha256:wrong';
        },
        /runtime identities/,
      ],
      [
        (receipt) => {
          receipt.outputs[0].url = 'data:text/plain,changed';
        },
        /media hash/,
      ],
    ]) {
      const receipt = structuredClone(fixture);
      change(receipt);
      await assert.rejects(
        copyOutput(
          { evaluate: async () => null },
          { taskId: 'task-exact' },
          'http://127.0.0.1:5192',
          resolve(root, 'candidate'),
          'text',
          {
            fetchImpl: (input) =>
              String(input).includes('/runs/') ? Promise.resolve(Response.json(receipt)) : fetch(input),
            outputWaitMs: 0,
          },
        ),
        message,
      );
      assert.equal(existsSync(resolve(root, 'candidate.txt')), false);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('review campaign ignores other live tasks even when no retained receipt is available', async () => {
  const output = { taskId: 'newer-task', url: 'data:text/plain,newer', displayType: 'text' };
  await assert.rejects(
    copyOutput(
      { evaluate: async () => output },
      { taskId: 'requested-task' },
      'http://127.0.0.1:5192',
      'unused-output',
      'text',
      { fetchImpl: fetchWithoutRunReceipt, outputWaitMs: 20 },
    ),
    /No studio output URL for task requested-task/,
  );
});

test('review campaign retains the video export of a control-video workflow and preserves existing bytes', async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'modiff-review-campaign-control-video-'));
  const bytes = 'retained video bytes';
  const receipt = {
    task: { task_id: 'task-video', status: 'completed' },
    outputs: [
      { taskId: 'task-video', displayType: 'video', url: `data:video/mp4,${encodeURIComponent(bytes)}` },
      { taskId: 'task-video', displayType: 'image', url: 'data:image/png,unrelated-preview' },
    ],
  };
  const capture = () =>
    copyOutput(
      { evaluate: async () => null },
      { taskId: 'task-video' },
      'http://127.0.0.1:5192',
      resolve(root, 'control-video'),
      'video',
      {
        fetchImpl: (input) =>
          String(input).includes('/runs/') ? Promise.resolve(Response.json(receipt)) : fetch(input),
      },
    );
  try {
    const result = await capture();
    assert.equal(result.filePath, resolve(root, 'control-video.mp4'));
    await assert.rejects(capture(), /Campaign output already exists/);
    assert.equal(readFileSync(result.filePath, 'utf8'), bytes);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('review campaign MIME metadata overrides a conflicting URL suffix', () => {
  assert.equal(
    extensionForCampaignOutput({ displayType: 'image' }, 'http://127.0.0.1:8088/cache/node/output/0.png', 'image/webp'),
    '.webp',
  );
});

test('review campaign falls back to URL and media-kind extensions when MIME is unknown', () => {
  assert.equal(
    extensionForCampaignOutput({ displayType: 'video' }, 'http://127.0.0.1:8088/output/result.webm', ''),
    '.webm',
  );
  assert.equal(
    extensionForCampaignOutput({ displayType: 'audio' }, 'http://127.0.0.1:8088/cache/node/output', ''),
    '.wav',
  );
  assert.equal(
    extensionForCampaignOutput({ displayType: 'text' }, 'data:text/plain,%7B%22version%22%3A%22v1.dev0%22%7D', ''),
    '.txt',
  );
});

test('review campaign never persists or consumes a permanent failure skip set', () => {
  const source = readFileSync(resolve(ROOT, 'scripts/review-generation-campaign.mjs'), 'utf8');
  assert.doesNotMatch(source, /generation-campaign-skip|loadSkipSet|rememberFailure|skipFailed/);
  assert.doesNotMatch(source, /overlayActive|overlayReady/);
  assert.match(source, /writeRetryLedger/);
});

test('review campaign does not retry an unchanged optional-runtime gate', () => {
  const source = readFileSync(resolve(ROOT, 'scripts/review-generation-campaign.mjs'), 'utf8');
  assert.doesNotMatch(source, /optional runtime gate stale/);
  assert.doesNotMatch(source, /optional runtime required[\s\S]{0,500}queueRun\(\)/i);
});

test('review campaign help and invalid options cannot accidentally start a campaign', () => {
  assert.equal(parseCampaignArgs(['--help']).help, true);
  assert.throws(() => parseCampaignArgs(['--unknown']), /Unknown campaign option/);
  assert.throws(() => parseCampaignArgs(['--max-new']), /requires a non-negative number/);
});

test('review campaign runs built-ins only after an exact opt-in', () => {
  const imageUpscale = {
    id: 'task-template:builtin-image-operations:image-upscale:v1',
    modelType: 'BuiltinImageOperation',
    mode: 'image_upscale',
  };
  assert.equal(isCampaignSkeletonRunnable(imageUpscale), false);
  assert.equal(isCampaignSkeletonRunnable(imageUpscale, { only: ['BuiltinImageOperation:image_upscale'] }), true);
  assert.equal(isCampaignSkeletonRunnable(imageUpscale, { only: ['video_upscale'] }), false);
});

test('review campaign does not invent offload for none-only execution profiles', () => {
  assert.deepEqual(expertFallbackResourceOverrides({ offloadSupport: { modes: ['none'] } }), {
    device: 'cuda:0',
    autoOffload: false,
    offloadMode: 'none',
  });
  assert.deepEqual(expertFallbackResourceOverrides({ offloadSupport: { modes: ['none', 'model_cpu'] } }), {
    device: 'cuda:0',
    autoOffload: true,
  });
});

test('review campaign clears the idle runtime before every attempted generation', () => {
  const source = readFileSync(resolve(ROOT, 'scripts/review-generation-campaign.mjs'), 'utf8');
  assert.match(source, /prepareRuntimeForTemplate/);
  assert.doesNotMatch(source, /await waitForQueueIdle/);
});

test('review campaign records a completed result before recycling its page', () => {
  const source = readFileSync(resolve(ROOT, 'scripts/review-generation-campaign.mjs'), 'utf8');
  assert.match(
    source,
    /console\.log\(`completed \$\{workflowId\}`\);[\s\S]*?writeReport\(results\);[\s\S]*?replacePage\('post-run recycle'\)/,
  );
  assert.match(source, /post-run page recycle failed after \$\{workflowId\} was durably recorded/);
});

test('gallery runner applies per-template media inputs without leaking them to sibling templates', () => {
  const args = {
    referenceImages: ['global.png'],
    templateInputMap: {
      first: { referenceImages: ['first.png'], maskImage: 'first-mask.png' },
    },
  };

  assert.deepEqual(argsForTemplateInputs(args, { id: 'first' }).referenceImages, ['first.png']);
  assert.equal(argsForTemplateInputs(args, { id: 'first' }).maskImage, 'first-mask.png');
  assert.equal(argsForTemplateInputs(args, { id: 'second' }), args);
});

test('gallery runner reuses the same byte-pinned default inputs as the product', () => {
  const base = { referenceImages: [], templateInputMap: {} };
  const audio = argsForTemplateInputs(base, { id: 'ace_step_audio_variation' });
  const outpaint = argsForTemplateInputs(base, { id: 'wan_vace_outpaint_reframe' });

  assert.match(audio.sourceAudio, /runtime-inputs[\\/]assets[\\/][0-9a-f]{64}\.wav$/);
  assert.match(outpaint.sourceVideo, /runtime-inputs[\\/]assets[\\/][0-9a-f]{64}\.mp4$/);
  assert.match(outpaint.maskVideo, /runtime-inputs[\\/]assets[\\/][0-9a-f]{64}\.mp4$/);
});

test('gallery runner resolves installer-managed default inputs from backend web', () => {
  const backendDir = mkdtempSync(resolve(tmpdir(), 'modiff-runner-backend-'));
  try {
    const bindings = JSON.parse(
      readFileSync(resolve(ROOT, 'public/template-gallery/runtime-inputs/default-input-bindings.json'), 'utf8'),
    );
    const runtimePath = bindings.ace_step_audio_variation[0].defaultAssets[0].runtimePath;
    const installedPath = resolve(backendDir, 'web', runtimePath.replace(/^\/+/, ''));
    mkdirSync(dirname(installedPath), { recursive: true });
    writeFileSync(installedPath, 'installed fixture');
    const resolvedArgs = argsForTemplateInputs(
      { backendDir, referenceImages: [], templateInputMap: {} },
      { id: 'ace_step_audio_variation' },
    );
    assert.equal(resolvedArgs.sourceAudio, installedPath);
  } finally {
    rmSync(backendDir, { recursive: true, force: true });
  }
});

test('gallery provenance recovers measurements from a queue-restored completion receipt', () => {
  const terminalTask = {
    task_id: 'task-one',
    runtimeMeasurement: {
      elapsedSeconds: 12.5,
      peakAllocatedBytes: 8_589_934_592,
    },
  };
  const recoveredEvent = {
    type: 'graph_completed',
    task_id: 'task-one',
    recovered: true,
    terminalReceipt: terminalTask,
  };

  const receipt = executionReceiptForProvenance(recoveredEvent, terminalTask);

  assert.equal(receipt.task_id, 'task-one');
  assert.deepEqual(receipt.runtimeMeasurement, terminalTask.runtimeMeasurement);
});

test('gallery provenance prefers the complete graph-completion runtime over a compact terminal task claim', () => {
  const runtimeFingerprint = {
    fingerprint: 'sha256:runtime-complete',
    packages: { python: '3.12.13', torch: '2.9.1+rocm7.2' },
    torch: { cuda_available: true, cuda_device_count: 1 },
    work_dir: '/srv/modiff/data',
    data_dir: '/srv/modiff/data',
  };

  assert.deepEqual(
    runtimeFingerprintForProvenance({
      deterministicEvent: null,
      completionEvent: { runtimeFingerprint },
      terminalTask: { runtimeFingerprint: runtimeFingerprint.fingerprint },
      output: { provenance: { runtimeFingerprint: runtimeFingerprint.fingerprint } },
    }),
    runtimeFingerprint,
  );
  assert.equal(
    runtimeFingerprintForProvenance({
      deterministicEvent: null,
      completionEvent: { runtimeFingerprint },
      terminalTask: { runtimeFingerprint: 'sha256:different-runtime' },
      output: {},
    }),
    null,
  );
});

test('gallery runner performs worker-source preflight before waiting for or submitting graphs', () => {
  const source = readFileSync(resolve(ROOT, 'scripts/template-gallery-runner.mjs'), 'utf8');
  const preflight = source.indexOf('Backend source preflight failed before generation.');
  const queueWait = source.indexOf('await waitForQueueIdle(args.server');
  assert.ok(preflight > 0);
  assert.ok(queueWait > preflight);
});

test('offline evidence repair refuses to substitute current state for a missing original backend source snapshot', () => {
  const artifactDir = mkdtempSync(resolve(tmpdir(), 'modiff-retained-proof-'));
  try {
    const mediaDir = resolve(artifactDir, 'media');
    const evidenceDir = resolve(mediaDir, 'evidence');
    mkdirSync(evidenceDir, { recursive: true });
    for (const fileName of [
      'high_quality.run1.output.json',
      'high_quality.run1.websocket-events.json',
      'high_quality.run1.nodes.json',
      'high_quality.run1.model-fingerprint.json',
      'high_quality.run1.backend-source-after.json',
    ]) {
      writeFileSync(resolve(evidenceDir, fileName), '{}\n');
    }

    const repaired = spawnSync(
      process.execPath,
      [
        resolve(ROOT, 'scripts/template-gallery-repair-evidence.mjs'),
        '--media-dir',
        mediaDir,
        '--template',
        'high_quality',
      ],
      { cwd: ROOT, encoding: 'utf8' },
    );

    assert.notEqual(repaired.status, 0);
    assert.match(repaired.stderr, /backend-source-before\.json/u);
    assert.equal(existsSync(resolve(evidenceDir, 'high_quality.run1.provenance.json')), false);
  } finally {
    rmSync(artifactDir, { recursive: true, force: true });
  }
});

test('offline evidence repair leaves every sidecar untouched when original template authority is missing', () => {
  const artifactDir = mkdtempSync(resolve(tmpdir(), 'modiff-retained-template-proof-'));
  try {
    const mediaDir = resolve(artifactDir, 'media');
    const evidenceDir = resolve(mediaDir, 'evidence');
    mkdirSync(evidenceDir, { recursive: true });
    const evidencePaths = ['backend-source-before.json'].map((name) => resolve(artifactDir, name));
    for (const suffix of ['output', 'websocket-events', 'nodes', 'model-fingerprint', 'backend-source-after']) {
      evidencePaths.push(resolve(evidenceDir, `high_quality.run1.${suffix}.json`));
    }
    for (const path of evidencePaths) writeFileSync(path, '{}\n');
    const before = evidencePaths.map((path) => readFileSync(path));
    const repaired = spawnSync(
      process.execPath,
      [
        resolve(ROOT, 'scripts/template-gallery-repair-evidence.mjs'),
        '--media-dir',
        mediaDir,
        '--template',
        'high_quality',
      ],
      { cwd: ROOT, encoding: 'utf8' },
    );
    assert.notEqual(repaired.status, 0);
    assert.match(repaired.stderr, /requires original run provenance/);
    assert.deepEqual(
      evidencePaths.map((path) => readFileSync(path)),
      before,
    );
    assert.equal(existsSync(resolve(evidenceDir, 'high_quality.run1.provenance.json')), false);
  } finally {
    rmSync(artifactDir, { recursive: true, force: true });
  }
});

test('gallery output waits can distinguish backend progress from an unchanged receipt', () => {
  const loading = {
    status: 'running',
    updated_at: 100,
    current_node: 'loader',
    progress: 20,
    node_progress: 45,
    phase: 'loading',
    message: 'Loading weights 50/219',
    current_step: 50,
    total_steps: 219,
  };

  assert.equal(taskProgressFingerprint(loading), taskProgressFingerprint({ ...loading }));
  assert.notEqual(
    taskProgressFingerprint(loading),
    taskProgressFingerprint({
      ...loading,
      updated_at: 101,
      node_progress: 46,
      message: 'Loading weights 51/219',
      current_step: 51,
    }),
  );
  assert.equal(taskProgressFingerprint(null), '');
});

test('gallery runner resolves checked-in per-template batch inputs to absolute paths', () => {
  const args = parseArgs([
    'node',
    'template-gallery-runner.mjs',
    '--template-input-map',
    'scripts/template-gallery-qwen-edit-inputs.json',
  ]);

  assert.match(args.templateInputMap.qwen_character_angles.referenceImages[0], /character_edit\.run1\.webp$/);
  assert.match(args.templateInputMap.qwen_inpaint_mask_draft.maskImage, /qwen-inpaint-field-cup-mask\.png$/);
});

test('LTX long-showcase inputs preserve the authored arrival then antenna-reveal pairing', () => {
  const args = parseArgs([
    'node',
    'template-gallery-runner.mjs',
    '--template-input-map',
    'scripts/template-gallery-ltx-inputs-v2.json',
  ]);

  assert.deepEqual(
    args.templateInputMap.ltx_video_long_showcase.referenceImages.slice(-2).map((path) => basename(path)),
    ['ltx-rescue-station-arrival-keyframe.webp', 'ltx-rescue-station-approach-keyframe.webp'],
  );
});

test('gallery runner defaults source-only capture to one run unless explicitly overridden', () => {
  assert.equal(parseArgs(['node', 'runner', '--source-only']).runs, 1);
  assert.equal(parseArgs(['node', 'runner', '--source-only', '--runs', '2']).runs, 2);
});

test('source-only capture validates decoded media without impersonating the parent release size', () => {
  const template = { example: { expectedOutput: { width: 1536, height: 1024, frames: 121 } } };
  assert.deepEqual(expectedOutputContractForCapture(template, { sourceOnly: true }), {});
  assert.deepEqual(expectedOutputContractForCapture(template, { sourceOnly: false }), {
    width: 1536,
    height: 1024,
    frames: 121,
  });
});

test('gallery runner parses fail-fast qualification batches explicitly', () => {
  assert.equal(parseArgs(['node', 'runner']).stopOnFailure, false);
  assert.equal(parseArgs(['node', 'runner', '--stop-on-failure']).stopOnFailure, true);
});

test('gallery runner distinguishes infrastructure loss from a template execution failure', () => {
  assert.equal(isGalleryInfrastructureFailure(new Error('Failed to fetch')), true);
  assert.equal(
    isGalleryInfrastructureFailure(new Error('Frontend port 5194 is already occupied. Refusing implicit reuse.')),
    true,
  );
  assert.equal(isGalleryInfrastructureFailure(new Error('Diffusers.Generate failed: invalid prompt tensor')), false);
  assert.equal(
    galleryRunExitCode(
      [{ templateId: 'infra', skipped: true, failureKind: 'infrastructure', reason: 'Failed to fetch' }],
      { code: 0 },
    ),
    70,
  );
});

test('gallery runner only reuses a frontend when the caller makes that choice explicitly', () => {
  const implicit = parseArgs(['node', 'runner', '--port', '5194']);
  const explicit = parseArgs(['node', 'runner', '--frontend-url', 'http://127.0.0.1:5173']);
  assert.equal(implicit.frontendUrlExplicit, false);
  assert.equal(explicit.frontendUrlExplicit, true);
});

test('gallery runner refuses to reuse an occupied implicit frontend port', async () => {
  const server = createServer();
  await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
  const address = server.address();
  try {
    await assert.rejects(
      ensureFrontend(
        {
          port: address.port,
          frontendUrl: `http://127.0.0.1:${address.port}`,
          frontendUrlExplicit: false,
          noStart: false,
        },
        [],
      ),
      /Refusing to reuse an unverified app session/,
    );
  } finally {
    await new Promise((resolveClose) => server.close(resolveClose));
  }
});

test('gallery runner suppresses workspace checkpoints in both browser storage scopes', async () => {
  let initialize;
  await installEphemeralGalleryStorage({
    addInitScript: async (script) => {
      initialize = script;
    },
    route: async () => {},
  });
  class MemoryStorage {
    values = new Map();
    getItem(key) {
      return this.values.get(key) ?? null;
    }
    setItem(key, value) {
      this.values.set(key, String(value));
    }
    removeItem(key) {
      this.values.delete(key);
    }
  }
  const shared = new MemoryStorage();
  const session = new MemoryStorage();
  const workspaceKeys = ['modiff.studio', 'modiff.flow'];
  for (const target of [shared, session]) {
    for (const key of workspaceKeys) target.setItem(key, 'previous test workspace');
    target.setItem('modiff.settings', 'preserved preferences');
  }
  shared.setItem('studio', 'legacy recovery retained');
  shared.setItem('reactflow', 'legacy flow retained');
  runInNewContext(`(${initialize.toString()})()`, {
    Storage: MemoryStorage,
    localStorage: shared,
    sessionStorage: session,
  });
  for (const target of [shared, session]) {
    for (const key of workspaceKeys) {
      assert.equal(target.getItem(key), null, 'remove prior owned-test workspace bytes');
      target.setItem(key, 'generated graph must stay ephemeral');
      assert.equal(target.getItem(key), null, 'block generated workspace writes in both scopes');
    }
    assert.equal(target.getItem('modiff.settings'), 'preserved preferences');
    target.setItem('modiff.settings', 'updated preferences');
    assert.equal(target.getItem('modiff.settings'), 'updated preferences');
  }
  assert.equal(shared.getItem('studio'), 'legacy recovery retained');
  assert.equal(shared.getItem('reactflow'), 'legacy flow retained');
});

test('gallery runner disables large persisted graph state before page navigation', async () => {
  let initScript = null;
  await installEphemeralGalleryStorage({
    addInitScript(script) {
      initScript = script;
    },
  });

  assert.equal(typeof initScript, 'function');
  const source = initScript.toString();
  assert.match(source, /modiff\.studio/);
  assert.match(source, /modiff\.flow/);
});

test('gallery runner rejects terminal page and browser events before they poison later templates', async () => {
  const session = () => {
    const page = new EventEmitter();
    const browser = new EventEmitter();
    return { browser, page };
  };

  for (const [target, event, code] of [
    ['page', 'crash', 'page_crashed'],
    ['page', 'close', 'page_closed'],
    ['browser', 'disconnected', 'browser_disconnected'],
  ]) {
    const current = session();
    const guard = createGalleryBrowserSessionGuard({ ...current, operationTimeoutMs: 1_000 });
    const pending = guard.run('capturing a test template', () => new Promise(() => {}));
    current[target].emit(event);
    await assert.rejects(
      pending,
      (error) =>
        error?.code === code && /template Gallery/i.test(error.message) && isGalleryBrowserLifecycleFailure(error),
    );
    guard.dispose();
  }

  assert.equal(isGalleryBrowserLifecycleFailure(new Error('Target page, context or browser has been closed')), true);
});

test('gallery runner retries one terminal browser failure in a clean session but not template failures', async () => {
  let attempts = 0;
  const recovered = await runWithGalleryBrowserRecovery(
    async () => {
      attempts += 1;
      if (attempts === 1) throw Object.assign(new Error('renderer crashed'), { code: 'page_crashed' });
      return 'captured';
    },
    async (error, nextAttempt) => ({ reason: error.message, attempts: nextAttempt }),
  );
  assert.deepEqual(recovered, {
    value: 'captured',
    recovery: { reason: 'renderer crashed', attempts: 2 },
  });
  assert.equal(attempts, 2);

  attempts = 0;
  await assert.rejects(
    runWithGalleryBrowserRecovery(
      async () => {
        attempts += 1;
        throw new Error('model contract rejected');
      },
      async () => ({ attempts: 2 }),
    ),
    /model contract rejected/,
  );
  assert.equal(attempts, 1);
});

test('gallery runner can wait behind a long app-managed generation without bypassing the queue', () => {
  const args = parseArgs(['node', 'runner', '--queue-wait-timeout-ms', '36000000']);
  assert.equal(args.queueWaitTimeoutMs, 36_000_000);
});

test('gallery runner outer browser guard cannot preempt a healthy long capture', () => {
  assert.equal(galleryCaptureOperationTimeoutMs(15 * 60 * 1000, 1), 2 * 60 * 60 * 1000);
  assert.equal(galleryCaptureOperationTimeoutMs(60 * 60 * 1000, 2), 2 * 60 * 60 * 1000 + 180_000);
  assert.throws(() => galleryCaptureOperationTimeoutMs(0, 1), /positive number/);
  assert.throws(() => galleryCaptureOperationTimeoutMs(1_000, 0), /positive integer/);
});

test('gallery runner can retain successful locked runs without publishing gallery media', () => {
  const args = parseArgs(['node', 'runner', '--reviewed', '--record-qualification']);
  assert.equal(args.reviewed, true);
  assert.equal(args.recordQualification, true);
  assert.equal(args.publish, false);
  const source = readFileSync(resolve(ROOT, 'scripts', 'template-gallery-runner.mjs'), 'utf8');
  assert.match(source, /MODIFF_TEMPLATE_PROVENANCE: provenancePath/);
  assert.match(source, /template-qualification\.mjs/);
  assert.match(source, /!result\.sourceOnly && !result\.skipped/);
});

test('blocked-template registrar lookup is forwarded only by explicit qualification opt-in', () => {
  const ordinary = parseArgs(['node', 'runner', '--record-qualification']);
  const explicit = parseArgs(['node', 'runner', '--record-qualification', '--allow-blocked-probe']);
  const script = resolve(ROOT, 'scripts/template-qualification.mjs');
  assert.deepEqual(templateQualificationArgs(ordinary), [script]);
  assert.deepEqual(templateQualificationArgs(explicit), [script, '--allow-blocked-probe']);
  assert.equal(explicit.publish, false);
  assert.throws(
    () => parseArgs(['node', 'runner', '--record-qualification', '--allow-blocked-probe', '--publish']),
    /qualification-only and cannot be combined with --publish/,
  );
});

test('a precision-only resource check applies the requested dtype to the template', () => {
  const args = parseArgs(['node', 'runner', '--record-resource-qualification', '--dtype', 'float16']);
  const result = formOverridesForTemplate({ mode: 'text_to_image', dtype: 'float32' }, args);
  assert.deepEqual(result.overrides, { dtype: 'float16' });
  assert.throws(() => parseArgs(['node', 'runner', '--dtype', 'invalid']), /dtype/);
});

test('resource capture rejects an unobserved or different requested setting before registration', () => {
  const args = { dtype: 'float16', 'offload-mode': 'model_cpu', 'quantization-mode': 'none' };
  const plan = { dtype: 'float16', offloadMode: 'model_cpu', autoOffload: true, quantizationMode: 'none' };
  verifyRequestedResourceSettings({ graph: { executionPlan: plan } }, args);
  for (const [key, value] of Object.entries({
    dtype: 'float32',
    offloadMode: 'none',
    autoOffload: false,
    quantizationMode: undefined,
  })) {
    assert.throws(
      () => verifyRequestedResourceSettings({ graph: { executionPlan: { ...plan, [key]: value } } }, args),
      /requested/,
    );
  }
});

test('resource qualification capture is a single non-publishing locked-workload run', () => {
  const args = parseArgs([
    'node',
    'runner',
    '--template',
    'flux_schnell_text_to_image',
    '--record-resource-qualification',
    '--resource-mode',
    'expert',
    '--offload-mode',
    'model_cpu',
  ]);
  assert.equal(args.recordResourceQualification, true);
  assert.equal(args.reviewed, true);
  assert.equal(args.runs, 1);
  assert.equal(args.publish, false);
  assert.equal(args['resource-mode'], 'expert');
  assert.equal(args['offload-mode'], 'model_cpu');
});

test('resource qualification requires an explicit recipe override', () => {
  assert.throws(
    () => parseArgs(['node', 'runner', '--template', 'flux_schnell_text_to_image', '--record-resource-qualification']),
    /requires an explicit precision, resource, offload, or quantization override/,
  );
});

test('gallery runner prevents two capture processes from sharing one app execution session', () => {
  const directory = mkdtempSync(resolve(tmpdir(), 'modiff-gallery-lock-'));
  const lockPath = resolve(directory, '.runner.lock');
  const release = acquireRunnerLock(lockPath, process.pid);
  assert.throws(() => acquireRunnerLock(lockPath, process.pid), /Another template-gallery runner is active/);
  release();
  const releaseAgain = acquireRunnerLock(lockPath, process.pid);
  releaseAgain();
  rmSync(directory, { recursive: true, force: true });
});

test('gallery runner selects the generated audio export instead of the source loader preview', () => {
  assert.equal(preferredOutputRoleForTemplate({ modelType: 'AceStepAudioPipeline' }), 'audioExport');
  assert.equal(
    preferredOutputRoleForTemplate({
      modelType: 'WanTI2VPipeline',
      mediaType: 'video',
      workflowBlocks: ['soundtrack'],
    }),
    'exportWithAudio',
  );
  assert.equal(
    preferredOutputRoleForTemplate({ modelType: 'LTXVideoPipeline', mediaType: 'video', workflowBlocks: ['upscaler'] }),
    'videoExport',
  );
  assert.equal(
    preferredOutputRoleForTemplate({ modelType: 'QwenImageModularPipeline', workflowBlocks: ['upscaler'] }),
    'upscalePreview',
  );
  assert.equal(preferredOutputRoleForTemplate({ modelType: 'QwenImageModularPipeline' }), '');
  assert.equal(
    preferredOutputRoleForTemplate({ mediaType: 'image', workflowBlocks: ['masked_composite'] }),
    'compositeOutput',
  );
});

test('gallery runner reuses runtime only for an explicit matching loader-contract key', () => {
  const qwenA = { id: 'a', modelType: 'QwenImageEditModularPipeline' };
  const qwenB = { id: 'b', modelType: 'QwenImageEditModularPipeline' };
  const qwenStableA = { ...qwenA, runtimeReuseKey: 'qwen-bf16-no-offload' };
  const qwenStableB = { ...qwenB, runtimeReuseKey: 'qwen-bf16-no-offload' };
  const qwenOffloaded = { ...qwenB, runtimeReuseKey: 'qwen-bf16-model-offload' };
  const qwenAutoA = { ...qwenA, runtimeReuseKey: 'QwenImageEditModularPipeline:auto-planned' };
  const qwenAutoB = { ...qwenB, runtimeReuseKey: 'QwenImageEditModularPipeline:auto-planned' };

  assert.equal(shouldPrepareRuntimeForTemplate(null, qwenA, true), true);
  assert.equal(shouldPrepareRuntimeForTemplate(qwenA, qwenB, false), true);
  assert.equal(shouldPrepareRuntimeForTemplate(qwenA, qwenB, true), true);
  assert.equal(shouldPrepareRuntimeForTemplate(qwenStableA, qwenStableB, true), false);
  assert.equal(shouldPrepareRuntimeForTemplate(qwenStableA, qwenOffloaded, true), true);
  assert.equal(
    shouldPrepareRuntimeForTemplate(qwenAutoA, qwenAutoB, true),
    false,
    'matching Auto catalog keys defer the final graph-aware reuse decision to the backend',
  );
});

test('gallery runner parses an explicitly attested already-resident loader key', () => {
  const args = parseArgs([
    'node',
    'template-gallery-runner.mjs',
    '--reuse-existing-runtime-key',
    'ZImageModularPipeline:profile-default:none:resident:none',
  ]);
  assert.equal(args.reuseRuntimeWithinModel, true);
  assert.equal(args.reuseExistingRuntimeKey, 'ZImageModularPipeline:profile-default:none:resident:none');
});

test('runtime reuse batches keep identical loader contracts contiguous without disturbing group order', () => {
  const residentA = { id: 'resident-a', runtimeReuseKey: 'resident' };
  const offloaded = { id: 'offloaded', runtimeReuseKey: 'offloaded' };
  const residentB = { id: 'resident-b', runtimeReuseKey: 'resident' };
  const quantized = { id: 'quantized', runtimeReuseKey: 'quantized' };

  assert.deepEqual(
    orderTemplatesForRuntimeReuse([residentA, offloaded, residentB, quantized], true).map((template) => template.id),
    ['resident-a', 'resident-b', 'offloaded', 'quantized'],
  );
  assert.deepEqual(
    orderTemplatesForRuntimeReuse([residentA, offloaded, residentB], false).map((template) => template.id),
    ['resident-a', 'offloaded', 'resident-b'],
  );
});

test('gallery runner preserves repeated reference images in CLI order', () => {
  const args = parseArgs([
    'node',
    'template-gallery-runner.mjs',
    '--reference-image',
    'primary.png',
    '--reference-image',
    'style.png',
  ]);

  assert.deepEqual(
    args.referenceImages.map((path) => basename(path)),
    ['primary.png', 'style.png'],
  );
});

test('gallery runner applies an explicit deterministic seed override', () => {
  const result = formOverridesForTemplate({ mode: 'text_to_image' }, { seed: '6202', referenceImages: [] });

  assert.equal(result.overrides.seed, 6202);
});

test('gallery runner requires an explicit qualification switch for blocked templates', () => {
  assert.deepEqual(formOverridesForTemplate({ mode: 'text_to_image', exampleStatus: 'blocked' }, {}), {
    skipReason: 'Template is blocked.',
  });
  assert.deepEqual(
    formOverridesForTemplate(
      { mode: 'text_to_image', exampleStatus: 'blocked' },
      { allowBlockedProbe: true, referenceImages: [] },
    ),
    { overrides: {} },
  );
});

test('gallery runner binds both expanded canvas and boundary mask for image outpaint', () => {
  const result = formOverridesForTemplate(
    { mode: 'outpaint' },
    {
      referenceImages: ['wide-canvas.png'],
      maskImage: 'boundary-mask.png',
    },
  );

  assert.deepEqual(result, {
    overrides: {
      referenceImages: ['wide-canvas.png'],
      maskImage: 'boundary-mask.png',
    },
  });
});

test('control edits preserve the separate source, guide and optional inpainting mask on every shipped route', async () => {
  const { templates } = await loadTemplateRuntime(resolve(dirname(fileURLToPath(import.meta.url)), '..'));
  const routes = templates.filter((t) => ['control_edit_image', 'control_inpaint'].includes(t.mode));
  assert.ok(routes.some((t) => t.id === 'sdxl_control_golden_boathouse'));
  for (const t of routes) {
    const masked = t.inputBindings.some((b) => b.field === 'maskImage' && b.requiredAt === 'workflow_start');
    const files = {
      referenceImages: ['source.png'],
      controlImage: 'edges.png',
      ...(masked && { maskImage: 'mask.png' }),
    };
    assert.deepEqual(formOverridesForTemplate(t, files).overrides, files, t.id);
    assert.ok(formOverridesForTemplate(t, { ...files, referenceImages: [] }).skipReason);
    assert.ok(formOverridesForTemplate(t, { ...files, controlImage: undefined }).skipReason);
    if (masked) assert.ok(formOverridesForTemplate(t, { ...files, maskImage: undefined }).skipReason);
  }
});

test('Gallery outpaint capture follows each shipped recipe’s actual source and mask boundary', async () => {
  const { templates } = await loadTemplateRuntime(resolve(dirname(fileURLToPath(import.meta.url)), '..'));
  const outpaint = templates.filter((t) => t.mode === 'outpaint');
  assert.ok(outpaint.some((t) => t.id === 'chroma_copper_medallion_outpaint'));
  assert.ok(outpaint.some((t) => t.id === 'flux_fill_outpaint'));
  for (const t of outpaint) {
    const summary = { id: t.id, mode: t.mode, modelType: t.modelType };
    const source = { referenceImages: ['source.png'] };
    if (t.inputBindings.some((b) => b.field === 'maskImage' && b.requiredAt === 'workflow_start')) {
      assert.match(formOverridesForTemplate(summary, source, t).skipReason, /mask-image/);
      assert.equal(
        formOverridesForTemplate(summary, { ...source, maskImage: 'mask.png' }, t).overrides.maskImage,
        'mask.png',
      );
    } else {
      assert.deepEqual(formOverridesForTemplate(summary, source, t), { overrides: source }, t.id);
      assert.match(formOverridesForTemplate(summary, { referenceImages: [] }, t).skipReason, /reference-image/);
    }
  }
});

test('gallery runner fails the process when any selected template is skipped', () => {
  assert.equal(galleryRunExitCode([{ templateId: 'ready', skipped: false }], { code: 0 }), 0);
  assert.equal(
    galleryRunExitCode(
      [
        { templateId: 'ready', skipped: false },
        { templateId: 'failed', skipped: true, reason: 'runtime failure' },
      ],
      { code: 0 },
    ),
    1,
  );
});

test('gallery runner propagates manifest generation failures', () => {
  assert.equal(galleryRunExitCode([{ templateId: 'ready', skipped: false }], { code: 7 }), 7);
});

test('gallery runner invokes the harness through Node without a platform shell shim', () => {
  const invocation = galleryGenerateInvocation({
    mediaDir: 'C:\\proof media',
    modelRevision: 'repo/model@commit',
    runtimeFingerprint: 'runtime-lock',
    publish: true,
  });

  assert.equal(invocation.command, process.execPath);
  assert.match(invocation.args[0], /template-gallery-harness\.mjs$/);
  assert.deepEqual(invocation.args.slice(1), [
    'generate',
    '--media-dir',
    'C:\\proof media',
    '--model-revision',
    'repo/model@commit',
    '--runtime-fingerprint',
    'runtime-lock',
    '--verification',
    'exact',
    '--publish',
  ]);
});

test('gallery runner stops only for a failure attributed to the active run', () => {
  const run = { taskId: 'task-current', startedAt: 2_000 };
  assert.equal(
    failureMessageForRun({ taskId: 'task-current', createdAt: 2_001, message: 'model load failed' }, run),
    'model load failed',
  );
  assert.equal(failureMessageForRun({ taskId: 'task-old', createdAt: 2_001, message: 'old task' }, run), null);
  assert.equal(failureMessageForRun({ taskId: 'task-current', createdAt: 1_999, message: 'stale failure' }, run), null);
});

test('gallery runner requires a successful cache-clearing receipt between duplicate runs', async () => {
  const calls = [];
  const payload = await clearRuntimeBetweenRuns('http://127.0.0.1:8088', async (url, options) => {
    calls.push({ url: String(url), options });
    return {
      ok: true,
      status: 200,
      json: async () => ({ error: false, released_node_count: 6, cleanup_errors: [] }),
    };
  });

  assert.equal(payload.released_node_count, 6);
  assert.deepEqual(calls, [
    {
      url: 'http://127.0.0.1:8088/runtime/gpu_cleanup',
      options: { method: 'POST' },
    },
  ]);
  await assert.rejects(
    clearRuntimeBetweenRuns('http://127.0.0.1:8088', async () => ({
      ok: true,
      status: 200,
      json: async () => ({ error: false, released_node_count: 0 }),
    })),
    /did not prove that any cached node objects were released/,
  );
});

test('gallery runner accepts an empty cleanup receipt before a template starts', async () => {
  const payloads = [
    { current: null, queued: {} },
    { error: false, released_node_count: 0, cleanup_errors: [] },
  ];
  const payload = await prepareRuntimeForTemplate('http://127.0.0.1:8088', async () => ({
    ok: true,
    status: 200,
    json: async () => payloads.shift(),
  }));

  assert.equal(payload.released_node_count, 0);
  await assert.rejects(
    prepareRuntimeForTemplate(
      'http://127.0.0.1:8088',
      async (url) => ({
        ok: true,
        status: 200,
        json: async () =>
          String(url).endsWith('/queue') ? { current: null, queued: {} } : { error: false, released_node_count: -1 },
      }),
      { timeoutMs: 10, pollMs: 0 },
    ),
    /invalid released-node count/,
  );
});

test('gallery runner waits for cancelled-task teardown before runtime cleanup', async () => {
  const observations = [
    { current: { task_id: 'stopping-task' }, queued: {} },
    { current: null, queued: {} },
  ];
  const result = await waitForQueueIdle(
    'http://127.0.0.1:8088',
    async () => ({
      ok: true,
      status: 200,
      json: async () => observations.shift(),
    }),
    { timeoutMs: 100, pollMs: 0 },
  );

  assert.equal(result.current, null);
  assert.equal(observations.length, 0);
});

test('gallery runner tolerates a transient queue request failure while waiting for idle', async () => {
  let calls = 0;
  const result = await waitForQueueIdle(
    'http://127.0.0.1:8088',
    async () => {
      calls += 1;
      if (calls === 1) throw new Error('temporary transport loss');
      return {
        ok: true,
        async json() {
          return { queued: {}, current: null };
        },
      };
    },
    { timeoutMs: 100, pollMs: 1 },
  );
  assert.deepEqual(result, { queued: {}, current: null });
  assert.equal(calls, 2);
});

test('gallery runner fails closed while app downloads or Gallery installation reserve space', async () => {
  const status = (overrides = {}) => ({
    error: false,
    schemaVersion: 1,
    downloads: [],
    activeCount: 0,
    queuedReservationBytes: 0,
    templateGalleryReservationBytes: 0,
    ...overrides,
  });
  const fetchStatus =
    (payload, response = {}) =>
    async () =>
      new Response(JSON.stringify(payload), {
        status: response.status ?? 200,
        headers: { 'Content-Type': 'application/json' },
      });

  const ready = await requireAppDownloadsIdle('http://127.0.0.1:8088', fetchStatus(status()));
  assert.equal(ready.activeCount, 0);

  await assert.rejects(
    requireAppDownloadsIdle(
      'http://127.0.0.1:8088',
      fetchStatus(
        status({
          downloads: [{ repo_id: 'owner/model', task_id: 'download-task', status: 'downloading' }],
          activeCount: 1,
          queuedReservationBytes: 100,
        }),
      ),
    ),
    /App downloads.*active.*owner\/model/,
  );
  await assert.rejects(
    requireAppDownloadsIdle('http://127.0.0.1:8088', fetchStatus(status({ templateGalleryReservationBytes: 10 }))),
    /App downloads.*active/,
  );
  await assert.rejects(
    requireAppDownloadsIdle('http://127.0.0.1:8088', fetchStatus({ error: false, downloads: [] })),
    /malformed/,
  );
  assert.equal(isGalleryInfrastructureFailure(new Error('App downloads or Gallery installation are active')), true);
});

test('gallery runner waits for the attributed task terminal receipt after media appears', async () => {
  const page = {
    evaluate: async (_callback, taskId) => ({
      run: { id: taskId, task_id: taskId, status: 'completed', durationMs: 1250 },
      failure: null,
    }),
  };

  const terminal = await waitForTaskTerminal(page, { taskId: 'task-proof', timeoutMs: 1000 });
  assert.equal(terminal.status, 'completed');
  assert.equal(terminal.task_id, 'task-proof');
});

test('gallery capture retrieves the executed snapshot once after a compact completion', async () => {
  const compact = {
    task_id: 'sample',
    status: 'completed',
    sid: 'session',
    attempt_index: 0,
    client_run_id: 'request',
    run_input_hash: 'inputs',
    has_workflow_snapshot: true,
  };
  const full = { ...compact, workflow_snapshot: { nodes: [{ id: 'model' }] } };
  const page = { evaluate: async () => ({ run: compact }) };
  const calls = [];
  const options = {
    taskId: compact.task_id,
    server: 'http://127.0.0.1:8088',
    fetchImpl: async (url) => {
      calls.push(String(url));
      return Response.json({ task: full });
    },
  };
  assert.deepEqual(await waitForTaskTerminal(page, options), full);
  assert.deepEqual(calls, ['http://127.0.0.1:8088/runs/sample']);
  // Restored session entries can include the graph while omitting the worker's resource decision.
  const sessionPage = { evaluate: async () => ({ run: full }) };
  const workerDetail = {
    ...full,
    resourceCandidateId: null,
    runtimePreparation: { resourceMode: 'expert', performed: false },
  };
  assert.deepEqual(
    await waitForTaskTerminal(sessionPage, {
      ...options,
      fetchImpl: async () => Response.json({ task: workerDetail }),
    }),
    workerDetail,
  );
  for (const mismatch of [
    { task_id: 'other' },
    { attempt_index: 1 },
    { run_input_hash: 'other' },
    { status: 'running' },
  ]) {
    await assert.rejects(
      waitForTaskTerminal(page, {
        ...options,
        fetchImpl: async () => Response.json({ task: { ...full, ...mismatch } }),
      }),
      /does not match the completed task/,
    );
  }
  assert.deepEqual(
    await waitForTaskTerminal(page, { ...options, fetchImpl: async () => new Response(null, { status: 404 }) }),
    compact,
  );
});

test('recovers only the attributed terminal video export from a projected stage without a visible studio role', () => {
  const receipt = {
    task_id: 'task',
    current_node: 'final',
    client_run_id: 'run',
    run_input_hash: 'input',
    attempt_index: 0,
    sid: 'session',
    workflow_tab_id: 'tab',
  };
  const path = '/file?file=%40data%2Fstudio%2Foutputs%2Ffinal.mp4';
  const output = {
    taskId: 'task',
    nodeId: 'final',
    templateId: 'example',
    clientRunId: 'run',
    runInputHash: 'input',
    attemptIndex: 0,
    sid: 'session',
    workflowTabId: 'tab',
    displayType: 'video',
    url: path,
    mediaItems: [{ url: path }],
    graphSnapshot: { nodes: [] },
    apiGraphSnapshot: { nodes: { final: { module: 'modules.Video', action: 'Export' } } },
  };
  const recover = (outputs) => completedVideoExport(outputs, receipt, 'example');
  assert.deepEqual(recover([{ ...output, nodeId: 'shot' }, output]), output);
  for (const change of [
    { taskId: 'other' },
    { nodeId: 'other' },
    { attemptIndex: 1 },
    { clientRunId: 'other' },
    { templateId: 'other' },
    { runInputHash: 'other' },
    { sid: 'other' },
    { workflowTabId: 'other' },
    { displayType: 'image' },
    { url: 'https://example.com/file' },
    { mediaItems: [{ url: 'https://example.com/file' }] },
    { mediaItems: [{ url: '/file?file=%40data%2Fstudio%2Foutputs%2Fother.mp4' }] },
    { url: path + '&file=%40data%2Fstudio%2Foutputs%2Fother.mp4' },
    { apiGraphSnapshot: { nodes: { final: { module: 'modules.Video', action: 'Load' } } } },
  ])
    assert.equal(recover([{ ...output, ...change }]), null);
  assert.equal(recover([output, output]), null);
  assert.equal(completedVideoExport([{ ...output, sid: undefined }], { ...receipt, sid: undefined }, 'example'), null);
  const worker = 'http://127.0.0.1:8088',
    ui = 'http://127.0.0.1:5173';
  const native = { ...output, id: 'export1', mediaHash: 'sha256:bytes:' + 'a'.repeat(64) };
  const detail = { task: { ...receipt, status: 'completed' }, outputs: [native] };
  const browser = { ...native, mediaHash: undefined, url: ui + path };
  assert.deepEqual(terminalGalleryMedia(browser, detail, 'example', ui, worker), {
    output: native,
    origin: worker,
    expectedDigest: native.mediaHash,
  });
  for (const changed of [
    { nodeId: 'other' },
    { id: 'different' },
    { url: ui + path.replace('final', 'other') },
    { url: 'https://example.com' + path },
  ])
    assert.equal(terminalGalleryMedia({ ...browser, ...changed }, detail, 'example', ui, worker).origin, ui);
  assert.equal(
    terminalGalleryMedia(browser, { ...detail, task: { ...receipt, status: 'running' } }, 'example', ui, worker).origin,
    ui,
  );
});

test('recovers a missed image preview from the completed worker task before using the synthetic cache record', () => {
  const worker = 'http://127.0.0.1:8088';
  const frontend = 'http://127.0.0.1:5173';
  const task = {
    status: 'completed',
    task_id: 'task',
    current_node: 'stage:preview',
    sid: 'session',
    workflow_tab_id: 'tab',
    client_run_id: 'run',
    run_input_hash: 'input',
    attempt_index: 0,
  };
  const common = {
    nodeId: task.current_node,
    taskId: 'task',
    templateId: 'poster',
    displayType: 'image',
    sid: 'session',
    workflowTabId: 'tab',
    clientRunId: 'run',
    runInputHash: 'input',
    formSnapshot: { seed: 22 },
    graphSnapshot: { nodes: [{ id: task.current_node }] },
    apiGraphSnapshot: {
      sid: 'session',
      nodes: { [task.current_node]: { module: 'modules.Image', action: 'Preview' } },
      runtimeHints: { workflowTabId: 'tab', clientRunId: 'run', runInputHash: 'input' },
    },
  };
  const browser = {
    ...common,
    id: 'backend-cache-task-stage:preview',
    fieldKey: 'output',
    url: worker + '/cache/stage:preview/output/0?format=WEBP&quality=100',
  };
  const id = 'run-output-' + 'c'.repeat(24);
  const storedPath = '@data/studio/outputs/' + id + '_item_00.webp';
  const url = '/file?file=' + encodeURIComponent(storedPath);
  const mediaHash = 'sha256:bytes:' + 'd'.repeat(64);
  const media = { index: 0, displayType: 'image', url, backendPath: storedPath, byteSize: 4096, mediaHash };
  const resolved = { source: 'backend-execution', taskId: 'task', nodeId: task.current_node, attemptIndex: 0 };
  const native = {
    ...common,
    id,
    fieldKey: 'preview',
    attemptIndex: 0,
    url,
    mediaItems: [media],
    mediaHash,
    mediaCollectionHash: 'sha256:collection:' + 'a'.repeat(64),
    resolvedExecutionInputs: resolved,
  };
  const observe = (output, rows = [native], receipt = task) =>
    terminalGalleryMedia(output, { task: receipt, outputs: rows }, 'poster', frontend, worker);
  assert.deepEqual(observe(browser), { output: native, origin: worker, expectedDigest: mediaHash });
  // An ordinary Expert run can render before the client has the consumed
  // loader controls. Only the matching completed task can supply them.
  const loader = {
    nodeId: 'model',
    action: 'ModelsLoader',
    fields: { offload_mode: { source: 'literal', value: 'model_cpu' } },
  };
  const expertReceipt = { ...resolved, nodes: [loader] };
  const expertOutput = { ...native, resolvedExecutionInputs: expertReceipt };
  const matched = observe(browser, [expertOutput]);
  assert.equal(matched.output.resolvedExecutionInputs, expertReceipt);
  const stale = {
    ...resolved,
    nodes: [{ ...loader, fields: { offload_mode: { source: 'literal', value: 'group_disk' } } }],
  };
  assert.equal(observe({ ...browser, resolvedExecutionInputs: stale }, [expertOutput]).origin, frontend);
  assert.equal(observe({ ...browser, resolvedExecutionInputs: expertReceipt }, [expertOutput]).origin, worker);
  for (const mutation of [
    { id: 'another-output' },
    { attemptIndex: 1 },
    { taskId: 'other' },
    { sid: '' },
    { fieldKey: 'file' },
    { formSnapshot: { seed: 23 } },
    { graphSnapshot: {} },
    { apiGraphSnapshot: {} },
    { url: frontend + '/cache/stage:preview/output/0?format=WEBP&quality=100' },
  ])
    assert.equal(observe({ ...browser, ...mutation }).origin, frontend);
  for (const mutation of [
    { attemptIndex: 1 },
    { fieldKey: 'file' },
    { mediaHash: 'missing' },
    { resolvedExecutionInputs: { ...resolved, taskId: 'other' } },
    { url: '/file?file=../poster.webp' },
    { mediaItems: [{ ...media, url: url + '&file=other' }] },
    { mediaItems: [{ ...media, mediaHash: 'other' }] },
    { mediaItems: [{ ...media, backendPath: '@data/inputs/poster.webp' }] },
    { mediaItems: [media, media] },
  ])
    assert.equal(observe(browser, [{ ...native, ...mutation }]).origin, frontend);
  assert.equal(observe(browser, [native, native]).origin, frontend);
  assert.equal(observe(browser, [native], { ...task, status: 'running' }).origin, frontend);
});

test('checks both the retained original bytes and any declared file size before saving media', () => {
  const bytes = Buffer.from('retained output');
  const expectedDigest = 'sha256:bytes:' + createHash('sha256').update(bytes).digest('hex');
  const media = { expectedDigest, output: { mediaItems: [{ byteSize: bytes.length }] } };
  assert.doesNotThrow(() => assertTerminalGalleryBytes(media, bytes));
  assert.throws(() => assertTerminalGalleryBytes(media, bytes.subarray(1)), /file size differs/);
  assert.throws(() => assertTerminalGalleryBytes(media, Buffer.alloc(bytes.length)), /digest/);
  assert.doesNotThrow(() => assertTerminalGalleryBytes({ expectedDigest, output: {} }, bytes));
});

test('recovers an omitted executable graph only from the same terminal media and observed inputs', () => {
  const task = {
    task_id: 'task',
    client_run_id: 'run',
    run_input_hash: 'inputs',
    workflow_tab_id: 'tab',
    sid: 'session',
    attempt_index: 0,
    status: 'completed',
  };
  const output = {
    id: 'id',
    taskId: 'task',
    clientRunId: 'run',
    runInputHash: 'inputs',
    workflowTabId: 'tab',
    sid: 'session',
    attemptIndex: 0,
    nodeId: 'preview',
    fieldKey: 'preview',
    templateId: 'template',
    displayType: 'image',
    mediaHash: 'sha256:bytes:' + 'a'.repeat(64),
    mediaCollectionHash: 'sha256:collection:' + 'b'.repeat(64),
    url: '/file?file=%40data%2Fstudio%2Foutputs%2Fresult.webp',
    formSnapshot: { seed: 3 },
    graphSnapshot: { nodes: [{ id: 'preview' }] },
    resolvedExecutionInputs: { taskId: 'task', nodeId: 'preview', schemaVersion: 1 },
  };
  const graph = {
    sid: 'session',
    nodes: { preview: { module: 'modules.Image', action: 'Preview' } },
    paths: [['preview']],
    runtimeHints: { workflowTabId: 'tab', clientRunId: 'run', runInputHash: 'inputs' },
  };
  const native = { ...output, apiGraphSnapshot: graph };
  const recover = (rows, receipt = task) => withCompletedOutputGraph(output, { task: receipt, outputs: rows });
  assert.equal(recover([native]).apiGraphSnapshot, graph);
  for (const change of [
    { taskId: 'old' },
    { id: 'different' },
    { mediaHash: '' },
    { nodeId: 'early' },
    { url: 'other' },
    { attemptIndex: 1 },
    { formSnapshot: { seed: 4 } },
    { resolvedExecutionInputs: {} },
    { apiGraphSnapshot: { ...graph, sid: 'other' } },
  ])
    assert.equal(recover([{ ...native, ...change }]), output);
  assert.equal(recover([native, native]), output);
  assert.equal(recover([native], { ...task, status: 'running' }), output);
  assert.equal(withCompletedOutputGraph(native, null), native);
});

test('gallery runner rejects cached audio/video generation receipts as vacuous duplicates', () => {
  const template = { modelType: 'WanVACEPipeline' };
  const output = {
    taskId: 'task-wan',
    apiGraphSnapshot: {
      nodes: {
        generate: { module: 'modules.DiffusersVideo', action: 'Generate' },
        export: { module: 'modules.Video', action: 'Export' },
      },
    },
  };
  const fresh = [
    { type: 'executed', task_id: 'task-wan', node: 'generate', status: 'succeeded', hasChanged: true },
    { type: 'executed', task_id: 'task-wan', node: 'export', status: 'succeeded', hasChanged: true },
  ];

  assert.equal(executionReceiptsForRun(template, output, fresh).length, 2);
  assert.throws(
    () =>
      executionReceiptsForRun(template, output, [
        ...fresh.slice(0, 1),
        { type: 'executed', task_id: 'task-wan', node: 'export', status: 'cached', hasChanged: false },
      ]),
    /cached output/,
  );
});

test('gallery runner accepts generic Diffusers video receipts for Wan and LTX graphs', () => {
  for (const modelType of ['WanVACEPipeline', 'WanVideoPipeline', 'LTXVideoPipeline']) {
    // Today's stage-authoring metadata must not rewrite retained whole-run
    // evidence during receipt repair. Its original executed graph is authority.
    const template = { modelType, executionSelection: { authoringRecipeId: 'generic-video-stages:v1' } };
    const output = {
      taskId: `task-${modelType}`,
      apiGraphSnapshot: {
        nodes: {
          generate: { module: 'modules.DiffusersVideo', action: 'Generate' },
          export: { module: 'modules.Video', action: 'Export' },
        },
      },
    };
    const events = [
      { type: 'executed', task_id: output.taskId, node: 'generate', status: 'succeeded', hasChanged: true },
      { type: 'executed', task_id: output.taskId, node: 'export', status: 'succeeded', hasChanged: true },
    ];

    const receipts = executionReceiptsForRun(template, output, events);
    assert.deepEqual(
      receipts.map(({ module, action }) => [module, action]),
      [
        ['modules.DiffusersVideo', 'Generate'],
        ['modules.Video', 'Export'],
      ],
    );
  }
});

test('gallery runner accepts generic multi-shot and lyric-video receipts', () => {
  const sequence = { modelType: 'LTXVideoPipeline', workflowBlocks: ['video_sequence'] };
  const sequenceOutput = {
    taskId: 'task-sequence',
    apiGraphSnapshot: {
      nodes: {
        sequence: { module: 'modules.DiffusersVideo', action: 'GenerateSequence' },
        export: { module: 'modules.Video', action: 'Export' },
      },
    },
  };
  const sequenceEvents = [
    { type: 'executed', task_id: 'task-sequence', node: 'sequence', status: 'succeeded', hasChanged: true },
    { type: 'executed', task_id: 'task-sequence', node: 'export', status: 'succeeded', hasChanged: true },
  ];
  assert.deepEqual(
    executionReceiptsForRun(sequence, sequenceOutput, sequenceEvents).map(({ action }) => action),
    ['GenerateSequence', 'Export'],
  );

  const lyric = { modelType: 'AceStepAudioPipeline', workflowBlocks: ['lyric_video'] };
  const lyricOutput = {
    taskId: 'task-lyric',
    apiGraphSnapshot: {
      nodes: {
        audio: { module: 'modules.DiffusersAudio', action: 'Generate' },
        sequence: { module: 'modules.DiffusersVideo', action: 'GenerateSequence' },
        export: { module: 'modules.Video', action: 'ExportWithAudio' },
      },
    },
  };
  const lyricEvents = ['audio', 'sequence', 'export'].map((node) => ({
    type: 'executed',
    task_id: 'task-lyric',
    node,
    status: 'succeeded',
    hasChanged: true,
  }));
  lyricEvents.splice(1, 0, {
    type: 'executed',
    task_id: 'task-lyric',
    node: 'audio',
    status: 'cached',
    hasChanged: false,
  });
  assert.equal(executionReceiptsForRun(lyric, lyricOutput, lyricEvents).length, 3);
});

test('gallery runner accepts visible quality-loop video receipts', () => {
  const template = { modelType: 'LTXVideoPipeline', workflowBlocks: ['quality_video_sequence'] };
  const output = {
    taskId: 'task-quality-loop',
    apiGraphSnapshot: {
      nodes: {
        generate: { module: 'modules.DiffusersVideo', action: 'GenerateShotJob' },
        retain: { module: 'modules.Video', action: 'ExportAsset' },
        join: { module: 'modules.Video', action: 'ConcatenateAssets' },
        disabledBase: { module: 'modules.DiffusersVideo', action: 'Generate' },
      },
    },
  };
  const events = ['generate', 'retain', 'join'].map((node) => ({
    type: 'executed',
    task_id: output.taskId,
    node,
    status: 'succeeded',
    hasChanged: true,
  }));

  assert.deepEqual(
    executionReceiptsForRun(template, output, events).map(({ action }) => action),
    ['GenerateShotJob', 'ExportAsset', 'ConcatenateAssets'],
  );
});
