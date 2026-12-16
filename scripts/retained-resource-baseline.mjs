import {
  isMotionPipeline,
  retainedMotionModels,
  motionSourceRoles,
  normalizeMotionInputs,
} from './retained-motion-resource.mjs';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { canonicalJsonHash } from './canonical-json.mjs';
import {
  canonicalGraphIdentity,
  modelSetIdentity,
  selectInstalledModelIdentity,
  sha256Value,
  validateRunProvenance,
} from './live-proof-provenance.mjs';
import { readCanonicalEvidenceFile } from './release-contract-core.mjs';
import { readLockedReleaseDocument, readReleaseRunProvenance } from './release-evidence-paths.mjs';
import { readLockedFamilyObservations, verifyRetainedFamilyTask } from './retained-image-resource-coverage.mjs';
import { buildRetainedGalleryProvenance, RETAINED_GALLERY_PROVENANCE_FORMAT } from './retained-gallery-provenance.mjs';
import { loadTemplateRuntime } from './template-gallery-harness.mjs';
import { checkedResourceInstall } from './retained-resource-snapshots.mjs';
import { canonicalTemplateInputRole } from './template-default-inputs.mjs';
import { normalizedResourceInputGraph } from './resource-file-inputs.mjs';
import { reviewedVideoUpscaler } from './retained-video-upscaler-dependency.mjs';
import { retainedSoundtrackModels, videoSoundtrackOwners } from './retained-video-soundtrack.mjs';
import { retainedQwenControlModels } from './retained-qwen-control-resource.mjs';
import { normalizeAnimationInputGraph } from './retained-video-conditioning.mjs';
import { checkRegisteredImageConditioningReference } from './registered-image-conditioning-reference.mjs';

import {
  typedControlRoute,
  isIntegratedFluxControl,
  retainedTypedImageItems,
  normalizedTypedImageGraph,
} from './retained-flux-control-resource.mjs';

const lockFiles = ['retained-gallery-batch-recipe-locks.v1.json', 'retained-gallery-legacy-recipe-locks.v1.json'];
const loaders = new Set([
  'modules.DiffusersImage',
  'modules.DiffusersAudio',
  'modules.DiffusersVideo',
  'modules.DiffusersThreeD',
]);
export const RETAINED_BASELINE = 'modiff.reviewed-resource-workload.v1';
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));

// Only the values of these three *owned* controls may vary. The wires, other
// controls (including attention and cache), model selection and seed stay locked.
export function retainedResourceGraphSignature(graph, fixedSoundtrack = false) {
  const nodes = graph?.nodes;
  assert.ok(Array.isArray(nodes) && nodes.length, 'Missing original executable graph.');
  const primary = fixedSoundtrack ? videoSoundtrackOwners(graph).primary : undefined;
  const loader = primary ? [primary.loader] : nodes.filter((n) => n.action === 'LoadPipeline' && loaders.has(n.module));
  assert.equal(loader.length, 1, 'A single generic pipeline resource owner is required.');
  const recipes = primary
    ? [primary.recipe]
    : nodes.filter((n) => n.module === 'modules.DiffusersRuntime' && n.action === 'DiffusersExecutionRecipe');
  assert.equal(recipes.length, 1, 'A single execution recipe is required.');
  const link = loader[0].params.execution_recipe;
  assert.ok(
    link?.sourceId === recipes[0].key && link.sourceKey === 'execution_recipe',
    'Pipeline is not wired to its resource owner.',
  );
  const seeds = nodes.filter((n) => Object.hasOwn(n.params ?? {}, 'seed')).map((n) => n.params.seed);
  assert.ok(
    seeds.length && seeds.every((p) => Number.isSafeInteger(p?.value) && p.value >= 0),
    'Fixed generation seeds are required.',
  );
  const cloned = structuredClone(graph);
  for (const node of cloned.nodes) {
    const names =
      node.key === loader[0].key
        ? ['auto_offload', 'offload_mode']
        : node.key === recipes[0].key
          ? ['offload_mode']
          : [];
    for (const name of names) {
      const field = node.params?.[name];
      assert.ok(
        field && Object.hasOwn(field, 'value') && !Object.hasOwn(field, 'sourceId'),
        'A resource control is missing or connected.',
      );
      field.value = null;
    }
  }
  return sha256Value('retained-resource-graph-v1', cloned);
}

