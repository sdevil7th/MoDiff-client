import { isRecord } from '../studio/outputContracts';
import { parseWorkflowPackage } from '../studio/workflowPackage';
import { workflowSnapshotFromGraph } from '../studio/workflowInference';
import { hasGeneratedWorkflowLayout } from './generatedWorkflowLayout';
import {
  captureWorkflowOperationContext,
  useStudioStore,
  workflowOperationContextIsCurrent,
} from '../stores/useStudioStore';
import type { StudioFormState, WorkflowTabSnapshot } from '../studio/types';

/** Keep authored names intact, including multilingual labels. Only format a filename fallback. */
export function workflowExampleDisplayName(path: string, name?: string) {
  const basename =
    path
      .split(/[\\/]/u)
      .pop()
      ?.replace(/\.json$/iu, '') ?? '';
  if (name && name !== basename) return name;
  if (!/^[a-z][a-z0-9]*(?:[-_][a-z0-9]+)+$/u.test(basename)) return basename;
  return basename.charAt(0).toUpperCase() + basename.slice(1).replace(/[-_]/gu, ' ');
}

export async function importedWorkflow(value: unknown, fallbackTitle: string, edgeType: string, form: StudioFormState) {
  const pkg = parseWorkflowPackage(value);
  const title = pkg?.title || fallbackTitle || 'Imported workflow';
  const graph = isRecord(value) && Array.isArray(value.nodes) && Array.isArray(value.edges) ? value : null;
  if (graph && isRecord(graph.studioForm))
    return { title, snapshot: graph as unknown as WorkflowTabSnapshot, measureLayout: false };
  if (pkg) return { title, snapshot: pkg.snapshot, measureLayout: false };
  if (graph)
    return {
      title,
      snapshot: workflowSnapshotFromGraph(graph, edgeType, form),
      measureLayout: await hasGeneratedWorkflowLayout(graph),
    };
  throw new Error('Choose a MoDiff workflow JSON file or an exported workflow package.');
}

let pendingOpen: Promise<unknown> = Promise.resolve();
let lastImportedTab: ReturnType<typeof captureWorkflowOperationContext> | undefined;

/** Keep file reads, tab creation and measured layout in gesture order across
 * picker and drop, even when one file is slow or the previous one is invalid. */
export function openImportedWorkflow(
  read: () => unknown,
  title: string,
  sourceLabel: string,
  edgeType: string,
  createTab: ReturnType<typeof useStudioStore.getState>['createWorkflowTab'],
  { freshDraft = false } = {},
) {
  const form = useStudioStore.getState().form;
  const requestedFrom = captureWorkflowOperationContext();
  const open = pendingOpen.then(async () => {
    // The preceding import can activate its own tab. An independent tab
    // switch cancels requests that were queued on the old document.
    if (
      !workflowOperationContextIsCurrent(requestedFrom, { includeForm: false }) &&
      !(lastImportedTab && workflowOperationContextIsCurrent(lastImportedTab, { includeForm: false }))
    )
      return false;
    const origin = captureWorkflowOperationContext();
    const imported = await importedWorkflow(await read(), title, edgeType, form);
    const layout = freshDraft || imported.measureLayout ? await import('../studio/exampleWorkflow') : null;
    if (!workflowOperationContextIsCurrent(origin, { includeForm: false })) return false;
    const workflowTabId = createTab(imported.title, imported.snapshot, 'import', sourceLabel);
    lastImportedTab = captureWorkflowOperationContext();
    if (!layout) return true;
    // The provisional positions were generated without today's rendered controls.
    // Reuse the task launcher's preparation state while those controls mount.
    const preparing = {
      type: 'task_graph_building' as const,
      workflowTabId,
      startedAt: Date.now(),
      keepLauncher: false,
    };
    useStudioStore.getState().setCanvasTransition(preparing);
    try {
      return await layout.settleExampleWorkflowCanvas({ fitNewNodeContents: freshDraft });
    } finally {
      const studio = useStudioStore.getState();
      if (studio.canvasTransition === preparing) {
        studio.setCanvasTransition(null);
        if (studio.activeWorkflowTabId === workflowTabId) studio.saveActiveWorkflowTab(true);
      }
    }
  });
  pendingOpen = open.catch(() => undefined);
  return open;
}

export async function openWorkflowFile(
  file: File,
  edgeType: string,
  createTab: Parameters<typeof openImportedWorkflow>[4],
) {
  return openImportedWorkflow(
    async () => {
      const content = await file.text().catch(() => {
        throw new Error(`Could not read “${file.name}”. Choose the file again.`);
      });
      try {
        return JSON.parse(content);
      } catch {
        throw new Error(`“${file.name}” contains invalid JSON. Choose a MoDiff workflow file or export a fresh copy.`);
      }
    },
    file.name.replace(/\.json$/iu, ''),
    file.name,
    edgeType,
    createTab,
  );
}
