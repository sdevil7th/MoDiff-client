import { useEffect, useRef, useState } from 'react';
import { ArrowRight, History } from 'lucide-react';
import config from '../../app.config';
import { useNodesStore } from '../stores/useNodeStore';
import { useFlowStore } from '../stores/useFlowStore';
import { useSettingsStore } from '../stores/useSettingsStore';
import {
  assertWorkflowOperationContext,
  captureWorkflowOperationContext,
  useStudioStore,
} from '../stores/useStudioStore';
import {
  editSource,
  editVersions,
  imageEditTask,
  withEditSource,
  type ImageVersion,
} from '../studio/imageContinuation';
import { ModiffButton, ModiffDialog, ModiffSelect } from '../ui';
import { GraphControlButton } from '../ui/GraphControls';
import { enqueueSnackbar } from '../ui/snackbar';
import { formatRequestError, requestWithResponse } from '../utils/requestJson';
import { commitOperationGraph, operationGraphSignature } from '../workflow/operationGraphTransaction';
import { requestOperationStarter } from '../workflow/operationStarterRequest';
import { openImportedWorkflow } from '../workflow/readWorkflowJson';
import { createWorkflowDraft } from '../workflow/workflowDraft';
import { workflowChoices, workflowTaskLabel, type WorkflowChoice } from '../workflow/workflowChoices';

function editors() {
  const store = useNodesStore.getState();
  return workflowChoices(
    store.pipelineSupport,
    store.studioModelCapabilities,
    store.hfCache,
    store.localModels,
    store.modelCacheDiagnostics,
    store.workflowModelDescriptors,
  ).filter(
    (choice) => choice.repo && choice.profileId && choice.support.execution === 'adapter' && imageEditTask(choice.task),
  );
}

function fileUrl(file: string) {
  return config.serverAddress + '/file?file=' + encodeURIComponent(file);
}

function beginEdit(nodeId: string, fieldKey: string, currentId: string | null, restoredId?: string) {
  const context = captureWorkflowOperationContext();
  const graph = useFlowStore.getState().toObject();
  const studio = useStudioStore.getState();
  const versions = editVersions(studio.outputs, context.workflowTabId, nodeId, fieldKey, restoredId);
  const selected = Math.max(
    0,
    versions.findIndex((v) => v.output.id === (currentId ?? restoredId) && v.index === 0),
  );
  const choices = editors();
  const optionLabels = choices.map((c) => c.label + ' · ' + workflowTaskLabel(c.task));
  const options = choices.map((c, index) => {
    const label = optionLabels[index]!;
    const variant =
      optionLabels.indexOf(label) !== optionLabels.lastIndexOf(label)
        ? ' · ' + c.pipeline.replace(/Pipeline$/u, '')
        : '';
    return { value: c.id, group: 'New tab', label: label + variant + (c.cache?.runnable ? ' · Downloaded' : '') };
  });
  let source;
  try {
    source = editSource(graph, nodeId);
  } catch {
    /* A nested or partially configured graph can still start a new edit. */
  }
  const repo = versions[selected]?.output.repo;
  const recommended =
    choices.find((c) => c.repo === repo && c.task === 'edit_image') ??
    choices.find((c) => c.repo === repo && c.task === 'image_to_image') ??
    choices.find((c) => c.cache?.runnable && c.task === 'edit_image');
  return {
    versions,
    selected,
    automatic: studio.form.resourceMode === 'auto',
    choices,
    options,
    source,
    context,
    signature: operationGraphSignature(graph),
    destination: source ? 'current' : (recommended?.id ?? ''),
  };
}

function checkOriginal(version: ImageVersion, signal: AbortSignal) {
  return requestWithResponse(
    fileUrl(version.file),
    { method: 'HEAD', signal, cache: 'no-store', redirect: 'error' },
    async (response) => {
      if (!response.ok || !response.headers.get('Content-Type')?.startsWith('image/'))
        throw new Error('The original image is no longer available. Choose another version.');
    },
  );
}

