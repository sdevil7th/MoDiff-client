import { lazy, memo, Suspense, useCallback, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { Info, Maximize2, Minimize2, Save, Settings2 } from 'lucide-react';
import { type NodeProps, useStoreApi, useUpdateNodeInternals } from '@xyflow/react';

import type { CustomNodeType } from '../stores/useFlowStore';
import { useFlowStore } from '../stores/useFlowStore';
import { modiffLayout } from '../theme';
import { BlockNodeFrame, ModiffIconButton } from '../ui';
import { useNodeLayoutSync } from '../utils/useNodeLayoutSync';
import { syncManagedNodeControlChange } from '../studio/managedControlSync';
import { blockContainerPreviewViewsV2, projectedStageKindV2 } from '../studio/blockRuntimeV2';
import ErrorBoundary from './ErrorBoundary';
import NodeContent from './NodeContent';
import BlockSaveDialogV2 from './BlockSaveDialogV2';
import BlockInterfaceDialogV2 from './BlockInterfaceDialogV2';
import BlockCrossingPortsV2 from './BlockCrossingPortsV2';
import CustomNode from './CustomNode';

const StageImplementationDialog = lazy(() => import('./StageImplementationDialog'));

/**
 * Block-shaped view of one upstream Modular Diffusers placement.
 *
 * This is intentionally a projection of the owning BlockInstanceV2 rather
 * than a nested persisted BlockInstanceV2. It shares the normal Block frame,
 * controls, connectors, resize behavior, and subtree-save action while all
 * edits continue to update the single workflow-owned root authority.
 */
const ProjectedBlockNodeV2 = memo((node: NodeProps<CustomNodeType>) => {
  const nodeRef = useRef<HTMLDivElement>(null);
  const [saveChoicesOpen, setSaveChoicesOpen] = useState(false);
  const [interfaceOpen, setInterfaceOpen] = useState(false);
  const [inspectOpen, setInspectOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const connectorRef = useRef<HTMLDivElement>(null);
  const reactFlowStore = useStoreApi();
  const updateNodeInternals = useUpdateNodeInternals();
  const scheduleNodeLayoutSync = useNodeLayoutSync(node.id, nodeRef);
  const setParam = useFlowStore((state) => state.setParamWithHistory);
  const setNodeSize = useFlowStore((state) => state.setNodeSize);
  const beginHistoryTransaction = useFlowStore((state) => state.beginHistoryTransaction);
  const commitHistoryTransaction = useFlowStore((state) => state.commitHistoryTransaction);
  const toggleContainer = useFlowStore((state) => state.toggleBlockContainerExpandedV2);
  const ownerInstance = useFlowStore((state) => {
    const ownerId = node.data.blockProjectionOwnerId;
    return state.nodes.find((candidate) => candidate.id === ownerId)?.data.blockInstanceV2;
  });
  const ownerSourceKind = ownerInstance?.definitionSnapshot.source.kind;
  const stageKind = projectedStageKindV2(ownerInstance, node.data.blockProjectionNodeId);
  const params = useMemo<CustomNodeType['data']['params']>(() => {
    if (!ownerInstance || !node.data.blockProjectionNodeId) return node.data.params;
    const previews = blockContainerPreviewViewsV2(ownerInstance, node.data.blockProjectionNodeId);
    if (!previews.length) return node.data.params;
    return Object.assign({ ...node.data.params }, ...previews.map((preview) => preview.params));
  }, [node.data.params, node.data.blockProjectionNodeId, ownerInstance]);
  const label =
    stageKind === 'decode'
      ? 'Decode Latents'
      : node.data.label || node.data.action || node.data.blockProjectionNodeId || 'Modular Diffusers Block';
  const isContainer = node.data.blockProjectionContainer === true;
  const expanded = isContainer && node.data.blockProjectionContainerExpanded !== false;
  const childCount = node.data.blockProjectionChildCount ?? 0;
  const hasVisibleControls = Object.values(params).some(
    (param) => param.display !== 'input' && param.display !== 'output' && !param.hidden,
  );

  const updateStore = useCallback(
    (param: string, value: unknown, key?: Parameters<typeof setParam>[3]) => {
      setParam(node.id, param, value, key);
      syncManagedNodeControlChange(node.id, param, value, key);
    },
    [node.id, setParam],
  );

  const handleToggle = useCallback(() => {
    const ownerId = node.data.blockProjectionOwnerId;
    const semanticNodeId = node.data.blockProjectionNodeId;
    if (!ownerId || !semanticNodeId || !isContainer) return;
    toggleContainer(ownerId, semanticNodeId);
    scheduleNodeLayoutSync();
  }, [
    isContainer,
    node.data.blockProjectionNodeId,
    node.data.blockProjectionOwnerId,
    scheduleNodeLayoutSync,
    toggleContainer,
  ]);

  const collapsedMinimumHeight = useCallback(() => {
    if (stageKind) {
      // Shot stages use the ordinary node frame. At a legacy compact size
      // the non-shrinking status strip and port trays can already overflow
      // it. Include that overflow before reserving the scrollable body.
      const frame = document.getElementById(node.id);
      const body = frame?.querySelector<HTMLElement>('[data-node-body]');
      if (!frame?.offsetWidth || !body) return 0;
      const height = frame.closest<HTMLElement>('.react-flow__node')?.offsetHeight ?? frame.offsetHeight;
      return height + (frame.scrollHeight - frame.clientHeight) - body.clientHeight + 96;
    }
    const headerHeight = headerRef.current?.offsetHeight ?? 44;
    const connectorHeight = connectorRef.current?.offsetHeight ?? 0;
    return Math.ceil(headerHeight + connectorHeight + 96 + 4);
  }, [node.id, stageKind]);

  const syncCollapsedMinimumHeight = useCallback(() => {
    if (expanded) return;
    const minimumHeight = collapsedMinimumHeight();
    const current = useFlowStore.getState().nodes.find((candidate) => candidate.id === node.id);
    // A ResizeObserver notification queued while this container was collapsed
    // can be delivered after the expansion reducer has already projected its
    // recursive bounds. Never let that stale callback overwrite the expanded
    // container with its compact connector-tray height.
    if (
      !current ||
      (isContainer && current.data.blockProjectionContainerExpanded !== false) ||
      (current.height ?? 0) >= minimumHeight
    )
      return;
    // This is derived DOM geometry, not a new user edit. Recording it after
    // Undo discarded the pending Redo before the user could restore a wire.
    // This is a measured minimum of the currently collapsed frame, rather
    // than an old expanded envelope. Mark that proven compact geometry so
    // hierarchy layout does not discard it as an unmarked legacy size.
    setNodeSize(node.id, current.width ?? 280, minimumHeight, { history: false, sizeMode: 'compact' });
    updateNodeInternals(node.id);
    scheduleNodeLayoutSync();
  }, [
    collapsedMinimumHeight,
    expanded,
    isContainer,
    node.id,
    scheduleNodeLayoutSync,
    setNodeSize,
    updateNodeInternals,
  ]);

  useLayoutEffect(() => {
    if (expanded || stageKind === 'decode') return undefined;
    syncCollapsedMinimumHeight();
    if (typeof ResizeObserver === 'undefined') return undefined;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      // Never mutate React Flow node dimensions during ResizeObserver
      // delivery. Nested container trays can otherwise resize their parent
      // in the same delivery batch and trigger Chromium's loop diagnostic.
      if (frame) window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(syncCollapsedMinimumHeight);
    });
    if (headerRef.current) observer.observe(headerRef.current);
    if (connectorRef.current) observer.observe(connectorRef.current);
    if (stageKind) {
      const stage = document.getElementById(node.id);
      if (stage) {
        for (const child of stage.children) observer.observe(child);
      }
    }
    return () => {
      observer.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [expanded, node.id, stageKind, syncCollapsedMinimumHeight]);

  const handleResizeStart = useCallback(
    (event: MouseEvent<HTMLDivElement>) => {
      event.preventDefault();
      event.stopPropagation();
      beginHistoryTransaction('Resize Modular Diffusers block');
      const initialWidth = nodeRef.current?.clientWidth || node.width || 0;
      const initialHeight = nodeRef.current?.clientHeight || node.height || 0;
      const startX = event.clientX;
      const startY = event.clientY;
      const zoom = reactFlowStore.getState().transform[2] || 1;
      const minimumHeight = collapsedMinimumHeight();
      const onMove = (moveEvent: globalThis.MouseEvent) => {
        setNodeSize(
          node.id,
          Math.max(260, Math.min(modiffLayout.maxNodeWidth, initialWidth + (moveEvent.clientX - startX) / zoom)),
          Math.max(minimumHeight, initialHeight + (moveEvent.clientY - startY) / zoom),
          { sizeMode: 'compact' },
        );
        scheduleNodeLayoutSync();
      };
      const onUp = () => {
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
        commitHistoryTransaction();
        scheduleNodeLayoutSync();
      };
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    },
    [
      beginHistoryTransaction,
      collapsedMinimumHeight,
      commitHistoryTransaction,
      node.height,
      node.id,
      node.width,
      reactFlowStore,
      scheduleNodeLayoutSync,
      setNodeSize,
    ],
  );

  const actions = (
    <>
      {stageKind ? (
        <ModiffIconButton
          className="nodrag nowheel"
          size="compact"
          label="Inspect implementation"
          onClick={() => setInspectOpen(true)}
        >
          <Info size={15} />
        </ModiffIconButton>
      ) : null}
      <ModiffIconButton
        className="nodrag nowheel"
        size="compact"
        label="Configure exposed inputs, outputs, and controls"
        onClick={() => setInterfaceOpen(true)}
        data-testid={`user-block-configure-${node.id}`}
      >
        <Settings2 size={15} />
      </ModiffIconButton>
      <ModiffIconButton
        className="nodrag nowheel"
        size="compact"
        label={stageKind ? `Save ${label} as User Node` : `Save changes to ${label}`}
        onClick={() => setSaveChoicesOpen(true)}
        data-testid={`projected-block-save-${node.id}`}
      >
        <Save size={15} />
      </ModiffIconButton>
    </>
  );
  const controls = (
    <NodeContent
      nodeId={node.id}
      params={params}
      updateStore={updateStore}
      module={node.data.module || ''}
      action={node.data.action || ''}
      mode="controls"
      executionStatus={node.data.executionStatus}
      progressMessage={node.data.progressMessage}
    />
  );
  const connectors = (
    <ErrorBoundary module={node.data.module || ''} action={node.data.action || ''}>
      <NodeContent
        nodeId={node.id}
        params={Object.fromEntries(
          Object.entries(params).filter(([, param]) => !param.fieldOptions?.blockConnectedCrossingV2),
        )}
        updateStore={updateStore}
        module={node.data.module || ''}
        action={node.data.action || ''}
        mode="connectors"
      />
      <BlockCrossingPortsV2 nodeId={node.id} />
    </ErrorBoundary>
  );
  const dialogs = (
    <>
      {interfaceOpen ? <BlockInterfaceDialogV2 nodeId={node.id} onClose={() => setInterfaceOpen(false)} /> : null}
      {saveChoicesOpen ? <BlockSaveDialogV2 nodeId={node.id} onClose={() => setSaveChoicesOpen(false)} /> : null}
    </>
  );
  if (stageKind)
    return (
      <>
        <CustomNode
          {...node}
          data={{ ...node.data, label }}
          surface={{
            testId: stageKind === 'decode' ? `decode-stage-${node.id}` : `shot-stage-${stageKind}-${node.id}`,
            actions,
            help: { kind: stageKind, params },
            controls,
            connectors,
            setSize: (width, height) => setNodeSize(node.id, width, height, { sizeMode: 'compact' }),
          }}
        />
        {ownerInstance && inspectOpen ? (
          <Suspense fallback={null}>
            <StageImplementationDialog
              label={label}
              instance={ownerInstance}
              semanticNodeId={node.data.blockProjectionNodeId}
              onClose={() => setInspectOpen(false)}
              onConfigure={() => {
                setInspectOpen(false);
                setInterfaceOpen(true);
              }}
            />
          </Suspense>
        ) : null}
        {dialogs}
      </>
    );

  return (
    <>
      <BlockNodeFrame
        nodeId={node.id}
        label={label}
        expanded={expanded}
        nodeRef={nodeRef}
        headerRef={headerRef}
        connectorRef={connectorRef}
        onResizeStart={handleResizeStart}
        schemaVersion={2}
        sourceKind={ownerSourceKind ?? 'diffusers_catalog'}
        projectionKind="modular-diffusers"
        semanticNodeId={node.data.blockProjectionNodeId}
        parentNodeId={node.parentId}
        actions={
          <>
            {actions}
            {isContainer ? (
              <ModiffIconButton
                className="nodrag nowheel"
                size="compact"
                label={expanded ? `Collapse ${label}` : `Expand ${label}`}
                onClick={handleToggle}
                data-testid={`toggle-modular-container-${node.id}`}
              >
                {expanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
              </ModiffIconButton>
            ) : null}
          </>
        }
        controls={
          hasVisibleControls ? (
            <ErrorBoundary module={node.data.module || ''} action={node.data.action || ''}>
              {controls}
            </ErrorBoundary>
          ) : (
            <div className="grid min-h-16 content-center gap-1 text-xs text-modiff-subtle-text">
              {node.data.description ? <p>{node.data.description}</p> : null}
              <p>
                {childCount
                  ? `${childCount} immediate ${childCount === 1 ? 'node or block' : 'nodes and blocks'}`
                  : node.data.blockProjectionModular
                    ? 'Leaf Modular Diffusers block'
                    : 'Empty Block'}
              </p>
            </div>
          )
        }
        connectors={connectors}
        connectorsWhenExpanded
      />
      {dialogs}
    </>
  );
});

ProjectedBlockNodeV2.displayName = 'ProjectedBlockNodeV2';

export default ProjectedBlockNodeV2;
