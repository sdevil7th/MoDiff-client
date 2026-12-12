import { isMotionPipeline, checkMotionConsumption } from './retained-motion-resource.mjs';
import { checkSoundtrackExecution } from './retained-video-soundtrack.mjs';
import { checkQwenControlSampler } from './retained-qwen-control-resource.mjs';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  canonicalGraphIdentity,
  modelSetIdentity,
  selectInstalledModelIdentity,
  sha256Value,
} from './live-proof-provenance.mjs';
import { readCanonicalEvidenceFile } from './release-contract-core.mjs';
import {
  assertRetainedOffloadSettings,
  assertRetainedResourceGraph,
  readResourceWorkloadBaseline,
} from './retained-resource-baseline.mjs';
import {
  checkedResourceInstall,
  sameRetainedInstalledSnapshot,
  verifiedAuxiliaryCheckpoint,
} from './retained-resource-snapshots.mjs';
import { verifiedVideoUpscalerModelSet } from './retained-video-upscaler-dependency.mjs';
import { projectWanVideoStages } from './retained-wan-video-stages.mjs';
import { animationRoles, checkAnimationConsumption } from './retained-video-conditioning.mjs';
import { decodedMediaHash, technicalMediaErrors, technicalResourceVideoErrors } from './template-gallery-harness.mjs';

import {
  typedControlRoute,
  fluxIntegratedClass,
  isIntegratedFluxControl,
  checkTypedImageConsumption,
  verifyFluxControlDiskActivity,
} from './retained-flux-control-resource.mjs';
import { integratedControlExecutionClass } from './saved-control-image-evidence.mjs';

