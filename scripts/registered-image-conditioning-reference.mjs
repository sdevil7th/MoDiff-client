import assert from 'node:assert/strict';
import { canonicalWorkflowContract } from './release-contract-core.mjs';
import { modelSetIdentity } from './live-proof-provenance.mjs';

const actions = {
  control_image: 'ControlGenerate',
  control_edit_image: 'ControlEdit',
  control_inpaint: 'ControlInpaint',
};

// Some canonical image recipes list only their primary checkpoint in the
// template row. The registered run additionally resolved its conditioning
// checkpoint. Accept that complete set only when the separately pinned
// authored graph and the actual loader and generator all agree about it.
export function checkRegisteredImageConditioningReference(proof, template, manifest, authored) {
  assert.equal(manifest.id, template.canonicalWorkflowId);
  assert.equal(manifest.graphPath, template.canonicalWorkflowPath);
  assert.equal(manifest.modelType, template.modelType);
  assert.equal(manifest.mode, template.mode);
  assert.equal(canonicalWorkflowContract(manifest, authored).graphHash, template.graphHash);
  const requirements = manifest.requiredInputs.modelRequirements;
  assert.equal(requirements.length, 1);
  const [dep] = requirements;
  assert.ok(['controlnet', 't2i_adapter'].includes(dep.kind));
  assert.ok(dep.requiredForModes.includes(template.mode));
  assert.match(dep.revision, /^[0-9a-f]{40}$/u);
  const [repo, rev] = template.exactModelRevision.split('@');
  assert.match(rev, /^[0-9a-f]{40}$/u);
  assert.notEqual(repo, dep.repo);
  assert.deepEqual([...manifest.requiredArtifacts].sort(), [repo, dep.repo].sort());
  const required = [template.exactModelRevision, dep.repo + '@' + dep.revision].sort();
  assert.deepEqual(proof.models, modelSetIdentity(proof.models.items));
  assert.deepEqual(proof.models.items.map((m) => m.modelRevision).sort(), required);
  for (const model of proof.models.items) {
    assert.equal(model.modelRevision, model.repoId + '@' + model.selectedRevision);
    assert.equal(model.revisions.length, 1);
    assert.equal(model.revisions[0].hash, model.selectedRevision);
    assert.ok(model.revisions[0].size > 0);
  }
  assert.equal(proof.modelRevision, proof.models.revisionLock);
  const plan = proof.graph.executionPlan;
  assert.equal(plan.modelType, template.modelType);
  assert.equal(plan.resolvedModelRepo, repo);
  assert.deepEqual(plan.modelDependencies, [{ id: dep.id, kind: dep.kind, repo: dep.repo, revision: dep.revision }]);
  const single = (nodes, action) => {
    const matches = nodes.filter((n) => n.module === 'modules.DiffusersImage' && n.action === action);
    assert.equal(matches.length, 1);
    return matches[0];
  };
  const nodes = proof.graph.canonicalGraph.nodes,
    owner = single(nodes, 'LoadPipeline');
  const stock = single(
    authored.nodes.map((n) => n.data),
    'LoadPipeline',
  );
  const expected = {
    model_id: { source: 'hub', value: repo },
    revision: rev,
    conditioning_model_id: { source: 'hub', value: dep.repo },
    conditioning_revision: dep.revision,
    conditioning_kind: dep.kind,
  };
  for (const [name, value] of Object.entries(expected)) {
    for (const loader of [stock, owner]) {
      assert.deepEqual(loader.params[name].value, value);
      assert.ok(!loader.params[name].sourceId);
    }
  }
  assert.ok(!owner.params.control_components?.sourceId && owner.params.control_components?.value == null);
  assert.ok(Object.hasOwn(actions, template.mode));
  const gen = single(nodes, actions[template.mode]);
  assert.equal(gen.params.pipeline.sourceId, owner.key);
  assert.equal(gen.params.pipeline.sourceKey, 'pipeline');
  const binding = gen.params.control_image,
    condition = nodes.find((n) => n.key === binding.sourceId);
  assert.ok(condition);
  const isCanny = condition.module === 'modules.ImageFilters' && condition.action === 'Canny';
  const image = isCanny ? nodes.find((n) => n.key === condition.params.image.sourceId) : condition;
  assert.equal(image?.module, 'modules.Image');
  assert.equal(image.action, 'Load');
  assert.equal(binding.sourceKey, isCanny ? 'output' : 'image');
  if (isCanny) assert.equal(condition.params.image.sourceKey, 'image');
  const guides = proof.inputs.items.filter((input) => input.role === 'control_image');
  assert.equal(guides.length, 1);
  const [guide] = guides;
  assert.match(guide.contentHash, /^sha256:bytes:[a-f0-9]{64}$/u);
  assert.ok(guide.byteSize > 0);
  const file = image.params.file.value;
  assert.deepEqual(Array.isArray(file) ? file : [file], [guide.path]);
  assert.ok(
    proof.graph.canonicalGraph.paths.some(
      (p) =>
        [owner.key, image.key, condition.key, gen.key].every((k) => p.includes(k)) &&
        p.indexOf(owner.key) < p.indexOf(gen.key) &&
        p.indexOf(image.key) <= p.indexOf(condition.key) &&
        p.indexOf(condition.key) < p.indexOf(gen.key),
    ),
  );
}
