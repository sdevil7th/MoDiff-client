import { isDeepStrictEqual } from 'node:util';
import { sha256Value } from './live-proof-provenance.mjs';
import { canonicalTemplateInputRole } from './template-default-inputs.mjs';

const loaders = new Map([
  ['reference_image_1', 'modules.Image'],
  ['source_video', 'modules.Video'],
  ['control_video', 'modules.Video'],
]);

function singleFileWorkload(proof, workload) {
  const input = proof.inputs?.items?.[0];
  if (proof.inputs?.count !== 1 || proof.inputs.items?.length !== 1 || !input) return null;
  const role = canonicalTemplateInputRole(input.role);
  const module = loaders.get(role);
  if (
    !module ||
    !Number.isSafeInteger(input.byteSize) ||
    input.byteSize <= 0 ||
    !/^sha256:bytes:[a-f0-9]{64}$/u.test(input.contentHash) ||
    typeof input.path !== 'string' ||
    !input.path
  )
    return null;
  const hash = sha256Value('input-artifacts-v1', proof.inputs.items);
  if (hash !== proof.inputs.hash || hash !== proof.inputArtifactsHash || hash !== workload.inputArtifactsHash)
    return null;
  const result = structuredClone(workload);
  const nodes = result.graph?.nodes?.filter((node) => node.module === module && node.action === 'Load');
  if (nodes?.length !== 1 || !result.graph.paths?.some((path) => path.includes(nodes[0].key))) return null;
  const field = nodes[0].params?.file;
  if (field?.display !== 'filebrowser' || field.sourceId || field.sourceKey) return null;
  const list = Array.isArray(field.value);
  if (list ? field.value.length !== 1 || field.value[0] !== input.path : field.value !== input.path) return null;
  // Substitute only the verified file selector. Every wire, consumer, other
  // control, and the distinction between scalar and list inputs still compare.
  field.value = list ? [input.contentHash] : input.contentHash;
  result.inputArtifactsHash = { role, contentHash: input.contentHash, byteSize: input.byteSize };
  return result;
}

export function sameResourceFileInputWorkload(baseline, candidate, baselineWorkload, candidateWorkload) {
  const left = singleFileWorkload(baseline, baselineWorkload);
  return left !== null && isDeepStrictEqual(left, singleFileWorkload(candidate, candidateWorkload));
}