// These loaders at 70365952 honor the explicit precision and either move the
// pipeline to the GPU or retain an already-complete GPU device map. LTX-2
// includes that placement in loading; the other adapters time it separately.
const videoLoaders = new Set([
  'Wan22Pipeline',
  'WanImageToVideoPipeline',
  'WanVACEPipeline',
  'WanAnimatePipeline',
  'LTX2Pipeline',
  'LTX2ConditionPipeline',
  'LTXI2VLongMultiPromptPipeline',
  'SanaVideoPipeline',
  'SanaImageToVideoPipeline',
  'MochiPipeline',
  'AllegroPipeline',
]);
const placementDuringLoad = new Set([
  'LTX2Pipeline',
  'LTX2ConditionPipeline',
  'LTXI2VLongMultiPromptPipeline',
  'WanAnimatePipeline',
]);
// The direct 3D adapter explicitly calls apply_pipeline_offload after safe component assembly.
const videoWorker = {
  commit: '70365952c721e75cc32be5864a66e052459092e3',
  fingerprint: 'sha256:backend-source-v1:74aa36a844b4bbf43b50abb3bc56b6aff566cf8478c0b39b05050b52f94729fe',
};
const windowsWorker = {
  commit: 'b99a864bd158dbabea7c2340142fec24703d18f1',
  fingerprint: 'sha256:backend-source-v1:e001221fb1621d36e7cf0f1abaddf602c0bbea2acdfcbfe03d9ac8a51a4ffeb2',
  // The detached Windows worktree has LF for eleven tracked files that had CRLF in the first worker.
  lfFingerprint: 'sha256:backend-source-v1:d6db23239d66d84d59901d260bba7ab6bef9485c026134abbe16c36726a9420e',
};
const evoWorker = {
  commit: '35bae651edd190cf0faf656448043273aea3f88f',
  fingerprint: 'sha256:backend-source-v1:68a64031785653e754f8d7803f195b80a728746241d0a09ad02e19d18b959b78',
};
const videoContract = {
  worker: videoWorker,
  backend: 'rocm',
  dtype: 'bfloat16',
  module: 'modules.DiffusersVideo',
  actions: ['Generate', 'GenerateVideoAudio'],
  fields: ['seed', 'width', 'height', 'num_frames', 'num_inference_steps', 'guidance_scale', 'prompt'],
  modes: ['none'],
};
const shapeContract = {
  worker: windowsWorker,
  backend: 'cuda',
  dtype: 'float16',
  module: 'modules.DiffusersThreeD',
  actions: ['GenerateRenderedArtifact'],
  fields: ['seed', 'num_inference_steps', 'guidance_scale', 'prompt'],
  modes: ['none', 'sequential_cpu'],
};
const imageContract = {
  ...videoContract,
  module: 'modules.DiffusersImage',
  actions: ['Generate'],
  fields: ['seed', 'width', 'height', 'num_inference_steps', 'guidance_scale', 'prompt'],
  media: 'image',
};
const cloudImageActions = new Map([
  ['ChromaPipeline', 'Generate'],
  ['ChromaImg2ImgPipeline', 'Edit'],
  ['QwenImageEditPipeline', 'Edit'],
  ['QwenImageEditPlusPipeline', 'Edit'],
]);
const usesTrueCfg = (modelType) => modelType === 'QwenImageEditPipeline' || modelType === 'QwenImageEditPlusPipeline';
const audioContract = {
  worker: windowsWorker,
  backend: 'cuda',
  dtype: 'bfloat16',
  module: 'modules.DiffusersAudio',
  actions: ['Generate'],
  fields: [
    'seed',
    'num_inference_steps',
    'guidance_scale',
    'prompt',
    'negative_prompt',
    'audio_duration',
    'sample_rate',
  ],
  modes: ['none', 'sequential_cpu'],
  media: 'audio',
};
function workloadContract(modelType, task) {
  if (modelType === 'QwenImageControlNetPipeline')
    return {
      ...imageContract,
      actions: ['ControlGenerate'],
      fields: imageContract.fields.filter((f) => f !== 'guidance_scale'),
      modes: ['none', 'sequential_cpu'],
    };
  if (modelType === 'WanTI2VPipeline') return { ...videoContract, modes: ['none', 'model_cpu'] };
  if (modelType === 'LattePipeline') return { ...videoContract, dtype: 'float16' };
  if (modelType === 'WanVideoPipeline')
    return {
      ...videoContract,
      actions: ['Denoise'],
      fields: videoContract.fields.filter((field) => field !== 'prompt'),
    };
  if (modelType === 'OmniGenPipeline') {
    if (task?.runtimeMeasurement?.backend === 'cuda')
      return { ...imageContract, worker: windowsWorker, backend: 'cuda', modes: ['none'] };
    if (task?.runtimeFingerprint?.backendSource?.fingerprint === evoWorker.fingerprint)
      return { ...imageContract, worker: evoWorker, modes: ['sequential_cpu'] };
    return { ...imageContract, modes: ['none', 'sequential_cpu'] };
  }
  if (isIntegratedFluxControl(modelType))
    return {
      ...imageContract,
      actions: ['ControlEdit'],
      fields: [...imageContract.fields, 'strength', 'max_sequence_length'],
      modes: ['none', 'group_disk'],
    };
  if (cloudImageActions.has(modelType))
    return {
      ...imageContract,
      actions: [cloudImageActions.get(modelType)],
      fields: imageContract.fields.filter((key) => key !== 'guidance_scale'),
      modes: ['none', 'sequential_cpu'],
    };
  if (modelType === 'StableDiffusionXLInstructPix2PixPipeline')
    return {
      ...imageContract,
      worker: windowsWorker,
      backend: 'cuda',
      dtype: 'float16',
      modes: ['model_cpu'],
      actions: ['Edit'],
    };
  if (modelType === 'StableVideoDiffusionPipeline')
    return {
      ...videoContract,
      worker: windowsWorker,
      backend: 'cuda',
      dtype: 'float16',
      fields: [...videoContract.fields, 'frame_rate'],
    };
  if (isMotionPipeline(modelType))
    return { ...videoContract, worker: windowsWorker, backend: 'cuda', dtype: 'float16' };
  if (modelType === 'LongCatAudioDiTPipeline') return audioContract;
  if (modelType === 'StableAudioPipeline') return { ...audioContract, modes: ['none'] };
  if (modelType === 'AudioLDM2Pipeline') return { ...audioContract, dtype: 'float16' };
  if (modelType === 'ShapEPipeline') return shapeContract;
  if (modelType === 'AllegroPipeline') return { ...videoContract, modes: ['none', 'sequential_cpu'] };
  assert.ok(videoLoaders.has(modelType));
  return videoContract;
}

function assertWorkerFingerprint(worker, actual) {
  assert.ok(actual && (actual === worker.fingerprint || actual === worker.lfFingerprint));
}

