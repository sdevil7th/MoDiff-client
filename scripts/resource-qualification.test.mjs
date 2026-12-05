import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

import {
  canonicalGraphIdentity,
  inputArtifactsIdentity,
  liveProofLockHash,
  sha256Value,
} from './live-proof-provenance.mjs';
import {
  checkRegisteredResourceSubmission,
  resourceRecipeFromProvenance,
  resourceRecipeHash,
  resourceWorkloadHash,
  validateResourceQualificationEvidence,
} from './resource-qualification.mjs';
import { resourceRouteBindingHash } from './resource-route-binding.mjs';
import {
  guardResourceSubmission,
  readRegisteredResourceReference,
  readResourceWorkloadBaseline,
} from './retained-resource-baseline.mjs';
import { retainedImageFamilyEvidence } from './retained-image-resource-coverage.mjs';
import { fixedSpeechResourcePlan } from './retained-speech-resource-coverage.mjs';

test('a registered reference checks the actual ordered submission and verified inputs before GPU work', async () => {
  const input = {
    role: 'referenceImages[0]',
    path: '@data/source.webp',
    contentHash: 'sha256:bytes:' + 'a'.repeat(64),
    byteSize: 128,
  };
  const relocated = { ...input, role: 'reference_image_1', path: '/mounted/input.webp' };
  const graph = {
    nodes: {
      text: {
        module: 'modules.ModularDiffusers',
        action: 'EncodePrompt',
        params: { prompt: { value: 'silver bottle' } },
      },
      image: {
        module: 'modules.Image',
        action: 'Load',
        params: { file: { display: 'filebrowser', value: [input.path] } },
      },
      encode: {
        module: 'modules.ModularDiffusers',
        action: 'ImageEncode',
        params: { image: { sourceId: 'image', sourceKey: 'image' } },
      },
      denoise: {
        module: 'modules.ModularDiffusers',
        action: 'Denoise',
        params: {
          image_latents: { sourceId: 'encode', sourceKey: 'image_latents' },
          text_embeddings: { sourceId: 'text', sourceKey: 'text_embeddings' },
        },
      },
    },
    paths: [['text', 'image', 'encode', 'denoise']],
  };
  const baseline = provenance();
  baseline.graph.canonicalGraph = canonicalGraphIdentity(graph).canonicalGraph;
  baseline.inputs = inputArtifactsIdentity([input]);
  baseline.inputArtifactsHash = baseline.inputs.hash;

  async function submit(proposal, files, accepted) {
    let handler;
    let forwarded = 0;
    let refused = 0;
    const page = {
      route: async (_endpoint, fn) => {
        handler = fn;
      },
      unroute: async (_endpoint, fn) => {
        assert.equal(handler, fn);
        handler = null;
      },
    };
    const run = guardResourceSubmission({
      page,
      queue: async () => {
        await handler({
          request: () => ({ method: () => 'POST', postDataJSON: () => proposal }),
          continue: async () => {
            forwarded++;
          },
          fulfill: async ({ status }) => {
            assert.equal(status, 409);
            refused++;
          },
        });
        if (refused) throw new Error('The server returned HTTP 409.');
        return { response: {} };
      },
      checkGraph: (outgoing) => checkRegisteredResourceSubmission(baseline, outgoing, files),
    });
    if (accepted) await run;
    else await assert.rejects(run, /changed the locked workload/);
    assert.equal(forwarded, Number(accepted));
    assert.equal(refused, Number(!accepted));
    assert.equal(handler, null);
  }
  await submit(graph, [input], true);
  const onAnotherHost = structuredClone(graph);
  onAnotherHost.nodes.image.params.file.value = [relocated.path];
  await submit(onAnotherHost, [relocated], true);
  const reordered = structuredClone(onAnotherHost);
  reordered.paths = [['image', 'encode', 'text', 'denoise']];
  await submit(reordered, [relocated], false);
  const edited = structuredClone(onAnotherHost);
  edited.nodes.text.params.prompt.value = 'different bottle';
  await submit(edited, [relocated], false);
  await submit(onAnotherHost, [{ ...relocated, contentHash: 'sha256:bytes:' + 'b'.repeat(64) }], false);
  await submit(onAnotherHost, [], false);
});