function retainedInputGraph(graph, input) {
  if (canonicalTemplateInputRole(input.role) === 'source_video') {
    const result = normalizedResourceInputGraph(graph, input);
    assert.ok(result, 'The generator must consume the normalized source video on an ordered execution path.');
    return result;
  }
  assert.equal(canonicalTemplateInputRole(input.role), 'reference_image_1');
  assert.ok(
    Number.isSafeInteger(input.byteSize) &&
      input.byteSize > 0 &&
      /^sha256:bytes:[a-f0-9]{64}$/u.test(input.contentHash),
  );
  const copy = structuredClone(graph);
  const owners = copy.nodes.filter((n) => n.module === 'modules.Image' && n.action === 'Load');
  assert.equal(owners.length, 1, 'Expected one original reference image loader.');
  const [owner] = owners;
  const field = owner.params.file;
  assert.deepEqual(field.value, [input.path]);
  assert.ok(field.display === 'filebrowser' && !field.sourceId && !field.sourceKey);
  const consumers = copy.nodes.flatMap((n) =>
    Object.entries(n.params)
      .filter(([, v]) => v?.sourceId === owner.key)
      .map(([name, v]) => ({ node: n, input: name, output: v.sourceKey })),
  );
  const [consumer] = consumers;
  assert.ok(
    consumers.length === 1 &&
      consumer.output === 'image' &&
      ((consumer.node.module === 'modules.DiffusersVideo' &&
        ['Generate', 'GenerateVideoAudio'].includes(consumer.node.action) &&
        consumer.input === 'reference_images') ||
        (consumer.node.module === 'modules.DiffusersImage' &&
          consumer.node.action === 'Edit' &&
          consumer.input === 'image')),
    'The generator must directly consume the original reference image.',
  );
  assert.ok(
    copy.paths.some((path) => path.includes(owner.key) && path.indexOf(owner.key) < path.indexOf(consumer.node.key)),
    'The reference must be loaded before generation on one execution path.',
  );
  field.value = [input.contentHash];
  return copy;
}

export function assertRetainedResourceGraph(baseline, graph, inputs = []) {
  let compared = graph;
  const controlRoute = typedControlRoute(baseline);
  if (controlRoute) {
    compared = normalizedTypedImageGraph(graph, controlRoute, baseline.inputs.items, inputs);
  } else if (baseline.motionFamily) {
    compared = normalizeMotionInputs(graph, baseline.motionFamily, baseline.inputs.items, inputs);
  } else if (baseline.animationInputRoles) {
    compared = normalizeAnimationInputGraph(graph, baseline.inputs.items, inputs);
  } else if (baseline.inputs?.count) {
    assert.equal(inputs.length, 1, 'A single current media input with verified bytes is required.');
    const [before] = baseline.inputs.items,
      [after] = inputs;
    assert.equal(canonicalTemplateInputRole(before.role), canonicalTemplateInputRole(after.role));
    assert.equal(before.contentHash, after.contentHash, 'Current input bytes differ.');
    assert.equal(before.byteSize, after.byteSize);
    compared = retainedInputGraph(graph, after);
  } else assert.equal(inputs.length, 0, 'This retained workload has no external file inputs.');
  if (retainedResourceGraphSignature(compared, Boolean(baseline.auxiliarySoundtrack)) === baseline.graphSignature)
    return;
  const original = baseline.graph?.canonicalGraph;
  const changes = [];
  if (original) {
    const byId = new Map(graph.nodes.map((n) => [n.key, n]));
    for (const n of original.nodes) {
      const now = byId.get(n.key);
      if (!now) {
        changes.push('removed ' + n.key);
        continue;
      }
      for (const k of new Set([...Object.keys(n.params), ...Object.keys(now.params)])) {
        if (
          JSON.stringify(n.params[k]) !== JSON.stringify(now.params[k]) &&
          !['offload_mode', 'auto_offload'].includes(k)
        )
          changes.push(n.action + '.' + k);
      }
      byId.delete(n.key);
    }
    for (const key of byId.keys()) changes.push('added ' + key);
    if (JSON.stringify(original.paths) !== JSON.stringify(graph.paths)) changes.push('execution paths');
    if (JSON.stringify(original.deterministicMode) !== JSON.stringify(graph.deterministicMode))
      changes.push('deterministic policy');
  }
  throw new Error(
    'Submitted graph differs from the reviewed original outside its offload controls.' +
      (changes.length ? ' Changed: ' + changes.slice(0, 24).join(', ') + '.' : ''),
  );
}