export function checkVideoResourceExecution(
  { graph, acknowledgment, task, output, events },
  baseline,
  modelType,
  inputs = [],
) {
  const contract = workloadContract(modelType, task);
  const controlRoute = typedControlRoute(baseline);
  if (modelType === 'QwenImageControlNetPipeline') assert.ok(baseline.auxiliaryControlNet);
  // The split Wan route is advertised as WanVideoPipeline, but its pinned
  // loader and its delivered output identify the concrete WanPipeline class.
  const pipelineClass = baseline.splitWan
    ? 'WanPipeline'
    : baseline.integratedFluxControl
      ? fluxIntegratedClass
      : modelType;
  if (isIntegratedFluxControl(modelType)) {
    const [model] = baseline.models.items;
    assert.equal(baseline.integratedFluxControl, true);
    assert.equal(
      integratedControlExecutionClass(
        {
          modelType,
          workflowId: modelType + ':control_edit_image',
          task: 'control_edit_image',
          modelSet: [{ repoId: model.repoId, revision: model.selectedRevision }],
        },
        output,
      ),
      pipelineClass,
    );
  }
  const loaders = Object.values(graph.nodes).filter((n) => n.module === contract.module && n.action === 'LoadPipeline');
  assert.equal(loaders.length, 1);
  const mode = loaders[0].params.offload_mode?.value;
  assert.ok(contract.modes.includes(mode));
  const plan = { dtype: contract.dtype, offloadMode: mode, quantizationMode: 'none' };
  const canonical = canonicalGraphIdentity(graph).canonicalGraph;
  if (modelType === 'WanTI2VPipeline') assert.ok(baseline.auxiliarySoundtrack);
  assertRetainedResourceGraph(baseline, canonical, inputs);
  assertRetainedOffloadSettings(canonical, plan, Boolean(baseline.auxiliarySoundtrack));
  const completion = events.filter((e) => e.type === 'graph_completed');
  assert.equal(completion.length, 1);
  const [terminal] = completion;
  assert.equal(acknowledgment.error, false);
  assert.equal(acknowledgment.task_id, task.task_id);
  assert.equal(acknowledgment.sid, graph.sid);
  assert.deepEqual(task.workflow_snapshot, graph.runtimeHints.workflowSnapshot);
  assert.deepEqual(terminal.runtimeHints.workflowSnapshot, task.workflow_snapshot);
  assert.equal(task.status, 'completed');
  assert.equal(task.attempt_index, 0);
  assert.equal(task.resourceCandidateId, null);
  assert.equal(task.sid, graph.sid);
  assert.equal(task.client_run_id, graph.runtimeHints.clientRunId);
  assert.equal(task.workflow_tab_id, graph.runtimeHints.workflowTabId);
  assert.notEqual(task.task_id, baseline.sourceTaskId);
  assert.ok(events.every((e) => e.task_id === task.task_id));
  assert.deepEqual(terminal.resourceRetryHistory, []);
  assert.deepEqual(terminal.runtimeMeasurement, task.runtimeMeasurement);
  assert.deepEqual(terminal.runtimePreparation, task.runtimePreparation);
  assert.deepEqual(terminal.runtimeFingerprint, task.runtimeFingerprint);
  for (const key of ['sid', 'client_run_id', 'workflow_tab_id', 'run_input_hash'])
    assert.equal(terminal[key], task[key]);
  assert.equal(task.runtimePreparation.resourceMode, 'expert');
  assert.equal(task.runtimePreparation.residentRecipeReusable, false);
  if (baseline.integratedFluxControl)
    assert.ok([modelType, pipelineClass].includes(task.runtimePreparation.incomingModelFamily));
  else assert.equal(task.runtimePreparation.incomingModelFamily, modelType);
  assertWorkerFingerprint(contract.worker, task.runtimeFingerprint.backendSource.fingerprint);
  const measured = task.runtimeMeasurement;
  assert.equal(measured.peakMeasurementVersion, 2);
  assert.equal(measured.backend, contract.backend);
  assert.match(measured.device, /^cuda:\d+$/u);
  assert.ok(Number.isSafeInteger(measured.peakAllocatedBytes) && measured.peakAllocatedBytes > 0);
  assert.ok(Number.isFinite(measured.elapsedSeconds) && measured.elapsedSeconds > 0);
  assert.ok(task.phase_timings.loading > 0 && task.phase_timings.denoising > 0);
  if (!placementDuringLoad.has(modelType)) assert.ok(task.phase_timings.component_placement > 0);
  assert.equal(output.taskId, task.task_id);
  assert.equal(output.clientRunId, task.client_run_id);
  assert.equal(output.workflowTabId, task.workflow_tab_id);
  assert.equal(output.runInputHash, task.run_input_hash);
  assert.equal(output.sid, task.sid);
  assert.equal(output.attemptIndex, 0);
  assert.equal(output.nodeId, task.current_node);
  assert.equal(output.backendProvenance.backendExecutionId, task.task_id);
  // The video/audio export can omit a single model label. Its two loaders,
  // their actual parameters and both wires to the export are verified below.
  if (!baseline.auxiliarySoundtrack || Object.hasOwn(output, 'modelType')) {
    assert.equal(output.modelType, pipelineClass);
  }
  assert.equal(output.displayType, contract.media ?? 'video');
  assert.equal(output.mediaItems.length, 1);
  const observed = output.resolvedExecutionInputs;
  assert.equal(observed.taskId, task.task_id);
  assert.equal(observed.source, 'backend-execution');
  assert.equal(observed.nodeId, output.nodeId);
  assert.equal(observed.attemptIndex, 0);
  assert.equal(observed.truncated, false);
  assert.deepEqual(observed.uncapturedNodeIds, []);
  assert.deepEqual(observed.nodes.map((n) => n.nodeId).sort(), Object.keys(graph.nodes).sort());
  for (const owner of observed.nodes) {
    const node = graph.nodes[owner.nodeId];
    assert.equal(owner.action, node.action);
    assert.equal(owner.module, node.module);
    // Even a matching graph cannot establish that a cached pipe or output
    // was measured. Require the actual loader, generator and output owner.
    if (
      ![contract.module, 'modules.Audio', 'modules.Video', 'modules.Image', 'modules.Spandrel'].includes(
        owner.module,
      ) &&
      !(baseline.motionFamily && owner.module === 'modules.VideoConditioning')
    )
      continue;
    const succeeded = events.filter((e) => e.type === 'executed' && e.node === owner.nodeId);
    assert.equal(succeeded.length, 1);
    assert.equal(succeeded[0].status, 'succeeded');
    assert.equal(succeeded[0].hasChanged, true);
    assert.ok(succeeded[0].executionTime.last > 0);
  }
  const single = (module, actions) => {
    const owners = observed.nodes.filter((n) => n.module === module && actions.includes(n.action));
    assert.equal(owners.length, 1);
    return owners[0];
  };
  const loader = single(contract.module, ['LoadPipeline']);
  const sampler = single(contract.module, contract.actions);
  const delivery =
    contract.media === 'image'
      ? single('modules.Image', ['Preview'])
      : contract.media === 'audio'
        ? single('modules.Audio', ['Export'])
        : single('modules.Video', ['Export', 'ExportWithAudio']);
  assert.equal(delivery.nodeId, output.nodeId);
  if (['modules.DiffusersVideo', 'modules.DiffusersImage'].includes(contract.module)) {
    const recipeFields = baseline.auxiliarySoundtrack
      ? checkSoundtrackExecution(graph, observed, events)
      : single('modules.DiffusersRuntime', ['DiffusersExecutionRecipe']).fields;
    assert.deepEqual(recipeFields.offload_mode, { source: 'literal', value: mode });
    if (!placementDuringLoad.has(modelType))
      assert.ok(
        events.some(
          (e) =>
            e.type === 'progress' &&
            e.node === loader.nodeId &&
            e.phase === 'component_placement' &&
            e.message === 'Applying ' + mode + ' offload',
        ),
      );
    if (modelType === 'OmniGenPipeline' || cloudImageActions.has(modelType) || controlRoute) {
      // This loader records the OffloadResult after Diffusers has applied the requested placement.
      const applied = new Set(
        events
          .filter((e) => e.type === 'progress' && e.node === loader.nodeId && e.phase === 'component_placement')
          .map((e) => e.message)
          .filter((message) => message?.startsWith('Registering pipeline memory (')),
      );
      const methods =
        mode === 'none'
          ? ['to_device', 'preserve_device_map']
          : mode === 'group_disk'
            ? ['component_group_offload']
            : ['enable_sequential_cpu_offload'];
      assert.equal(applied.size, 1);
      assert.ok(methods.some((method) => applied.has(`Registering pipeline memory (${method})`)));
    }
  }
  if (baseline.auxiliaryUpscaler) {
    const upscaler = single('modules.Spandrel', ['Upscaler']);
    assert.equal(
      canonical.nodes.find((n) => n.module === 'modules.Spandrel' && n.action === 'Upscaler').key,
      baseline.auxiliaryUpscaler.canonicalNodeKey,
    );
    assert.deepEqual(upscaler.fields.model_id, {
      source: 'literal',
      value: graph.nodes[upscaler.nodeId].params.model_id.value.value,
    });
    assert.deepEqual(upscaler.fields.device, { source: 'literal', value: measured.device });
  }
  if (baseline.motionFamily) {
    checkMotionConsumption(graph, modelType, inputs, observed, events);
  } else if (controlRoute) {
    checkTypedImageConsumption(graph, sampler, observed, inputs, controlRoute);
    if (baseline.auxiliaryControlNet) {
      checkQwenControlSampler(graph.nodes[sampler.nodeId], sampler);
    } else {
      // Integrated FLUX control does not consume the separate ControlNet guidance window.
      for (const key of ['negative_prompt', 'conditioning_scale', 'control_guidance_start', 'control_guidance_end'])
        assert.deepEqual(sampler.fields[key], { value: null, source: 'literal' });
    }
  } else if (baseline.animationInputRoles) {
    checkAnimationConsumption(graph, observed, sampler, inputs);
  } else if (inputs.length) {
    const image = single('modules.Image', ['Load']);
    const [input] = inputs;
    // Image.Load computes this value over the same bytes it decodes.
    assert.deepEqual(image.fields.source_hashes, {
      source: 'literal',
      value: [input.contentHash.slice('sha256:bytes:'.length)],
    });
    const socket = graph.nodes[sampler.nodeId].params[contract.media === 'image' ? 'image' : 'reference_images'];
    assert.equal(socket.sourceId, image.nodeId);
    assert.equal(socket.sourceKey, 'image');
  }
  const [model] = baseline.models.items;
  for (const [key, value] of Object.entries({
    model_id: model.repoId,
    revision: model.selectedRevision,
    pipeline_class: pipelineClass,
    dtype: plan.dtype,
    device: measured.device,
    offload_mode: mode,
    auto_offload: mode !== 'none',
  }))
    assert.deepEqual(loader.fields[key], { value, source: 'literal' });
  if (baseline.splitWan) {
    const enc = single(contract.module, ['EncodeInputs']);
    const dec = single(contract.module, ['DecodeLatents']);
    for (const key of ['prompt', 'negative_prompt', 'guidance_scale', 'max_sequence_length'])
      assert.deepEqual(enc.fields[key], { value: graph.nodes[enc.nodeId].params[key].value, source: 'literal' });
    for (const stage of [enc, sampler, dec])
      assert.deepEqual(stage.fields.executed_task, { value: 'text_to_video', source: 'literal' });
    assert.deepEqual(dec.fields.output_type, { value: 'pil', source: 'literal' });
  }
  for (const key of contract.fields) {
    // Standard audio uses its shared step and guidance controls. Blank negative
    // prompts are normalized to null by the exact native adapter.
    const alias =
      contract.media === 'audio'
        ? { num_inference_steps: 'stable_audio_steps', guidance_scale: 'stable_audio_guidance' }[key]
        : undefined;
    const input = graph.nodes[sampler.nodeId].params[alias ?? key];
    assert.ok(input && input.sourceId === undefined);
    const value = contract.media === 'audio' && key === 'negative_prompt' && input.value === '' ? null : input.value;
    assert.deepEqual(sampler.fields[key], { value, source: 'literal' });
  }
  if (cloudImageActions.has(modelType)) checkCloudImageControls(modelType, graph.nodes[sampler.nodeId], sampler);
  if (contract.media === 'audio') assert.deepEqual(sampler.fields.output_type, { value: 'pt', source: 'literal' });
  if (contract.media === 'image' || modelType === 'StableVideoDiffusionPipeline') {
    const modeOwner = contract.media === 'image' ? loader : sampler;
    const mode = graph.nodes[modeOwner.nodeId].params.mode.value;
    assert.deepEqual(sampler.fields.executed_task, { value: mode, source: 'literal' });
    assert.deepEqual(sampler.fields.output_type, { value: 'pil', source: 'literal' });
  }
  return plan;
}