test('speech placement requires the native owner, exact artifact and attested loader path', () => {
  const repo = 'facebook/wav2vec2-base-960h';
  const revision = '22aad52d435eb6dbaf354bdad9b0da84ce7d6156';
  const proof = {
    receipt: {
      workflowId: 'HuggingFaceCTCSpeechRecognitionModel:speech_to_text',
      taskId: 'test',
      backendSourceFingerprint: 'src',
      modelSet: [{ repoId: repo, revision }],
      resourceCandidateId: null,
    },
    identity: {
      fingerprint: 'src',
      files: [
        {
          path: 'modules/HuggingFaceSpeech/main.py',
          sha256: '9f8adda57d405b29c0340f492950fbc57b1bbdbd7979c3cb116ad110ff5c6345',
        },
        { path: 'utils/torch_utils.py', sha256: '7732c626f38cf6ddb6bf1ceecf71eba2df5b33f7e2eb6c8f248a49d2153501be' },
      ],
    },
    run: {
      task: {
        task_id: 'test',
        status: 'completed',
        runtimeMeasurement: { device: 'cuda:0', backend: 'cuda' },
        resourceCandidateId: null,
        runtimeFingerprint: {
          backendSource: { fingerprint: 'src' },
          packages: { torch: '2.11.0+cu128', transformers: '5.18.0' },
        },
      },
      outputs: [
        {
          resolvedExecutionInputs: {
            nodes: [
              {
                module: 'modules.HuggingFaceSpeech',
                action: 'LoadCTCSpeechRecognitionModel',
                fields: {
                  device: { value: 'cuda:0', source: 'literal' },
                  dtype: { value: 'float32', source: 'literal' },
                },
              },
            ],
            summary: { repo, revision, dtype: 'float32', device: 'cuda:0', modelType: 'AutoModelForCTC' },
          },
        },
      ],
    },
  };
  assert.deepEqual(fixedSpeechResourcePlan(proof), {
    dtype: 'float32',
    device: 'cuda:0',
    offloadMode: 'none',
    quantizationMode: 'none',
  });
  for (const mutate of [
    (f) => {
      f.run.outputs[0].resolvedExecutionInputs.nodes.length = 0;
    },
    (f) => {
      f.run.outputs[0].resolvedExecutionInputs.nodes[0].fields.dtype.value = 'float16';
    },
    (f) => {
      f.identity.files[0].sha256 = 'b'.repeat(64);
    },
    (f) => {
      f.identity.files.pop();
    },
    (f) => {
      f.receipt.modelSet[0].revision = 'c'.repeat(40);
    },
    (f) => {
      f.run.task.runtimeFingerprint.packages.transformers = 'unknown';
    },
    (f) => {
      f.run.task.runtimeMeasurement.device = 'cpu';
    },
  ]) {
    const changed = structuredClone(proof);
    mutate(changed);
    assert.throws(() => fixedSpeechResourcePlan(changed));
  }
});

test('retained Expert measurements qualify only the declared reviewed workload', () => {
  const modelType = 'DDIMPipeline';
  const workflowId = modelType + ':unconditional_image';
  const settings = { dtype: 'float32', quantizationMode: 'none', offloadMode: 'none', autoOffload: false };
  const candidateId = 'manual-resource-v1:' + modelType + '|float32|none|none';
  const task = {
    graphHash: 'graph',
    canonicalWorkflowHash: 'workflow',
    capturedAt: '2026-11-14T06:55:56Z',
    runtimeFingerprint: 'runtime',
    backendContractFingerprint: 'contract',
    backendSourceFingerprint: 'source',
    executionDurationSeconds: 4,
    peakMemoryBytes: 8192,
  };
  const receipt = {
    ...task,
    workflowId,
    proofKind: 'real_backend_weights',
    taskId: 'task',
    modelSetHash: 'models',
    outputHash: 'collection',
    resourceCandidateId: candidateId,
  };
  const template = {
    id: 'ddim_cifar10_preview',
    canonicalWorkflowId: workflowId,
    modelType,
    exactModelRevision: 'org/model@' + 'f'.repeat(40),
    graphHash: 'workflow',
    resourceRecipes: { declaredRecipes: [settings] },
  };
  template.lastSuccessfulRealRun = {
    ...task,
    templateId: template.id,
    evidenceMatch: 'current_reviewed_retained_recipe',
    proofFormat: 'modiff.gallery.retained-template-provenance.v1',
    modelRevision: template.exactModelRevision,
    catalogTemplateLockHash: 'tpl_aa001122',
    promptSettingsHash: 'ps_aabb1122',
    mediaHash: 'pixels',
  };
  const evidenceSha256 = 'a'.repeat(64);
  const fixture = {
    template,
    lock: {
      workflowId,
      retainedGraphHash: 'graph',
      originalReceiptSha256: evidenceSha256,
      reviewedCatalogLock: { templateLockHash: 'tpl_aa001122', promptSettingsHash: 'ps_aabb1122' },
    },
    registered: { ...receipt, evidenceSha256, evidenceBytes: 3, evidencePath: 'files/evidence.json' },
    native: {
      receipt,
      descriptorBytes: Buffer.from('abc'),
      provenance: {
        modelRevision: template.exactModelRevision,
        blockers: [],
        output: { count: 1, collectionHash: 'collection', items: [{ decodedSha256: 'pixels' }] },
        graph: {
          executionPlan: {
            ...settings,
            source: 'executed-canonical-accounting-v1',
            resolvedResourceMode: 'expert',
            modelType,
            device: 'cuda:0',
          },
        },
        execution: {
          resourceCandidateId: candidateId,
          measurement: {
            backend: 'cuda',
            device: 'cuda:0',
            elapsedSeconds: 4,
            peakAllocatedBytes: 8192,
            processRssBytes: 19200,
          },
        },
      },
    },
  };
  const result = retainedImageFamilyEvidence(fixture);
  assert.equal(result.evidence.source, 'retained_canonical_workload');
  assert.equal(result.evidence.peakMemoryBytes, 8192);
  assert.equal(result.evidence.routeBindingHash, null);
  for (const change of [
    (f) => {
      f.template.lastSuccessfulRealRun.graphHash = 'another-graph';
    },
    (f) => {
      f.template.lastSuccessfulRealRun.mediaHash = 'other-pixels';
    },
    (f) => {
      f.template.lastSuccessfulRealRun.promptSettingsHash = 'changed';
    },
    (f) => {
      delete f.lock.reviewedCatalogLock.templateLockHash;
      delete f.template.lastSuccessfulRealRun.catalogTemplateLockHash;
    },
    (f) => {
      delete f.lock.reviewedCatalogLock.promptSettingsHash;
      delete f.template.lastSuccessfulRealRun.promptSettingsHash;
    },
    (f) => {
      f.template.exactModelRevision = 'other-model';
    },
    (f) => {
      f.template.resourceRecipes.declaredRecipes = [];
    },
    (f) => {
      f.native.provenance.execution.measurement.peakAllocatedBytes = 0;
    },
    (f) => {
      f.native.provenance.graph.executionPlan.source = 'requested';
    },
    (f) => {
      f.native.provenance.graph.executionPlan.offloadMode = 'model_cpu';
    },
    (f) => {
      f.registered.evidenceSha256 = 'b'.repeat(64);
    },
    (f) => {
      f.registered.taskId = 'another-task';
    },
  ]) {
    const changed = structuredClone(fixture);
    change(changed);
    assert.throws(() => retainedImageFamilyEvidence(changed));
  }
});

