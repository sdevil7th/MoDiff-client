import { isMediaSource } from '../studio/templateSourceFocus';
import { recoverableDialog } from './recoverableDialog';
import { formatRequestError } from '../utils/requestJson';
import { revealWorkspaceForGraphEditing } from '../studio/workspaceVisibility';
import { blockSelectionDropTargetV2, moveBlockSelectionPreparedV2 } from '../studio/blockSelectionMovesV2';
// Derived from cubiq/Mellon-client and modified by the MoDiff project.

import {
  Background,
  BackgroundVariant,
  Connection,
  Edge,
  IsValidConnection,
  ReactFlow,
  useReactFlow,
  useNodesInitialized,
  type Viewport,
  useUpdateNodeInternals,
  ConnectionLineType,
  Panel,
  type NodeProps,
} from '@xyflow/react';
import { useShallow } from 'zustand/react/shallow';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Network, Scan, ScanLine, ArrowLeftToLine, ArrowRightToLine } from 'lucide-react';

import { useNodesStore, type NodeParams } from '../stores/useNodeStore';
import { useFlowStore, type CustomNodeType } from '../stores/useFlowStore';
import { useSettingsStore } from '../stores/useSettingsStore';
import {
  assertWorkflowOperationContext,
  captureWorkflowOperationContext,
  isWorkflowOperationCancelled,
  useStudioStore,
  workflowOperationContextIsCurrent,
} from '../stores/useStudioStore';
import { useUserBlockStore } from '../stores/useUserBlockStore';
import { isTerminalTaskStatus, useTaskStore } from '../stores/useTaskStore';
import { useGraphFixStore } from '../stores/useGraphFixStore';

import CustomNode from './CustomNode';
import AnyNode from './AnyNode';
import BlockNode from './BlockNode';
import EncodingNode from './EncodingNodeRenderer';
import { isFocusedImageEncoding, isFocusedStageNode, isStageEditorOpen } from '../workflow/encodingNodePresentation';
import ProjectedBlockNodeV2 from './ProjectedBlockNodeV2';
import { expandedBlockV2AtPosition } from '../studio/blockDropTargetsV2';

import { modiffOverlays, reactFlowCss } from '../theme';
import { useWorkflowAltDrag } from '../workflow/useWorkflowAltDrag';
import { createNodeMeasurementDispatch } from '../workflow/nodeMeasurementDispatch';
import { FRESH_STAGE_CONTROL_LOAD_TIMEOUT_MS, waitForGraphNodeMeasurements } from '../workflow/graphLayout';
import { visualStageForNode } from '../studio/visualNodeCatalog';
import { useStageWireRouting } from '../workflow/useStageWireRouting';
import { useWorkflowConnections, workflowConnectionParam } from '../workflow/useWorkflowConnections';
import { useWorkflowDrop } from '../workflow/useWorkflowDrop';
import { enqueueSnackbar } from '../ui/snackbar';
import {
  expandedUserBlockAtPosition,
  isUserBlockExpandedInstance,
  runtimeProgressTarget,
  userBlockConnectionIsAllowed,
  validateUserBlockSelection,
  workflowBlueprintToUserBlock,
} from '../studio/userBlocks';
import { useGraphFixModule } from '../studio/useGraphFixModule';
import { rejectedBlockDragPresentationPatchV2 } from '../studio/blockRuntimeV2';
import { decorateConnectionEdges } from '../theme/connectionTypes';
import { setStageEditorOpen } from '../workflow/stageEditing';
import { ModiffButton, ModiffDialog, ModiffDock, ModiffIconButton, ModiffPopover, ModiffSelect } from '../ui';
import { GraphConnectionSurface } from '../ui/GraphConnectionSurface';
import type { PendingBlock } from './CreateUserBlockDialog';
import { executionProgressFrom } from '../studio/executionProgress';
import { blockV2ConnectionScopeIsAllowed } from '../studio/nodeConnectorResolution';
import { blockCrossingSurfaceV2 } from '../studio/blockCrossingConnectionsV2';
import { expandedHuggingFaceClusterAtPosition } from '../studio/huggingFaceClusterGraph';
import { customizeHuggingFaceClusterInstance } from '../studio/huggingFaceClusterCustomization';
import {
  classifyExpandedClusterDrop,
  isOwnedHuggingFaceClusterExecutionNode,
} from '../workflow/huggingFaceClusterDrag';

const FileBrowserDialog = recoverableDialog(
  'Files',
  'FileBrowserDialog',
  () => import('./FileBrowserDialog'),
  (props) => props.onClose(),
);
const ModelManagerDialog = recoverableDialog(
  'Models',
  'ModelManagerDialog',
  () => import('./ModelManagerDialog'),
  (props) => props.onClose(),
);
const AlertDialog = recoverableDialog(
  'Message',
  'AlertDialog',
  () => import('./AlertDialog'),
  (props) => props.onClose(),
);
const SettingsDialog = recoverableDialog(
  'Settings',
  'SettingsDialog',
  () => import('./SettingsDialog'),
  (props) => props.onClose(),
);
const LightboxDialog = recoverableDialog(
  'Preview',
  null,
  () => import('./LightboxDialog'),
  (props) => props.onClose(),
);
const NodeSearchDialog = recoverableDialog(
  'Node search',
  'NodeSearchDialog',
  () => import('./NodeSearchDialog'),
  (props) => props.onClose(),
);
const StageWireChoice = recoverableDialog(
  'Wire options',
  'StageWireChoice',
  () => import('./StageWireChoice'),
  (props) => props.onClose(),
);
const MediaAttachmentDialog = recoverableDialog(
  'Media',
  'MediaAttachmentDialog',
  () => import('./MediaAttachmentDialog'),
  (props) => props.onClose(),
);
function onConnectionError(error: unknown) {
  enqueueSnackbar(error instanceof Error ? error.message : 'Could not connect these nodes.', {
    variant: 'error',
    autoHideDuration: 5200,
  });
}
async function onEncodingConnect(
  ...args: Parameters<typeof import('../workflow/connectEncodingNode').connectEncodingNode>
) {
  const { connectEncodingNode } = await import('../workflow/connectEncodingNode');
  await connectEncodingNode(...args);
}
const CreateUserBlockDialog = recoverableDialog(
  'Create Block',
  null,
  () => import('./CreateUserBlockDialog'),
  (props) => props.setPendingBlock(null),
);
const LegacyHuggingFaceClusterNode = lazy(() => import('./HuggingFaceClusterNode'));
const GroupNode = lazy(() => import('./GroupNode'));
const LoopNode = lazy(() => import('./LoopNode'));
const SelectionToolbar = lazy(() =>
  import('./SelectionToolbar').then((module) => ({ default: module.SelectionToolbar })),
);

const DeferredNodeFallback = () => (
  <div
    role="status"
    aria-live="polite"
    className="rounded-modiff-compact border border-modiff-border-subtle bg-modiff-panel p-3 text-sm text-modiff-subtle-text"
  >
    Loading node…
  </div>
);

// Current registered admissions use BlockNode. Load the recovery renderer only
// when a workflow actually contains a legacy Cluster; never suspend the canvas.
const HuggingFaceClusterNode = (node: NodeProps<CustomNodeType>) => (
  <Suspense
    fallback={
      <div
        role="status"
        aria-live="polite"
        className="rounded-modiff-compact border border-modiff-border-subtle bg-modiff-panel p-3 text-sm text-modiff-subtle-text"
      >
        Loading legacy Block…
      </div>
    }
  >
    <LegacyHuggingFaceClusterNode {...node} />
  </Suspense>
);

const CustomNodeRenderer = (node: NodeProps<CustomNodeType>) =>
  node.data.blockProjectionModular === true ? <ProjectedBlockNodeV2 {...node} /> : <CustomNode {...node} />;
const AnyNodeRenderer = (node: NodeProps<CustomNodeType>) =>
  node.data.blockProjectionModular === true ? <ProjectedBlockNodeV2 {...node} /> : <AnyNode {...node} />;
const LoopNodeRenderer = (node: NodeProps<CustomNodeType>) =>
  node.data.blockProjectionModular === true ? (
    <ProjectedBlockNodeV2 {...node} />
  ) : (
    <Suspense fallback={<DeferredNodeFallback />}>
      <LoopNode {...node} />
    </Suspense>
  );
const GroupNodeRenderer = (node: NodeProps<CustomNodeType>) =>
  node.data.blockProjectionKind === 'internal' ? (
    <ProjectedBlockNodeV2 {...node} />
  ) : (
    <Suspense fallback={<DeferredNodeFallback />}>
      <GroupNode {...node} />
    </Suspense>
  );

