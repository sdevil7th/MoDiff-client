import { useFlowStore } from '../stores/useFlowStore';
import { useSettingsStore } from '../stores/useSettingsStore';
import { useStudioStore } from '../stores/useStudioStore';

export function isMediaSource(node: ReturnType<typeof useFlowStore.getState>['nodes'][number]) {
  return (
    !node.hidden &&
    !node.parentId &&
    !node.data.blockProjectionOwnerId &&
    !!node.data.params?.file &&
    ['Load', 'ReadLocalMedia', 'LocalMedia'].includes(node.data.action)
  );
}

/** Only the initial opening of a template should move the view to its first source. */
export function focusNewTemplateSource(workflowTabId: string | undefined) {
  if (!workflowTabId || useStudioStore.getState().activeWorkflowTabId !== workflowTabId) return;
  const source = useFlowStore.getState().nodes.find(isMediaSource);
  if (!source) return;
  const requestedAt = Date.now();
  useSettingsStore.getState().setWorkflowFocusRequest({
    workflowTabId,
    nodeId: source.id,
    requestId: requestedAt,
    requestedAt,
    templateSource: true,
  });
}
