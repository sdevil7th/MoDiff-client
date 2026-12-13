import { ChevronsUpDown, RotateCcw } from 'lucide-react';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { useFlowStore, type CustomNodeType } from '../stores/useFlowStore';
import { useSettingsStore } from '../stores/useSettingsStore';
import { visualOperationStageKind } from '../workflow/visualOperationGroupProjection';
import { useNodesStore } from '../stores/useNodeStore';
import { layoutReferenceContext } from '../studio/layoutReferenceContext';
import {
  assertWorkflowOperationContext,
  captureWorkflowOperationContext,
  useStudioStore,
  type WorkflowOperationContext,
} from '../stores/useStudioStore';
import {
  operationAuthoring,
  operationFieldValue,
  planOperationChange,
  planPristineOperationChange,
  type OperationChangePlan,
  type OperationStarter,
} from '../workflow/operationAuthoring';
import { requestOperationStarter } from '../workflow/operationStarterRequest';
import { commitOperationGraph, operationGraphSignature } from '../workflow/operationGraphTransaction';
import {
  groupWorkflowModels,
  workflowChoices,
  workflowModelMatchesQuery,
  workflowTaskLabel,
  type WorkflowChoice,
} from '../workflow/workflowChoices';
import { operationOwnsModel, type OperationContract } from '../workflow/operationContracts';
import { rememberTaskModel } from '../workflow/taskModelPreferences';
import { ModiffButton, ModiffDialog, ModiffDisclosure, ModiffIconButton, ModiffSearchInput } from '../ui';
import { formatRequestError, RequestError } from '../utils/requestJson';
import { visualOperationOwnerId } from '../workflow/visualOperationGroups';

type Review = {
  plan: OperationChangePlan;
  context: WorkflowOperationContext;
  signature: string;
  choice: WorkflowChoice;
  restoreDefaults?: boolean;
};

function choiceLabel(choice: WorkflowChoice) {
  const repositoryParts = (choice.repo || '').split('/');
  return choice.label || repositoryParts[repositoryParts.length - 1] || choice.pipeline;
}

/** Resolve the same immutable provider route before classifying its internal connections. */
async function requestImageStageBaseline(
  node: CustomNodeType,
  operation: OperationContract,
  operations: OperationContract[],
  signal: AbortSignal,
) {
  const { pipeline, execution_profile_id: profile, model_id: model, revision: pin } = node.data.params;
  const profileId = operationFieldValue(profile);
  const repository = operationFieldValue(model);
  const revision = operationFieldValue(pin);
  if (
    pipeline?.type !== 'image_diffusion_pipeline' ||
    pipeline.display !== 'output' ||
    profile?.isConnected ||
    model?.isConnected ||
    pin?.isConnected ||
    !operation.task ||
    typeof profileId !== 'string' ||
    !profileId ||
    !repository ||
    typeof repository !== 'object' ||
    !('source' in repository) ||
    repository.source !== 'hub' ||
    !('value' in repository) ||
    typeof repository.value !== 'string' ||
    typeof revision !== 'string' ||
    !/^[0-9a-f]{40}$/u.test(revision)
  )
    return null;

  try {
    const source = await requestOperationStarter(
      operation.pipelineClass,
      operation.task,
      operations,
      signal,
      profileId,
      undefined,
      repository.value,
    );
    const owner = source.nodes.find(({ operation: candidate }) => operationOwnsModel(candidate));
    return operationFieldValue(owner?.node.params.revision) === revision ? source : null;
  } catch (error) {
    // A retired selection can still be changed. Its family baseline keeps the
    // ordinary connection review without classifying an unverified old route.
    if (error instanceof RequestError && error.kind === 'http' && error.status === 400) return null;
    throw error;
  }
}