const nodeTypes = {
  custom: CustomNodeRenderer,
  any: AnyNodeRenderer,
  loop: LoopNodeRenderer,
  group: GroupNodeRenderer,
  block: BlockNode,
  encoding: EncodingNode,
  cluster: HuggingFaceClusterNode,
};

function pointInsideNode(node: CustomNodeType, point: CustomNodeType['position']) {
  const width = node.width ?? node.measured?.width ?? node.data.blockInstanceV2?.presentation.size.width ?? 360;
  const height = node.height ?? node.measured?.height ?? node.data.blockInstanceV2?.presentation.size.height ?? 320;
  return (
    point.x >= node.position.x &&
    point.x <= node.position.x + width &&
    point.y >= node.position.y &&
    point.y <= node.position.y + height
  );
}

function isEditableKeyboardTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) {
    return false;
  }

  const tagName = target.tagName.toLowerCase();
  return (
    target.isContentEditable ||
    tagName === 'input' ||
    tagName === 'textarea' ||
    tagName === 'select' ||
    Boolean(target.closest('[contenteditable="true"]'))
  );
}

function Workflow({ toolsHost }: { toolsHost: HTMLElement | null }) {
  const workspaceSelectionStarted = useRef(false);
  const { nodesRegistry } = useNodesStore(
    useShallow((state) => ({
      nodesRegistry: state.nodesRegistry,
    })),
  );
  const { nodes, edges, defaultViewport, layoutRevision } = useFlowStore(
    useShallow((state) => ({
      nodes: state.nodes,
      edges: state.edges,
      defaultViewport: state.viewport,
      layoutRevision: state.layoutRevision,
    })),
  );
  const addNode = useFlowStore((state) => state.addNode);
  const arrangeGraph = useFlowStore((state) => state.arrangeGraph);
  const [layoutAction, setLayoutAction] = useState<'fit' | 'arrange' | null>(null);
  const onNodesChange = useFlowStore((state) => state.onNodesChange);
  const measuredNodeChanges = useMemo(
    () =>
      createNodeMeasurementDispatch({
        apply: onNodesChange,
        epoch: () => useStudioStore.getState().workflowCanvasEpoch,
        node: (id) => useFlowStore.getState().nodes.find((candidate) => candidate.id === id),
        schedule: (callback) => window.requestAnimationFrame(callback),
        cancel: (frame) => window.cancelAnimationFrame(frame),
      }),
    [onNodesChange],
  );
  useEffect(() => () => measuredNodeChanges.clear(), [measuredNodeChanges]);
  const onEdgesChange = useFlowStore((state) => state.onEdgesChange);
  const onConnect = useFlowStore((state) => state.onConnect);
  const onReconnect = useFlowStore((state) => state.onReconnect);
  const getParam = useFlowStore((state) => state.getParam);
  const removeEdges = useFlowStore((state) => state.removeEdges);
  const setParam = useFlowStore((state) => state.setParam);
  const updateViewportStore = useFlowStore((state) => state.setViewport);
  const beginHistoryTransaction = useFlowStore((state) => state.beginHistoryTransaction);
  const commitHistoryTransaction = useFlowStore((state) => state.commitHistoryTransaction);
  const withHistory = useFlowStore((state) => state.withHistory);
  const updateHandleConnectionStatus = useFlowStore((state) => state.updateHandleConnectionStatus);
  const updateSignalValues = useFlowStore((state) => state.updateSignalValues);
  const undo = useFlowStore((state) => state.undo);
  const redo = useFlowStore((state) => state.redo);
  const refreshConnectionVisuals = useFlowStore((state) => state.refreshConnectionVisuals);
  const currentTask = useTaskStore((state) => state.currentTask);
  const graphFixPreviewCandidate = useGraphFixStore((state) => state.previewCandidate);
  const createWorkflowTab = useStudioStore((state) => state.createWorkflowTab);
  const canvasTransition = useStudioStore((state) => state.canvasTransition);
  const activeWorkflowTabId = useStudioStore((state) => state.activeWorkflowTabId);
  const workflowCanvasHydrated = useStudioStore((state) => state.workflowCanvasHydrated);
  const blueprints = useStudioStore((state) => state.blueprints);
  const saveActiveWorkflowTab = useStudioStore((state) => state.saveActiveWorkflowTab);
  const workflowFocusRequest = useSettingsStore((state) => state.workflowFocusRequest);
  const edgeType = useSettingsStore((state) => state.edgeType);
  const setWorkflowFocusRequest = useSettingsStore((state) => state.setWorkflowFocusRequest);
  const userBlocks = useUserBlockStore((state) => state.blocks);
  const userBlocksLoaded = useUserBlockStore((state) => state.loaded);
  const fetchUserBlocks = useUserBlockStore((state) => state.fetchBlocks);
  const saveUserBlock = useUserBlockStore((state) => state.saveBlock);
  const [selectionDragging, setSelectionDragging] = useState(false);
  const draggedBlockBoundary = useRef<{ nodeId: string; owner: CustomNodeType } | null>(null);
  const structuralDragIntent = useRef(false);
  const draggedSelectionIds = useRef<string[]>([]);
  const [blockDragTarget, setBlockDragTarget] = useState<string | null>(null);
  const [blockDragActive, setBlockDragActive] = useState(false);
  const cancelledBlockDrag = useRef<Pick<ReturnType<typeof useFlowStore.getState>, 'nodes' | 'edges'> | null>(null);

  const [pendingBlock, setPendingBlock] = useState<PendingBlock | null>(null);
  const migratedBlueprintIds = useRef<Set<string>>(new Set());
  const updateNodeInternals = useUpdateNodeInternals();
  const canvasSuspended = Boolean(
    !workflowCanvasHydrated || (canvasTransition && canvasTransition.workflowTabId === activeWorkflowTabId),
  );
  const requiresCompleteCompositeMount = nodes.some(
    (node) =>
      (node.data.huggingFaceClusterRole === 'root' &&
        node.data.huggingFaceClusterInstance?.presentation.expanded === true) ||
      node.data.blockInstanceV2?.presentation.expanded === true ||
      (node.data.type === 'block' && isUserBlockExpandedInstance({ nodes, edges }, node.id)),
  );
  const graphFix = useGraphFixModule(Boolean(graphFixPreviewCandidate));
  const graphFixPreview = useMemo(
    () =>
      graphFix.module?.buildGraphFixPreview({ nodes, registry: nodesRegistry }, graphFixPreviewCandidate) ?? {
        nodes: [],
        edges: [],
      },
    [graphFix.module, graphFixPreviewCandidate, nodes, nodesRegistry],
  );
  const openStageEditors = nodes.filter((node) => isStageEditorOpen(node.data.blockInstanceV2));
  const editingStageId = openStageEditors[0]?.id;
  // Freeze the outside IDs when entering the editor. New nodes stay visible so a
  // user can wire them or move them into the stage before returning to the graph.
  const outsideStage = useMemo(() => {
    if (!editingStageId || !activeWorkflowTabId) return null;
    return new Set(
      useFlowStore
        .getState()
        .nodes.filter((n) => n.id !== editingStageId && n.data.blockProjectionOwnerId !== editingStageId)
        .map((n) => n.id),
    );
  }, [editingStageId, activeWorkflowTabId]);
  const exactVisibleNodes = [...nodes, ...graphFixPreview.nodes].filter(
    (n) =>
      !outsideStage ||
      (!outsideStage.has(n.id) && !outsideStage.has(n.data.blockProjectionOwnerId ?? n.parentId ?? '')),
  );
  const readable = exactVisibleNodes.filter((n) => !n.hidden && !n.parentId && !n.data.blockProjectionOwnerId);
  const sourceFocus = readable.find(isMediaSource);
  const resultFocus = [...readable].reverse().find((n) => /^(Preview|Export|Save)/u.test(n.data.action));
  const editingNodeIds = outsideStage ? new Set(exactVisibleNodes.map((n) => n.id)) : null;
  const canvasNodes = exactVisibleNodes.map((node) =>
    isFocusedStageNode(node.data.blockInstanceV2) && !isStageEditorOpen(node.data.blockInstanceV2)
      ? { ...node, type: 'encoding' as const }
      : node,
  );
  // Mount on first selection, then retain dialog/menu state when focus changes.
  // An untouched empty graph does not need selection-only action code.
  const [selectionToolsRequested, setSelectionToolsRequested] = useState(false);
  const hasSelection = exactVisibleNodes.some((node) => node.selected);
  useEffect(() => {
    if (hasSelection) setSelectionToolsRequested(true);
  }, [hasSelection]);
  const decoratedEdges = useMemo(
    () =>
      blockCrossingSurfaceV2(nodes, decorateConnectionEdges(nodes, edges)).edges.map((edge) => ({
        ...edge,
        type: edgeType,
      })),
    [edges, nodes, edgeType],
  );
  const clusterInstanceByExecutionNode = new Map(
    nodes.flatMap((node) =>
      node.data.huggingFaceClusterRole === 'execution' && node.data.huggingFaceClusterInstanceId
        ? [[node.id, node.data.huggingFaceClusterInstanceId] as const]
        : [],
    ),
  );
  const clusterEdgesReady = new Map(
    nodes.flatMap((node) =>
      node.data.huggingFaceClusterRole === 'root'
        ? [[node.id, node.data.uiState?.clusterExecutionEdgesReady === true] as const]
        : [],
    ),
  );
  // Hidden edges remain in the workflow store for persistence/export, but
  // passing them to React Flow still makes it resolve their handles. Cluster
  // children are intentionally inert while collapsed, so rendering those
  // edges would create a missing-handle loop even though no link is visible.
  const exactVisibleEdges = [...decoratedEdges, ...graphFixPreview.edges].filter((edge) => {
    if (edge.hidden || (editingNodeIds && (!editingNodeIds.has(edge.source) || !editingNodeIds.has(edge.target))))
      return false;
    const instanceId =
      clusterInstanceByExecutionNode.get(edge.source) ?? clusterInstanceByExecutionNode.get(edge.target);
    return !instanceId || clusterEdgesReady.get(instanceId) === true;
  });

  // The websocket welcome may hydrate the queue before persisted workflow
  // nodes have been restored. Replay the authoritative snapshot once the
  // matching node exists so a refresh does not leave the canvas looking idle.
  useEffect(() => {
    if (!currentTask?.current_node || isTerminalTaskStatus(currentTask.status)) return;
    if (
      !useStudioStore
        .getState()
        .shouldApplyRunUpdateToActiveWorkflow(
          currentTask.task_id,
          currentTask.client_run_id,
          currentTask.workflow_tab_id,
        )
    ) {
      return;
    }
    const activeNodeId = runtimeProgressTarget(nodes, currentTask.current_node, currentTask.current_node_name);
    const activeNode = nodes.find((node) => node.id === activeNodeId);
    if (!activeNode) return;
    const nodeProgress = currentTask.node_progress ?? 0;
    const hasOtherActiveNode = nodes.some(
      (node) =>
        node.id !== activeNode.id &&
        (node.data.executionStatus === 'running' ||
          (Boolean(node.data.activeTaskId) && typeof node.data.progress === 'number' && node.data.progress !== 0)),
    );
    if (
      activeNode.data.activeTaskId === (currentTask.task_id ?? null) &&
      activeNode.data.progress === nodeProgress &&
      activeNode.data.executionPhase === currentTask.phase &&
      activeNode.data.progressMessage === currentTask.message &&
      !hasOtherActiveNode
    ) {
      return;
    }
    useFlowStore.getState().updateProgress(activeNode.id, currentTask.node_progress ?? 0, {
      activeTaskId: currentTask.task_id ?? null,
      attemptIndex: currentTask.attempt_index,
      executionStatus: currentTask.status ?? 'running',
      executionPhase: currentTask.phase,
      progressMessage: currentTask.message,
      executionProgress: executionProgressFrom(currentTask),
    });
  }, [activeWorkflowTabId, currentTask, nodes]);

  const {
    fileBrowserOpener,
    setFileBrowserOpener,
    modelManagerOpener,
    setModelManagerOpener,
    alertOpener,
    setAlertOpener,
    settingsOpener,
    setSettingsOpener,
    lightboxOpener,
    setLightboxOpener,
  } = useSettingsStore(
    useShallow((state) => ({
      fileBrowserOpener: state.fileBrowserOpener,
      setFileBrowserOpener: state.setFileBrowserOpener,
      modelManagerOpener: state.modelManagerOpener,
      setModelManagerOpener: state.setModelManagerOpener,
      alertOpener: state.alertOpener,
      setAlertOpener: state.setAlertOpener,
      settingsOpener: state.settingsOpener,
      setSettingsOpener: state.setSettingsOpener,
      lightboxOpener: state.lightboxOpener,
      setLightboxOpener: state.setLightboxOpener,
    })),
  );
  const { fitView, screenToFlowPosition, getViewport, setViewport } = useReactFlow();
  const nodesMeasured = useNodesInitialized();
  const lastFitLayoutRevision = useRef(layoutRevision);
  const handledWorkflowFocusKey = useRef('');
  const stageReturnViews = useRef(new Map<string, Viewport>());
  const suppressAutomaticFitUntil = useRef(0);
  const connectionScopeIsValid = useCallback(
    (connection: {
      source: string | null;
      sourceHandle: string | null;
      target: string | null;
      targetHandle: string | null;
    }) =>
      Boolean(
        connection.source &&
        connection.target &&
        userBlockConnectionIsAllowed(
          nodes,
          connection.source,
          connection.sourceHandle,
          connection.target,
          connection.targetHandle,
        ) &&
        blockV2ConnectionScopeIsAllowed(nodes, connection.source, connection.target),
      ),
    [nodes],
  );
  const getConnectionParam = useCallback(
    <K extends keyof NodeParams>(id: string, param: string, key: K) =>
      workflowConnectionParam(nodes, getParam, id, param, key),
    [getParam, nodes],
  );
  const {
    connect: connectStageWire,
    canRoute: canRouteStageWire,
    pending: stageWirePending,
    dismiss: dismissStageWire,
  } = useStageWireRouting(edgeType, onConnectionError);
  const connectWithFeedback = useCallback(
    (connection: Parameters<typeof onConnect>[0]) => {
      try {
        onConnect(connection);
      } catch (error) {
        onConnectionError(error);
      }
    },
    [onConnect],
  );
  const { handleNodeDragStart, handleNodeDrag, handleNodeDragStop } = useWorkflowAltDrag({
    nodes,
    edges,
    onNodesChange,
  });
  const { handleDragOver, handleDrop, customImportChoice, selectCustomImport, dismissCustomImport } = useWorkflowDrop({
    addNode,
    createWorkflowTab,
    edgeType,
    nodesRegistry,
    screenToFlowPosition,
  });
  const [mediaDrop, setMediaDrop] = useState<{
    owners: CustomNodeType[];
    source: { nodeId: string; handleId: string };
    tabId: string | null;
  } | null>(null);
  const onMediaDrop = useCallback(
    async (source: { nodeId: string; handleId: string }, targetId: string) => {
      const context = captureWorkflowOperationContext();
      const state = useFlowStore.getState();
      const target = state.nodes.find((n) => n.id === targetId);
      const match = target && visualStageForNode(useNodesStore.getState().visualNodeCatalog, target.data);
      const input = match?.mode.awaitWire ?? match?.mode.fromWire?.input;
      if (
        input &&
        connectionScopeIsValid({
          source: source.nodeId,
          sourceHandle: source.handleId,
          target: targetId,
          targetHandle: input,
        }) &&
        connectStageWire({
          source: source.nodeId,
          sourceHandle: source.handleId,
          target: targetId,
          targetHandle: input,
        })
      )
        return true;
      // Encoding sockets have their own exact endpoint path. Dropping on the
      // encoding body or an invalid socket must not launch a role wizard either.
      if (isFocusedImageEncoding(state.nodes.find((node) => node.id === targetId)?.data.blockInstanceV2)) return false;
      const type = getConnectionParam(source.nodeId, source.handleId, 'type');
      const kind = (Array.isArray(type) ? type : [type]).find((item) => item === 'image' || item === 'audio');
      if (kind !== 'image' && kind !== 'audio') return false;
      try {
        const { mediaAttachmentOwners, executableMediaOperations } = await import('../workflow/mediaAttachment');
        assertWorkflowOperationContext(context, { includeForm: false });
        const owners = mediaAttachmentOwners(
          state.toObject(),
          targetId,
          executableMediaOperations(
            useNodesStore.getState().operationContracts,
            useNodesStore.getState().pipelineSupport,
          ),
          kind,
        );
        if (!owners.length || source.nodeId === targetId) return false;
        setMediaDrop({ owners, source, tabId: activeWorkflowTabId });
        return true;
      } catch (error) {
        enqueueSnackbar(error instanceof Error ? error.message : 'Could not prepare this media attachment.', {
          variant: 'error',
        });
        return false;
      }
    },
    [getConnectionParam, activeWorkflowTabId, connectStageWire, connectionScopeIsValid],
  );
  const {
    anchorPosition,
    closeNodeSearchDialog,
    connectionLineColor,
    handleConnect,
    handleConnectEnd,
    handleConnectStart,
    handleDoubleClick,
    handleIsValidConnection,
    handleNodeSearchSelect,
    isConnecting,
    isConnectionValid,
    nodeSearchDataType,
    nodeSearchHandleType,
    nodeSearchOrigin,
    switchSearchOutput,
  } = useWorkflowConnections({
    edgeType,
    getViewport,
    getParam: getConnectionParam,
    onConnect: connectWithFeedback,
    screenToFlowPosition,
    setParam,
    updateNodeInternals,
    connectionScopeIsValid,
    onMediaDrop,
    routeStageWire: connectStageWire,
    canRouteStageWire: canRouteStageWire,
    onEncodingConnect,
    onConnectionError,
  });

  useEffect(() => {
    if (!workflowFocusRequest || workflowFocusRequest.workflowTabId !== activeWorkflowTabId) return;
    const requestKey = `${workflowFocusRequest.workflowTabId}:${workflowFocusRequest.nodeId}:${workflowFocusRequest.requestId}`;
    if (handledWorkflowFocusKey.current === requestKey) return;
    // A slow pan must not clear a newer focus request from a different action.
    const clearCurrentFocus = () => {
      if (useSettingsStore.getState().workflowFocusRequest === workflowFocusRequest) setWorkflowFocusRequest(null);
    };
    if (!workflowFocusRequest.nodeId) {
      if (!nodesMeasured) return;
      handledWorkflowFocusKey.current = requestKey;
      suppressAutomaticFitUntil.current = Date.now() + 750;
      void fitView({ padding: 0.12, duration: 0 }).finally(clearCurrentFocus);
      return;
    }
    const targetId = nodes.find((node) => node.id === workflowFocusRequest.nodeId)?.id;
    if (!targetId) {
      if (Date.now() - workflowFocusRequest.requestedAt > 3000) setWorkflowFocusRequest(null);
      return;
    }

    handledWorkflowFocusKey.current = requestKey;
    suppressAutomaticFitUntil.current = Date.now() + 750;
    if (!workflowFocusRequest.viewportOnly)
      useFlowStore.setState((state) => ({
        nodes: state.nodes.every((node) => Boolean(node.selected) === (node.id === targetId))
          ? state.nodes
          : state.nodes.map((node) => ({ ...node, selected: node.id === targetId })),
      }));
    const stageKey = JSON.stringify([activeWorkflowTabId, targetId]);
    if (workflowFocusRequest.stageEditor === 'enter') stageReturnViews.current.set(stageKey, getViewport());
    if (workflowFocusRequest.stageEditor === 'leave') {
      const previous = stageReturnViews.current.get(stageKey);
      stageReturnViews.current.delete(stageKey);
      if (previous) void setViewport(previous, { duration: 0 });
      else void fitView({ padding: 0.12, duration: 0 });
    } else if (workflowFocusRequest.stageEditor === 'enter') {
      void fitView({ nodes: [{ id: targetId }], padding: 0.5, duration: 0 });
    } else {
      // Keep the model picker beside the first task input when there is room.
      // A narrow canvas should still give the required field the full view.
      const companion = workflowFocusRequest.companionId;
      const wide = (document.getElementById(targetId)?.closest('.react-flow')?.clientWidth ?? 0) >= 900;
      void fitView({
        nodes: wide && companion ? [{ id: targetId }, { id: companion }] : [{ id: targetId }],
        ...(workflowFocusRequest.templateSource
          ? {
              // Leave space for the 40px selection toolbar, its 12px gap,
              // and the 8px canvas inset even when a tall card fills the view.
              padding: { x: 0.12, top: '64px', bottom: '16px' },
              maxZoom: 1.1,
              duration: 0,
            }
          : { padding: 0.5, duration: 240 }),
      }).finally(clearCurrentFocus);
      return;
    }
    clearCurrentFocus();
  }, [
    activeWorkflowTabId,
    fitView,
    getViewport,
    nodes,
    nodesMeasured,
    setViewport,
    setWorkflowFocusRequest,
    workflowFocusRequest,
  ]);

  useEffect(() => {
    refreshConnectionVisuals();
  }, [edges, nodes, refreshConnectionVisuals]);

  useEffect(() => {
    if (layoutRevision === lastFitLayoutRevision.current) return;
    lastFitLayoutRevision.current = layoutRevision;
    if (Date.now() < suppressAutomaticFitUntil.current) return;
    let firstFrame = 0;
    let secondFrame = 0;
    firstFrame = window.requestAnimationFrame(() => {
      secondFrame = window.requestAnimationFrame(() => {
        void fitView({ padding: 0.16, duration: 0, includeHiddenNodes: true });
      });
    });
    return () => {
      window.cancelAnimationFrame(firstFrame);
      window.cancelAnimationFrame(secondFrame);
    };
  }, [fitView, layoutRevision]);

  const applyMeasuredLayout = useCallback(
    async (action: 'fit' | 'arrange') => {
      const context = captureWorkflowOperationContext();
      const { historyPast, viewport } = useFlowStore.getState();
      const ownsLayout = () =>
        workflowOperationContextIsCurrent(context, { includeForm: false }) &&
        useFlowStore.getState().historyPast === historyPast &&
        (action !== 'fit' || useFlowStore.getState().viewport === viewport) &&
        !useFlowStore.getState().historyTransaction;
      setLayoutAction(action);
      try {
        // A lazy control's loading placeholder is shorter than its final card.
        // Using that height can place the next card under the first card's ports.
        const ready = await waitForGraphNodeMeasurements(() => useFlowStore.getState().nodes, 5_000, {
          controlLoadTimeoutMs: FRESH_STAGE_CONTROL_LOAD_TIMEOUT_MS,
          isCurrent: ownsLayout,
        });
        if (!ownsLayout()) return;
        // Fit only moves the camera. It must also reveal an editor's retry button
        // when the editor fails to load and full measurements are unavailable.
        if (action === 'fit') {
          await fitView({ padding: 0.12, duration: 240 });
          return;
        }
        if (!ready) {
          enqueueSnackbar('Wait for the stage controls to load, then try again.', {
            variant: 'warning',
          });
          return;
        }
        suppressAutomaticFitUntil.current = 0;
        await arrangeGraph();
        saveActiveWorkflowTab(true);
      } finally {
        setLayoutAction(null);
      }
    },
    [arrangeGraph, fitView, saveActiveWorkflowTab],
  );

  const handleEdgeDoubleClick = useCallback(
    (event: React.MouseEvent, edge: Edge) => {
      event.preventDefault();
      removeEdges(edge.id);
      updateNodeInternals(edge.target);
    },
    [removeEdges, updateNodeInternals],
  );
  const handleEdgeReconnect = useCallback(
    (oldEdge: Edge, connection: Connection) => {
      try {
        if (connectStageWire(connection, undefined, oldEdge)) return;
        onReconnect(oldEdge, connection);
        saveActiveWorkflowTab(true);
      } catch (error) {
        enqueueSnackbar(error instanceof Error ? error.message : 'Could not reconnect this edge.', {
          variant: 'error',
          autoHideDuration: 5200,
        });
      }
    },
    [onReconnect, saveActiveWorkflowTab, connectStageWire],
  );

  const handleTrackedNodeDragStart = useCallback(
    (...args: Parameters<typeof handleNodeDragStart>) => {
      const dragged = args[1];
      structuralDragIntent.current = 'ctrlKey' in args[0] && (args[0].ctrlKey || args[0].metaKey);
      cancelledBlockDrag.current = null;
      draggedSelectionIds.current = [
        ...new Set([
          dragged.id,
          ...useFlowStore
            .getState()
            .nodes.filter((node) => node.selected)
            .map((node) => node.id),
        ]),
      ];
      setBlockDragActive(structuralDragIntent.current);
      setBlockDragTarget(null);
      const owner = useFlowStore
        .getState()
        .nodes.find(
          (candidate) => candidate.id === dragged.data.blockProjectionOwnerId && candidate.data.blockInstanceV2,
        );
      // Freeze the gesture boundary before React Flow's final position and
      // measurement notifications can refit it. Transient layout is not a
      // change of ownership until this gesture has been resolved.
      draggedBlockBoundary.current = owner ? { nodeId: dragged.id, owner } : null;
      setSelectionDragging(true);
      beginHistoryTransaction('Move node');
      handleNodeDragStart(...args);
    },
    [beginHistoryTransaction, handleNodeDragStart],
  );

  const handleTrackedNodeDrag = useCallback(
    (...args: Parameters<typeof handleNodeDrag>) => {
      if (cancelledBlockDrag.current) return;
      handleNodeDrag(...args);
      const dragged = args[1];
      const current = useFlowStore.getState().nodes.find((node) => node.id === dragged.id);
      if (structuralDragIntent.current) {
        const state = useFlowStore.getState();
        setBlockDragTarget(
          blockSelectionDropTargetV2(state.nodes, draggedSelectionIds.current, dragged.id)?.id ?? null,
        );
      }
      if (!structuralDragIntent.current)
        for (const id of draggedSelectionIds.current) {
          const state = useFlowStore.getState();
          if (state.nodes.find((node) => node.id === id)?.data.blockProjectionOwnerId)
            state.growBlockContainersForDragV2(id);
        }
      if (current?.parentId) {
        const parent = useFlowStore.getState().nodes.find((node) => node.id === current.parentId);
        if (parent?.data.type === 'block' && !parent.data.blockInstanceV2) {
          useFlowStore.getState().fitUserBlockToChildren(parent.id);
        }
      }
    },
    [handleNodeDrag],
  );

  const handleTrackedNodeDragStop = useCallback(
    async (...args: Parameters<typeof handleNodeDragStop>) => {
      handleNodeDragStop(...args);
      setBlockDragTarget(null);
      setBlockDragActive(false);
      if (cancelledBlockDrag.current) {
        useFlowStore.setState(cancelledBlockDrag.current);
        cancelledBlockDrag.current = null;
        structuralDragIntent.current = false;
        draggedSelectionIds.current = [];
        setSelectionDragging(false);
        return;
      }
      const dragged = args[1];
      const movingBetweenBlocks = structuralDragIntent.current;
      structuralDragIntent.current = false;
      if (movingBetweenBlocks) {
        const state = useFlowStore.getState();
        const selected = state.nodes.filter((node) => draggedSelectionIds.current.includes(node.id));
        const destination = blockSelectionDropTargetV2(state.nodes, draggedSelectionIds.current, dragged.id);
        const modern =
          (destination ||
            selected.some((node) => node.data.blockInstanceV2 || node.data.blockProjectionKind === 'internal')) &&
          selected.every(
            (node) =>
              node.data.blockInstanceV2 ||
              node.data.blockProjectionKind === 'internal' ||
              (!node.parentId && node.data.type === 'custom'),
          );
        if (
          modern ||
          destination ||
          selected.length > 1 ||
          selected.some((node) => node.data.userBlockInstanceId || node.data.huggingFaceClusterRole === 'execution')
        ) {
          try {
            await moveBlockSelectionPreparedV2(draggedSelectionIds.current, destination?.id ?? null);
            enqueueSnackbar(
              selected.length > 1
                ? `Moved ${selected.length} selected items ${destination ? 'into the Block' : 'to the outer workflow'}.`
                : destination
                  ? 'The existing node was moved into this Block.'
                  : 'The internal node was moved out of this Block.',
              { variant: 'success', autoHideDuration: 3000 },
            );
            state.commitHistoryTransaction();
            useStudioStore.getState().saveActiveWorkflowTab(true);
          } catch (error) {
            useFlowStore.getState().cancelHistoryTransaction();
            enqueueSnackbar(error instanceof Error ? error.message : 'Could not move this selection.', {
              variant: 'error',
            });
          }
          draggedBlockBoundary.current = null;
          draggedSelectionIds.current = [];
          setSelectionDragging(false);
          return;
        }
      }
      const originalBoundary =
        draggedBlockBoundary.current?.nodeId === dragged.id ? draggedBlockBoundary.current.owner : undefined;
      draggedBlockBoundary.current = null;
      const restoreRejectedBlockDrag = (ownerId: string) => {
        const state = useFlowStore.getState();
        const before = originalBoundary?.data.blockInstanceV2?.presentation;
        const current = state.nodes.find((node) => node.id === ownerId)?.data.blockInstanceV2?.presentation;
        if (before && current) {
          // React Flow already emitted the final outside position. Merely
          // rematerializing would retain that invalid drop in durable layout.
          state.setBlockPresentationV2(ownerId, rejectedBlockDragPresentationPatchV2(before, current));
        } else state.ensureBlockProjectionV2(ownerId);
      };
      if (dragged && (dragged.data.type !== 'group' || dragged.data.blockProjectionKind === 'internal')) {
        const state = useFlowStore.getState();
        let current = state.nodes.find((node) => node.id === dragged.id);
        if (current) {
          const initialParentId = current.parentId;
          const parent = initialParentId ? state.nodes.find((node) => node.id === initialParentId) : undefined;
          if (parent?.data.type === 'block' && !parent.data.blockInstanceV2) {
            state.fitUserBlockToChildren(parent.id);
          }
          const byId = new Map(state.nodes.map((node) => [node.id, node]));
          let absolute = { ...current.position };
          let ancestorId = current.parentId;
          const visited = new Set<string>([current.id]);
          while (ancestorId) {
            if (visited.has(ancestorId)) break;
            visited.add(ancestorId);
            const ancestor = byId.get(ancestorId);
            if (!ancestor) break;
            absolute = { x: absolute.x + ancestor.position.x, y: absolute.y + ancestor.position.y };
            ancestorId = ancestor.parentId;
          }
          const width = current.measured?.width ?? current.width ?? 220;
          const height = current.measured?.height ?? current.height ?? 120;
          const center = { x: absolute.x + width / 2, y: absolute.y + height / 2 };
          // A materialized execution child is already owned by its registered
          // Cluster. A drag inside the expanded frame is a layout-only edit;
          // never reinterpret it as adoption or persist a User Node.
          const clusterOwnedExecutionChild = isOwnedHuggingFaceClusterExecutionNode(current);
          if (clusterOwnedExecutionChild) {
            state.persistHuggingFaceClusterExecutionPosition(current.id);
            useStudioStore.getState().saveActiveWorkflowTab(true);
            current = useFlowStore.getState().nodes.find((node) => node.id === dragged.id) ?? current;
          }
          let movedOutBlockV2OwnerId: string | null = null;
          let blockV2OwnedChild = Boolean(current.data.blockProjectionOwnerId && current.data.blockProjectionNodeId);
          const blockV2Owner = blockV2OwnedChild
            ? state.nodes.find((node) => node.id === current?.data.blockProjectionOwnerId && node.data.blockInstanceV2)
            : undefined;
          if (blockV2OwnedChild && blockV2Owner?.data.blockInstanceV2) {
            if (movingBetweenBlocks && !pointInsideNode(originalBoundary ?? blockV2Owner, center)) {
              try {
                const wasContainer = current.data.blockProjectionContainer;
                const movedId = state.moveNodeOutOfBlockV2(current.id, absolute);
                movedOutBlockV2OwnerId = blockV2Owner.id;
                useStudioStore.getState().saveActiveWorkflowTab(true);
                current = useFlowStore.getState().nodes.find((node) => node.id === movedId);
                blockV2OwnedChild = false;
                enqueueSnackbar(
                  wasContainer
                    ? 'The subtree is now a separate Block in this workflow. Use Save as Block to add it to the library.'
                    : 'The internal node was moved out of this Block.',
                  {
                    variant: 'success',
                    autoHideDuration: 3000,
                  },
                );
              } catch (error) {
                restoreRejectedBlockDrag(blockV2Owner.id);
                enqueueSnackbar(error instanceof Error ? error.message : 'Could not move this node out of the Block.', {
                  variant: 'error',
                  autoHideDuration: 6000,
                });
                current = useFlowStore.getState().nodes.find((node) => node.id === dragged.id);
              }
            } else {
              const semantic = blockV2Owner.data.blockInstanceV2.effectiveGraph.nodes.find(
                (node) => node.nodeId === current?.data.blockProjectionNodeId,
              );
              const descendants = new Set([current.id]);
              let grew = true;
              while (grew) {
                grew = false;
                for (const node of state.nodes) {
                  if (node.parentId && descendants.has(node.parentId) && !descendants.has(node.id)) {
                    descendants.add(node.id);
                    grew = true;
                  }
                }
              }
              const destination =
                semantic && movingBetweenBlocks
                  ? expandedBlockV2AtPosition(
                      state.nodes.filter(
                        (node) =>
                          !descendants.has(node.id) &&
                          (node.id === blockV2Owner.id || node.data.blockProjectionOwnerId === blockV2Owner.id),
                      ),
                      center,
                    )
                  : null;
              if (destination && destination.id !== current.parentId) {
                try {
                  state.reparentNodeInBlockV2(current.id, destination.data.blockProjectionNodeId, absolute);
                } catch (error) {
                  restoreRejectedBlockDrag(blockV2Owner.id);
                  enqueueSnackbar(error instanceof Error ? error.message : 'Could not move this internal node.', {
                    variant: 'error',
                    autoHideDuration: 6500,
                  });
                }
              } else state.persistBlockCanvasPresentationV2(current.id);
              useStudioStore.getState().saveActiveWorkflowTab(true);
              current = useFlowStore.getState().nodes.find((node) => node.id === dragged.id) ?? current;
            }
          } else if (current.data.blockInstanceV2) {
            state.persistBlockCanvasPresentationV2(current.id);
            useStudioStore.getState().saveActiveWorkflowTab(true);
            current = useFlowStore.getState().nodes.find((node) => node.id === dragged.id) ?? current;
          }
          const targetUserBlock =
            !movingBetweenBlocks || clusterOwnedExecutionChild || blockV2OwnedChild || !current
              ? null
              : expandedUserBlockAtPosition(
                  useFlowStore.getState().nodes.filter((node) => node.id !== movedOutBlockV2OwnerId),
                  center,
                );
          if (
            targetUserBlock &&
            current &&
            targetUserBlock.id !== current.id &&
            targetUserBlock.id !== current.data.userBlockInstanceId
          ) {
            if (current.data.type === 'block' || current.data.type === 'cluster') {
              enqueueSnackbar('Legacy Blocks cannot be nested directly.', {
                variant: 'warning',
                autoHideDuration: 2600,
              });
            } else {
              state.placeNodeInUserBlock(current.id, targetUserBlock.id);
              useStudioStore.getState().saveActiveWorkflowTab(true);
              current = useFlowStore.getState().nodes.find((node) => node.id === dragged.id);
            }
          }
          const targetBlockV2 =
            !movingBetweenBlocks || targetUserBlock || clusterOwnedExecutionChild || blockV2OwnedChild
              ? null
              : expandedBlockV2AtPosition(
                  useFlowStore.getState().nodes.filter((node) => node.id !== movedOutBlockV2OwnerId),
                  center,
                );
          if (targetBlockV2 && current && targetBlockV2.id !== current.id) {
            const currentId = current.id;
            try {
              const ownerId = targetBlockV2.data.blockProjectionOwnerId ?? targetBlockV2.id;
              if (current.data.blockInstanceV2)
                useFlowStore
                  .getState()
                  .adoptBlockFragmentIntoBlockV2(currentId, ownerId, targetBlockV2.data.blockProjectionNodeId);
              else
                useFlowStore
                  .getState()
                  .adoptNodeIntoBlockV2(currentId, ownerId, targetBlockV2.data.blockProjectionNodeId);
              useStudioStore.getState().saveActiveWorkflowTab(true);
              current = undefined;
              enqueueSnackbar('The existing node was moved into this Block.', {
                variant: 'success',
                autoHideDuration: 3000,
              });
            } catch (error) {
              console.error('Could not move the existing node into this Block.', error);
              useFlowStore.getState().cancelHistoryTransaction();
              enqueueSnackbar(error instanceof Error ? error.message : 'Could not move this node into the Block.', {
                variant: 'error',
                autoHideDuration: 5200,
              });
              current = useFlowStore.getState().nodes.find((node) => node.id === currentId);
            }
          }
          const targetCluster =
            !movingBetweenBlocks || targetUserBlock || targetBlockV2 || clusterOwnedExecutionChild || blockV2OwnedChild
              ? null
              : expandedHuggingFaceClusterAtPosition(state.nodes, center);
          if (targetCluster && current) {
            const clusterDropDisposition = classifyExpandedClusterDrop(current, targetCluster.id);
            if (clusterDropDisposition === 'reject-composite') {
              enqueueSnackbar('Legacy Blocks cannot be nested directly.', {
                variant: 'warning',
                autoHideDuration: 2600,
              });
            } else if (clusterDropDisposition === 'customize-and-adopt') {
              const currentId = current.id;
              const customizationFlow = useFlowStore.getState();
              customizationFlow.beginHistoryTransaction('Customize Block and adopt node');
              try {
                const { blockNodeId } = await customizeHuggingFaceClusterInstance(targetCluster.id);
                const customizedFlow = useFlowStore.getState();
                customizedFlow.toggleUserBlockExpanded(blockNodeId);
                useFlowStore.getState().placeNodeInUserBlock(currentId, blockNodeId);
                useStudioStore.getState().saveActiveWorkflowTab(true);
                current = useFlowStore.getState().nodes.find((node) => node.id === currentId);
                enqueueSnackbar('Created an editable Block copy and the existing node was moved inside it.', {
                  variant: 'success',
                  autoHideDuration: 3000,
                });
              } catch (error) {
                useFlowStore.getState().cancelHistoryTransaction();
                console.error('Could not create an editable Block copy.', error);
                enqueueSnackbar(error instanceof Error ? error.message : 'Could not create an editable Block copy.', {
                  variant: 'error',
                  autoHideDuration: 4200,
                });
              } finally {
                useFlowStore.getState().commitHistoryTransaction();
              }
            }
          }
          const currentParent = current?.parentId
            ? useFlowStore.getState().nodes.find((node) => node.id === current?.parentId)
            : undefined;
          if (movingBetweenBlocks && current && (!currentParent || currentParent.data.type === 'loop')) {
            const currentId = current.id;
            const currentAbsolute = currentParent
              ? {
                  x: currentParent.position.x + current.position.x,
                  y: currentParent.position.y + current.position.y,
                }
              : current.position;
            const width = current.measured?.width ?? current.width ?? 220;
            const height = current.measured?.height ?? current.height ?? 120;
            const currentCenter = { x: currentAbsolute.x + width / 2, y: currentAbsolute.y + height / 2 };
            const target = state.nodes
              .filter((node) => node.data.type === 'loop' && !node.parentId && node.id !== currentId)
              .find((node) => {
                const loopWidth = node.measured?.width ?? node.width ?? 360;
                const loopHeight = node.measured?.height ?? node.height ?? 240;
                return (
                  currentCenter.x >= node.position.x &&
                  currentCenter.x <= node.position.x + loopWidth &&
                  currentCenter.y >= node.position.y &&
                  currentCenter.y <= node.position.y + loopHeight
                );
              });
            if ((target?.id ?? null) !== (currentParent?.data.type === 'loop' ? currentParent.id : null)) {
              state.setNodeLoopParent(current.id, target?.id ?? null);
            }
          }
        }
      }
      // React Flow has already published the final drag position before this
      // callback runs. Commit synchronously so an immediate Undo targets the
      // completed drag transaction instead of the preceding parameter edit.
      // Parent-relative reconciliation emitted after adoption is deliberately
      // non-undoable in the flow store and therefore does not need a frame
      // delay here.
      commitHistoryTransaction();
      setSelectionDragging(false);
    },
    [commitHistoryTransaction, handleNodeDragStop],
  );

  useEffect(() => {
    if (!selectionDragging) return;
    const cancel = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !structuralDragIntent.current) return;
      event.preventDefault();
      const state = useFlowStore.getState();
      state.cancelHistoryTransaction();
      for (const node of useFlowStore.getState().nodes)
        if (node.data.blockInstanceV2) useFlowStore.getState().ensureBlockProjectionV2(node.id);
      const restored = useFlowStore.getState();
      const selected = new Set(draggedSelectionIds.current);
      cancelledBlockDrag.current = {
        nodes: restored.nodes.map((node) => ({ ...node, selected: selected.has(node.id) })),
        edges: restored.edges,
      };
      setBlockDragTarget(null);
      setBlockDragActive(false);
    };
    window.addEventListener('keydown', cancel);
    return () => window.removeEventListener('keydown', cancel);
  }, [selectionDragging]);

  const handleMoveEnd = useCallback(
    (_event: MouseEvent | TouchEvent | null, viewport: Viewport) => {
      updateViewportStore(viewport);
    },
    [updateViewportStore],
  );

  const createBlockDisabledReason = validateUserBlockSelection(
    { nodes: exactVisibleNodes, edges: exactVisibleEdges },
    userBlocks,
  );

  const handleCreateBlockFromSelection = useCallback(async () => {
    const context = captureWorkflowOperationContext();
    try {
      const { createUserBlockDraftV2, suggestNewBlockInterface } = await import('../studio/userBlockCreationV2');
      assertWorkflowOperationContext(context);
      const result = createUserBlockDraftV2({ nodes, edges }, userBlocks);
      if (!result.ok) {
        enqueueSnackbar(result.reason, { variant: 'error', autoHideDuration: 2400 });
        return;
      }
      setPendingBlock({
        result,
        name: result.block.name,
        inputLabels: Object.fromEntries(result.block.inputs.map((port) => [port.id, port.label])),
        outputLabels: Object.fromEntries(result.block.outputs.map((port) => [port.id, port.label])),
        ...suggestNewBlockInterface(result),
      });
    } catch (error) {
      if (isWorkflowOperationCancelled(error)) return;
      enqueueSnackbar(formatRequestError(error, 'Could not prepare the Block.'), { variant: 'error' });
    }
  }, [edges, nodes, userBlocks]);

  const handleConfirmBlockCreation = useCallback(async () => {
    if (!pendingBlock) return;
    const context = captureWorkflowOperationContext();
    const name = pendingBlock.name.trim();
    if (!name) {
      enqueueSnackbar('Enter a block name', { variant: 'error', autoHideDuration: 2200 });
      return;
    }
    const block = {
      ...pendingBlock.result.block,
      name,
      inputs: pendingBlock.result.block.inputs
        .filter((port) => pendingBlock.exposedInputIds.has(port.id))
        .map((port) => ({
          ...port,
          label: pendingBlock.inputLabels[port.id]?.trim() || port.label,
        })),
      outputs: pendingBlock.result.block.outputs
        .filter((port) => pendingBlock.exposedOutputIds.has(port.id))
        .map((port) => ({
          ...port,
          label: pendingBlock.outputLabels[port.id]?.trim() || port.label,
        })),
      exposedParams: pendingBlock.result.block.exposedParams.filter((input) =>
        pendingBlock.exposedParamIds.has(input.id),
      ),
    };
    try {
      const { prepareUserBlockCreationV2 } = await import('../studio/userBlockCreationV2');
      assertWorkflowOperationContext(context);
      const prepared = prepareUserBlockCreationV2(pendingBlock.result, block);
      await useUserBlockStore.getState().saveBlockDefinitionV2(prepared.definition);
      assertWorkflowOperationContext(context);
      const nextNodes = prepared.graph.nodes;
      withHistory('Create user block', () => {
        useFlowStore.getState().replaceGraph({
          nodes: nextNodes,
          edges: prepared.graph.edges,
        });
      });
      updateHandleConnectionStatus();
      updateSignalValues(prepared.graph.edges);
      saveActiveWorkflowTab(true);
      setPendingBlock(null);
      // Replacing several selected nodes with one collapsed block can reduce
      // the graph bounds dramatically. Keep the newly created block legible
      // instead of retaining the zoom that fitted the former expanded
      // topology. Two frames let React Flow measure the replacement node
      // before calculating the new viewport.
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          if (!workflowOperationContextIsCurrent(context)) return;
          void fitView({
            nodes: nextNodes.map(({ id }) => ({ id })),
            padding: 0.16,
            duration: 0,
            includeHiddenNodes: true,
          });
        });
      });
      enqueueSnackbar('Block created', { variant: 'success', autoHideDuration: 1800 });
    } catch (error) {
      if (isWorkflowOperationCancelled(error)) return;
      enqueueSnackbar(formatRequestError(error, 'Could not create the Block.'), {
        variant: 'error',
        autoHideDuration: 7000,
      });
      setPendingBlock((current) =>
        current ? { ...current, error: formatRequestError(error, 'Could not create the Block.') } : current,
      );
    }
  }, [pendingBlock, fitView, saveActiveWorkflowTab, updateHandleConnectionStatus, updateSignalValues, withHistory]);

  useEffect(() => {
    if (!userBlocksLoaded) {
      void fetchUserBlocks();
    }
  }, [fetchUserBlocks, userBlocksLoaded]);

  useEffect(() => {
    if (!userBlocksLoaded || blueprints.length === 0) return;
    const existingIds = new Set(userBlocks.map((block) => block.id));
    blueprints.forEach((blueprint) => {
      if (existingIds.has(blueprint.id) || migratedBlueprintIds.current.has(blueprint.id)) return;
      migratedBlueprintIds.current.add(blueprint.id);
      void saveUserBlock(workflowBlueprintToUserBlock(blueprint)).catch(() => {
        migratedBlueprintIds.current.delete(blueprint.id);
      });
    });
  }, [blueprints, saveUserBlock, userBlocks, userBlocksLoaded]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || isEditableKeyboardTarget(event.target)) {
        return;
      }

      const key = event.key.toLowerCase();
      if (key === 'z') {
        event.preventDefault();
        if (event.shiftKey) {
          redo();
        } else {
          undo();
        }
        saveActiveWorkflowTab(true);
      } else if (key === 'y') {
        event.preventDefault();
        redo();
        saveActiveWorkflowTab(true);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [redo, saveActiveWorkflowTab, undo]);

  return (
    <GraphConnectionSurface
      id="workflow-canvas-panel"
      role="tabpanel"
      aria-label={activeWorkflowTabId ? undefined : 'Workflow canvas'}
      aria-labelledby={activeWorkflowTabId ? `workflow-tab-${activeWorkflowTabId}` : undefined}
      connectionColor={connectionLineColor}
      className="relative h-full w-full"
    >
      {blockDragActive ? (
        <div
          role="status"
          data-testid="block-drag-destination"
          className="pointer-events-none absolute left-1/2 top-3 z-50 -translate-x-1/2 rounded-modiff-compact border border-hf-yellow bg-modiff-panel px-3 py-2 text-xs text-modiff-text"
        >
          Move to {nodes.find((node) => node.id === blockDragTarget)?.data.label ?? 'outer workflow'} · Esc to cancel
        </div>
      ) : null}
      <ReactFlow
        inert={canvasSuspended}
        nodeTypes={nodeTypes}
        nodes={
          blockDragTarget
            ? canvasNodes.map((node) =>
                node.id === blockDragTarget
                  ? {
                      ...node,
                      className: `${node.className ?? ''} ring-2 ring-hf-yellow ring-offset-2 ring-offset-modiff-bg`,
                    }
                  : node,
              )
            : canvasNodes
        }
        edges={exactVisibleEdges}
        defaultViewport={defaultViewport}
        connectionLineType={edgeType as ConnectionLineType}
        nodeOrigin={[0, 0]}
        minZoom={0.2}
        maxZoom={1.5}
        colorMode={'dark'}
        deleteKeyCode={['Backspace', 'Delete']}
        onBeforeDelete={async ({ nodes: removedNodes, edges: removedEdges }) => {
          // React Flow normally emits edge removal before node removal, which
          // would create two history entries for one keyboard action.
          useFlowStore.getState().removeElements(
            removedNodes.map((node) => node.id),
            removedEdges.map((edge) => edge.id),
          );
          return false;
        }}
        proOptions={{ hideAttribution: true }}
        // Composite execution children can be outside the viewport even while
        // their root is collapsed. Their retained graph edges still require
        // registered handles. Mount the complete composite projection so its
        // internal links remain stable across collapse, expansion, and pan.
        // Small ordinary workflows also stay mounted: measuring one node can
        // otherwise reveal and observe a sibling in the same browser resize
        // delivery. Explicit Arrange also needs the bounds of off-screen cards.
        onlyRenderVisibleElements={
          nodes.length > 100 &&
          !layoutAction &&
          !canvasSuspended &&
          !workflowFocusRequest &&
          !requiresCompleteCompositeMount
        }
        zoomOnDoubleClick={false}
        isValidConnection={handleIsValidConnection as IsValidConnection}
        onDoubleClick={handleDoubleClick}
        onNodeClick={revealWorkspaceForGraphEditing}
        onSelectionStart={() => {
          workspaceSelectionStarted.current = true;
        }}
        onSelectionEnd={() => {
          if (workspaceSelectionStarted.current && useFlowStore.getState().nodes.some((node) => node.selected)) {
            revealWorkspaceForGraphEditing();
          }
          workspaceSelectionStarted.current = false;
        }}
        onNodesChange={measuredNodeChanges.dispatch}
        onEdgesChange={onEdgesChange}
        onEdgeDoubleClick={handleEdgeDoubleClick}
        onReconnect={handleEdgeReconnect}
        onConnect={handleConnect}
        onConnectStart={handleConnectStart}
        onConnectEnd={handleConnectEnd}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        onNodeDragStart={handleTrackedNodeDragStart}
        onNodeDrag={handleTrackedNodeDrag}
        onNodeDragStop={handleTrackedNodeDragStop}
        onMoveEnd={handleMoveEnd}
        nodesDraggable
        nodesConnectable
        elementsSelectable
        // Selection keeps its stroke emphasis without lifting a wire's wide
        // hit path over unrelated node controls. XYFlow still layers child edges.
        elevateEdgesOnSelect={false}
        className={`${canvasSuspended ? 'pointer-events-none opacity-0' : ''} ${isConnecting ? 'connecting' : ''} ${isConnectionValid !== null ? (isConnectionValid ? 'valid-connection' : 'invalid-connection') : ''}`}
      >
        <style>{reactFlowCss}</style>
        <Background variant={BackgroundVariant.Dots} gap={16} size={1} color={modiffOverlays.disabledText} />
        <svg className="absolute h-0 w-0 overflow-hidden">
          <defs>
            <marker
              id="connection-marker"
              viewBox="0 0 4 4"
              markerWidth="4"
              markerHeight="4"
              orient="auto-start-reverse"
              refX="2"
              refY="2"
            >
              <rect x="0" y="0" width="4" height="4" rx="1" />
            </marker>
          </defs>
        </svg>
        {openStageEditors.length > 0 ? (
          <Panel
            position="top-center"
            className="flex flex-wrap items-center gap-2 rounded-modiff-panel border border-modiff-border bg-modiff-panel p-1 shadow-modiff-panel"
          >
            {openStageEditors.map((stage) => (
              <ModiffButton
                key={stage.id}
                tone="secondary"
                size="compact"
                aria-label={'Return to ' + stage.data.label}
                onClick={() => setStageEditorOpen(stage.id, false)}
              >
                Done editing {stage.data.label}
              </ModiffButton>
            ))}
          </Panel>
        ) : null}
        <ModiffDock host={toolsHost}>
          {[sourceFocus, resultFocus].map(
            (node, index) =>
              node && (
                <ModiffIconButton
                  key={index}
                  label={index ? 'Focus result' : 'Focus source'}
                  disabled={!nodesMeasured || canvasSuspended || !!layoutAction}
                  onClick={() => void fitView({ nodes: [{ id: node.id }], padding: 0.12, maxZoom: 1.1, duration: 180 })}
                >
                  {index ? <ArrowRightToLine size={16} /> : <ArrowLeftToLine size={16} />}
                </ModiffIconButton>
              ),
          )}
          <ModiffIconButton
            label="Fit workflow in view"
            aria-busy={layoutAction === 'fit'}
            disabled={!nodesMeasured || canvasSuspended || !!layoutAction}
            onClick={() => void applyMeasuredLayout('fit')}
          >
            <Scan size={16} />
          </ModiffIconButton>
          {nodes.some((node) => node.selected && !node.hidden) ? (
            <ModiffIconButton
              label="Focus selected stages"
              onClick={() =>
                void fitView({
                  nodes: nodes.filter((node) => node.selected && !node.hidden),
                  padding: 0.2,
                  maxZoom: 1,
                  duration: 240,
                })
              }
            >
              <ScanLine size={16} />
            </ModiffIconButton>
          ) : null}
          <ModiffIconButton
            label="Arrange graph"
            data-testid="arrange-graph"
            aria-busy={layoutAction === 'arrange'}
            disabled={nodes.length < 2 || canvasSuspended || !!layoutAction}
            onClick={() => {
              void applyMeasuredLayout('arrange');
            }}
          >
            <Network size={16} />
          </ModiffIconButton>
        </ModiffDock>
      </ReactFlow>
      {customImportChoice ? (
        <ModiffDialog open onClose={dismissCustomImport} title="Choose an imported node" panelClassName="max-w-lg">
          <p className="mb-3 text-sm text-modiff-subtle-text">
            The package is enabled. Choose a node to place here; all its nodes remain in Custom nodes.
          </p>
          <ModiffSelect
            aria-label="Imported node"
            value=""
            onValueChange={(key) => {
              if (key) selectCustomImport(key);
            }}
            options={[
              { value: '', label: 'Select a node', disabled: true },
              ...customImportChoice.keys.map((key) => ({ value: key, label: nodesRegistry[key]?.label ?? key })),
            ]}
          />
        </ModiffDialog>
      ) : null}
      {canvasSuspended && (
        <div role="status" className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="rounded-modiff-compact border border-modiff-border bg-modiff-panel px-3 py-2 text-sm font-semibold text-modiff-text shadow-modiff-node">
            {!workflowCanvasHydrated
              ? 'Restoring workflow'
              : canvasTransition?.type === 'task_graph_building'
                ? 'Preparing workflow'
                : 'Building template graph'}
          </div>
        </div>
      )}
      {(hasSelection || selectionToolsRequested) && (
        <Suspense
          fallback={
            <div
              role="status"
              className="pointer-events-none absolute bottom-3 right-3 rounded-modiff-compact bg-modiff-panel p-2 text-sm text-modiff-subtle-text"
            >
              Loading node actions…
            </div>
          }
        >
          <SelectionToolbar
            canvasSuspended={canvasSuspended}
            createBlockDisabledReason={createBlockDisabledReason}
            nodes={exactVisibleNodes}
            onCreateBlockFromSelection={() => {
              void handleCreateBlockFromSelection();
            }}
            selectionDragging={selectionDragging}
          />
        </Suspense>
      )}
      {anchorPosition ? (
        <Suspense
          fallback={
            <ModiffPopover
              open
              anchor={anchorPosition}
              ariaLabel="Search nodes"
              modal
              onClose={closeNodeSearchDialog}
              panelClassName="p-3"
            >
              <span role="status">Loading node search…</span>
            </ModiffPopover>
          }
        >
          <NodeSearchDialog
            anchorPosition={anchorPosition}
            onClose={closeNodeSearchDialog}
            onSelect={handleNodeSearchSelect}
            nodes={nodesRegistry}
            dataType={nodeSearchDataType}
            handleType={nodeSearchHandleType}
            origin={nodeSearchOrigin}
            onSwitchOutput={switchSearchOutput}
          />
        </Suspense>
      ) : null}
      {stageWirePending && stageWirePending.tabId === activeWorkflowTabId && (
        <Suspense fallback={null}>
          <StageWireChoice key={stageWirePending.key} request={stageWirePending} onClose={dismissStageWire} />
        </Suspense>
      )}
      {mediaDrop && mediaDrop.tabId === activeWorkflowTabId ? (
        <Suspense fallback={null}>
          <MediaAttachmentDialog
            owners={mediaDrop.owners}
            source={mediaDrop.source}
            onClose={() => setMediaDrop(null)}
          />
        </Suspense>
      ) : null}
      <Suspense fallback={null}>
        {fileBrowserOpener && (
          <FileBrowserDialog
            opener={fileBrowserOpener}
            onClose={() => {
              setFileBrowserOpener(null);
            }}
          />
        )}
        {modelManagerOpener && (
          <ModelManagerDialog
            opener={modelManagerOpener}
            onClose={() => {
              setModelManagerOpener(null);
            }}
          />
        )}
        {settingsOpener && (
          <SettingsDialog
            opener={settingsOpener}
            onClose={() => {
              setSettingsOpener(null);
            }}
          />
        )}
        {lightboxOpener && (
          <LightboxDialog
            opener={lightboxOpener}
            onClose={() => {
              setLightboxOpener(null);
            }}
          />
        )}
        {alertOpener && (
          <AlertDialog
            opener={alertOpener}
            onClose={() => {
              setAlertOpener(null);
            }}
          />
        )}
      </Suspense>
      {pendingBlock ? (
        <Suspense
          fallback={
            <ModiffDialog open onClose={() => setPendingBlock(null)} title="Create block">
              <span role="status">Loading block options…</span>
            </ModiffDialog>
          }
        >
          <CreateUserBlockDialog
            pendingBlock={pendingBlock}
            setPendingBlock={setPendingBlock}
            handleConfirmBlockCreation={handleConfirmBlockCreation}
          />
        </Suspense>
      ) : null}
    </GraphConnectionSurface>
  );
}

export default Workflow;
