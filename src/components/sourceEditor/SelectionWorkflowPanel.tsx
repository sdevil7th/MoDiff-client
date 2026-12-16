import { useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import config from '../../../app.config';
import { useNodesStore } from '../../stores/useNodeStore';
import { useSettingsStore } from '../../stores/useSettingsStore';
import {
  assertWorkflowOperationContext,
  captureWorkflowOperationContext,
  useStudioStore,
} from '../../stores/useStudioStore';
import { ModiffDisclosure, ModiffFieldShell, ModiffInput, StudioButton } from '../../ui';
import { requestJson, formatRequestError } from '../../utils/requestJson';
import { requestOperationStarter } from '../../workflow/operationStarterRequest';
import { openImportedWorkflow } from '../../workflow/readWorkflowJson';
import { workflowChoices } from '../../workflow/workflowChoices';
import { Choice } from './Fields';
import { directions, nativeMask, parseInput, routes, selectionGraph, type Intent } from './selectionWorkflow';
import type { Recipe } from './types';
import { useSourceImport } from './sourceImport';

export function SelectionWorkflowPanel({
  source,
  recipe,
  regional,
  close,
}: {
  source: string | null;
  recipe: Recipe;
  regional: boolean;
  close?: () => void;
}) {
  const inputs = useNodesStore(
    useShallow(
      (s) =>
        [
          s.pipelineSupport,
          s.studioModelCapabilities,
          s.hfCache,
          s.localModels,
          s.modelCacheDiagnostics,
          s.workflowModelDescriptors,
        ] as const,
    ),
  );
  const catalog = useMemo(() => workflowChoices(...inputs), [inputs]);
  const contracts = useNodesStore((s) => s.operationContracts);
  const restoration = useMemo(
    () =>
      new Set(
        contracts
          .filter((op) => op.ports.some((p) => p.name === 'restoration_mask' && p.direction === 'input'))
          .map((op) => op.pipelineClass + '/' + op.task),
      ),
    [contracts],
  );
  const [intent, setIntent] = useState<Intent>(!regional && recipe.protectSelection ? 'protect' : 'auto');
  const [repo, setRepo] = useState(''),
    [prompt, setPrompt] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const operation = useSourceImport();
  const clear = operation.clear;
  const current = useRef<AbortController | null>(null);
  useEffect(() => {
    setBusy(false);
    return () => {
      current.current?.abort();
      current.current = null;
      clear();
    };
  }, [recipe, source, clear]);
  const available = routes(catalog, intent, restoration);
  const choice = available.find((c) => c.repo === repo) ?? (!repo ? available[0] : undefined);
  const steps = directions(recipe, regional, prompt);
  const native = choice && nativeMask(choice.task);
  const remove = 'Fill the selected area naturally with the surrounding background. Leave the subject out.';
  async function prepare() {
    if (!choice || busy) return;
    const ctl = operation.begin();
    current.current = ctl;
    setBusy(true);
    setError('');
    const context = captureWorkflowOperationContext();
    const check = () => {
      ctl.signal.throwIfAborted();
      assertWorkflowOperationContext(context);
    };
    try {
      const { nodesRegistry, operationContracts } = useNodesStore.getState();
      const starter = await requestOperationStarter(
        choice.pipeline,
        choice.task,
        operationContracts,
        ctl.signal,
        choice.profileId,
        choice.authoringRecipeId,
      );
      check();
      const input = await requestJson(config.serverAddress + '/media/source-edit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: ctl.signal,
        timeoutMs: 90000,
        body: JSON.stringify({
          source,
          recipe: {
            ...recipe,
            editorTool: regional ? 'regional-prompt' : 'mask',
            protectSelection: intent === 'protect',
          },
          prepareSelection: regional ? 'regions' : 'mask',
        }),
        parse: parseInput,
      });
      check();
      const next = selectionGraph(starter, nodesRegistry, input, steps, intent);
      const ok = await openImportedWorkflow(
        () => {
          check();
          return next;
        },
        'Selected edit · ' + choice.label,
        'Selected edit',
        useSettingsStore.getState().edgeType,
        (title, snapshot, origin, label) => {
          check();
          if (!snapshot) throw new Error('Could not prepare the selected edit.');
          return useStudioStore.getState().createWorkflowTab(
            title,
            {
              ...snapshot,
              studioForm: {
                ...snapshot.studioForm,
                resourceMode: choice.evaluationOnly ? 'expert' : useStudioStore.getState().form.resourceMode,
              },
            },
            origin,
            label,
          );
        },
        { freshDraft: true },
      );
      if (!ok) throw new Error('Could not open the edit. Check the active tab.');
      close?.();
    } catch (e) {
      if (!ctl.signal.aborted) setError(formatRequestError(e, 'Could not prepare the edit.'));
    } finally {
      if (current.current === ctl) {
        operation.finish(ctl);
        setBusy(false);
        current.current = null;
      }
    }
  }
  return (
    <ModiffDisclosure label="Edit with a model" panelClassName="space-y-2">
      {!regional && (
        <Choice
          label="Editing mode"
          value={intent}
          values={[
            ['auto', 'Automatic · edit selection only'],
            ['guide', 'Use as guidance'],
            ['protect', 'Protect selection'],
            ['remove', 'Remove object'],
          ]}
          change={(v) => {
            setIntent(v as Intent);
            setError('');
            if (v === 'remove' && !prompt) setPrompt(remove);
            else if (v !== 'remove' && prompt === remove) setPrompt('');
          }}
        />
      )}
      <Choice
        label="Editing model"
        value={choice?.repo ?? ''}
        values={available.map((c) => [c.repo!, c.label + (c.cache?.runnable ? ' · Downloaded' : '')])}
        change={(v) => {
          setRepo(v);
          setError('');
        }}
      />
      {!choice ? (
        <p role="status">
          Choose a compatible{' '}
          {intent === 'remove' ? 'inpainting model' : intent === 'guide' ? 'mask-aware editor' : 'image editor'}.
        </p>
      ) : (
        <p className="text-sm text-modiff-subtle-text">
          {native ? 'Native inpainting.' : choice.task === 'image_to_image' ? 'Image to image.' : 'Reference edit.'}
          {choice.evaluationOnly ? ' Private evaluation. Opens with Custom memory.' : ''}{' '}
          {intent === 'guide'
            ? 'Requires an edit or restoration mask. The model can change the surroundings.'
            : intent === 'protect'
              ? 'Keep selected and protected pixels. Edit the rest.'
              : 'Fit the result to the original size and keep pixels outside the mask.'}
        </p>
      )}
      {regional ? (
        <p className="text-sm">
          Edit selected areas only. Each prompt uses a snapshot of its region. {steps.length} of{' '}
          {recipe.regions.filter((r) => r.role === 'edit').length} regions have prompts. One pass per prompt, in list
          order. Later edits win where masks overlap. Strength applies to exported guidance only.
        </p>
      ) : (
        <ModiffFieldShell label="Edit instruction">
          <ModiffInput value={prompt} maxLength={4096} onChange={(e) => setPrompt(e.target.value)} />
        </ModiffFieldShell>
      )}
      <StudioButton disabled={!choice || busy || !steps.length || !steps[0]?.prompt} onClick={() => void prepare()}>
        {busy ? 'Preparing…' : 'Open edit workflow'}
      </StudioButton>
      <p className="text-sm text-modiff-subtle-text">
        Opens a new workflow. Check the inputs and press Run when ready.
      </p>
      {error && <p role="alert">{error}</p>}
    </ModiffDisclosure>
  );
}