const backendSourceFiles = [{ path: 'main.py', sha256: 'c'.repeat(64) }];
const backendSourceGitCommit = 'd'.repeat(40);
const backendSourceFingerprint = sha256Value('backend-source-v1', {
  gitCommit: backendSourceGitCommit,
  files: backendSourceFiles,
});
const backendSourceIdentity = {
  gitCommit: backendSourceGitCommit,
  fingerprint: backendSourceFingerprint,
  files: backendSourceFiles,
};
const backendSourceAttestation = {
  schemaVersion: 1,
  claim: 'process_start_backend_source_identity',
  gitCommit: backendSourceGitCommit,
  fingerprint: backendSourceFingerprint,
  fileCount: backendSourceFiles.length,
  capturedAt: '2026-07-28T00:00:00.000Z',
};

const routeBinding = {
  schemaVersion: 1,
  admissionId: 'diffusers.cluster-admission:TestPipeline:text2image:mode:text_to_image',
  blockDefinition: {
    definitionId: 'diffusers.cluster-admission:TestPipeline:text2image:mode:text_to_image',
    contentHash: 'block-definition-v2-1234abcd',
    canonicalSha256: `sha256:${'b'.repeat(64)}`,
  },
  studioExecutionSpec: {
    id: 'test:studio-spec:v1',
    contentHash: 'studio-spec-v1-1234abcd',
    executionProfileId: 'test:exact-route',
  },
  artifact: { repository: 'repo/model', revision: 'a'.repeat(40) },
  modelDependencies: [],
};

