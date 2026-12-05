import { isDeepStrictEqual } from 'node:util';
import { sha256Value } from './live-proof-provenance.mjs';
import { canonicalTemplateInputRole } from './template-default-inputs.mjs';

const loaders = new Map([
  ['reference_image_1', 'modules.Image'],
  ['source_video', 'modules.Video'],
  ['control_video', 'modules.Video'],
]);

// Follow the real tensor through the reviewed encoder to the sampler. A Load
// node can also feed a thumbnail or be scheduled on a disconnected branch.
function reachesSampler(graph, loader, role) {
  const routes =
    loader.module === 'modules.Video'
      ? [
          [
            ['modules.VideoConditioning', 'Normalize', 'video', 'video'],
            ['modules.DiffusersVideo', 'EncodeInputs', 'video', 'output'],
            ['modules.DiffusersVideo', ['Denoise', 'Generate'], 'encoded_inputs', 'encoded_inputs'],
          ],
          ...(role === 'source_video'
            ? [
                [
                  ['modules.VideoConditioning', 'Normalize', 'video', 'video'],
                  ['modules.DiffusersVideo', 'Generate', 'video', 'output'],
                ],
              ]
            : []),
        ]
      : [
          [
            ['modules.DiffusersImage', 'EncodeInputs', 'image', 'image'],
            ['modules.DiffusersImage', ['Denoise', 'Generate'], 'encoded_inputs', 'encoded_inputs'],
          ],
          [
            ['modules.ModularDiffusers', 'ImageEncode', 'image', 'image'],
            ['modules.ModularDiffusers', 'Denoise', 'image_latents', 'image_latents'],
          ],
        ];
  return routes.some((route) => {
    const keys = [loader.key];
    for (const [module, actions, input, output] of route) {
      const matches = graph.nodes.filter(
        (node) =>
          node.module === module &&
          (Array.isArray(actions) ? actions.includes(node.action) : actions === node.action) &&
          node.params?.[input]?.sourceId === keys.at(-1) &&
          node.params[input].sourceKey === output,
      );
      if (matches.length !== 1) return false;
      keys.push(matches[0].key);
    }
    return graph.paths?.some((path) =>
      keys.every((key, i) => path.includes(key) && (!i || path.indexOf(keys[i - 1]) < path.indexOf(key))),
    );
  });
}

function validInput(input) {
  return (
    Number.isSafeInteger(input?.byteSize) &&
    input.byteSize > 0 &&
    /^sha256:bytes:[a-f0-9]{64}$/u.test(input.contentHash) &&
    typeof input.path === 'string' &&
    input.path.length > 0
  );
}

function replaceFileSelector(node, input) {
  const field = node.params?.file;
  if (field?.display !== 'filebrowser' || field.sourceId || field.sourceKey) return false;
  const list = Array.isArray(field.value);
  if (list ? field.value.length !== 1 || field.value[0] !== input.path : field.value !== input.path) return false;
  field.value = list ? [input.contentHash] : input.contentHash;
  return true;
}

export function normalizedResourceInputGraph(graph, input) {
  if (!validInput(input)) return null;
  const role = canonicalTemplateInputRole(input.role);
  const module = loaders.get(role);
  if (!module) return null;
  const result = structuredClone(graph);
  const nodes = result?.nodes?.filter((node) => node.module === module && node.action === 'Load');
  if (nodes?.length !== 1 || !reachesSampler(result, nodes[0], role)) return null;
  // Substitute only the verified file selector. Every wire, consumer, other
  // control, and the distinction between scalar and list inputs still compare.
  return replaceFileSelector(nodes[0], input) ? result : null;
}

function normalizedMaskedImageGraph(graph, items) {
  const byRole = new Map(items.map((item) => [canonicalTemplateInputRole(item.role), item]));
  const source = byRole.get('reference_image_1'),
    mask = byRole.get('mask_image');
  if (!source || !mask || source.path === mask.path) return null;
  const result = structuredClone(graph);
  const imageLoaders = result?.nodes?.filter((n) => n.module === 'modules.Image' && n.action === 'Load');
  if (imageLoaders?.length !== 2) return null;
  const encoders = result.nodes.filter(
    (n) =>
      (n.module === 'modules.ModularDiffusers' && n.action === 'ImageEncode') ||
      (n.module === 'modules.DiffusersImage' && n.action === 'EncodeInputs'),
  );
  const samplers = result.nodes.filter(
    (n) => ['modules.ModularDiffusers', 'modules.DiffusersImage'].includes(n.module) && n.action === 'Denoise',
  );
  if (encoders.length !== 1 || samplers.length !== 1) return null;
  const [encoder] = encoders,
    [sampler] = samplers;
  if (encoder.module !== sampler.module) return null;
  const from = (node, input, output) =>
    node.params?.[input]?.sourceKey === output ? node.params[input].sourceId : undefined;
  const sourceLoad = imageLoaders.find((n) => n.key === from(encoder, 'image', 'image'));
  const maskLoad = imageLoaders.find((n) => n.key === from(encoder, 'mask_image', 'image'));
  if (!sourceLoad || !maskLoad || sourceLoad === maskLoad) return null;
  const dependencies = [sourceLoad, maskLoad];
  if (encoder.module === 'modules.DiffusersImage') {
    const pipelines = result.nodes.filter((n) => n.module === encoder.module && n.action === 'LoadPipeline');
    if (
      pipelines.length !== 1 ||
      from(encoder, 'pipeline', 'pipeline') !== pipelines[0].key ||
      from(sampler, 'pipeline', 'pipeline') !== pipelines[0].key ||
      from(sampler, 'encoded_inputs', 'encoded_inputs') !== encoder.key
    )
      return null;
    dependencies.push(pipelines[0]);
  } else if (
    from(sampler, 'image_latents', 'image_latents') !== encoder.key ||
    from(sampler, 'route_state_in', 'route_state_out') !== encoder.key
  )
    return null;
  const ordered = result.paths?.some((path) => {
    const encodeAt = path.indexOf(encoder.key);
    return (
      dependencies.every((n) => path.includes(n.key) && path.indexOf(n.key) < encodeAt) &&
      encodeAt < path.indexOf(sampler.key)
    );
  });
  return ordered && replaceFileSelector(sourceLoad, source) && replaceFileSelector(maskLoad, mask) ? result : null;
}

function fileWorkload(proof, workload) {
  const items = proof.inputs?.items;
  if (
    !Array.isArray(items) ||
    ![1, 2].includes(items.length) ||
    proof.inputs.count !== items.length ||
    !items.every(validInput)
  )
    return null;
  const hash = sha256Value('input-artifacts-v1', items);
  if (hash !== proof.inputs.hash || hash !== proof.inputArtifactsHash || hash !== workload.inputArtifactsHash)
    return null;
  const graph =
    items.length === 1
      ? normalizedResourceInputGraph(workload.graph, items[0])
      : normalizedMaskedImageGraph(workload.graph, items);
  if (!graph) return null;
  return {
    ...workload,
    graph,
    inputArtifactsHash: items
      .map((input) => ({
        role: canonicalTemplateInputRole(input.role),
        contentHash: input.contentHash,
        byteSize: input.byteSize,
      }))
      .sort((a, b) => a.role.localeCompare(b.role)),
  };
}

export function sameResourceFileInputWorkload(baseline, candidate, baselineWorkload, candidateWorkload) {
  const left = fileWorkload(baseline, baselineWorkload);
  return left !== null && isDeepStrictEqual(left, fileWorkload(candidate, candidateWorkload));
}
