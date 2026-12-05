import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { modelSetIdentity } from './live-proof-provenance.mjs';
import { checkRegisteredImageConditioningReference } from './registered-image-conditioning-reference.mjs';

const backend = resolve(process.env.MODIFF_BACKEND_DIR || '../MoDiff');
const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
const template = read(join(backend, 'data/release-contract.v1.json')).templates.find(
  (t) => t.id === 'sdxl_control_golden_boathouse',
);
const manifest = read(join(backend, 'data/workflow-library-manifest.json')).workflows.find(
  (w) => w.id === template.canonicalWorkflowId,
);
const authored = read(join(backend, 'data/graphs', template.canonicalWorkflowPath));
const check = (p) => checkRegisteredImageConditioningReference(p, template, manifest, authored);

function fixture() {
  const [dep] = manifest.requiredInputs.modelRequirements,
    [repo, revision] = template.exactModelRevision.split('@');
  const models = modelSetIdentity(
    [
      [repo, revision],
      [dep.repo, dep.revision],
    ].map(([repoId, selectedRevision]) => ({
      repoId,
      selectedRevision,
      modelRevision: repoId + '@' + selectedRevision,
      fingerprint: 'sha256:' + 'a'.repeat(64),
      revisions: [{ hash: selectedRevision, size: 123, lastModified: 1 }],
    })),
  );
  const owner = authored.nodes.find(
    (n) => n.data.module === 'modules.DiffusersImage' && n.data.action === 'LoadPipeline',
  ).data;
  const nodes = [
    { module: owner.module, action: owner.action, key: 'load', params: owner.params },
    { module: 'modules.Image', action: 'Load', key: 'image', params: { file: { value: ['@data/guide.png'] } } },
    {
      module: 'modules.ImageFilters',
      action: 'Canny',
      key: 'edge',
      params: { image: { sourceId: 'image', sourceKey: 'image' } },
    },
    {
      module: 'modules.DiffusersImage',
      action: 'ControlEdit',
      key: 'gen',
      params: {
        pipeline: { sourceId: 'load', sourceKey: 'pipeline' },
        control_image: { sourceId: 'edge', sourceKey: 'output' },
      },
    },
  ];
  return {
    inputs: {
      items: [
        { role: 'control_image', path: '@data/guide.png', contentHash: 'sha256:bytes:' + 'a'.repeat(64), byteSize: 12 },
      ],
    },
    models,
    modelRevision: models.revisionLock,
    graph: {
      canonicalGraph: { nodes, paths: [nodes.map((n) => n.key)] },
      executionPlan: {
        modelType: template.modelType,
        resolvedModelRepo: repo,
        modelDependencies: [{ id: dep.id, kind: dep.kind, repo: dep.repo, revision: dep.revision }],
      },
    },
  };
}

test('a private registered reference keeps the immutable primary, exact conditioning model and connected control guide', () => {
  const proof = fixture();
  check(proof);
  for (const change of [
    (p) => p.models.items.pop(),
    (p) => (p.graph.executionPlan.modelDependencies[0].revision = 'f'.repeat(40)),
    (p) => (p.graph.canonicalGraph.nodes[0].params.conditioning_revision.value = 'e'.repeat(40)),
    (p) => (p.graph.canonicalGraph.nodes[3].params.pipeline.sourceId = 'other'),
    (p) => (p.graph.canonicalGraph.nodes[3].params.control_image.sourceId = 'image'),
    (p) => (p.graph.canonicalGraph.nodes[0].params.control_components = { sourceId: 'other' }),
    (p) => (p.inputs.items[0].role = 'reference_image_1'),
    (p) => (p.graph.canonicalGraph.nodes[1].params.file.value = ['@data/other.png']),
    (p) => p.graph.canonicalGraph.paths.reverse()[0].reverse(),
  ]) {
    const copy = structuredClone(proof);
    change(copy);
    assert.throws(() => check(copy));
  }
});
const file = process.env.MODIFF_SDXL_CONDITIONING_REFERENCE;
test('the actual registered SDXL Boathouse reference matches its shipped graph and dependencies', { skip: !file }, () =>
  check(read(file)),
);