export function assertRetainedOffloadSettings(graph, recipe, fixedSoundtrack = false) {
  const primary = fixedSoundtrack ? videoSoundtrackOwners(graph).primary : undefined;
  const loader = primary?.loader ?? graph.nodes.find((n) => n.action === 'LoadPipeline' && loaders.has(n.module));
  const owner =
    primary?.recipe ??
    graph.nodes.find((n) => n.module === 'modules.DiffusersRuntime' && n.action === 'DiffusersExecutionRecipe');
  const quant = primary
    ? [primary.quant]
    : graph.nodes.filter((n) => n.module === 'modules.DiffusersRuntime' && n.action === 'PipelineQuantizationConfigV2');
  assert.equal(quant.length, 1, 'One explicit quantization configuration is required.');
  assert.equal(quant[0].params.backend?.value, 'none', 'Quantized resource tests require separate validation.');
  assert.equal(recipe.quantizationMode, 'none');
  if (loader.params.quantization_mode) assert.equal(loader.params.quantization_mode.value, 'none');
  assert.equal(loader.params.dtype?.value, recipe.dtype);
  assert.equal(loader.params.offload_mode?.value, recipe.offloadMode);
  assert.equal(loader.params.auto_offload?.value, recipe.offloadMode !== 'none');
  assert.equal(owner.params.offload_mode?.value, recipe.offloadMode);
}

// Run the check on the graph that would actually reach MoDiff. The Studio
// coordinator can add a deterministic policy after its canvas export.
export async function guardResourceSubmission({ page, queue, checkGraph, inspectOnly = false }) {
  let checked = false;
  let failure;
  const graphEndpoint = /\/graph(?:\?.*)?$/u;
  const inspect = async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    try {
      assert.ok(!checked, 'Expected exactly one submitted graph.');
      const graph = canonicalGraphIdentity(route.request().postDataJSON()).canonicalGraph;
      checkGraph(graph);
      checked = true;
    } catch (error) {
      failure = error;
    }
    if (failure || inspectOnly) {
      await route.fulfill({
        status: 409,
        contentType: 'application/json',
        body: JSON.stringify({ error: true, message: 'Resource preflight stopped before inference.' }),
      });
    } else {
      await route.continue();
    }
  };
  await page.route(graphEndpoint, inspect);
  try {
    const run = await queue();
    if (failure) throw failure;
    assert.ok(checked, run?.response?.message || 'No graph reached the resource preflight.');
    return run;
  } catch (error) {
    throw failure ?? error;
  } finally {
    await page.unroute(graphEndpoint, inspect);
  }
}

export function guardRetainedResourceSubmission({ page, baseline, recipe, queue, inputs = [], inspectOnly = false }) {
  return guardResourceSubmission({
    page,
    queue,
    inspectOnly,
    checkGraph(graph) {
      assertRetainedResourceGraph(baseline, graph, inputs);
      assertRetainedOffloadSettings(graph, recipe, Boolean(baseline.auxiliarySoundtrack));
    },
  });
}