/** Model-first authoring over the existing ordinary/Block graph transaction. */
export default function OperationModelPicker({
  node,
  value,
  disabled,
  taskControls,
  actions,
}: {
  node: CustomNodeType;
  taskControls?: ReactNode;
  actions?: ReactNode;
  value: string;
  disabled?: boolean;
}) {
  const hint = operationAuthoring(node)!;
  const support = useNodesStore((s) => s.pipelineSupport);
  const models = useNodesStore((s) => s.studioModelCapabilities);
  const descriptors = useNodesStore((s) => s.workflowModelDescriptors);
  const cache = useNodesStore((s) => s.hfCache);
  const local = useNodesStore((s) => s.localModels);
  const diagnostics = useNodesStore((s) => s.modelCacheDiagnostics);
  const operations = useNodesStore((s) => s.operationContracts);
  const workflow = useStudioStore((s) => s.activeWorkflowTabId);
  const resourceMode = useStudioStore((s) => s.form.resourceMode);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [installed, setInstalled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const pending = useRef<AbortController | null>(null);
  const choices = useMemo(
    () =>
      workflowChoices(support, models, cache, local, diagnostics, descriptors).filter(
        (c) => c.task === hint.operation.task && c.repo && c.profileId,
      ),
    [support, models, cache, local, diagnostics, descriptors, hint.operation.task],
  );
  const profile = operationFieldValue(node.data.params.execution_profile_id);
  const variant = operationFieldValue(node.data.params.reviewed_variant);
  const effective = typeof variant === 'string' && variant.trim() ? variant.trim() : value;
  const matching = choices.filter((c) => c.repo === effective && c.pipeline === hint.operation.pipelineClass);
  const current = matching.find((c) => c.profileId === profile) ?? (matching.length === 1 ? matching[0] : undefined);
  const visible = choices.filter((c) => (!installed || c.cache?.runnable) && workflowModelMatchesQuery(c, query));

  useEffect(() => {
    setOpen(false);
    return () => {
      pending.current?.abort();
    };
  }, [workflow, node.id, hint.operation.pipelineClass, hint.operation.task]);

  function close() {
    pending.current?.abort();
    pending.current = null;
    setBusy(false);
    setReview(null);
    setError(null);
    setOpen(false);
  }
  function apply(candidate: Review) {
    if (candidate.choice.evaluationOnly && useStudioStore.getState().form.resourceMode !== 'expert')
      throw new Error('Select Custom memory before choosing an evaluation model.');
    commitOperationGraph(
      candidate.plan.graph,
      candidate.context,
      candidate.signature,
      candidate.restoreDefaults ? 'Restore model defaults' : 'Change model',
    );
    // A model replacement may move or recreate Model Setup. Keep the
    // changed card reachable without changing the selection or layout.
    if (workflow && !candidate.restoreDefaults) {
      const owner = node.data.blockProjectionOwnerId ?? node.id;
      const live = useFlowStore.getState().nodes.filter((n) => !n.hidden && !n.parentId);
      const owners = live.filter(
        (n) => n.data.blockInstanceV2 && visualOperationStageKind(n.data.blockInstanceV2) === 'setup',
      );
      const target =
        live.find((n) => n.id === (candidate.plan.replacements[owner] ?? owner)) ??
        (node.data.blockProjectionOwnerId && owners.length === 1 ? owners[0] : undefined);
      if (target) {
        const now = Date.now();
        useSettingsStore.getState().setWorkflowFocusRequest({
          workflowTabId: workflow,
          nodeId: target.id,
          requestId: now,
          requestedAt: now,
          templateSource: true,
          viewportOnly: true,
        });
      }
    }
    useStudioStore.getState().saveActiveWorkflowTab(true);
    if (!candidate.restoreDefaults && candidate.choice.profileId)
      rememberTaskModel(candidate.choice.task, candidate.choice.profileId);
    close();
  }
  async function choose(choice: WorkflowChoice, restoreDefaults = false) {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    const context = captureWorkflowOperationContext();
    const snapshot = useFlowStore.getState().toObject();
    const signature = operationGraphSignature(snapshot);
    setBusy(true);
    setError(null);
    setReview(null);
    try {
      if (choice.evaluationOnly && useStudioStore.getState().form.resourceMode !== 'expert')
        throw new Error('Select Custom memory before choosing an evaluation model.');
      const starter = await requestOperationStarter(
        choice.pipeline,
        choice.task,
        operations,
        controller.signal,
        choice.profileId,
        choice.authoringRecipeId,
      );
      if (controller.signal.aborted) return;
      assertWorkflowOperationContext(context, { includeForm: false });
      const ownerId = visualOperationOwnerId(
        snapshot,
        node.data.blockProjectionNodeId ?? node.id,
        node.data.blockProjectionOwnerId,
      );
      const visualOwner = ownerId !== (node.data.blockProjectionNodeId ?? node.id);
      let baseline: OperationStarter | null = null;
      if (!node.data.blockProjectionOwnerId || visualOwner) {
        if (visualOwner)
          baseline = await requestImageStageBaseline(node, hint.operation, operations, controller.signal);
        baseline ??= await requestOperationStarter(
          hint.operation.pipelineClass,
          hint.operation.task!,
          operations,
          controller.signal,
        );
      }
      if (controller.signal.aborted) return;
      const plan =
        node.data.blockProjectionOwnerId && !visualOwner
          ? (await import('../workflow/operationLegacyBlockChange')).planOwnerBlockOperationChange(
              snapshot,
              node.data.blockProjectionOwnerId,
              node.data.blockProjectionNodeId ?? node.id,
              starter,
              { replaceModel: !restoreDefaults, restoreDefaults, layoutReferenceContext },
            )
          : (!visualOwner &&
              !restoreDefaults &&
              baseline &&
              planPristineOperationChange(snapshot, ownerId, baseline, starter)) ||
            planOperationChange(snapshot, ownerId, starter, {
              replaceModel: !restoreDefaults,
              restoreDefaults,
              baseline,
              layoutReferenceContext,
            });
      if (controller.signal.aborted) return;
      assertWorkflowOperationContext(context, { includeForm: false });
      if (operationGraphSignature(useFlowStore.getState().toObject()) !== signature)
        throw new Error('The workflow changed. Select the model again.');
      const candidate = { plan, context, signature, choice, restoreDefaults };
      // A reusable Block owns a saved public contract. Preview its model substitution
      // even when the smaller interface leaves every current value compatible.
      const switchingReusableBlock = !restoreDefaults && node.data.blockProjectionOwnerId && !visualOwner;
      if (plan.review.required || switchingReusableBlock) setReview(candidate);
      else apply(candidate);
    } catch (e) {
      if (!controller.signal.aborted) setError(formatRequestError(e, 'Could not change this model.'));
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setBusy(false);
      }
    }
  }

  const reviewFooter = review ? (
    <section
      className="flex max-h-[calc(52dvh-2rem)] w-full flex-col gap-2"
      aria-label="Review model selection"
      data-testid="model-selection-review"
    >
      <div className="min-h-0 space-y-2 overflow-y-auto overscroll-contain px-1">
        <div>
          <p className="font-semibold text-modiff-text">Review selection</p>
          <p className="text-sm text-modiff-subtle-text">
            Apply {choiceLabel(review.choice)} to this workflow, or keep the current model.
          </p>
        </div>
        {review.plan.review.changes.length ? (
          <ModiffDisclosure
            label={`What will change (${review.plan.review.changes.length})`}
            buttonClassName="px-0 py-1 text-sm"
            panelClassName="pt-1"
          >
            <ul className="list-inside list-disc text-sm text-modiff-subtle-text">
              {review.plan.review.changes.map((message, index) => (
                <li key={index}>{message}</li>
              ))}
            </ul>
          </ModiffDisclosure>
        ) : null}
        {review.plan.review.preserved.length ? (
          <ModiffDisclosure
            label={`Values and connections kept (${review.plan.review.preserved.length})`}
            buttonClassName="px-0 py-1 text-sm"
            panelClassName="pt-1"
          >
            <ul className="list-inside list-disc text-sm text-modiff-subtle-text">
              {review.plan.review.preserved.map((message, index) => (
                <li key={index}>{message}</li>
              ))}
            </ul>
          </ModiffDisclosure>
        ) : null}
        {review.plan.review.attention.length ? (
          <ModiffDisclosure
            key={review.choice.id}
            defaultOpen
            label={`Needs attention (${review.plan.review.attention.length})`}
            buttonClassName="px-0 py-1 text-sm"
            panelClassName="pt-1"
          >
            <ul className="list-inside list-disc text-sm text-modiff-subtle-text">
              {review.plan.review.attention.map((message, index) => (
                <li key={index}>{message}</li>
              ))}
            </ul>
          </ModiffDisclosure>
        ) : null}
      </div>
      <div className="flex shrink-0 flex-wrap justify-end gap-2">
        <ModiffButton onClick={() => setReview(null)}>Keep current model</ModiffButton>
        <ModiffButton
          tone="primary"
          onClick={() => {
            try {
              apply(review);
            } catch (e) {
              setError(formatRequestError(e, 'Could not apply the model change.'));
            }
          }}
        >
          Apply model change
        </ModiffButton>
      </div>
    </section>
  ) : undefined;

  const selectedName = current ? choiceLabel(current) : effective || 'Choose model';
  return (
    <>
      <div
        className="nodrag nowheel flex min-w-0 flex-wrap items-center gap-1"
        role="group"
        aria-label="Model selection"
      >
        <ModiffButton
          aria-label="Choose model"
          data-run-picker="model"
          aria-haspopup="dialog"
          aria-description={selectedName}
          className="!h-auto min-h-12 min-w-0 flex-1 py-2 gap-2 border-hf-yellow/50 bg-modiff-panel text-left hover:border-hf-yellow"
          align="left"
          disabled={disabled}
          onClick={() => setOpen(true)}
          title={value && value !== selectedName ? `${selectedName} · ${value}` : selectedName}
        >
          <span className="min-w-0 flex-1">
            <span className="block text-modiff-metadata font-semibold leading-none text-hf-yellow">Model</span>
            <span className="block truncate text-modiff-control font-semibold">{selectedName}</span>
            {effective && effective.split('/').pop() !== selectedName && (
              <span className="block truncate text-xs text-modiff-subtle-text" title={effective}>
                {effective.split('/').pop()}
              </span>
            )}
          </span>
          <ChevronsUpDown size={16} aria-hidden="true" className="shrink-0 text-hf-yellow" />
        </ModiffButton>
        {current &&
        operations.some(
          (o) =>
            o.pipelineClass === hint.operation.pipelineClass &&
            o.task === hint.operation.task &&
            !operationOwnsModel(o),
        ) ? (
          <ModiffIconButton
            size="dense"
            label="Restore model defaults"
            disabled={disabled || busy}
            onClick={() => {
              setOpen(true);
              void choose(current, true);
            }}
            title="Restore model defaults for unconnected prompts and generation controls. You can undo this change."
          >
            <RotateCcw size={16} aria-hidden="true" />
          </ModiffIconButton>
        ) : null}
        {actions}
      </div>
      {open ? (
        <ModiffDialog
          open
          onClose={close}
          title="Choose model"
          panelClassName="max-w-3xl [&>footer]:max-h-[52dvh]"
          footer={reviewFooter}
        >
          <div className="space-y-3">
            <p className="text-sm text-modiff-subtle-text">
              {effective ? (
                <>
                  Current model · <strong className="break-all">{effective}</strong>
                </>
              ) : (
                <>Choose a model for {workflowTaskLabel(hint.operation.task ?? '')}</>
              )}
            </p>
            {taskControls}
            {resourceMode !== 'expert' && choices.some((choice) => choice.evaluationOnly) ? (
              <div className="flex flex-wrap items-center gap-2 text-sm text-modiff-subtle-text">
                <p>Some models require Custom memory. Switching does not select a model or run the workflow.</p>
                <ModiffButton
                  disabled={busy}
                  onClick={() => {
                    const studio = useStudioStore.getState();
                    if (studio.activeWorkflowTabId !== workflow) return;
                    studio.updateForm({ resourceMode: 'expert' });
                    setReview(null);
                    setError(null);
                  }}
                >
                  Use Custom memory
                </ModiffButton>
              </div>
            ) : null}
            <ModiffSearchInput
              data-autofocus
              aria-label="Search compatible models"
              placeholder="Search by model or repository"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onClear={() => setQuery('')}
            />
            <div className="flex gap-2">
              <ModiffButton tone={installed ? 'secondary' : 'primary'} onClick={() => setInstalled(false)}>
                All supported
              </ModiffButton>
              <ModiffButton tone={installed ? 'primary' : 'secondary'} onClick={() => setInstalled(true)}>
                Downloaded
              </ModiffButton>
            </div>
            {error ? <p role="alert">{error}</p> : null}
            {busy ? <p role="status">Updating model and node contracts…</p> : null}
            <div
              className="grid max-h-[min(24rem,50dvh)] gap-2 overflow-y-auto overscroll-contain pr-1"
              aria-label="Compatible models"
            >
              {groupWorkflowModels(visible, current?.id).map(({ id, primary: choice, routes }) => (
                <div
                  key={id}
                  className="overflow-hidden rounded-modiff-panel border border-modiff-border bg-modiff-panel"
                >
                  <ModiffButton
                    aria-pressed={review?.choice.id === choice.id || (!review && current?.id === choice.id)}
                    className="h-auto w-full flex-wrap gap-2 rounded-none p-3"
                    align="left"
                    disabled={busy || (choice.evaluationOnly && resourceMode !== 'expert')}
                    onClick={() => void choose(choice)}
                    tone={review?.choice.id === choice.id ? 'primary' : 'ghost'}
                  >
                    <span className="min-w-0 flex-1 basis-52">
                      <span className="block font-semibold">{choiceLabel(choice)}</span>
                      <span className="block break-all text-sm text-modiff-subtle-text">{choice.repo}</span>
                    </span>
                    <span className="ml-auto flex shrink-0 flex-col items-end gap-1 text-xs text-modiff-subtle-text">
                      {choice.cache?.runnable ? (
                        <span className="rounded-modiff-compact bg-modiff-selected-surface px-2 py-1 text-hf-yellow">
                          Downloaded
                        </span>
                      ) : (
                        <span>Setup needed</span>
                      )}
                      <span>{choice.support.decomposition === 'stages' ? 'Editable nodes' : 'Whole pipeline'}</span>
                      {choice.evaluationOnly ? (
                        <span>
                          {resourceMode === 'expert' ? 'Evaluation · Custom memory' : 'Custom memory required'}
                        </span>
                      ) : null}
                      {choice.support.dependencies === 'blocked' ? <span>Runtime setup required</span> : null}
                    </span>
                  </ModiffButton>
                  {routes.length > 1 ? (
                    <ModiffDisclosure
                      label={
                        <span className="flex items-center justify-between gap-2">
                          <span>Other implementations</span>
                          <span className="text-modiff-subtle-text">{routes.length - 1}</span>
                        </span>
                      }
                      className="border-t border-modiff-border"
                      buttonClassName="rounded-none px-3 py-2 text-xs"
                      panelClassName="grid gap-1 border-t border-modiff-border bg-modiff-bg/40 p-2"
                    >
                      {routes.slice(1).map((route) => (
                        <ModiffButton
                          key={route.id}
                          aria-pressed={review?.choice.id === route.id}
                          align="left"
                          className="h-auto w-full justify-between px-2 py-2"
                          disabled={busy || (route.evaluationOnly && resourceMode !== 'expert')}
                          onClick={() => void choose(route)}
                          tone={review?.choice.id === route.id ? 'primary' : 'ghost'}
                        >
                          <span>{route.support.decomposition === 'stages' ? 'Editable nodes' : 'Whole pipeline'}</span>
                          <span className="min-w-0 break-words text-xs text-modiff-subtle-text">
                            {choiceLabel(route)} · {route.pipeline} · {route.profileId}
                          </span>
                        </ModiffButton>
                      ))}
                    </ModiffDisclosure>
                  ) : null}
                </div>
              ))}
              {!visible.length ? (
                <div role="status" className="grid justify-items-start gap-2">
                  <p>No compatible models match these filters.</p>
                  <ModiffButton
                    onClick={() => {
                      setInstalled(false);
                      setQuery('');
                    }}
                  >
                    Clear filters
                  </ModiffButton>
                </div>
              ) : null}
            </div>
          </div>
        </ModiffDialog>
      ) : null}
    </>
  );
}