// Qwen Edit routes its Guidance control to true CFG; strength and the separate
// distilled guidance parameter are unused. Chroma consumes strength only for editing.
export function checkCloudImageControls(modelType, node, observation) {
  assert.equal(node.action, cloudImageActions.get(modelType));
  const field = (key, value) => assert.deepEqual(observation.fields[key], { source: 'literal', value });
  for (const key of ['negative_prompt', 'max_sequence_length']) field(key, node.params[key].value);
  field('strength', modelType === 'ChromaImg2ImgPipeline' ? node.params.strength.value : null);
  field(usesTrueCfg(modelType) ? 'true_cfg_scale' : 'guidance_scale', node.params.guidance_scale.value);
  if (usesTrueCfg(modelType)) field('guidance_scale', null);
}

// A new sample can reproduce an already accepted short motion clip exactly.
// Carry an inherited flash diagnostic with the private measurement only when
// both the delivered byte stream and all decoded frames match the reviewed run.
export function inheritedMotionDiagnostics(errors, receipt, encodedHash, decodedHash) {
  const expected = 'video contains one or more isolated full-frame luminance flashes';
  const exact =
    /^sha256:bytes:[a-f0-9]{64}$/u.test(encodedHash) &&
    encodedHash === receipt.outputHash &&
    /^sha256:decoded-video-framemd5:[a-f0-9]{64}$/u.test(decodedHash) &&
    decodedHash === receipt.decodedOutput?.hash;
  const inheritedWarnings = exact ? errors.filter((e) => e === expected) : [];
  return { errors: errors.filter((e) => !inheritedWarnings.includes(e)), inheritedWarnings };
}

