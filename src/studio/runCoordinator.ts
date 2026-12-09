import {
  prepareExecutionScope,
  assertCurrentExecutionScope,
  assertExecutionScopeGraph,
  executionScopeIncludesRoot,
  type PreparedExecutionScope,
} from '../workflow/prepareExecutionScope';
import { nanoid } from 'nanoid';
import { resolveFlowExecutionTargetNodeId, useFlowStore, type APIGraphExport } from '../stores/useFlowStore';
import {
  assertWorkflowOperationContext,
  useStudioStore,
  workflowOperationContextIsCurrent,
  type WorkflowOperationContext,
} from '../stores/useStudioStore';
import { useTaskStore } from '../stores/useTaskStore';
import { useAttentionVerificationStore } from '../stores/useAttentionVerificationStore';
import { useRunIssueStore } from '../stores/useRunIssueStore';
import { useUserBlockStore } from '../stores/useUserBlockStore';
import { runGraph, type RunGraphResponse } from '../utils/runGraph';
import {
  applyDeterministicRunMetadata,
  applyRunCorrelationHints,
  applyStudioRuntimeHints,
  getStudioRunInputHash,
} from './runPreparation';
import type { StudioRunContext } from './types';
import { applyHuggingFaceClusterRuntimeHints, huggingFaceClusterRunForm } from './huggingFaceClusterRuntime';
import { inspectUserBlockCompositions } from './userBlocks';
import { prepareHuggingFaceClustersForRun } from './huggingFaceClusterPreparation';
import { assertRegisteredBlockAutoAuthoritiesV2 } from './blockExecutionAuthorityV2';
import { prepareRegisteredBlockAutoAuthoritiesV2 } from './blockAutoAuthorityV2';
import { registeredBlockRunFormForFlowV2, userBlockRunFormForFlowV2 } from './blockRunFormV2';
import { inspectRegisteredBlockAutoEligibilityV2 } from './blockAutoEligibilityV2';
import {
  applyRegisteredBlockResourceRouteBindingV2,
  registeredBlockResourceRouteBindingV2,
} from './blockResourceRouteBindingV2';
import { canonicalBlockStringifyV2 } from './blockSchemaV2';
import { useHuggingFaceNodeLibraryStore } from '../stores/useHuggingFaceNodeLibraryStore';
import { registeredBlockV2Route } from './registeredBlockV2Routes';
import { applyRegisteredBlockExpertRuntimeHintsV2, registeredBlockExpertRuntimeHintsV2 } from './blockRuntimeHintsV2';
import { fixedImageWorkflowForm } from './workflowInference';
import { useNodesStore } from '../stores/useNodeStore';

type StudioContextOptions = {
  applyRuntimeMetadata?: boolean;
  clearChangedPreviews?: boolean;
  forceDeterministic?: boolean;
  variation?: Pick<StudioRunContext, 'variationGroupId' | 'variationLabel'>;
};

export type CoordinatedGraphRunOptions = {
  sid: string;
  targetNodeId?: string;
  preparedGraph?: APIGraphExport;
  studioContext?: StudioContextOptions;
  workflowContext?: WorkflowOperationContext;
  executionScope?: PreparedExecutionScope;
  previewTarget?: { nodeId: string; outputField: string };
  /** Keep the currently executing run as canvas owner until this queued run starts. */
  deferCanvasOwnership?: boolean;
};

export type CoordinatedGraphRunResult = {
  response: RunGraphResponse;
  submittedGraph: APIGraphExport;
  context: StudioRunContext;
};

/**
 * Owns submission-time identity and response attachment while leaving HTTP
 * transport in runGraph. Callers retain readiness and UX responsibilities.
 */