async function continueFrom(
  start: ReturnType<typeof beginEdit>,
  version: ImageVersion,
  choice: WorkflowChoice | undefined,
  signal: AbortSignal,
) {
  const { context, signature, source } = start;
  function check() {
    signal.throwIfAborted();
    assertWorkflowOperationContext(context);
    if (operationGraphSignature(useFlowStore.getState().toObject()) !== signature)
      throw new Error('The workflow changed. Reopen Continue editing to use the latest settings.');
    if (
      !useStudioStore
        .getState()
        .outputs.some((o) => o.id === version.output.id && o.workflowTabId === version.output.workflowTabId)
    )
      throw new Error('This version was removed. Choose another image.');
  }
  check();
  await checkOriginal(version, signal);
  check();
  if (!choice) {
    if (!source) throw new Error('Choose an image editor.');
    const graph = useFlowStore.getState().toObject();
    const next = withEditSource(graph, source, version.file);
    commitOperationGraph(next, context, signature, 'Continue editing', { preserveSelection: true });
    return;
  }
  const { operationContracts, nodesRegistry } = useNodesStore.getState();
  const starter = await requestOperationStarter(
    choice.pipeline,
    choice.task,
    operationContracts,
    signal,
    choice.profileId,
    choice.authoringRecipeId,
  );
  check();
  const { graph } = createWorkflowDraft(starter, nodesRegistry);
  const input = editSource(graph);
  if (!input) throw new Error('This workflow needs a separate image connection. Choose another editor.');
  const next = withEditSource(graph, input, version.file);
  let newTab: string | undefined;
  const opened = await openImportedWorkflow(
    () => next,
    workflowTaskLabel(choice.task) + ' · ' + choice.label,
    'Continue editing',
    useSettingsStore.getState().edgeType,
    (title, snapshot, origin, label) => {
      check();
      if (!snapshot) throw new Error('Could not prepare an image workflow.');
      const mode = choice.evaluationOnly ? 'expert' : useStudioStore.getState().form.resourceMode;
      newTab = useStudioStore
        .getState()
        .createWorkflowTab(
          title,
          { ...snapshot, studioForm: { ...snapshot.studioForm, resourceMode: mode } },
          origin,
          label,
        );
      return newTab;
    },
    { freshDraft: true },
  );
  if (!opened || !newTab || useStudioStore.getState().activeWorkflowTabId !== newTab)
    throw new Error('The active tab changed. Open Continue editing again.');
  const now = Date.now();
  useSettingsStore
    .getState()
    .setWorkflowFocusRequest({ workflowTabId: newTab, nodeId: null, requestId: now, requestedAt: now });
}

