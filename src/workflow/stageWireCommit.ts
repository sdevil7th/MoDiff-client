import type { Connection, Edge } from '@xyflow/react';
import type { NodeData } from '../stores/useNodeStore';
import { commitCrossingGraph } from '../stores/flowConnectionMutations';
import { changeStageAction } from '../studio/stageActionChange';
import type { StageMode, VisualCatalog } from '../studio/visualNodeCatalog';
import { connectionCreatesExecutionCycle } from './connectionCycle';
import type { OperationGraph } from './operationAuthoring';
import { stageWireChoices } from './stageWireRouting';

export function applyStageWire(
  graph: OperationGraph,
  wire: Connection,
  mode: StageMode,
  catalog: VisualCatalog,
  registry: Record<string, NodeData>,
  blocks: Parameters<typeof connectionCreatesExecutionCycle>[3],
  edgeType: string,
  oldEdge?: Edge,
): OperationGraph {
  const plan = stageWireChoices(graph, wire, catalog, registry);
  if (!plan?.choices.includes(mode) || !mode.fromWire) throw Error('The connected media or stage has changed.');
  const edges = graph.edges.filter(
    (e) => e.id !== oldEdge?.id && !(e.target === plan.target.id && e.targetHandle === plan.primary),
  );
  const data = changeStageAction(plan.target, mode, catalog, registry, graph.nodes, edges);
  const nodes = graph.nodes.map((n) => (n.id === plan.target.id ? { ...n, data } : n));
  const connection = { ...wire, targetHandle: mode.fromWire.input };
  if (connectionCreatesExecutionCycle(nodes, edges, connection, blocks))
    throw Error('This connection would create a loop.');
  // A gesture on an expanded Block must save its durable root endpoint.
  return commitCrossingGraph(connection, nodes, edges, oldEdge, edgeType);
}
