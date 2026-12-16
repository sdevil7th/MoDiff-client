import type { Connection } from '@xyflow/react';
import type { NodeData } from '../stores/useNodeStore';
import { nodeConnectorParam } from '../studio/nodeConnectorResolution';
import { stageDefinition, visualStageForNode, type VisualCatalog } from '../studio/visualNodeCatalog';
import { connectionTypes, connectionTypesAreCompatible } from '../theme/connectionTypeCompatibility';
import { matchingNodeHandleForDrop } from './nodeConnectionMatching';
import type { OperationGraph } from './operationAuthoring';

/** Choose only from the target stage's declared routes and the originating socket. */
export function stageWireChoices(
  graph: OperationGraph,
  wire: Connection,
  catalog: VisualCatalog | null,
  registry: Record<string, NodeData>,
) {
  const target = graph.nodes.find((node) => node.id === wire.target);
  const source = graph.nodes.find((node) => node.id === wire.source);
  const output = nodeConnectorParam(source, wire.sourceHandle);
  if (
    !catalog ||
    !target ||
    !source ||
    !output ||
    output.display !== 'output' ||
    output.disabled ||
    output.hidden ||
    target.parentId ||
    target.data.blockInstanceV2 ||
    target.data.blockProjectionOwnerId ||
    target.data.operationAuthoring ||
    target.data.studioRole ||
    target.id === source.id
  )
    return null;
  const current = visualStageForNode(catalog, target.data);
  if (!current) return null;
  const primary = current.mode.awaitWire ?? current.mode.fromWire?.input;
  if (!primary || wire.targetHandle !== primary) return null;
  const types = connectionTypes(output.type);
  const routes = current.stage.modes.filter((m) => m.fromWire && !m.fromWire.manual && stageDefinition(m, registry));
  const eligible = routes.filter((m) =>
    matchingNodeHandleForDrop(
      registry[m.node]!,
      output.type,
      'source',
      { node: source.data, handleId: wire.sourceHandle! },
      true,
      m.fromWire!.input,
    ),
  );
  const exact = eligible.filter((m) => types.length > 0 && types.every((type) => m.fromWire!.types.includes(type)));
  const awaiting = Boolean(current.mode.awaitWire);
  if (
    !awaiting &&
    ((types.length > 0 && types.every((type) => current.mode.fromWire?.types.includes(type))) ||
      (!exact.length && connectionTypesAreCompatible(output.type, nodeConnectorParam(target, primary)?.type)))
  )
    return null;
  // Bare paths and untyped sockets need the user's interpretation. For a typed
  // union, offer only the declared media kinds, even if a JSON viewer accepts 'any'.
  const ambiguousPath = !types.length || types.includes('any') || types.includes('string');
  const choices = exact.length
    ? exact
    : ambiguousPath
      ? eligible
      : eligible.filter((mode) => types.some((type) => mode.fromWire!.types.includes(type)));
  if (!choices.length && !awaiting) return null;
  return { target, source, primary, choices, current, confirm: !awaiting || exact.length !== 1 };
}