function provenance({
  prompt = 'locked prompt',
  steps = 4,
  offloadMode = 'none',
  autoOffload = false,
  blockers = [],
  exactRoute = false,
} = {}) {
  const proof = {
    schemaVersion: 2,
    format: 'modiff.live-proof.provenance.v2',
    taskId: 'task-1',
    capturedAt: '2026-07-28T00:00:00.000Z',
    graphHash: 'sha256:graph',
    runtimeFingerprint: 'sha256:runtime',
    modelRevision: `repo/model@${'a'.repeat(40)}`,
    models: {
      count: 1,
      hash: null,
      items: [
        {
          repoId: 'repo/model',
          selectedRevision: 'a'.repeat(40),
          modelRevision: `repo/model@${'a'.repeat(40)}`,
        },
      ],
    },
    mediaHash: 'sha256:output',
    inputArtifactsHash: 'sha256:inputs',
    template: {
      id: 'template-1',
      catalogTemplateLockHash: 'tpl_current',
      promptSettingsHash: 'prompt_current',
      resolvedTemplateLockHash: 'sha256:resolved-template',
      revisionHash: 'sha256:template-revision',
      lockedSettings: { prompt: 'locked prompt', steps: 4, width: 1024, height: 1024 },
      expectedOutput: { width: 1024, height: 1024 },
    },
    graph: {
      hash: 'sha256:graph',
      executionPlanHash: 'sha256:execution-plan',
      executionPlan: {
        modelType: 'FluxSchnellPipeline',
        dtype: 'bfloat16',
        offloadMode,
        quantizationMode: 'none',
        autoOffload,
      },
      canonicalGraph: {
        schemaVersion: 1,
        deterministicMode: { seed: 1 },
        nodes: [
          {
            key: 'loader',
            module: 'modules.DiffusersImage',
            action: 'LoadPipeline',
            params: {
              model_id: { value: 'repo/model' },
              auto_offload: { value: autoOffload },
              offload_mode: { value: offloadMode },
            },
          },
          {
            key: 'generate',
            module: 'modules.DiffusersImage',
            action: 'Generate',
            params: {
              prompt: { value: prompt },
              steps: { value: steps },
            },
          },
        ],
        paths: [{ source: 'loader', target: 'generate' }],
      },
    },
    execution: {
      resourceCandidateId: 'manual:test',
      elapsedSeconds: 12.5,
      peakMemoryBytes: 1234,
      measurement: { backend: 'rocm', device: 'cuda:0' },
    },
    model: {
      repoId: 'repo/model',
      selectedRevision: 'a'.repeat(40),
      modelRevision: `repo/model@${'a'.repeat(40)}`,
      fingerprint: 'sha256:model-fingerprint',
    },
    inputs: { count: 0, hash: 'sha256:inputs', items: [] },
    runtime: {
      lockFingerprint: 'sha256:runtime',
      backendSource: structuredClone(backendSourceIdentity),
      backendSourceAttestation: structuredClone(backendSourceAttestation),
      backendContract: { fingerprint: 'sha256:backend-contract' },
      deterministic: { fingerprint: 'sha256:deterministic' },
    },
    output: {
      count: 1,
      collectionHash: 'sha256:output-collection',
      items: [{ decodedSha256: 'sha256:output', mediaType: 'image', width: 1024, height: 1024 }],
    },
    blockers,
    ...(exactRoute
      ? {
          routeBinding: structuredClone(routeBinding),
          routeBindingHash: resourceRouteBindingHash(routeBinding),
        }
      : {}),
  };
  proof.models.hash = sha256Value('model-set-v1', proof.models.items);
  proof.proofLockHash = liveProofLockHash(proof);
  return proof;
}

const contractTemplate = {
  id: 'template-1',
  modelType: 'FluxSchnellPipeline',
  schemaHash: 'schema-current',
  resourceRecipes: {
    declaredRecipes: [
      {
        dtype: 'bfloat16',
        offloadMode: 'none',
        quantizationMode: 'none',
      },
      {
        dtype: 'bfloat16',
        offloadMode: 'model_cpu',
        quantizationMode: 'none',
      },
    ],
  },
};

test('accepts a full locked workload when only resource controls change', () => {
  const baseline = provenance();
  const candidate = provenance({ offloadMode: 'model_cpu', autoOffload: true });
  baseline.graph.canonicalGraph.deterministicMode.promptSettingsHash = 'legacy-resident-resource-hash';
  candidate.graph.canonicalGraph.deterministicMode.promptSettingsHash = 'expert-offload-resource-hash';
  assert.equal(resourceWorkloadHash(candidate), resourceWorkloadHash(baseline));
  const result = validateResourceQualificationEvidence({
    provenance: candidate,
    baseline,
    contractTemplate,
  });
  assert.equal(result.recipe.offloadMode, 'model_cpu');
});