// Project the original task onto the catalog identity only after verifying the
// explicit reviewed association. This object cannot serve as execution evidence.
export function projectRetainedResourceBaseline(
  job,
  bundle,
  runtime,
  { allowVideoUpscaler = false, allowAnimationInputs = false, allowMotion = false, allowSoundtrack = false } = {},
) {
  const { template, lock, native } = job;
  const { evidence: descriptor, evidenceRoot, receipt } = native;
  const read = (ref) => JSON.parse(readCanonicalEvidenceFile(evidenceRoot, ref).bytes.toString('utf8'));
  let evidence = descriptor;
  if (descriptor.format === 'modiff.private.saved-image-edit-native-png.v1') {
    assert.ok(
      [
        'StableDiffusionXLInstructPix2PixPipeline',
        'JoyImageEditPlusPipeline',
        'ChromaImg2ImgPipeline',
        'QwenImageEditPipeline',
        'QwenImageEditPlusPipeline',
      ].includes(template.modelType) &&
        template.canonicalWorkflowId === `${template.modelType}:edit_image` &&
        descriptor.workflowId === template.canonicalWorkflowId,
      'A reviewed single-image edit workflow is required for this comparison.',
    );
    evidence = read(descriptor.capture);
    assert.equal(evidence.format, 'modiff.private.direct-image-edit-observation.v1');
    assert.equal(evidence.workflowId, descriptor.workflowId);
    assert.equal(evidence.inputs.length, 1);
    const [input] = evidence.inputs,
      uploaded = read(descriptor.inputUpload);
    assert.equal(uploaded.error, false);
    assert.equal(uploaded.path, input.sourceValue);
    assert.equal(uploaded.media.kind, 'image');
    assert.equal(uploaded.media.sha256, input.file.sha256);
    assert.equal(uploaded.media.sizeBytes, input.file.bytes);
  }
  const integratedFluxControl =
    isIntegratedFluxControl(template.modelType) &&
    template.canonicalWorkflowId === template.modelType + ':control_edit_image' &&
    descriptor.format === 'modiff.private.integrated-control-edit-native-upload.v1';
  const withAnimation =
    allowAnimationInputs &&
    template.modelType === 'WanAnimatePipeline' &&
    template.canonicalWorkflowId === 'WanAnimatePipeline:character_animate';
  const motionFamily = allowMotion && isMotionPipeline(template.modelType) ? template.modelType : null;
  const identity = canonicalGraphIdentity(read(evidence.creatorPackage).apiGraph);
  const expected = bundle.association.observedExecution.modelSet;
  const observedModels = evidence.modelObservations.map(read);
  const controlModels =
    template.modelType === 'QwenImageControlNetPipeline' &&
    template.canonicalWorkflowId === 'QwenImageControlNetPipeline:control_image' &&
    descriptor.format === 'modiff.private.saved-control-image-native-png.v1'
      ? retainedQwenControlModels(identity.canonicalGraph, expected, observedModels)
      : null;
  const controlRoute = typedControlRoute({ integratedFluxControl, auxiliaryControlNet: controlModels?.[1] });
  const motionModels = motionFamily
    ? retainedMotionModels(motionFamily, identity.canonicalGraph, expected, observedModels)
    : null;
  const soundtrackModels =
    allowSoundtrack &&
    template.modelType === 'WanTI2VPipeline' &&
    template.canonicalWorkflowId === 'WanTI2VPipeline:text_to_video' &&
    observedModels.length === 2
      ? retainedSoundtrackModels(identity.canonicalGraph, expected, observedModels)
      : null;
  const modeledBranches = motionModels ?? soundtrackModels ?? controlModels;
  assert.ok(
    Array.isArray(evidence.inputs) &&
      (withAnimation
        ? evidence.inputs.length === 3
        : evidence.inputs.length <= (motionFamily || integratedFluxControl ? 2 : 1)),
    'Unexpected number of original media inputs for this comparison.',
  );
  const needsUpscaler =
    allowVideoUpscaler && template.modelType === 'WanVACEPipeline' && evidence.modelObservations?.length === 2;
  assert.equal(
    evidence.modelObservations?.length,
    modeledBranches?.length ?? (needsUpscaler ? 2 : 1),
    'The comparison requires one complete observation for every selected model.',
  );
  const payload = modeledBranches
    ? observedModels.find((raw) => raw.models.some((m) => m.repoId === modeledBranches[0].resourceInstall.repoId))
    : observedModels[0];
  assert.equal(
    expected.length,
    modeledBranches?.length ?? (needsUpscaler ? 2 : 1),
    'Multiple model snapshots need their own reviewed binding.',
  );
  const { repoId, revision } = modeledBranches?.[0].resourceInstall ?? expected[0];
  assert.equal(payload.models.filter((m) => m.installed && m.repoId === repoId).length, 1);
  const model = selectInstalledModelIdentity(payload, repoId);
  assert.equal(model?.selectedRevision, revision);
  assert.equal(model.modelRevision, repoId + '@' + revision);
  assert.ok(
    model.fingerprint && model.revisions.some((r) => r.hash === revision && r.size > 0),
    'Missing checkpoint fingerprint.',
  );
  const models = modelSetIdentity([model]);
  verifyRetainedFamilyTask(job, model.modelRevision);
  assert.deepEqual(buildRetainedGalleryProvenance(bundle.association), bundle);
  assert.equal(bundle.templateId, template.id);
  assert.equal(bundle.association.originalGraphHash, identity.hash);
  assert.equal(identity.hash, lock.retainedGraphHash);
  const catalog = runtime.templates.find((t) => t.id === template.id);
  assert.ok(catalog, 'Missing current catalog template.');
  const settings = runtime.lockedSettingsForTemplate(catalog);
  assert.equal(canonicalJsonHash({ template: catalog, settings }), lock.reviewedTemplateSha256);
  assert.equal(runtime.templateLockHash(catalog), lock.reviewedCatalogLock.templateLockHash);
  assert.equal(runtime.promptSettingsHash(catalog), lock.reviewedCatalogLock.promptSettingsHash);
  const graph = identity.canonicalGraph;
  if (template.modelType === 'WanVACEPipeline') {
    const count = graph.nodes.filter((n) => n.module === 'modules.Spandrel' && n.action === 'Upscaler').length;
    assert.equal(count, Number(needsUpscaler), 'Missing independent upscaler installation or graph binding.');
  }
  const auxiliaryUpscaler = needsUpscaler
    ? reviewedVideoUpscaler(graph, expected[1], read(evidence.modelObservations[1]))
    : undefined;
  let inputItems = [];
  if (controlRoute) {
    inputItems = retainedTypedImageItems(graph, controlRoute, evidence.inputs, evidenceRoot);
  } else if (motionFamily) {
    inputItems = motionSourceRoles(graph, motionFamily).map(({ role, path }) => {
      const records = evidence.inputs.filter((r) => r.sourceValue === path);
      assert.equal(records.length, 1);
      const [r] = records,
        artifact = readCanonicalEvidenceFile(evidenceRoot, r.file, 64 * 1024 * 1024),
        upload = read(r.upload);
      assert.equal(upload.error, false);
      assert.equal(upload.path, path);
      assert.equal(upload.media.kind, 'video');
      assert.equal(upload.media.sha256, r.file.sha256);
      assert.equal(upload.media.sizeBytes, artifact.bytes.length);
      return { role, path, byteSize: artifact.bytes.length, contentHash: 'sha256:bytes:' + r.file.sha256 };
    });
    assert.equal(inputItems.length, evidence.inputs.length);
  } else if (withAnimation) {
    inputItems = evidence.inputs.map((record) => {
      const role = record.role ?? 'reference_image_1';
      assert.match(record.sourceValue, role === 'reference_image_1' ? /^@data\/images\//u : /^@data\/videos\//u);
      const artifact = readCanonicalEvidenceFile(evidenceRoot, record.file, 64 * 1024 * 1024);
      return {
        role,
        path: record.sourceValue,
        contentHash: 'sha256:bytes:' + record.file.sha256,
        byteSize: artifact.bytes.length,
      };
    });
  } else if (evidence.inputs.length) {
    const [record] = evidence.inputs;
    const sourceVideo =
      template.userInputs?.length === 1 &&
      template.userInputs[0].field === 'sourceVideo' &&
      template.userInputs[0].mediaType === 'video';
    assert.match(record.sourceValue, sourceVideo ? /^@data\/videos\//u : /^@data\/images\//u);
    const artifact = readCanonicalEvidenceFile(evidenceRoot, record.file, 64 * 1024 * 1024);
    if (sourceVideo) {
      const upload = read(record.upload);
      assert.equal(upload.error, false);
      assert.equal(upload.path, record.sourceValue);
      assert.equal(upload.media.kind, 'video');
      assert.equal(upload.media.sha256, record.file.sha256);
      assert.equal(upload.media.sizeBytes, artifact.bytes.length);
    }
    inputItems = [
      {
        role: sourceVideo ? 'source_video' : 'reference_image_1',
        path: record.sourceValue,
        contentHash: 'sha256:bytes:' + record.file.sha256,
        byteSize: artifact.bytes.length,
      },
    ];
  }
  const graphSignature = retainedResourceGraphSignature(
    controlRoute
      ? normalizedTypedImageGraph(graph, controlRoute, inputItems, inputItems)
      : motionFamily
        ? normalizeMotionInputs(graph, motionFamily, inputItems, inputItems)
        : withAnimation
          ? normalizeAnimationInputGraph(graph, inputItems, inputItems)
          : inputItems.length
            ? retainedInputGraph(graph, inputItems[0])
            : graph,
    Boolean(soundtrackModels),
  );
  return {
    format: RETAINED_BASELINE,
    template: {
      id: template.id,
      catalogTemplateLockHash: runtime.templateLockHash(catalog),
      promptSettingsHash: runtime.promptSettingsHash(catalog),
      lockedSettings: settings,
      expectedOutput: catalog.example?.expectedOutput ?? {},
    },
    sourceTaskId: receipt.taskId,
    models,
    modelRevision: model.modelRevision,
    resourceInstall: checkedResourceInstall(payload, repoId),
    ...(integratedFluxControl ? { integratedFluxControl: true } : {}),
    ...(motionFamily ? { motionFamily, motionModels } : {}),
    ...(auxiliaryUpscaler ? { auxiliaryUpscaler } : {}),
    ...(soundtrackModels ? { auxiliarySoundtrack: soundtrackModels[1] } : {}),
    ...(controlModels ? { auxiliaryControlNet: controlModels[1] } : {}),
    ...(withAnimation ? { animationInputRoles: true } : {}),
    inputs: { count: inputItems.length, hash: sha256Value('input-artifacts-v1', inputItems), items: inputItems },
    graph: { canonicalGraph: graph },
    graphSignature,
  };
}

export function readRegisteredResourceReference({
  clientRoot,
  backendRoot,
  template,
  referenceSha256,
  historicalTaskId,
}) {
  assert.match(referenceSha256, /^sha256:[0-9a-f]{64}$/u, 'Expected a content-addressed template proof.');
  const path = join(backendRoot, 'data', 'qualification', 'release', 'template-run-receipts.v2.json');
  if (historicalTaskId !== undefined && !existsSync(path)) return null;
  const registry = readJson(path);
  assert.equal(registry.format, 'modiff.template-run-receipt-registry.v2');
  const records = registry.receipts.filter((r) => r.proofSha256 === referenceSha256 && r.templateId === template.id);
  if (historicalTaskId !== undefined && !records.length) return null;
  assert.equal(records.length, 1, 'A unique registered live template run is required for this reference.');
  const row = records[0];
  if (historicalTaskId !== undefined) {
    assert.equal(row.taskId, historicalTaskId);
    assert.ok(
      Date.parse(row.capturedAt) < Date.parse(template.lastSuccessfulRealRun.capturedAt),
      'The original template run must predate its replacement.',
    );
  }
  assert.equal(row.proofKind, 'real_backend_weights');
  assert.equal(row.format, 'modiff.template-run-receipt.v2');
  assert.equal(row.catalogTemplateLockHash, template.lastSuccessfulRealRun.catalogTemplateLockHash);
  assert.equal(row.promptSettingsHash, template.lastSuccessfulRealRun.promptSettingsHash);
  assert.equal(row.canonicalWorkflowHash, template.graphHash);
  const proof = readReleaseRunProvenance({
    clientRoot,
    backendRoot,
    receipt: {
      ...row,
      provenanceHash: row.proofSha256,
      provenancePath: row.proofPath,
    },
  });
  assert.deepEqual(proof.blockers, []);
  assert.deepEqual(validateRunProvenance(proof), []);
  if (historicalTaskId !== undefined) assert.equal(row.capturedAt, proof.capturedAt);
  if (row.modelRevision !== template.exactModelRevision) {
    const library = readJson(join(backendRoot, 'data', 'workflow-library-manifest.json'));
    const matches = library.workflows.filter((item) => item.id === template.canonicalWorkflowId);
    assert.equal(matches.length, 1);
    const path = template.canonicalWorkflowPath;
    assert.match(path, /^studio\/[\w-]+\/[\w-]+\.json$/u);
    checkRegisteredImageConditioningReference(
      proof,
      template,
      matches[0],
      readJson(join(backendRoot, 'data', 'graphs', path)),
    );
  }
  assert.equal(proof.template.catalogTemplateLockHash, row.catalogTemplateLockHash);
  assert.equal(proof.template.promptSettingsHash, row.promptSettingsHash);
  return proof;
}

export async function readResourceWorkloadBaseline({
  clientRoot,
  backendRoot,
  template,
  runtime,
  referenceSha256,
  originalRun,
  allowVideoUpscaler = false,
  allowAnimationInputs = false,
  allowMotion = false,
  allowSoundtrack = false,
}) {
  if (referenceSha256 !== undefined)
    return readRegisteredResourceReference({ clientRoot, backendRoot, template, referenceSha256 });
  const receipt = template.lastSuccessfulRealRun;
  const roots = { clientRoot, backendRoot };
  if (originalRun && receipt?.taskId && originalRun.taskId !== receipt.taskId) {
    const original = readRegisteredResourceReference({
      ...roots,
      template,
      referenceSha256: originalRun.proofSha256,
      historicalTaskId: originalRun.taskId,
    });
    if (original) return original;
  }
  if (receipt?.proofFormat !== RETAINED_GALLERY_PROVENANCE_FORMAT)
    return readReleaseRunProvenance({ ...roots, receipt });
  const bundle = readLockedReleaseDocument({ ...roots, receipt });
  const matches = lockFiles.filter((name) => Object.hasOwn(readJson(join(clientRoot, 'config', name)), template.id));
  assert.equal(matches.length, 1, 'No unique reviewed original workload lock.');
  const registry = readJson(
    join(backendRoot, 'data', 'qualification', 'release', 'canonical-workflow-run-receipts.v1.json'),
  );
  const catalog = runtime ?? (await loadTemplateRuntime(clientRoot));
  const results = await readLockedFamilyObservations(
    { ...roots, templates: [template], registry },
    matches[0],
    () => true,
    (job) =>
      projectRetainedResourceBaseline(job, bundle, catalog, {
        allowVideoUpscaler,
        allowAnimationInputs,
        allowMotion,
        allowSoundtrack,
      }),
  );
  assert.equal(results.length, 1, 'No unique verified original workload.');
  return results[0];
}
