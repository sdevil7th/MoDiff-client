import { AlertTriangle, Focus } from 'lucide-react';
import { useFlowStore, type CustomNodeType } from '../stores/useFlowStore';
import { useNodesStore } from '../stores/useNodeStore';
import { useSettingsStore } from '../stores/useSettingsStore';
import { useStudioStore } from '../stores/useStudioStore';
import { visualNodeTitle } from '../studio/visualNodeCatalog';
import type { RunReadinessIssue } from '../studio/types';
import { inputAction } from '../studio/runIssuePresentation';
import { ModiffButton, ModiffDisclosure } from '../ui';

export function WorkflowStages({
  nodes,
  blockers,
  tab,
}: {
  nodes: CustomNodeType[];
  blockers: RunReadinessIssue[];
  tab: string | null;
}) {
  const catalog = useNodesStore((state) => state.visualNodeCatalog);
  const registry = useNodesStore((state) => state.nodesRegistry);
  const visible = nodes
    .filter((node) => !node.hidden && !node.data.blockProjectionOwnerId)
    .sort((a, b) => a.position.x - b.position.x || a.position.y - b.position.y);
  if (!tab || !visible.length) return null;
  const focus = (id: string) => {
    const flow = useFlowStore.getState();
    if (useStudioStore.getState().activeWorkflowTabId !== tab || !flow.nodes.some((n) => n.id === id && !n.hidden))
      return;
    void flow.onNodesChange(flow.nodes.map((n) => ({ id: n.id, type: 'select' as const, selected: n.id === id })));
    const now = Date.now();
    useSettingsStore.getState().setWorkflowFocusRequest({
      nodeId: id,
      workflowTabId: tab,
      requestId: now,
      requestedAt: now,
      templateSource: true,
    });
  };
  return (
    <ModiffDisclosure
      defaultOpen
      className="rounded-md border border-modiff-border bg-modiff-bg"
      data-testid="workflow-stages"
      label={
        <>
          Workflow stages <span className="ml-1 text-modiff-subtle-text">{visible.length}</span>
        </>
      }
    >
      <div className="grid max-h-64 gap-1 overflow-y-auto px-1 pb-1">
        {visible.map((node, index) => {
          const label = visualNodeTitle(catalog, node.data, registry[node.data.module + '.' + node.data.action]);
          const issue = blockers.find((item) => item.nodeId === node.id);
          const action = issue && inputAction(issue);
          return (
            <ModiffButton
              key={node.id}
              tone="ghost"
              size="dense"
              align="left"
              aria-pressed={!!node.selected}
              aria-label={`Focus ${label}${action ? ' · ' + action : ''}`}
              title={issue?.message ?? label}
              className="!h-auto min-h-8 py-1 min-w-0 gap-2 aria-pressed:bg-modiff-selected-surface aria-pressed:text-hf-yellow"
              onClick={() => focus(node.id)}
            >
              <span className="tabular-nums text-modiff-subtle-text">{index + 1}</span>
              <span className="min-w-0 flex-1 leading-5">
                <span className="block truncate">{label}</span>
                {action && <span className="block break-words text-xs text-hf-yellow">{action}</span>}
              </span>
              {issue ? (
                <AlertTriangle size={15} className="shrink-0 text-hf-yellow" aria-hidden />
              ) : (
                <Focus size={15} className="shrink-0 text-modiff-subtle-text" aria-hidden />
              )}
            </ModiffButton>
          );
        })}
      </div>
    </ModiffDisclosure>
  );
}
