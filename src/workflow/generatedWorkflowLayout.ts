import { stableStringify } from '../studio/stableHash.ts';

export const GENERATED_LAYOUT_ALGORITHM = 'modiff-layered-v1';
// These affect authored placement but are not covered by the v1 hash.
const unsignedPlacementFields = [
  'style',
  'initialWidth',
  'initialHeight',
  'origin',
  'extent',
  'expandParent',
  'parentNode',
  'positionAbsolute',
];

/** The portable layout signature is shared by the publisher, verifier and importer. */
export function graphLayoutSignature(graph: { nodes: Record<string, unknown>[] }) {
  return stableStringify(
    graph.nodes
      .map(({ id, parentId, position, width, height, measured }) => ({
        id,
        parentId: parentId ?? null,
        position,
        width: width ?? null,
        height: height ?? null,
        measured: measured ?? null,
      }))
      .sort((a, b) => String(a.id).localeCompare(String(b.id))),
  );
}

/** A file's own generated-layout marker permits presentation changes only.
 * An authored move or resize cancels it. It grants no execution authority. */
export async function hasGeneratedWorkflowLayout(graph: Record<string, unknown>) {
  const layout = graph.layout as Record<string, unknown> | undefined;
  const nodes = graph.nodes;
  if (
    layout?.algorithm !== GENERATED_LAYOUT_ALGORITHM ||
    typeof layout.positionHash !== 'string' ||
    !/^[a-f0-9]{64}$/u.test(layout.positionHash) ||
    !Array.isArray(nodes) ||
    !nodes.every(
      (node) =>
        node &&
        typeof node.id === 'string' &&
        !unsignedPlacementFields.some((field) => Object.prototype.hasOwnProperty.call(node, field)) &&
        !node.data?.blockInstanceV2 &&
        !node.data?.userBlockSnapshot,
    ) ||
    !globalThis.crypto?.subtle
  )
    return false;
  const bytes = new TextEncoder().encode(graphLayoutSignature({ nodes }));
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('') === layout.positionHash;
}