// A remote worker provides process attestations in both health responses.
// Recompute the full source inventory once and match each independent
// attestation to it, including its timestamp and process-start claim.
export function checkVideoWorkerSource(
  inventory,
  task,
  before,
  after,
  modelType = task.runtimePreparation.incomingModelFamily,
) {
  const { worker } = workloadContract(modelType, task);
  checkNativeWorkerSource(inventory, task, before, after, worker);
}

export function checkNativeWorkerSource(inventory, task, before, after, worker) {
  const sourceFingerprint = task.runtimeFingerprint.backendSource.fingerprint;
  assertWorkerFingerprint(worker, sourceFingerprint);
  assert.equal(inventory.gitCommit, worker.commit);
  assert.equal(inventory.files.length, worker.fileCount ?? 270);
  assert.equal(inventory.fingerprint, sourceFingerprint);
  assert.equal(
    sha256Value('backend-source-v1', { gitCommit: inventory.gitCommit, files: inventory.files }),
    sourceFingerprint,
  );
  const attestation = task.runtimeFingerprint.backendSource;
  assert.equal(attestation.schemaVersion, 1);
  assert.equal(attestation.claim, 'process_start_backend_source_identity');
  assert.equal(attestation.fileCount, inventory.files.length);
  assert.equal(attestation.gitCommit, inventory.gitCommit);
  assert.equal(attestation.fingerprint, sourceFingerprint);
  assert.ok(Number.isFinite(Date.parse(attestation.capturedAt)));
  for (const health of [before, after]) {
    assert.equal(health.ready, true);
    assert.deepEqual(health.backend_source, attestation);
  }
}

