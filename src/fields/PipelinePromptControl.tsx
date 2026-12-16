import { useMemo, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { useFlowStore } from '../stores/useFlowStore';
import { useNodesStore } from '../stores/useNodeStore';
import { ModiffButton, ModiffDialog, ModiffDisclosure } from '../ui';
import { captionProvider } from '../studio/pipelinePromptPreview';
import { applyCaption, captionPolicies, prepareCaption, restoreCaption } from '../studio/pipelinePromptRun';
import { useModelUsageTermsGate } from '../studio/useModelUsageTerms';
import { TemplateUsageTermsDialog } from '../components/TemplateUsageTermsDialog';
import { useStudioStore } from '../stores/useStudioStore';
import {
  useCaptionSession,
  updateCaptionSession,
  runSuggestion,
  stopSuggestion,
  captionError,
} from '../stores/useCaptionSession';
import { captionSummary, type Guide } from './captionGuide';

function ReviewText({ label, text, guide }: { label: string; text: string; guide: Guide }) {
  const summary = captionSummary(guide, text);
  let formatted = text;
  if (text.trimStart().startsWith('{')) {
    try {
      formatted = JSON.stringify(JSON.parse(text), null, 2);
    } catch {
      /* Plain text is preserved. */
    }
  }
  const full =
    formatted === text ? (
      <p className="max-h-56 overflow-y-auto whitespace-pre-wrap break-words">{text}</p>
    ) : (
      <pre className="max-h-56 overflow-y-auto text-sm break-words whitespace-pre-wrap">{formatted}</pre>
    );
  return (
    <section className="min-w-0 space-y-2 rounded-modiff-panel border border-modiff-border bg-modiff-bg p-3">
      <h3 className="font-semibold">{label}</h3>
      {summary ? (
        <>
          <p className="break-words">{summary}</p>
          <ModiffDisclosure label={label + ' · Full caption'}>{full}</ModiffDisclosure>
        </>
      ) : (
        full
      )}
    </section>
  );
}

export function PipelinePromptControl({
  nodeId,
  guide,
  disabled,
}: {
  nodeId: string;
  guide: Guide;
  disabled?: boolean;
}) {
  const registry = useNodesStore((s) => s.nodesRegistry);
  const owner = useFlowStore((s) => s.nodes.find((n) => n.id === nodeId)?.data);
  const provider = useMemo(() => captionProvider(registry, owner), [registry, owner]);
  const tabId = useStudioStore((s) => s.activeWorkflowTabId);
  const custom = useStudioStore((s) => s.form.resourceMode === 'expert');
  const key = JSON.stringify([tabId, nodeId]);
  const [openKey, setOpenKey] = useState('');
  const terms = useModelUsageTermsGate();
  const open = openKey === key;
  const { request, job, busy, stopping, progress, proposal, error } = useCaptionSession((s) => s.get(key)) ?? {};
  const prompt = owner?.params.prompt;
  const canRestore =
    !!prompt?.promptBeforeEnhancement && !prompt.isConnected && prompt.promptBeforeEnhancement.applied === prompt.value;

  if (!provider && !canRestore && !request) return null;
  const label = provider?.declaration.label ?? request?.provider.declaration.label;
  const prepare = () => {
    try {
      updateCaptionSession(key, { request: prepareCaption(nodeId), error: '' });
    } catch (e) {
      updateCaptionSession(key, { error: captionError(e) });
    }
  };
  const show = () => {
    if (!request && !busy && custom) prepare();
    setOpenKey(key);
  };
  const chooseCustomMemory = () => {
    const studio = useStudioStore.getState();
    if (studio.activeWorkflowTabId !== tabId) return;
    studio.updateForm({ resourceMode: 'expert' });
    if (!request) prepare();
  };
  const reset = () => {
    setOpenKey('');
    updateCaptionSession(key);
  };
  const change = (restore: boolean) => {
    try {
      if (restore) restoreCaption(nodeId);
      else if (request && proposal) applyCaption(request, proposal);
      reset();
    } catch (e) {
      updateCaptionSession(key, { error: captionError(e) });
      setOpenKey(key);
    }
  };
  return (
    <>
      {label && (
        <ModiffButton disabled={disabled && !busy} onClick={show}>
          <Sparkles size={14} aria-hidden="true" />
          {label}
          {busy ? '…' : proposal ? ' · Review' : ''}
        </ModiffButton>
      )}
      {canRestore && (
        <ModiffButton tone="ghost" disabled={busy || disabled} onClick={() => change(true)}>
          Restore original
        </ModiffButton>
      )}
      {open && terms.pending && (
        <TemplateUsageTermsDialog
          open
          action="run"
          policies={terms.pending.policies}
          onConfirm={terms.confirm}
          onCancel={terms.cancel}
        />
      )}
      {open && !terms.pending && (
        <ModiffDialog
          open
          title={label ?? 'Original prompt'}
          onClose={() => (busy ? setOpenKey('') : reset())}
          testId="pipeline-prompt-preview"
          bodyClassName="space-y-3 p-4 text-modiff-text"
          footer={
            <div className="flex flex-wrap justify-end gap-2">
              <ModiffButton onClick={() => (busy ? setOpenKey('') : reset())}>{busy ? 'Hide' : 'Cancel'}</ModiffButton>
              {busy && (
                <ModiffButton disabled={!job || stopping} onClick={() => void stopSuggestion(key)}>
                  Stop preview
                </ModiffButton>
              )}
              {!custom && !busy && (
                <ModiffButton tone="primary" onClick={chooseCustomMemory}>
                  Use Custom memory
                </ModiffButton>
              )}
              {custom && request && !busy && (
                <ModiffButton
                  tone={proposal ? 'ghost' : 'primary'}
                  disabled={disabled}
                  onClick={() => terms.request('run', job ? [] : captionPolicies(request), () => runSuggestion(key))}
                >
                  {job ? 'Check status' : proposal ? 'Regenerate' : 'Preview'}
                </ModiffButton>
              )}
              {custom && proposal && !busy && (
                <ModiffButton tone="primary" disabled={disabled} onClick={() => change(false)}>
                  Apply prompt
                </ModiffButton>
              )}
            </div>
          }
        >
          {!custom && !busy && (
            <p className="text-sm">
              This prompt tool needs Custom memory. Switch here or choose <strong>Memory policy → Custom</strong> in the
              top bar. Preview will use your settings in Model Setup. Switching alone runs nothing.
            </p>
          )}
          {custom && request && (
            <>
              <p className="text-sm text-modiff-subtle-text">
                Preview uses the local model
                {request.references
                  ? ' and ' + request.references + ' connected ' + (request.references === 1 ? 'image' : 'images')
                  : ''}{' '}
                to suggest a prompt. You decide whether to apply it. Run the image separately.
              </p>
              <ReviewText label="Original prompt" text={request.prompt} guide={guide} />
              {proposal && <ReviewText label="Suggested prompt" text={proposal} guide={guide} />}
              <p className="text-xs text-modiff-subtle-text">
                Prompt seed {request.seed} · Regenerate changes only this seed.
              </p>
            </>
          )}
          {busy && <p role="status">{progress}</p>}
          {error && (
            <p role="alert" className="text-sm break-words text-modiff-invalid">
              {error}
            </p>
          )}
        </ModiffDialog>
      )}
    </>
  );
}