test('registered references and earlier original runs retain exact proof, template, and workflow identity', async () => {
  const root = mkdtempSync(join(tmpdir(), 'modiff-resource-reference-'));
  try {
    const proof = provenance();
    const proofPath = 'data/qualification/release/template-provenance/locked.json';
    const dir = join(root, 'data/qualification/release');
    mkdirSync(join(dir, 'template-provenance'), { recursive: true });
    const body = JSON.stringify(proof);
    writeFileSync(join(root, proofPath), body);
    const hash = 'sha256:' + createHash('sha256').update(body).digest('hex');
    const row = {
      format: 'modiff.template-run-receipt.v2',
      proofKind: 'real_backend_weights',
      proofPath,
      proofSha256: hash,
      templateId: proof.template.id,
      taskId: proof.taskId,
      capturedAt: proof.capturedAt,
      graphHash: proof.graphHash,
      modelRevision: proof.modelRevision,
      runtimeFingerprint: proof.runtimeFingerprint,
      resourceCandidateId: proof.execution.resourceCandidateId ?? null,
      outputHash: proof.mediaHash,
      executionDurationSeconds: proof.execution.elapsedSeconds,
      peakMemoryBytes: proof.execution.peakMemoryBytes,
      catalogTemplateLockHash: proof.template.catalogTemplateLockHash,
      promptSettingsHash: proof.template.promptSettingsHash,
      canonicalWorkflowHash: 'test-workflow',
    };
    const save = (receipts) =>
      writeFileSync(
        join(dir, 'template-run-receipts.v2.json'),
        JSON.stringify({ format: 'modiff.template-run-receipt-registry.v2', receipts }),
      );
    const template = {
      id: row.templateId,
      exactModelRevision: row.modelRevision,
      graphHash: row.canonicalWorkflowHash,
      lastSuccessfulRealRun: row,
    };
    const load = (ref = hash) =>
      readRegisteredResourceReference({ clientRoot: root, backendRoot: root, template, referenceSha256: ref });
    save([row]);
    // Regenerating a contract can put a newer successful run at the tip of the same locked recipe.
    const latest = { ...row, taskId: 'later-run', capturedAt: '2026-07-29T00:00:00.000Z' };
    const restoreOriginal = (identity, newest = latest) =>
      readResourceWorkloadBaseline({
        clientRoot: root,
        backendRoot: root,
        template: { ...template, lastSuccessfulRealRun: newest },
        originalRun: identity,
      });
    const original = { taskId: proof.taskId, proofSha256: hash };
    assert.deepEqual(await restoreOriginal(original), proof);
    await assert.rejects(restoreOriginal({ ...original, taskId: 'another-run' }));
    await assert.rejects(restoreOriginal({ ...original, proofSha256: 'sha256:' + '0'.repeat(64) }));
    await assert.rejects(restoreOriginal(original, { ...latest, capturedAt: row.capturedAt }));
    await assert.rejects(restoreOriginal(original, { ...latest, promptSettingsHash: 'changed' }));
    assert.deepEqual(load(), proof);
    assert.throws(() => load('sha256:' + 'f'.repeat(64)), /unique registered/);
    assert.throws(
      () =>
        validateResourceQualificationEvidence({
          provenance: { ...proof, resourceReferenceSha256: hash },
          baseline: proof,
          contractTemplate: template,
        }),
      /distinct completed tasks/,
    );
    save([{ ...row, canonicalWorkflowHash: 'other' }]);
    assert.throws(() => load());
    save([row]);
    writeFileSync(join(root, proofPath), body + ' ');
    assert.throws(() => load(), /hash differs/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a reviewed execution-class alias keeps the original recipe and cannot qualify a different pipeline', () => {
  const baseline = provenance();
  const candidate = provenance({ offloadMode: 'model_cpu', autoOffload: true });
  const target = {
    ...contractTemplate,
    modelType: 'CatalogDisplayFamily',
    resourceRecipes: {
      ...contractTemplate.resourceRecipes,
      executionModelType: 'FluxSchnellPipeline',
    },
  };
  const result = validateResourceQualificationEvidence({ provenance: candidate, baseline, contractTemplate: target });
  assert.equal(
    result.recipe.modelType,
    'FluxSchnellPipeline',
    'do not rewrite original runtime identity to a display alias',
  );
  target.resourceRecipes.executionModelType = 'DifferentPipeline';
  assert.throws(
    () => validateResourceQualificationEvidence({ provenance: candidate, baseline, contractTemplate: target }),
    /not declared/,
  );
});

test('resource recipe identity changes for optimization and placement controls', () => {
  const baseline = provenance();
  baseline.graph.executionPlan.device = 'cuda:0';
  baseline.graph.executionPlan.deviceMap = 'cuda';
  baseline.graph.executionPlan.attentionBackend = 'auto';
  baseline.graph.executionPlan.regionalCompile = false;
  baseline.graph.executionPlan.denoiserCache = 'none';
  baseline.graph.executionPlan.channelsLast = false;
  baseline.graph.executionPlan.layerwiseCasting = false;
  const baselineHash = resourceRecipeHash(resourceRecipeFromProvenance(baseline));

  for (const [field, value] of [
    ['deviceMap', null],
    ['attentionBackend', 'flash'],
    ['regionalCompile', true],
    ['denoiserCache', 'first_block'],
    ['channelsLast', true],
    ['layerwiseCasting', true],
  ]) {
    const candidate = structuredClone(baseline);
    candidate.graph.executionPlan[field] = value;
    assert.notEqual(resourceRecipeHash(resourceRecipeFromProvenance(candidate)), baselineHash, field);
  }
});

test('accepts only a hash-locked exact route whose artifact is the executed immutable model', () => {
  const baseline = provenance();
  const candidate = provenance({ exactRoute: true });
  const result = validateResourceQualificationEvidence({ provenance: candidate, baseline, contractTemplate });
  assert.deepEqual(result.routeBinding, routeBinding);
  assert.equal(result.routeBindingHash, resourceRouteBindingHash(routeBinding));

  const tamperedHash = structuredClone(candidate);
  tamperedHash.routeBindingHash = `sha256:resource-route-binding-v1:${'0'.repeat(64)}`;
  assert.throws(
    () => validateResourceQualificationEvidence({ provenance: tamperedHash, baseline, contractTemplate }),
    /routeBindingHash does not match the exact registered route binding/u,
  );

  const wrongArtifact = structuredClone(candidate);
  wrongArtifact.routeBinding.artifact.repository = 'repo/sibling';
  wrongArtifact.routeBindingHash = resourceRouteBindingHash(wrongArtifact.routeBinding);
  wrongArtifact.proofLockHash = liveProofLockHash(wrongArtifact);
  assert.throws(
    () => validateResourceQualificationEvidence({ provenance: wrongArtifact, baseline, contractTemplate }),
    /artifacts and dependencies do not match the complete executed immutable model set/u,
  );
});

test('exact route artifact is resolved inside and locked with a multi-model dependency set', () => {
  const baseline = provenance({ exactRoute: true });
  const candidate = provenance({ exactRoute: true, offloadMode: 'model_cpu', autoOffload: true });
  const dependency = {
    repoId: 'owner/dependency',
    selectedRevision: 'd'.repeat(40),
    modelRevision: `owner/dependency@${'d'.repeat(40)}`,
  };
  for (const proof of [baseline, candidate]) {
    proof.routeBinding.modelDependencies = [
      {
        id: 'dependency',
        kind: 'text_encoder',
        repository: dependency.repoId,
        revision: dependency.selectedRevision,
      },
    ];
    proof.routeBindingHash = resourceRouteBindingHash(proof.routeBinding);
    proof.models = {
      count: 2,
      hash: null,
      items: [...proof.models.items, dependency],
    };
    proof.models.hash = sha256Value('model-set-v1', proof.models.items);
    proof.modelRevision = `${proof.models.items[1].modelRevision} | ${proof.models.items[0].modelRevision}`;
    proof.model = {
      repoId: `model-set:${proof.models.hash}`,
      selectedRevision: proof.modelRevision,
      modelRevision: proof.modelRevision,
      fingerprint: proof.models.hash,
    };
    proof.proofLockHash = liveProofLockHash(proof);
  }
  const result = validateResourceQualificationEvidence({ provenance: candidate, baseline, contractTemplate });
  assert.equal(result.modelSetHash, candidate.models.hash);
  assert.equal(result.routeBinding.artifact.repository, 'repo/model');

  candidate.models.hash = 'sha256:different-model-set';
  candidate.proofLockHash = liveProofLockHash(candidate);
  assert.throws(
    () => validateResourceQualificationEvidence({ provenance: candidate, baseline, contractTemplate }),
    /models\.hash|locked template model set/u,
  );
});

test('rejects resource evidence when generation workload changes', () => {
  const baseline = provenance();
  for (const candidate of [provenance({ prompt: 'different' }), provenance({ steps: 1 })]) {
    assert.throws(
      () => validateResourceQualificationEvidence({ provenance: candidate, baseline, contractTemplate }),
      /changed the locked workload/,
    );
  }
});

test('rejects incomplete resource provenance', () => {
  assert.throws(
    () =>
      validateResourceQualificationEvidence({
        provenance: provenance({ blockers: ['output missing'] }),
        baseline: provenance(),
        contractTemplate,
      }),
    /contains blocker/,
  );
});

test('pre-attestation V2 resource evidence requires a fresh worker run', () => {
  const candidate = provenance();
  delete candidate.runtime.backendSourceAttestation;
  assert.throws(
    () =>
      validateResourceQualificationEvidence({
        provenance: candidate,
        baseline: provenance(),
        contractTemplate,
      }),
    /runtime\.backendSourceAttestation is missing or invalid/u,
  );
});

for (const baselineKind of ['direct', 'gallery_bundle']) {
  test(`resource coverage consumes a retained full-workload receipt with a ${baselineKind} baseline`, () => {
    const backendRoot = mkdtempSync(join(tmpdir(), 'modiff-resource-report-'));
    try {
      const releaseDir = join(backendRoot, 'data', 'qualification', 'release');
      const templateProofDir = join(releaseDir, 'template-provenance');
      const resourceProofDir = join(releaseDir, 'resource-provenance');
      const historyDir = join(backendRoot, 'data', 'auto_resource');
      mkdirSync(templateProofDir, { recursive: true });
      mkdirSync(resourceProofDir, { recursive: true });
      mkdirSync(historyDir, { recursive: true });

      const targetTemplate =
        baselineKind === 'gallery_bundle'
          ? {
              ...contractTemplate,
              modelType: 'CatalogDisplayFamily',
              resourceRecipes: { ...contractTemplate.resourceRecipes, executionModelType: 'FluxSchnellPipeline' },
            }
          : contractTemplate;
      const baseline = provenance();
      const candidate = provenance({ offloadMode: 'model_cpu', autoOffload: true, exactRoute: true });
      const baselineRelativePath =
        baselineKind === 'direct'
          ? 'data/qualification/release/template-provenance/baseline.json'
          : '/template-gallery/reviews/resource-baseline-fixture.json';
      const baselineFile =
        baselineKind === 'direct'
          ? join(backendRoot, baselineRelativePath)
          : join(backendRoot, 'web', baselineRelativePath.slice(1));
      mkdirSync(join(baselineFile, '..'), { recursive: true });
      const baselineBody =
        baselineKind === 'direct'
          ? baseline
          : {
              schemaVersion: 1,
              format: 'modiff.gallery.reviewed-provenance.v1',
              templateId: baseline.template.id,
              run: baseline,
            };
      const proofRelativePath = 'data/qualification/release/resource-provenance/candidate.json';
      const proofPath = join(backendRoot, proofRelativePath);
      writeFileSync(baselineFile, `${JSON.stringify(baselineBody)}\n`);
      writeFileSync(proofPath, `${JSON.stringify(candidate)}\n`);
      const proofSha256 = `sha256:${createHash('sha256').update(readFileSync(proofPath)).digest('hex')}`;
      const recipe = resourceRecipeFromProvenance(candidate);
      const recipeHash = resourceRecipeHash(recipe);
      writeFileSync(
        join(backendRoot, 'data', 'release-contract.v1.json'),
        `${JSON.stringify({
          generatedAt: '2026-07-28T00:00:00.000Z',
          contractHash: 'sha256:contract',
          templates: [
            {
              ...targetTemplate,
              releaseEligible: true,
              qualificationExemption: null,
              lastSuccessfulRealRun: {
                provenancePath: baselineRelativePath,
                provenanceHash:
                  baselineKind === 'direct'
                    ? `sha256:${createHash('sha256').update(readFileSync(baselineFile)).digest('hex')}`
                    : sha256Value('canonical-json', baselineBody),
                templateId: baseline.template.id,
                taskId: baseline.taskId,
                graphHash: baseline.graphHash,
                modelRevision: baseline.modelRevision,
                runtimeFingerprint: baseline.runtimeFingerprint,
                resourceCandidateId: baseline.execution.resourceCandidateId,
                outputHash: baseline.mediaHash,
                executionDurationSeconds: baseline.execution.elapsedSeconds,
                peakMemoryBytes: baseline.execution.peakMemoryBytes,
              },
            },
          ],
        })}\n`,
      );
      writeFileSync(join(historyDir, 'history.json'), `${JSON.stringify({ entries: {} })}\n`);
      writeFileSync(
        join(releaseDir, 'resource-run-receipts.v1.json'),
        `${JSON.stringify({
          schemaVersion: 1,
          format: 'modiff.resource-run-receipt-registry.v1',
          receipts: [
            {
              templateId: contractTemplate.id,
              resourceFamily: targetTemplate.modelType,
              templateSchemaHash: contractTemplate.schemaHash,
              taskId: candidate.taskId,
              capturedAt: candidate.capturedAt,
              modelType: 'FluxSchnellPipeline',
              dtype: 'bfloat16',
              offloadMode: 'model_cpu',
              quantizationMode: 'none',
              recipe,
              recipeHash,
              bindingStatus: 'exact_route_bound',
              routeBinding: candidate.routeBinding,
              routeBindingHash: candidate.routeBindingHash,
              modelRevision: candidate.modelRevision,
              modelSetHash: candidate.models.hash,
              resourceCandidateId: 'manual:test',
              graphHash: candidate.graphHash,
              workloadHash: resourceWorkloadHash(candidate),
              baselineWorkloadHash: resourceWorkloadHash(baseline),
              runtimeFingerprint: candidate.runtimeFingerprint,
              outputHash: candidate.mediaHash,
              executionDurationSeconds: candidate.execution.elapsedSeconds,
              peakMemoryBytes: candidate.execution.peakMemoryBytes,
              peakReservedBytes: 1400,
              processRssBytes: 5600,
              proofPath: proofRelativePath,
              proofSha256,
            },
          ],
        })}\n`,
      );

      const result = spawnSync(process.execPath, [resolve('scripts/resource-qualification-report.mjs')], {
        cwd: resolve('.'),
        encoding: 'utf8',
        env: { ...process.env, MODIFF_BACKEND_DIR: backendRoot },
      });
      assert.equal(result.status, 0, result.stderr);
      const report = JSON.parse(readFileSync(join(releaseDir, 'resource-recipe-coverage.v1.json'), 'utf8'));
      assert.equal(report.coverage.qualified, 1);
      const qualified = report.recipes.find((recipe) => recipe.status === 'qualified');
      assert.equal(qualified.evidence.evidenceSource, 'resource_run_receipt');
      assert.equal(qualified.evidence.taskId, candidate.taskId);
      assert.equal(qualified.evidence.processRssBytes, 5600);
      assert.equal(qualified.evidence.bindingStatus, 'exact_route_bound');
      assert.equal(qualified.evidence.routeBindingHash, candidate.routeBindingHash);
      assert.equal(qualified.evidence.modelSetHash, candidate.models.hash);
      assert.equal(qualified.modelType, targetTemplate.modelType);
      // Standard-template evidence qualifies the explicitly declared family
      // recipe only. Even when it retains an exact binding for audit, it cannot
      // authorize the independent two-proof exact-route lane.
      assert.equal(report.routeQualifications.length, 0);
      if (baselineKind === 'gallery_bundle') {
        const registryPath = join(releaseDir, 'resource-run-receipts.v1.json');
        const changedRegistry = JSON.parse(readFileSync(registryPath, 'utf8'));
        changedRegistry.receipts[0].resourceFamily = 'AnotherCatalogFamily';
        writeFileSync(registryPath, JSON.stringify(changedRegistry));
        const rejected = spawnSync(process.execPath, [resolve('scripts/resource-qualification-report.mjs')], {
          cwd: resolve('.'),
          encoding: 'utf8',
          env: { ...process.env, MODIFF_BACKEND_DIR: backendRoot },
        });
        assert.notEqual(rejected.status, 0);
        assert.match(rejected.stderr, /another catalog family/);
      }
    } finally {
      rmSync(backendRoot, { recursive: true, force: true });
    }
  });
}

test('resource coverage treats missing local history as empty evidence on a clean host', () => {
  const backendRoot = mkdtempSync(join(tmpdir(), 'modiff-resource-report-clean-'));
  try {
    mkdirSync(join(backendRoot, 'data'), { recursive: true });
    writeFileSync(
      join(backendRoot, 'data', 'release-contract.v1.json'),
      `${JSON.stringify({
        generatedAt: '2026-07-28T00:00:00.000Z',
        contractHash: 'sha256:contract',
        templates: [
          {
            id: 'clean-template',
            modelType: 'CleanPipeline',
            releaseEligible: false,
            qualificationExemption: null,
            resourceRecipes: {
              declaredRecipes: [
                {
                  dtype: 'float16',
                  offloadMode: 'model_cpu',
                  quantizationMode: 'none',
                },
              ],
            },
          },
        ],
      })}\n`,
    );

    const result = spawnSync(process.execPath, [resolve('scripts/resource-qualification-report.mjs')], {
      cwd: resolve('.'),
      encoding: 'utf8',
      env: { ...process.env, MODIFF_BACKEND_DIR: backendRoot },
    });
    assert.equal(result.status, 0, result.stderr);
    const report = JSON.parse(
      readFileSync(join(backendRoot, 'data', 'qualification', 'release', 'resource-recipe-coverage.v1.json'), 'utf8'),
    );
    assert.equal(report.status, 'incomplete');
    assert.deepEqual(report.coverage, {
      required: 1,
      qualified: 0,
      missing: 1,
      byReleaseLane: {
        releaseEligible: { required: 0, qualified: 0, missing: 0 },
        deferred: { required: 1, qualified: 0, missing: 1 },
      },
    });
    assert.equal(report.recipes[0].status, 'missing');
    assert.deepEqual(report.routeQualifications, []);
  } finally {
    rmSync(backendRoot, { recursive: true, force: true });
  }
});

test('legacy Auto history remains family-only and explicitly unbound', () => {
  const backendRoot = mkdtempSync(join(tmpdir(), 'modiff-resource-report-legacy-'));
  try {
    const historyDir = join(backendRoot, 'data', 'auto_resource');
    mkdirSync(historyDir, { recursive: true });
    writeFileSync(
      join(backendRoot, 'data', 'release-contract.v1.json'),
      `${JSON.stringify({
        generatedAt: '2026-07-28T00:00:00.000Z',
        contractHash: 'sha256:contract',
        templates: [
          {
            id: 'legacy-template',
            modelType: 'LegacyPipeline',
            releaseEligible: true,
            qualificationExemption: null,
            resourceRecipes: {
              declaredRecipes: [{ dtype: 'float16', offloadMode: 'model_cpu', quantizationMode: 'none' }],
            },
          },
        ],
      })}\n`,
    );
    writeFileSync(
      join(historyDir, 'history.json'),
      `${JSON.stringify({
        entries: {
          legacy: {
            lastStatus: 'live_proven',
            lastSuccessAt: Date.parse('2026-07-28T00:00:00.000Z'),
            candidate: {
              id: 'legacy:family-recipe',
              modelType: 'LegacyPipeline',
              dtype: 'float16',
              offloadMode: 'model_cpu',
              quantizationMode: 'none',
              artifact: 'owner/legacy-model',
              artifactRevision: `owner/legacy-model@${'e'.repeat(40)}`,
            },
            signature: { hardwareFingerprint: 'legacy-hardware' },
            lastMeasurement: {
              elapsedSeconds: 4.5,
              peakAllocatedBytes: 2048,
              backend: 'cuda',
              device: 'cuda:0',
            },
          },
        },
      })}\n`,
    );

    const result = spawnSync(process.execPath, [resolve('scripts/resource-qualification-report.mjs')], {
      cwd: resolve('.'),
      encoding: 'utf8',
      env: { ...process.env, MODIFF_BACKEND_DIR: backendRoot },
    });
    assert.equal(result.status, 0, result.stderr);
    const report = JSON.parse(
      readFileSync(join(backendRoot, 'data', 'qualification', 'release', 'resource-recipe-coverage.v1.json'), 'utf8'),
    );
    assert.equal(report.coverage.qualified, 1);
    assert.equal(report.recipes[0].evidence.bindingStatus, 'legacy_unbound');
    assert.equal(report.recipes[0].evidence.routeBindingHash, null);
    assert.deepEqual(report.routeQualifications, []);
  } finally {
    rmSync(backendRoot, { recursive: true, force: true });
  }
});