export default function ContinueEditingDialog({
  nodeId,
  fieldKey,
  currentId,
  restoredId,
  onClose,
}: {
  nodeId: string;
  fieldKey: string;
  currentId: string | null;
  restoredId?: string;
  onClose: () => void;
}) {
  const [start] = useState(() => beginEdit(nodeId, fieldKey, currentId, restoredId));
  const { versions, choices, source } = start;
  const [selected, select] = useState(start.selected);
  const [destination, setDestination] = useState(start.destination);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const version = versions[selected];
  const choice = choices.find((c) => c.id === destination);
  function versionLabel({ output }: ImageVersion) {
    return choices.find((c) => c.repo === output.repo && c.pipeline === output.modelLabel)?.label ?? output.modelLabel;
  }
  function close() {
    request.current?.abort();
    onClose();
  }
  async function apply() {
    if (!version || !destination || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError('');
    try {
      await continueFrom(start, version, choice, controller.signal);
      onClose();
      enqueueSnackbar(
        choice
          ? 'Image ready in a new tab. Review the prompt before running.'
          : 'Source updated. Adjust the settings, then Run. Undo restores the previous source.',
        { variant: 'success', autoHideDuration: 5000 },
      );
    } catch (reason) {
      if (!controller.signal.aborted) setError(formatRequestError(reason, 'Could not use this version.'));
    } finally {
      setBusy(false);
      request.current = null;
    }
  }
  const current = destination === 'current';
  const extra = Array.isArray(source?.value) ? source.value.length - 1 : 0;
  return (
    <ModiffDialog
      open
      onClose={close}
      title="Continue editing"
      panelClassName="max-w-2xl"
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <ModiffButton onClick={close}>Cancel</ModiffButton>
          <ModiffButton tone="primary" disabled={!version || !destination || busy} onClick={() => void apply()}>
            {busy ? 'Preparing…' : current ? 'Use as source' : 'Open new edit'}{' '}
            <ArrowRight size={16} aria-hidden="true" />
          </ModiffButton>
        </div>
      }
    >
      {!version ? (
        <p role="status">No saved image is available. Wait for Preview to finish saving or select another result.</p>
      ) : (
        <div className="nodrag nowheel space-y-3 text-sm">
          <img
            src={fileUrl(version.file)}
            alt="Selected version"
            className="h-52 max-h-[31vh] w-full rounded-modiff-panel bg-modiff-media-backdrop object-contain"
          />
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex shrink-0 items-center gap-1 font-semibold">
              <History aria-hidden="true" size={16} /> Version history
            </h3>
            <span className="truncate text-modiff-subtle-text">
              {versionLabel(version)}
              {version.width && version.height ? ' · ' + version.width + ' × ' + version.height : ''}
            </span>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1" aria-label="Saved images" role="group">
            {versions.map((v, i) => (
              <GraphControlButton
                key={v.file}
                aria-pressed={selected === i}
                disabled={busy}
                onClick={() => {
                  select(i);
                  setError('');
                }}
                title={new Date(v.output.createdAt).toLocaleString() + ' · ' + versionLabel(v)}
                aria-label={'Version ' + (versions.length - i) + (v.output.id === currentId ? ' · Current' : '')}
                className="w-24 shrink-0 rounded-modiff-compact border border-modiff-border p-1 text-xs font-semibold aria-[pressed=true]:border-hf-yellow"
              >
                <img
                  src={fileUrl(v.file)}
                  alt=""
                  loading="lazy"
                  className="mb-1 h-12 w-full rounded-modiff-compact object-contain"
                />
                {v.output.id === currentId ? 'Current' : 'Version ' + (versions.length - i)}
                {(v.output.mediaItems?.length ?? 0) > 1 ? ' · ' + (v.index + 1) : ''}
              </GraphControlButton>
            ))}
          </div>
          {version.output.prompt && (
            <p className="line-clamp-2 break-words text-modiff-subtle-text" title={version.output.prompt}>
              {version.output.prompt.trimStart().startsWith('{')
                ? 'Structured prompt · Review on the canvas'
                : version.output.prompt}
            </p>
          )}
          <div className="space-y-1">
            <p className="font-semibold">Edit in</p>
            <ModiffSelect
              className="w-full"
              layer="popover"
              aria-label="Edit in"
              disabled={busy}
              value={destination}
              placeholder="Choose an image editor"
              onValueChange={(id) => {
                setDestination(id);
                setError('');
              }}
              options={[
                ...(source ? [{ value: 'current', label: 'This workflow · Replace source image' }] : []),
                ...start.options,
              ]}
            />
          </div>
          <p className="text-modiff-subtle-text">
            {current
              ? 'Replaces the first source image and keeps your settings.' +
                (extra > 0 ? ' Other reference images stay in order.' : '') +
                ' You can undo this change.'
              : choices.length
                ? 'Opens a separate workflow. Your original stays open. Review the prompt and any required inputs before running.'
                : 'No compatible image editors were found. Refresh model capabilities and try again.'}
            {choice?.evaluationOnly
              ? ' This evaluation model opens with Custom memory.'
              : choice && start.automatic
                ? ' Auto checks this model and task at Run. If no recipe is available, choose Custom.'
                : ''}
          </p>
          {error && (
            <p role="alert" className="text-modiff-red">
              {error}
            </p>
          )}
        </div>
      )}
    </ModiffDialog>
  );
}
