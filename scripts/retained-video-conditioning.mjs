import assert from 'node:assert/strict';

// These three published inputs are each consumed once by the character
// animation sampler. A graph may rename a managed file only when its bytes,
// role, data type and exact executable connection all stay the same.
export const animationRoles = {
  reference_image_1: { module: 'modules.Image', output: 'image', input: 'reference_images', kind: 'image' },
  face: { module: 'modules.Video', output: 'video', input: 'face_video', kind: 'video' },
  pose: { module: 'modules.Video', output: 'video', input: 'pose_video', kind: 'video' },
};

export function normalizeAnimationInputGraph(graph, prior, inputs) {
  const roles = Object.keys(animationRoles).sort();
  assert.deepEqual(prior.map((i) => i.role).sort(), roles);
  assert.deepEqual(inputs.map((i) => i.role).sort(), roles);
  const copy = structuredClone(graph);
  const loaders = copy.nodes.filter(
    (n) => n.action === 'Load' && ['modules.Image', 'modules.Video'].includes(n.module),
  );
  assert.equal(loaders.length, roles.length);
  const gens = copy.nodes.filter((n) => n.action === 'Generate' && n.module === 'modules.DiffusersVideo');
  assert.equal(gens.length, 1);
  const [generator] = gens;
  assert.equal(generator.params.mode?.value, 'character_animate');
  const bound = new Set();
  for (const input of inputs) {
    const before = prior.find((i) => i.role === input.role),
      type = animationRoles[input.role];
    assert.match(input.contentHash, /^sha256:bytes:[0-9a-f]{64}$/u);
    assert.equal(input.contentHash, before.contentHash);
    assert.equal(input.byteSize, before.byteSize);
    assert.ok(Number.isSafeInteger(input.byteSize) && input.byteSize > 0);
    const wire = generator.params[type.input];
    assert.equal(wire.sourceKey, type.output);
    assert.ok(!bound.has(wire.sourceId));
    bound.add(wire.sourceId);
    const loader = loaders.find((n) => n.key === wire.sourceId);
    assert.equal(loader.module, type.module);
    const file = loader.params.file;
    assert.deepEqual(file.value, [input.path]);
    assert.ok(file.display === 'filebrowser' && !file.sourceId && !file.sourceKey);
    const consumers = copy.nodes.flatMap((n) =>
      Object.entries(n.params)
        .filter(([, v]) => v?.sourceId === loader.key)
        .map(([k]) => [n.key, k]),
    );
    assert.deepEqual(consumers, [[generator.key, type.input]]);
    assert.ok(
      copy.paths.some((p) => p.includes(loader.key) && p.indexOf(loader.key) < p.indexOf(generator.key)),
      'Each conditioning input must execute before its sampler on the same path.',
    );
    file.value = [input.contentHash];
  }
  return copy;
}

export function checkAnimationConsumption(graph, observed, generator, inputs) {
  for (const i of inputs) {
    const type = animationRoles[i.role];
    const wire = graph.nodes[generator.nodeId].params[type.input];
    const owner = observed.nodes.find((n) => n.nodeId === wire.sourceId);
    const evidence = owner.mediaEvidence;
    assert.equal(evidence.schemaVersion, 1);
    assert.equal(evidence.source, 'native-builtin-media-v1');
    assert.equal(evidence.status, 'complete');
    const sha256 = i.contentHash.slice('sha256:bytes:'.length);
    assert.deepEqual(evidence.files.file, [{ sourceValue: i.path, sha256, byteSize: i.byteSize }]);
    assert.equal(generator.mediaEvidence.status, 'complete');
    if (type.kind === 'image') {
      assert.deepEqual(owner.fields.source_hashes, { source: 'literal', value: [sha256] });
      const image = evidence.outputs.image;
      assert.equal(image.length, 1);
      assert.equal(image[0].kind, 'image');
      assert.match(image[0].sha256, /^[0-9a-f]{64}$/u);
      assert.deepEqual(generator.mediaEvidence.inputs.reference, image);
      continue;
    }
    const pixels = evidence.outputs.video;
    assert.equal(pixels.length, 1);
    assert.equal(pixels[0].kind, 'video');
    assert.match(pixels[0].sha256, /^[0-9a-f]{64}$/u);
    assert.ok(pixels[0].frameCount > 1 && pixels[0].byteSize > 0);
    assert.deepEqual(generator.mediaEvidence.inputs[type.input], pixels);
  }
}
