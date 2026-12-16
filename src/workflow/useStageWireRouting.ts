import { useCallback, useState } from 'react';
import type { Connection, Edge } from '@xyflow/react';
import { useFlowStore, type CustomNodeType } from '../stores/useFlowStore';
import { useNodesStore } from '../stores/useNodeStore';
import { captureWorkflowOperationContext } from '../stores/useStudioStore';
import { useUserBlockStore } from '../stores/useUserBlockStore';
import { blockV2ConnectionScopeIsAllowed } from '../studio/nodeConnectorResolution';
import { userBlockConnectionIsAllowed } from '../studio/userBlocks';
import { prepareWorkflowForManualInsertion } from '../studio/manualGraphInsertion';
import { type StageMode } from '../studio/visualNodeCatalog';
import { operationGraphSignature, commitOperationGraph } from './operationGraphTransaction';
import { stageWireChoices } from './stageWireRouting';

export type StageWireRequest = {
  key: string;
  tabId: string | null;
  stage: string;
  previous?: string;
  choices: StageMode[];
  apply: (mode: StageMode) => void;
};

export function useStageWireRouting(edgeType: string, report: (error: unknown) => void) {
  const [pending, setPending] = useState<StageWireRequest | null>(null);
  const canRoute = useCallback((connection: Connection) => {
    const graph = useFlowStore.getState(),
      lib = useNodesStore.getState();
    const plan = stageWireChoices(graph, connection, lib.visualNodeCatalog, lib.nodesRegistry);
    return plan ? plan.choices.length > 0 : undefined;
  }, []);
  const connect = useCallback(
    (wire: Connection, added?: CustomNodeType, oldEdge?: Edge) => {
      const flow = useFlowStore.getState(),
        lib = useNodesStore.getState(),
        catalog = lib.visualNodeCatalog;
      if (!catalog) return false;
      const graph = added ? { nodes: [...flow.nodes, added], edges: flow.edges } : flow;
      const proposal = stageWireChoices(graph, wire, catalog, lib.nodesRegistry);
      if (!proposal) return false;
      if (
        !blockV2ConnectionScopeIsAllowed(graph.nodes, wire.source, wire.target) ||
        !userBlockConnectionIsAllowed(graph.nodes, wire.source, wire.sourceHandle, wire.target, wire.targetHandle)
      ) {
        report(new Error('Connect through the public socket on the enclosing Block.'));
        return true;
      }
      if (!proposal.choices.length) {
        report(new Error('Choose a compatible output or select the stage action explicitly.'));
        return true;
      }
      const original = flow.toObject();
      const context = captureWorkflowOperationContext(),
        signature = operationGraphSignature(original);
      const apply = async (mode: StageMode) => {
        try {
          const { applyStageWire } = await import('./stageWireCommit');
          const next = applyStageWire(
            graph,
            wire,
            mode,
            catalog,
            lib.nodesRegistry,
            useUserBlockStore.getState().blocks,
            edgeType,
            oldEdge,
          );
          commitOperationGraph(next, context, signature, 'Connect ' + proposal.current.stage.label);
          if (added) prepareWorkflowForManualInsertion();
        } catch (error) {
          report(error);
        }
        setPending(null);
      };
      if (proposal.confirm) {
        setPending({
          key: JSON.stringify(wire),
          tabId: context.workflowTabId,
          stage: proposal.current.stage.label,
          previous: proposal.current.mode.awaitWire ? undefined : proposal.current.mode.label,
          choices: proposal.choices,
          apply,
        });
      } else apply(proposal.choices[0]!);
      return true;
    },
    [edgeType, report],
  );
  return { canRoute, connect, pending, dismiss: () => setPending(null) };
}