export async function coordinateGraphRun({
  sid,
  targetNodeId,
  preparedGraph,
  studioContext,
  workflowContext,
  executionScope,
  previewTarget,
  deferCanvasOwnership = false,
}: CoordinatedGraphRunOptions): Promise<CoordinatedGraphRunResult> {
  if (workflowContext) assertWorkflowOperationContext(workflowContext);
  if (!executionScope) {
    const pending = prepareExecutionScope({ targetNodeId, previewTarget, workflowContext });
    if (pending) executionScope = await pending;
  }
  assertCurrentExecutionScope(executionScope);
  let requestedTarget = targetNodeId
    ? useFlowStore.getState().nodes.find((node) => node.id === targetNodeId)
    : undefined;
  const clusterInstanceIds = useFlowStore
    .getState()
    .nodes.filter(
      (node) =>
        executionScopeIncludesRoot(executionScope, node.id) &&
        node.data.huggingFaceClusterRole === 'root' &&
        !node.data.blockCompilationTransientV2 &&
        node.data.huggingFaceClusterInstance?.execution &&
        (!requestedTarget || node.id === requestedTarget.id),
    )
    .map((node) => node.id);
  // Preserve the synchronous submission-context capture used by ordinary
  // graphs. Cluster preparation is asynchronous only when this run actually
  // contains (or targets) a Cluster root.
  if (clusterInstanceIds.length > 0) {
    if (
      (!studioContext || studioContext.applyRuntimeMetadata === false) &&
      useStudioStore.getState().form.resourceMode === 'auto'
    ) {
      const { prepareHuggingFaceClusterForAuthoring } = await import('./huggingFaceClusterPreparation');
      for (const id of clusterInstanceIds) await prepareHuggingFaceClusterForAuthoring(id);
    } else await prepareHuggingFaceClustersForRun(clusterInstanceIds);
  }
  const manualMode = useStudioStore.getState().form.resourceMode === 'expert';
  const wholeWorkflowAuto = !manualMode;
  // An exact catalog/source receipt does not carry executable resource hints.
  // Every custom graph, including one untouched registered Block, must plan
  // the lowered execution scope before it can submit in Auto.
  const workflowAuto =
    !manualMode && (executionScope !== undefined || !studioContext || studioContext.applyRuntimeMetadata === false);
  const registeredInstanceIds = useFlowStore
    .getState()
    .nodes.filter(
      (node) =>
        executionScopeIncludesRoot(executionScope, node.id) &&
        node.data.blockInstanceV2 &&
        (node.data.blockInstanceV2.definitionSnapshot.source.kind === 'diffusers_catalog' ||
          node.data.blockInstanceV2.definitionSnapshot.source.kind === 'transformers_catalog') &&
        (!requestedTarget || node.id === requestedTarget.id),
    )
    .map((node) => node.id);
  if (!manualMode && !workflowAuto && registeredInstanceIds.length > 0) {
    const eligibility = inspectRegisteredBlockAutoEligibilityV2(
      useFlowStore.getState().nodes,
      useFlowStore.getState().edges,
      requestedTarget?.data.blockInstanceV2 ? requestedTarget.id : undefined,
    );
    if (!eligibility.eligible) throw new Error(eligibility.reason);
    await prepareRegisteredBlockAutoAuthoritiesV2(registeredInstanceIds);
  }
  assertCurrentExecutionScope(executionScope);
  const currentFlow = useFlowStore.getState();
  const legacyPreparation =
    workflowAuto &&
    currentFlow.nodes.some(
      (node) =>
        executionScopeIncludesRoot(executionScope, node.id) &&
        !node.data.blockInstanceV2 &&
        (node.data.userBlockSnapshot || node.data.userBlockId || node.data.huggingFaceClusterRole === 'root'),
    )
      ? (await import('./legacyBlockMovementV2')).prepareLegacyGraphForAutoV2(
          currentFlow.nodes,
          currentFlow.edges,
          targetNodeId,
        )
      : undefined;
  if (legacyPreparation && targetNodeId) targetNodeId = legacyPreparation.remapped.get(targetNodeId) ?? targetNodeId;
  const flow = legacyPreparation
    ? {
        ...currentFlow,
        nodes: legacyPreparation.nodes,
        edges: legacyPreparation.edges,
        exportGraph: (sid: string, target?: string) =>
          currentFlow.exportGraph(sid, target, { sourceGraph: legacyPreparation, executionScope }),
      }
    : currentFlow;
  requestedTarget = targetNodeId ? flow.nodes.find((node) => node.id === targetNodeId) : undefined;
  let lowerModularComposition: ((graph: APIGraphExport) => APIGraphExport) | undefined;
  if (
    flow.nodes.some(
      (node) =>
        executionScopeIncludesRoot(executionScope, node.id) &&
        node.data.blockInstanceV2?.effectiveGraph.nodes.some(
          (child) => child.modularDiffusers?.kind === 'upstream_block',
        ),
    )
  ) {
    lowerModularComposition = await (
      await import('./modularComposition')
    ).prepareModularCompositionExecutionV2(
      currentFlow,
      flow.nodes.filter((node) => executionScopeIncludesRoot(executionScope, node.id)),
    );
    if (workflowContext) assertWorkflowOperationContext(workflowContext);
  }
  if (!manualMode && !workflowAuto) {
    assertRegisteredBlockAutoAuthoritiesV2(
      requestedTarget?.data.blockInstanceV2 ? flow.nodes.filter((node) => node.id === requestedTarget.id) : flow.nodes,
    );
  }
  const blockScope = Boolean(requestedTarget?.data.blockInstanceV2 || requestedTarget?.data.blockProjectionContainer);
  // Block export already contains every enabled terminal branch in its scope.
  // Sending one preview id would make the backend trim those other branches.
  const executionTargetNodeId = blockScope
    ? undefined
    : resolveFlowExecutionTargetNodeId(flow.nodes, targetNodeId, flow.edges);
  const invalidComposition = inspectUserBlockCompositions(
    {
      // V2 roots use their embedded BlockDefinitionV2 snapshot and are
      // validated by expandBlockGraphV2ForExecution during export. They are
      // not legacy User Nodes and must not be sent through the V1 registry.
      nodes: flow.nodes.filter(
        (node) => node.data.blockInstanceV2 === undefined && executionScopeIncludesRoot(executionScope, node.id),
      ),
      edges: flow.edges,
    },
    useUserBlockStore.getState().blocks,
  ).find((inspection) => !inspection.report.valid);
  if (invalidComposition) {
    const firstIssue = invalidComposition.report.issues[0];
    throw new Error(
      `User Node "${invalidComposition.label}" cannot run: ${firstIssue?.message ?? 'its internal composition is invalid.'}`,
    );
  }
  useStudioStore.getState().saveActiveWorkflowTab(true);
  assertCurrentExecutionScope(executionScope);
  // A prepared submission already owns its resolved values. The current export
  // is inspected for scope/authority only; rerandomizing it would change the
  // saved canvas while submitting a different, previously prepared seed.
  const currentFlowGraph = flow.exportGraph(sid, targetNodeId, {
    executionScope,
    randomizeSeeds: !preparedGraph,
  });
  if (executionScope && preparedGraph) assertExecutionScopeGraph(preparedGraph, currentFlowGraph);
  let exportedGraph = lowerModularComposition
    ? lowerModularComposition(preparedGraph ?? currentFlowGraph)
    : (preparedGraph ?? currentFlowGraph);
  // Managed Studio graphs retain their existing source-authority checks above,
  // and every Auto run also plans its complete lowered execution scope.
  if (wholeWorkflowAuto) {
    exportedGraph = await (
      await import('./workflowAutoExecutionV2')
    ).prepareWorkflowAutoExecutionV2(exportedGraph, legacyPreparation, executionScope);
    if (workflowContext) assertWorkflowOperationContext(workflowContext, { includeForm: false });
  }
  // `studioContext` identifies a Studio-owned graph in both Auto and Expert
  // modes. Expert changes admission policy, not provenance: the submitted
  // graph must still carry the exact model/resource choices that the visible
  // Studio graph executes. Raw/imported manual graphs do not pass a Studio
  // context and therefore continue to receive correlation metadata only.
  const managedRun = Boolean(studioContext) && !executionScope;
  const preparedGraphForRun =
    !managedRun || studioContext?.applyRuntimeMetadata === false
      ? exportedGraph
      : applyDeterministicRunMetadata(exportedGraph, { force: studioContext?.forceDeterministic });
  const clusterRunForm = executionScope
    ? undefined
    : huggingFaceClusterRunForm(preparedGraphForRun, { strict: !manualMode && !workflowAuto });
  const blockRunProjection = executionScope
    ? undefined
    : registeredBlockRunFormForFlowV2(
        flow.nodes,
        requestedTarget?.data.blockInstanceV2 ? requestedTarget.id : undefined,
        manualMode ? 'expert' : 'auto',
        { rejectAmbiguous: !manualMode && !workflowAuto },
      );
  const blockRunForm = blockRunProjection?.form;
  const userBlockRunForm = executionScope
    ? undefined
    : userBlockRunFormForFlowV2(flow.nodes, requestedTarget?.data.blockInstanceV2 ? requestedTarget.id : undefined)
        ?.form;
  const exactRunForm =
    clusterRunForm ??
    blockRunForm ??
    userBlockRunForm ??
    (!executionScope ? fixedImageWorkflowForm(flow.nodes, flow.edges, useStudioStore.getState().form) : undefined);
  const runForm = exactRunForm ?? useStudioStore.getState().form;
  const routeAdmissions = blockRunProjection
    ? (useHuggingFaceNodeLibraryStore.getState().library?.definitions ?? []).flatMap((definition) =>
        definition.executionAdmissions.flatMap((admission) =>
          registeredBlockV2Route(definition, admission) === blockRunProjection.route ? [admission] : [],
        ),
      )
    : [];
  const currentRouteBinding =
    !workflowAuto && blockRunProjection && routeAdmissions.length === 1
      ? await registeredBlockResourceRouteBindingV2(
          blockRunProjection.instance,
          blockRunProjection.route,
          routeAdmissions[0]!.modelDependencies,
        )
      : null;
  const preparedGraphMatchesCurrentFlow =
    preparedGraph === undefined ||
    canonicalBlockStringifyV2({ nodes: preparedGraph.nodes, paths: preparedGraph.paths }) ===
      canonicalBlockStringifyV2({ nodes: currentFlowGraph.nodes, paths: currentFlowGraph.paths });
  const preparedRouteBinding = preparedGraph?.provenance?.registeredBlockV2RouteBinding;
  const preparedBindingMatchesCurrent =
    preparedGraph === undefined ||
    (currentRouteBinding !== null &&
      preparedRouteBinding !== undefined &&
      canonicalBlockStringifyV2(preparedRouteBinding) === canonicalBlockStringifyV2(currentRouteBinding));
  const resourceRouteBinding =
    preparedGraphMatchesCurrentFlow && preparedBindingMatchesCurrent ? currentRouteBinding : null;
  const graphWithResourceRouteBinding = applyRegisteredBlockResourceRouteBindingV2(
    preparedGraphForRun,
    resourceRouteBinding,
  );
  const nodeCapabilities = useNodesStore.getState();
  const registeredBlockRuntimeHints = registeredBlockExpertRuntimeHintsV2(
    !workflowAuto && blockRunProjection && routeAdmissions.length === 1 && resourceRouteBinding
      ? {
          form: blockRunProjection.form,
          instanceLabel: blockRunProjection.instance.definitionSnapshot.displayName,
          route: blockRunProjection.route,
          admission: routeAdmissions[0]!,
          routeBinding: resourceRouteBinding,
        }
      : null,
    nodeCapabilities.studioModelCapabilities,
    {
      authoritative: nodeCapabilities.studioModelCapabilitiesAuthoritative,
      executionSpecInvalid: nodeCapabilities.studioExecutionSpecInvalid,
    },
  );
  const graphWithRegisteredBlockRuntimeHints = applyRegisteredBlockExpertRuntimeHintsV2(
    graphWithResourceRouteBinding,
    registeredBlockRuntimeHints,
    { stripStaleRouteHints: Boolean(blockRunProjection && preparedGraph && !resourceRouteBinding) },
  );
  assertCurrentExecutionScope(executionScope);
  if (currentFlowGraph.runtimeHints?.executionPurpose)
    graphWithRegisteredBlockRuntimeHints.runtimeHints = {
      ...graphWithRegisteredBlockRuntimeHints.runtimeHints,
      executionPurpose: currentFlowGraph.runtimeHints.executionPurpose,
      resourceMode: manualMode ? 'expert' : 'auto',
    };
  const identity = {
    clientRunId: nanoid(),
    runInputHash: getStudioRunInputHash(runForm, graphWithRegisteredBlockRuntimeHints),
  };
  const graphWithManagedMetadata =
    managedRun && !blockRunProjection && studioContext?.applyRuntimeMetadata !== false
      ? applyStudioRuntimeHints(graphWithRegisteredBlockRuntimeHints, identity)
      : graphWithRegisteredBlockRuntimeHints;
  const graphWithExecutionAuthority = workflowAuto
    ? graphWithManagedMetadata
    : applyHuggingFaceClusterRuntimeHints(graphWithManagedMetadata, { strict: !manualMode });
  // Studio/Cluster metadata may replace runtime hints. Restore the independent
  // whole-workflow receipt after those existing provenance projections.
  const graphWithWorkflowAutoPlan = wholeWorkflowAuto
    ? {
        ...graphWithExecutionAuthority,
        runtimeHints: {
          ...graphWithExecutionAuthority.runtimeHints,
          resourceMode: 'auto' as const,
          workflowAutoPlan: exportedGraph.runtimeHints!.workflowAutoPlan,
        },
      }
    : graphWithExecutionAuthority;
  if (currentFlowGraph.runtimeHints?.executionPurpose)
    graphWithWorkflowAutoPlan.runtimeHints = {
      ...graphWithWorkflowAutoPlan.runtimeHints,
      executionPurpose: currentFlowGraph.runtimeHints.executionPurpose,
    };
  const submittedGraph = applyRunCorrelationHints(graphWithWorkflowAutoPlan, identity, {
    targetNodeId: executionTargetNodeId,
    formSnapshot: exactRunForm,
  });

  const context = useStudioStore.getState().captureRunContext(submittedGraph, studioContext?.variation, identity, {
    activate: !deferCanvasOwnership,
    form: exactRunForm,
  });
  if (workflowContext) assertWorkflowOperationContext(workflowContext);
  // Diagnostic intent belongs to this submission only. Replaying an old graph
  // must never re-enable a trace or change its cache/recipe identity.
  const runtimeHints = { ...submittedGraph.runtimeHints };
  delete runtimeHints.verifyAttention;
  if (
    context.workflowTabId &&
    useAttentionVerificationStore.getState().claim(context.workflowTabId, identity.clientRunId)
  )
    runtimeHints.verifyAttention = true;
  submittedGraph.runtimeHints = runtimeHints;
  let response: RunGraphResponse;
  try {
    response = await runGraph(sid, executionTargetNodeId, submittedGraph, executionScope);
    if (response.error || !response.task_id) useAttentionVerificationStore.getState().finish(identity.clientRunId);
  } catch (error) {
    useAttentionVerificationStore.getState().finish(identity.clientRunId);
    throw error;
  }
  useStudioStore.getState().attachRunResponse(response, identity.clientRunId);
  const taskId = typeof response.task_id === 'string' && response.task_id.trim() ? response.task_id : undefined;
  if (taskId) {
    const studio = useStudioStore.getState();
    const workflowTab = context.workflowTabId
      ? studio.workflowTabs.find((tab) => tab.id === context.workflowTabId)
      : undefined;
    useTaskStore.getState().recordTaskSnapshot(
      {
        name: typeof response.name === 'string' && response.name ? response.name : 'Graph execution',
        task_id: taskId,
        sid: typeof response.sid === 'string' ? response.sid : sid,
        status: response.error ? 'failed' : 'queued',
        client_run_id: identity.clientRunId,
        run_input_hash: identity.runInputHash,
        workflow_tab_id: context.workflowTabId ?? undefined,
        workflow_title: workflowTab?.title,
        // Model loading can make the worker's HTTP endpoint briefly
        // unresponsive. Keep the immutable submission snapshot in the local
        // activity entry so clicking a running notification can open its graph
        // immediately without depending on a /runs lookup.
        workflow_snapshot: submittedGraph.runtimeHints?.workflowSnapshot ?? workflowTab?.snapshot,
        node_id: executionTargetNodeId,
      },
      response.error ? 'failed' : 'queued',
      response.message,
    );
  }
  if (response.error) {
    useStudioStore.getState().markRunContextStatus(taskId, identity.clientRunId, 'failed');
    if (!workflowContext || workflowOperationContextIsCurrent(workflowContext, { includeForm: false })) {
      useStudioStore.getState().setLastError(response.message || 'MoDiff could not queue this graph.');
    }
    useRunIssueStore.getState().reportFailure(
      {
        taskId: taskId ?? null,
        clientRunId: identity.clientRunId,
        workflowTabId: context.workflowTabId ?? null,
        runInputHash: identity.runInputHash,
        nodeId: executionTargetNodeId ?? null,
        message: response.message || 'MoDiff could not queue this graph.',
        category: 'submission',
        errorCode: 'graph_submission_failed',
        recoveryHint: 'Review the backend error, edit the manual graph or runtime settings, then run again.',
      },
      true,
    );
  }

  return { response, submittedGraph, context };
}
