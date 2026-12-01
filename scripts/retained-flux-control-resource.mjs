import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readCanonicalEvidenceFile } from './release-contract-core.mjs';
import { verifyNativeLoadedImage } from './native-image-load-evidence.mjs';
import { qwenControlImageRoute } from './retained-qwen-control-resource.mjs';

export const fluxControlImageRoute = {
  action: 'ControlEdit',
  roles: [
    { role: 'reference_image_1', socket: 'image' },
    { role: 'control_image', socket: 'control_image' },
  ],
};
export const fluxIntegratedClass = 'FluxControlImg2ImgPipeline';
export const isIntegratedFluxControl = (type) => ['FluxCannyPipeline', 'FluxDepthPipeline'].includes(type);

export function typedControlRoute({ integratedFluxControl, auxiliaryControlNet }) {
  if (integratedFluxControl) return fluxControlImageRoute;
  if (auxiliaryControlNet) return qwenControlImageRoute;
  return null;
}

export function typedImageInputs(graph, { action, roles }) {
  assert.ok(roles.length && new Set(roles.map((r) => r.role)).size === roles.length);
  const single = (module, name) => {
    const matches = graph.nodes.filter((n) => n.module === module && n.action === name);
    assert.equal(matches.length, 1);
    return matches[0];
  };
  const sampler = single('modules.DiffusersImage', action);
  const model = single('modules.DiffusersImage', 'LoadPipeline');
  const preview = single('modules.Image', 'Preview');
  assert.equal(sampler.params.pipeline.sourceId, model.key);
  assert.equal(sampler.params.pipeline.sourceKey, 'pipeline');
  assert.equal(preview.params.image.sourceId, sampler.key);
  assert.equal(preview.params.image.sourceKey, 'images');
  const loads = graph.nodes.filter((n) => n.module === 'modules.Image' && n.action === 'Load');
  assert.equal(loads.length, roles.length);
  const routed = roles.map(({ role, socket }) => {
    const wire = sampler.params[socket];
    assert.equal(wire?.sourceKey, 'image');
    const loader = loads.find((n) => n.key === wire.sourceId);
    assert.ok(loader);
    const [path] = loader.params.file.value;
    assert.deepEqual(loader.params.file, { display: 'filebrowser', value: [path] });
    assert.match(path, /^@data\/images\/[^/\\]+$/u);
    const uses = graph.nodes.flatMap((n) =>
      Object.entries(n.params)
        .filter(([, field]) => field?.sourceId === loader.key)
        .map(([name]) => [n.key, name]),
    );
    assert.deepEqual(uses, [[sampler.key, socket]]);
    return { role, path, nodeKey: loader.key, socket };
  });
  assert.equal(new Set(routed.map((r) => r.nodeKey)).size, roles.length);
  assert.equal(new Set(routed.map((r) => r.path)).size, roles.length);
  const prerequisites = [model.key, ...routed.map((r) => r.nodeKey)];
  assert.ok(
    graph.paths.some((path) => {
      const sample = path.indexOf(sampler.key);
      return (
        prerequisites.every((n) => path.includes(n) && path.indexOf(n) < sample) && sample < path.indexOf(preview.key)
      );
    }),
    'The typed inputs and pipeline must precede the sampler and preview on one execution path.',
  );
  return routed;
}

export function retainedTypedImageItems(graph, route, records, directory) {
  assert.equal(records.length, route.roles.length);
  return typedImageInputs(graph, route).map(({ role, path }) => {
    const matches = records.filter((r) => r.sourceValue === path);
    assert.equal(matches.length, 1);
    const [r] = matches;
    const file = readCanonicalEvidenceFile(directory, r.file, 64 * 1024 * 1024);
    const upload = JSON.parse(readCanonicalEvidenceFile(directory, r.upload).bytes);
    assert.equal(upload.error, false);
    assert.equal(upload.path, path);
    assert.equal(upload.media.kind, 'image');
    assert.equal(upload.media.sha256, r.file.sha256);
    assert.equal(upload.media.sizeBytes, file.bytes.length);
    return { role, path, byteSize: file.bytes.length, contentHash: 'sha256:bytes:' + r.file.sha256 };
  });
}

export function normalizedTypedImageGraph(graph, route, original, current) {
  assert.equal(original.length, route.roles.length);
  assert.equal(current.length, route.roles.length);
  const result = structuredClone(graph);
  for (const { role, path, nodeKey } of typedImageInputs(result, route)) {
    const [before] = original.filter((i) => i.role === role);
    const [after] = current.filter((i) => i.role === role);
    assert.equal(after?.path, path);
    assert.match(after.contentHash, /^sha256:bytes:[a-f0-9]{64}$/u);
    assert.ok(Number.isSafeInteger(after.byteSize) && after.byteSize > 0);
    assert.equal(before?.contentHash, after.contentHash);
    assert.equal(before.byteSize, after.byteSize);
    result.nodes.find((n) => n.key === nodeKey).params.file.value = [after.contentHash];
  }
  return result;
}

export function checkTypedImageConsumption(graph, sampler, observed, inputs, route) {
  assert.equal(sampler.action, route.action);
  assert.deepEqual(observed.mediaEvidenceStatus, { schemaVersion: 1, truncated: false });
  const sample = graph.nodes[sampler.nodeId];
  for (const { role, socket } of route.roles) {
    const [source] = inputs.filter((i) => i.role === role);
    const ref = sample.params[socket];
    assert.equal(ref.sourceKey, 'image');
    const [actual] = observed.nodes.filter((n) => n.nodeId === ref.sourceId);
    const { sourceFile } = verifyNativeLoadedImage(graph.nodes[ref.sourceId], actual, 'RGB');
    assert.equal(sourceFile.sourceValue, source.path);
    assert.equal(sourceFile.sha256, source.contentHash.slice('sha256:bytes:'.length));
    assert.equal(sourceFile.byteSize, source.byteSize);
  }
}

export function verifyFluxControlDiskActivity(measurement, task, ownerId) {
  assert.equal(measurement.schemaVersion, 1);
  assert.equal(measurement.taskId, task.task_id);
  assert.equal(measurement.loader, ownerId);
  const namespace = 'owner-' + createHash('sha256').update(ownerId).digest('hex');
  assert.equal(measurement.namespace, namespace);
  assert.ok(Number.isFinite(measurement.emptyAt) && measurement.emptyAt > 0 && measurement.emptyAt <= task.started_at);
  assert.ok(
    Number.isFinite(measurement.observedAt) &&
      measurement.observedAt >= task.started_at &&
      measurement.observedAt <= task.completed_at,
  );
  assert.equal(measurement.beforeBytes, 0);
  for (const name of ['transformer', 'text_encoder_2']) {
    const owner = measurement.components[name];
    assert.ok(Number.isSafeInteger(owner?.files) && owner.files > 0);
    assert.ok(Number.isSafeInteger(owner?.bytes) && owner.bytes > 1024 ** 3);
  }
}