// These are independently captured Expert benchmark repetitions. The original
// recipe and review stay attached to the earlier asset. Each new task retains
// its own encoded video, hardware readings and original submit/response pair.
export async function readNativeVideoResourceObservations(context) {
  const release = join(context.backendRoot, 'data', 'qualification', 'release');
  const names = [
    'native-video-resource-observations.v1.json',
    'native-3d-resource-observations.v1.json',
    'native-motion-resource-observations.v1.json',
    'native-audio-resource-observations.v1.json',
    'native-image-resource-observations.v1.json',
    'native-image-edit-resource-observations.v1.json',
    'native-windows-video-resource-observations.v1.json',
  ];
  const refs = names.flatMap((name) => {
    const path = join(release, name);
    if (!existsSync(path)) return [];
    const index = JSON.parse(readFileSync(path));
    assert.equal(index.schemaVersion, 1);
    return index.observations;
  });
  const used = new Set();
  const results = [];
  for (const ref of refs) {
    const descriptorFile = readCanonicalEvidenceFile(release, ref, 16384);
    const descriptor = JSON.parse(descriptorFile.bytes);
    assert.ok(
      [
        'modiff.native-video-resource-observation.v1',
        'modiff.native-audio-resource-observation.v1',
        'modiff.native-image-resource-observation.v1',
      ].includes(descriptor.format),
    );
    assert.equal(descriptor.schemaVersion, 1);
    const template = context.templates.find((t) => t.id === descriptor.templateId);
    assert.ok(template, 'Missing reviewed media template.');
    const kind = workloadContract(template.modelType).media ?? 'video';
    assert.equal(descriptor.format, 'modiff.native-' + kind + '-resource-observation.v1');
    const dir = dirname(descriptorFile.file);
    // Full-resolution exports can exceed the 32 MiB JSON/metadata limit.
    // Use the same bounded video allowance as retained Gallery inputs.
    const member = (key) =>
      readCanonicalEvidenceFile(
        dir,
        descriptor[key],
        key === 'video' && kind === 'video' ? 128 * 1024 * 1024 : undefined,
      );
    const read = (key) => JSON.parse(member(key).bytes);
    const reference = await readResourceWorkloadBaseline({
      ...context,
      template,
      allowVideoUpscaler: true,
      allowSoundtrack: true,
      allowAnimationInputs: true,
      allowMotion: true,
    });
    const baseline =
      template.modelType === 'WanVideoPipeline'
        ? projectWanVideoStages(reference, read('originalInstall'), read('originalUpscalerInstall'))
        : reference;
    let original;
    if (baseline.splitWan) {
      const [item] = reference.output.items;
      // The original v2 receipt embeds the independently decoded output; FPS
      // comes from that same graph's sole measured export.
      const graph = reference.graph.canonicalGraph;
      const [exporter] = graph.nodes.filter((n) => n.module === 'modules.Video' && n.action === 'Export');
      assert.equal(item.hasAudio, false);
      original = [
        {
          decodedOutput: {
            ...item,
            kind: 'video',
            hash: item.decodedSha256,
            fps: exporter.params.fps.value,
            audio: null,
          },
        },
      ];
    } else
      original = context.registry.receipts.filter(
        (r) => r.taskId === baseline.sourceTaskId && r.workflowId === template.canonicalWorkflowId,
      );
    assert.equal(original.length, 1);
    const { task, outputs } = read('run');
    assert.equal(outputs.length, 1);
    const [output] = outputs;
    const inputs = [];
    for (const item of baseline.inputs.items) {
      const controlRoute = typedControlRoute(baseline);
      const roles = baseline.animationInputRoles || baseline.motionFamily || controlRoute;
      const type = baseline.motionFamily
        ? { kind: 'video' }
        : controlRoute
          ? { kind: 'image' }
          : animationRoles[item.role];
      const fileKey = roles ? item.role : kind === 'image' ? 'firstReference' : 'image';
      const actual = member(fileKey),
        upload = read(roles || kind === 'image' ? fileKey + 'Upload' : 'upload');
      assert.equal(upload.error, false);
      assert.equal(upload.media.sha256, descriptor[fileKey].sha256);
      assert.equal(upload.media.sizeBytes, actual.bytes.length);
      assert.equal(upload.media.kind, type.kind);
      inputs.push({
        role: item.role,
        path: upload.path,
        byteSize: actual.bytes.length,
        contentHash: 'sha256:bytes:' + descriptor[fileKey].sha256,
      });
    }
    const plan = checkVideoResourceExecution(
      { graph: read('request'), acknowledgment: read('ack'), task, output, events: read('events') },
      baseline,
      template.modelType,
      inputs,
    );
    checkVideoWorkerSource(read('source'), task, read('before'), read('after'), template.modelType);
    if (baseline.integratedFluxControl && plan.offloadMode === 'group_disk') {
      const [loader] = output.resolvedExecutionInputs.nodes.filter(
        (n) => n.module === 'modules.DiffusersImage' && n.action === 'LoadPipeline',
      );
      verifyFluxControlDiskActivity(read('diskActivity'), task, loader.nodeId);
    }
    const key = descriptor.templateId + '|' + plan.offloadMode;
    assert.ok(!used.has(key));
    used.add(key);
    const [model] = baseline.models.items;
    const raw = read('install');
    const current = modelSetIdentity([selectInstalledModelIdentity(raw, model.repoId)]);
    if (template.modelType === 'ShapEPipeline') {
      assert.deepEqual(current, baseline.models);
      assert.deepEqual(checkedResourceInstall(raw, model.repoId), baseline.resourceInstall);
    } else
      assert.ok(
        sameRetainedInstalledSnapshot(baseline, {
          models: current,
          resourceInstall: checkedResourceInstall(raw, model.repoId),
          resourceSnapshotInventory: read('inventory'),
        }),
        'Current installed files do not match the pinned original model.',
      );
    const auxiliaryModels =
      baseline.motionModels?.slice(1) ?? [baseline.auxiliarySoundtrack, baseline.auxiliaryControlNet].filter(Boolean);
    const installedModels = auxiliaryModels.length
      ? modelSetIdentity([
          current.items[0],
          ...auxiliaryModels.map((m, i) =>
            verifiedAuxiliaryCheckpoint(m, read('auxiliaryInstall' + i), read('auxiliaryInventory' + i)),
          ),
        ])
      : baseline.auxiliaryUpscaler
        ? verifiedVideoUpscalerModelSet(
            baseline.auxiliaryUpscaler,
            current,
            read('upscalerInstall'),
            read('upscalerInventory'),
          )
        : current;
    const media = member(kind);
    assert.equal(output.mediaHash, 'sha256:bytes:' + descriptor[kind].sha256);
    assert.equal(output.mediaItems[0].mediaHash, output.mediaHash);
    assert.equal(output.mediaItems[0].byteSize, media.bytes.length);
    const decoded = await decodedMediaHash(media.file, kind);
    assert.ok(member(kind).bytes.equals(media.bytes), 'The media changed while it was being decoded.');
    let inheritedWarnings = [];
    if (kind === 'image') {
      const reference = original[0].decodedOutput;
      assert.match(reference.hash, /^sha256:decoded-rgba:[a-f0-9]{64}$/u);
      assert.equal(decoded.width, reference.width);
      assert.equal(decoded.height, reference.height);
      assert.deepEqual(technicalMediaErrors(decoded, baseline.template.expectedOutput, kind), []);
    } else if (kind === 'audio') {
      const reference = original[0].decodedOutput;
      assert.equal(reference.kind, 'audio');
      assert.match(reference.hash, /^sha256:decoded-audio-pcm-s16le-48000-stereo:[a-f0-9]{64}$/u);
      assert.equal(decoded.channels, reference.channels);
      assert.equal(decoded.sourceSampleRate, reference.sampleRate);
      assert.equal(decoded.durationSeconds, reference.durationSeconds);
      assert.deepEqual(technicalMediaErrors(decoded, baseline.template.expectedOutput, kind), []);
    } else {
      if (baseline.auxiliarySoundtrack) {
        assert.ok(original[0].decodedOutput.audio?.channels > 0);
        assert.equal(decoded.hasAudio, true);
      }
      const errors = technicalResourceVideoErrors(
        decoded,
        baseline.template.expectedOutput,
        original[0].decodedOutput,
        template.modelType === 'ShapEPipeline',
        Boolean(baseline.motionFamily),
        baseline.models.items[0].modelRevision,
      );
      const diagnostics = baseline.motionFamily
        ? inheritedMotionDiagnostics(errors, original[0], output.mediaHash, decoded.hash)
        : { errors, inheritedWarnings: [] };
      assert.deepEqual(diagnostics.errors, []);
      inheritedWarnings = diagnostics.inheritedWarnings;
    }
    const measured = task.runtimeMeasurement;
    assert.ok(
      template.resourceRecipes.declaredRecipes.some((r) => Object.keys(plan).every((key) => r[key] === plan[key])),
    );
    results.push({
      recipe: { modelType: template.modelType, ...plan },
      evidence: {
        ...(inheritedWarnings.length ? { inheritedWarnings } : {}),
        source: 'native_' + kind + '_resource_workload',
        candidateId: null,
        artifact: model.repoId,
        artifactRevision: model.modelRevision,
        hardwareFingerprint: task.runtimeFingerprint.fingerprint,
        capturedAt: new Date(task.completed_at * 1000).toISOString(),
        executionDurationSeconds: measured.elapsedSeconds,
        peakMemoryBytes: measured.peakAllocatedBytes,
        peakReservedBytes: measured.peakReservedBytes,
        processRssBytes: measured.processRssBytes,
        backend: measured.backend,
        device: measured.device,
        taskId: task.task_id,
        templateId: template.id,
        proofPath: 'data/qualification/release/' + ref.path,
        proofSha256: 'sha256:' + ref.sha256,
        bindingStatus: 'legacy_unbound',
        routeBindingHash: null,
        modelSetHash: installedModels.hash,
      },
    });
  }
  return results;
}
