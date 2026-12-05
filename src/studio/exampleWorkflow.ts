import { useFlowStore, type CustomNodeType } from '../stores/useFlowStore';
import type { Edge } from '@xyflow/react';
import { enqueueSnackbar } from '../ui/snackbar';
import {
  FRESH_STAGE_CONTROL_LOAD_TIMEOUT_MS,
  arrangeGraphNodes,
  waitForGraphNodeMeasurements,
} from '../workflow/graphLayout';
import { groupNewOperationGraph } from '../workflow/visualOperationGroups';
import { workflowSnapshotFromGraph } from './workflowInference';
import { setBlockPresentationV2 } from './blockRuntimeV2';
import type { StudioFormState } from './types';
import {
  captureWorkflowOperationContext,
  assertWorkflowOperationContext,
  isWorkflowOperationCancelled,
  workflowOperationContextIsCurrent,
  useStudioStore,
} from '../stores/useStudioStore';

/** Fresh bundled examples use the same stage presentation as fresh templates.
 * Saved documents and ordinary file imports retain their authored presentation. */
export function exampleWorkflowSnapshotFromGraph(
  graph: Parameters<typeof workflowSnapshotFromGraph>[0],
  edgeType: string,
  fallback: StudioFormState,
) {
  const snapshot = workflowSnapshotFromGraph(graph, edgeType, fallback);
  const nodes = snapshot.nodes as CustomNodeType[];
  const grouped = groupNewOperationGraph({ nodes, edges: snapshot.edges as Edge[] });
  const changed = grouped.nodes.some((node) => !nodes.some((original) => original.id === node.id));
  // Role labels in canonical files are summary hints, not an accepted managed
  // template receipt. Leave the ordinary graph authoritative even without folds.
  if (!changed) return { ...snapshot, studioGraphBinding: null };
  return {
    ...snapshot,
    nodes: arrangeGraphNodes(grouped.nodes, grouped.edges).map((node) =>
      node.data.blockInstanceV2
        ? {
            ...node,
            data: {
              ...node.data,
              blockInstanceV2: setBlockPresentationV2(node.data.blockInstanceV2, { position: node.position }),
            },
          }
        : node,
    ),
    edges: grouped.edges,
    // Fresh Examples retain their actual graph, without inferred template authority.
    studioGraphBinding: null,
  };
}

/** Finish a fresh example only while its document is still selected. Ordinary
 * controls need their real measured heights before the final layout and fit. */
export async function settleExampleWorkflowCanvas({ fitNewNodeContents = true } = {}) {
  const context = captureWorkflowOperationContext();
  try {
    const initialHistory = useFlowStore.getState().historyPast;
    const ownsLayout = () =>
      workflowOperationContextIsCurrent(context, { includeForm: false }) &&
      useFlowStore.getState().historyPast === initialHistory &&
      !useFlowStore.getState().historyTransaction;
    const measured = await waitForGraphNodeMeasurements(() => useFlowStore.getState().nodes, 5_000, {
      controlLoadTimeoutMs: FRESH_STAGE_CONTROL_LOAD_TIMEOUT_MS,
      isCurrent: ownsLayout,
    });
    assertWorkflowOperationContext(context, { includeForm: false });
    if (!ownsLayout()) return true;
    if (!measured) {
      // Only fresh examples and verified generated layouts enter this path.
      // Their stored positions can overlap even when most cards already have usable bounds.
      enqueueSnackbar('Arranged with the available card sizes. Use Arrange graph again if a late control grows.', {
        variant: 'warning',
      });
    }
    await useFlowStore
      .getState()
      .arrangeGraph({
        history: false,
        fitNewNodeContents: measured && fitNewNodeContents,
        reserveFirstImagePreviewSpace: true,
      });
    await new Promise<void>((resolve) =>
      window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve())),
    );
    assertWorkflowOperationContext(context, { includeForm: false });
    useStudioStore.getState().saveActiveWorkflowTab(true);
    return true;
  } catch (error) {
    if (isWorkflowOperationCancelled(error)) return false;
    throw error;
  }
}
