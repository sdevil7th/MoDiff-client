import type { Edge } from '@xyflow/react';
import type { CustomNodeType } from '../stores/useFlowStore';
import type { NodeParams } from '../stores/useNodeStore';
import { blockConnectionTargetsV2 } from '../studio/blockCrossingConnectionsV2';
import { nodeConnectorParam } from '../studio/nodeConnectorResolution';
import { connectionTypes } from '../theme/connectionTypeCompatibility';
import { visualOperationStageKind } from './visualOperationGroupProjection';

const empty: ReadonlyMap<string, boolean> = new Map();
const decoderFields = ['vae', 'device'];
const isPreview = (data: { module?: unknown; action?: unknown }) =>
  data.module === 'modules.Image' && data.action === 'Preview';
type Input = { field: string; type?: unknown };

/** Derived presentation only. An ambiguous or missing source still permits decoding. */
function decoderNeeded(inputs: Input[], field: string) {
  const images = inputs.filter((input) => input.field === 'image');
  const types = images.length === 1 ? connectionTypes(images[0]?.type) : [];
  return types.length !== 1 || types[0] !== 'image' || inputs.some((input) => input.field === field);
}

/** Exact known pixel wires bypass decoding. Never hide a connected or shared decoder. */
export function imagePreviewDecoderVisibility(
  node: Pick<CustomNodeType, 'id' | 'data'> | undefined,
  nodes: CustomNodeType[],
  edges: readonly Edge[],
): ReadonlyMap<string, boolean> {
  if (!node) return empty;
  const instance = node.data.blockInstanceV2;
  const raw = isPreview(node.data);
  if (!raw && (!instance || visualOperationStageKind(instance) !== 'output')) return empty;
  const sourceType = (wire: Edge) =>
    nodeConnectorParam(
      nodes.find((n) => n.id === wire.source),
      wire.sourceHandle,
    )?.type;
  const result = new Map<string, boolean>();
  if (raw && !node.data.blockProjectionOwnerId) {
    const inputs = edges
      .filter((e) => e.target === node.id)
      .map((e) => ({ field: e.targetHandle || '', type: sourceType(e) }));
    for (const field of decoderFields)
      result.set(field, !!node.data.params[field]?.isConnected || decoderNeeded(inputs, field));
    return result;
  }
  const root = nodes.find((n) => n.id === (node.data.blockProjectionOwnerId ?? node.id));
  const owner = root?.data.blockInstanceV2;
  if (!root || !owner || visualOperationStageKind(owner) !== 'output') return empty;
  const previews = owner.effectiveGraph.nodes.filter(
    (p) => isPreview(p.data) && (!raw || p.nodeId === node.data.blockProjectionNodeId),
  );
  if (!previews.length) return empty;
  const outerWires = edges
    .filter((e) => e.target === root.id && e.targetHandle)
    .flatMap((e) =>
      blockConnectionTargetsV2(root, e.targetHandle!, 'input').map((binding) => ({ ...binding, type: sourceType(e) })),
    );
  for (const preview of previews) {
    const inputs: Input[] = outerWires
      .filter((b) => b.nodeId === preview.nodeId)
      .map((b) => ({ field: b.fieldOrPortId, type: b.type }));
    for (const e of owner.effectiveGraph.edges.filter((link) => link.targetNodeId === preview.nodeId)) {
      const supplier = owner.effectiveGraph.nodes.find((n) => n.nodeId === e.sourceNodeId);
      const params = supplier?.data.params as Record<string, NodeParams> | undefined;
      inputs.push({ field: e.targetPortId, type: params?.[e.sourcePortId]?.type });
    }
    if (raw) {
      for (const field of decoderFields) result.set(field, decoderNeeded(inputs, field));
      continue;
    }
    for (const p of owner.effectiveInterface.boundary.inputs) {
      if (
        !p.mirrorBindings?.length &&
        p.binding.nodeId === preview.nodeId &&
        decoderFields.includes(p.binding.fieldOrPortId)
      )
        result.set(p.portId, decoderNeeded(inputs, p.binding.fieldOrPortId));
    }
    for (const c of owner.effectiveInterface.controls) {
      if (!c.mirrorBindings?.length && c.binding.nodeId === preview.nodeId && decoderFields.includes(c.binding.fieldId))
        result.set(c.controlId, decoderNeeded(inputs, c.binding.fieldId));
    }
  }
  return result;
}
