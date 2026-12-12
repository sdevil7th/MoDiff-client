import { useStudioStore, studioPreviewSlotKey } from '../stores/useStudioStore';
import type { StudioOutput, StudioPreviewSlot } from './types';

export function previewValue({
  mediaItems,
  value,
  displayType,
  url,
  backendImagePath,
  backendMediaPath,
}: StudioOutput) {
  if (displayType === 'text' || displayType === 'json') return value;
  const urls = mediaItems?.map((item) => item.url).filter(Boolean) ?? [];
  if (urls.length > 0) return urls;
  // Older single-file records keep the /cache URL in value, even after the
  // backend has saved the media and replaced the top-level URL.
  if ((backendImagePath || backendMediaPath) && url) return url;
  return value;
}

// undefined leaves the field in charge. null means a known result is pending,
// missing or cleared, so a cached image in the graph must not reappear.
export function resolvePreviewOutput(
  outputs: StudioOutput[],
  slot: StudioPreviewSlot | null,
  restoredId: string | null,
  nodeId: string,
  fieldKey: string,
): StudioOutput | null | undefined {
  if (slot && slot.status !== 'ready') return null;
  const id = slot ? slot.currentOutputId : restoredId;
  if (!id) return slot ? null : undefined;
  const output = outputs.find((candidate) => candidate.id === id);
  if (!output) return null;
  if (output.nodeId !== nodeId || output.fieldKey !== fieldKey) return slot ? null : undefined;
  if (slot && output.workflowTabId && output.workflowTabId !== slot.workflowTabId) return null;
  return output;
}

export function previousOutputsForPreview(
  outputs: StudioOutput[],
  workflowTabId: string | null,
  nodeId: string,
  fieldKey: string,
  currentOutputId: string | null,
) {
  return (
    outputs
      .filter((output) => output.nodeId === nodeId && output.fieldKey === fieldKey)
      // Canonical examples reuse local node IDs. Unscoped legacy results belong
      // in the gallery, not every new document with the same node/field names.
      .filter((output) => (output.workflowTabId ?? null) === workflowTabId)
      .filter((output) => output.id !== currentOutputId)
  );
}

export function useCurrentStudioPreview(nodeId: string, fieldKey: string) {
  const workflowTabId = useStudioStore((state) => state.activeWorkflowTabId);
  const key = studioPreviewSlotKey(nodeId, fieldKey, workflowTabId);
  const slot = useStudioStore((state) => state.previewSlots[key] ?? null);
  // Gallery opens a new tab. Its source label identifies the exact selected
  // output until this tab acquires its own backend slot for the field.
  const restoredId = useStudioStore((state) => {
    const tab = state.workflowTabs.find((item) => item.id === workflowTabId);
    return tab?.source === 'gallery' ? (tab.sourceLabel ?? null) : null;
  });
  const selected = useStudioStore((state) => resolvePreviewOutput(state.outputs, slot, restoredId, nodeId, fieldKey));
  const hasAuthority = selected !== undefined;
  const output = selected ?? null;
  const value = output ? previewValue(output) : null;
  const artifacts = output?.mediaItems
    ? output.mediaItems.map((item) => ({
        url: item.url,
        nodeId: output.nodeId,
        fieldKey: output.fieldKey,
        index: item.index,
        mimeType: item.contentType,
        filename: item.backendPath?.split('/').pop(),
        width: item.width,
        height: item.height,
        durationSeconds: item.durationSeconds,
        taskId: item.taskId,
        clientRunId: item.clientRunId,
        runInputHash: item.runInputHash,
        attemptIndex: item.attemptIndex,
      }))
    : undefined;
  const statusMessage =
    slot?.status === 'pending'
      ? 'Waiting for this run'
      : slot?.status === 'failed'
        ? 'Run failed before producing a new output.'
        : '';

  return { artifacts, hasAuthority, output, restoredId, slot, statusMessage, value };
}
