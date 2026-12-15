import { FolderOpen } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNodesStore } from '../stores/useNodeStore';
import { useSettingsStore } from '../stores/useSettingsStore';
import {
  captureWorkflowOperationContext,
  useStudioStore,
  workflowOperationContextIsCurrent,
} from '../stores/useStudioStore';
import { guideExample, prepareGuideExample } from '../studio/guideExamples';
import type { GuideLanguage, GuideTopic } from '../studio/userGuide';
import { ModiffButton } from '../ui';
import { enqueueSnackbar } from '../ui/snackbar';
import { formatRequestError } from '../utils/requestJson';

function exampleHint(example: NonNullable<ReturnType<typeof guideExample>>, spanish: boolean) {
  if (example.kind === 'exercise') {
    return spanish
      ? 'Abre otra pestaña sin ejecutar el ejemplo. No necesitas ningún modelo.'
      : 'Opens in a new tab. No model needed. Choose Run when ready.';
  }
  switch (example.task) {
    case 'inpaint':
      return spanish ? 'Otra pestaña. Añade la imagen y la máscara.' : 'New tab. Supply a source image and mask.';
    case 'control_image':
      return spanish
        ? 'Otra pestaña. Añade una guía compatible.'
        : 'New tab. Supply a guide that matches the control model.';
    case 'control_inpaint':
      return spanish
        ? 'Otra pestaña. Añade una imagen, una máscara y una guía.'
        : 'New tab. Supply a source image, mask and guide.';
    case 'control_edit_image':
      return spanish ? 'Otra pestaña. Añade una imagen y una guía.' : 'New tab. Supply a source image and guide.';
    case 'edit_image':
      return spanish
        ? 'Otra pestaña. Añade una imagen y describe el cambio.'
        : 'New tab. Supply an image and describe the change.';
    default:
      return spanish
        ? 'Otra pestaña. Revisa el modelo y las entradas en Setup antes de ejecutar.'
        : 'New tab. Check the model and inputs in Setup before running.';
  }
}

/** Build a separate draft only after the reader asks for it. Closing the guide
 * or switching lessons while a task starter is resolving cancels the request. */
export default function GuideExample({ topic, language }: { topic: GuideTopic; language: GuideLanguage }) {
  const nodesRegistry = useNodesStore((state) => state.nodesRegistry);
  const visualNodeCatalog = useNodesStore((state) => state.visualNodeCatalog);
  const operationContracts = useNodesStore((state) => state.operationContracts);
  const repeating = useSettingsStore((state) => state.runningState !== 'one_shot');
  const pending = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const spanish = language === 'es';
  const registry = { nodesRegistry, visualNodeCatalog, operationContracts };
  const example = guideExample(topic, registry);

  useEffect(() => () => pending.current?.abort(), []);
  if (!example) return null;
  const hint = exampleHint(example, spanish);

  async function openExample() {
    if (!example || pending.current || repeating) return;
    const controller = new AbortController();
    const context = captureWorkflowOperationContext();
    const resourceMode = useStudioStore.getState().form.resourceMode;
    pending.current = controller;
    setBusy(true);
    setError('');
    try {
      const [draft, { workflowSnapshotFromGraph }, { settleExampleWorkflowCanvas }] = await Promise.all([
        prepareGuideExample(example, registry, resourceMode, controller.signal),
        import('../studio/workflowInference'),
        import('../studio/exampleWorkflow'),
      ]);
      const settings = useSettingsStore.getState();
      const current = useNodesStore.getState();
      if (controller.signal.aborted || !settings.userGuideOpen) return;
      if (
        !workflowOperationContextIsCurrent(context) ||
        settings.runningState !== 'one_shot' ||
        nodesRegistry !== current.nodesRegistry ||
        operationContracts !== current.operationContracts ||
        visualNodeCatalog !== current.visualNodeCatalog
      ) {
        setError(
          spanish
            ? 'El flujo o el catálogo ha cambiado. Vuelve a intentarlo.'
            : 'The workflow or catalog changed. Try again.',
        );
        return;
      }
      // Never inherit prompts, media paths, template ownership or graph bindings
      // from the tab the reader was editing before opening the guide.
      const snapshot = workflowSnapshotFromGraph(draft.graph, settings.edgeType);
      snapshot.studioForm.resourceMode = resourceMode;
      snapshot.studioGraphBinding = null;
      const workflowTabId = useStudioStore.getState().createWorkflowTab(draft.title, snapshot);
      // A file edit during measurement cancels automatic layout. Use the
      // same pending state as a fresh task until the cards and view settle.
      const transition = {
        type: 'task_graph_building' as const,
        workflowTabId,
        keepLauncher: false,
        startedAt: Date.now(),
      };
      useStudioStore.getState().setCanvasTransition(transition);
      settings.setUserGuideOpen(false);
      for (const message of draft.notices ?? []) {
        if (message) enqueueSnackbar(message, { variant: 'info' });
      }
      try {
        await settleExampleWorkflowCanvas();
      } catch {
        enqueueSnackbar(
          spanish ? 'Usa Arrange graph para ajustar la vista.' : 'Use Arrange graph to fit the example.',
          { variant: 'warning' },
        );
      } finally {
        const studio = useStudioStore.getState();
        if (studio.canvasTransition === transition) studio.setCanvasTransition(null);
      }
    } catch (cause) {
      if (!controller.signal.aborted)
        setError(formatRequestError(cause, spanish ? 'No se pudo abrir el ejemplo.' : 'Could not open this example.'));
    } finally {
      pending.current = null;
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-modiff-panel border border-modiff-border bg-modiff-panel p-3">
      <div className="min-w-0 flex-1 basis-52 text-sm">
        <div className="font-semibold" lang="en">
          {example.title}
        </div>
        <div className="text-modiff-subtle-text" role="status">
          {busy
            ? spanish
              ? 'Preparando el flujo de trabajo…'
              : 'Preparing the workflow…'
            : repeating
              ? spanish
                ? 'Detén Auto o Loop antes de abrir el ejemplo.'
                : 'Stop Auto or Loop before opening this example.'
              : hint}
        </div>
      </div>
      <ModiffButton
        data-testid="guide-open-example"
        icon={<FolderOpen size={16} />}
        loading={busy}
        disabled={repeating}
        onClick={openExample}
      >
        {spanish ? 'Abrir ejemplo' : 'Open example'}
      </ModiffButton>
      {busy && <ModiffButton onClick={() => pending.current?.abort()}>{spanish ? 'Cancelar' : 'Cancel'}</ModiffButton>}
      {error && (
        <p role="alert" className="w-full text-sm text-modiff-invalid">
          {error}
        </p>
      )}
    </div>
  );
}
