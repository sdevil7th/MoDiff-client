import { useEffect, useRef, useState } from 'react';
import config from '../../app.config';
import { useAttentionVerificationStore } from '../stores/useAttentionVerificationStore';
import { useFlowStore } from '../stores/useFlowStore';
import { useStudioStore } from '../stores/useStudioStore';
import { useSettingsStore } from '../stores/useSettingsStore';
import { coerceTask, useTaskStore, type SessionRun } from '../stores/useTaskStore';
import type { StudioOutput } from '../studio/types';
import { sanitizeImageArtifactUrl } from '../utils/imageArtifacts';
import { imageUrlLightboxOpener } from '../utils/mediaViewer';
import { runtimeProgressTarget } from '../studio/userBlocks';
import { recipeAttentionChoices } from '../studio/runtimeOptions';
import { recipeAttentionSizes } from './recipeAttentionSizes';
import {
  attentionSummary,
  attentionAdvice,
  attentionChange,
  observedProviderName,
  previousAttentionRun,
  readAttentionObservations,
  readAttentionProbe,
  singleAttentionOwnerMatches,
  type AttentionProbe,
} from '../studio/attentionEvidence';
import {
  FieldFrame,
  ImageFrame,
  ProgressBar,
  ModiffButton,
  ModiffDisclosure,
  ModiffFieldShell,
  ModiffSelect,
  type ModiffSelectOption,
} from '../ui';
import { formatRequestError, requestJson } from '../utils/requestJson';

function AttentionDeviceCheck({ device, requested }: { device?: string; requested: string }) {
  const [result, setResult] = useState<AttentionProbe | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const requiredCases = result?.cases.filter((row) => row.requested === requested);
  const refused =
    requested !== 'auto' && requiredCases?.length && requiredCases.every((row) => row.status !== 'passed')
      ? requiredCases[0]
      : undefined;
  useEffect(() => () => pending.current?.abort(), []);
  const check = async () => {
    if (!device || pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError('');
    setResult(null);
    try {
      const response = await requestJson(config.serverAddress + '/runtime/attention-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ device }),
        timeoutMs: 60000,
        signal: controller.signal,
        parse: readAttentionProbe,
      });
      if (!controller.signal.aborted) setResult(response);
    } catch (cause) {
      if (!controller.signal.aborted) setError(formatRequestError(cause, 'Could not check this device.'));
    } finally {
      if (!controller.signal.aborted) setBusy(false);
      pending.current = null;
    }
  };
  return (
    <div className="grid min-w-0 gap-1">
      {refused && (
        <p role="status" className="break-words text-xs text-modiff-warning">
          Device check could not verify {observedProviderName(requested)}. {refused.reason}
        </p>
      )}
      <ModiffButton
        size="dense"
        tone="ghost"
        className="justify-self-start"
        disabled={busy || !device}
        title={!device ? 'Choose a device to check its worker.' : undefined}
        onClick={() => void check()}
      >
        {busy ? 'Checking device…' : 'Check this device'}
      </ModiffButton>
      {error && (
        <p role="status" className="break-words text-xs text-modiff-warning">
          {error}
        </p>
      )}
      {result && (
        <>
          <p role="status" className="break-words text-xs">
            {attentionAdvice(result, requested)}
          </p>
          <ModiffDisclosure defaultOpen label={result.deviceName + ' · device check'} panelClassName="grid gap-2 p-2">
            <p className="text-xs text-modiff-subtle-text">
              Small {result.dtype} attention operations in the execution worker.
            </p>
            {result.cases.map((row) => (
              <div key={row.requested + String(row.masked)} className="grid gap-0.5 text-xs">
                <strong>
                  {observedProviderName(row.requested)} · {row.masked ? 'masked' : 'unmasked'}
                </strong>
                <span>
                  {row.status === 'passed'
                    ? row.providers.map(observedProviderName).join(' + ') || 'Kernel unverified'
                    : row.status}
                  {row.matchesMath === true
                    ? ' · matches math reference'
                    : row.matchesMath === false
                      ? ' · differs from math reference'
                      : ''}
                </span>
                {row.reason && <span className="break-words text-modiff-subtle-text">{row.reason}</span>}
              </div>
            ))}
          </ModiffDisclosure>
        </>
      )}
    </div>
  );
}

function RunResources({ run }: { run: SessionRun }) {
  const host = run.hostResources;
  const metrics: [string, number | undefined][] = [
    ['Peak device allocation', run.peakAcceleratorBytes],
    ['Peak device reservation', run.peakReservedBytes],
    ['Available RAM at start', host?.physicalAvailableStartBytes],
    ['Available RAM at end', host?.physicalAvailableEndBytes],
    ['Available commit at start', host?.commitAvailableStartBytes],
    ['Available commit at end', host?.commitAvailableEndBytes],
    ['Process I/O read', host?.processReadBytesDelta],
  ];
  return (
    <>
      {metrics.map(
        ([label, bytes]) =>
          typeof bytes === 'number' && (
            <span key={label}>
              {label} {(bytes / 1024 ** 3).toFixed(2)} GiB
            </span>
          ),
      )}
    </>
  );
}

const phaseLabels = new Map([
  ['component_loading', 'Loading components'],
  ['shard_loading', 'Loading shards'],
  ['component_placement', 'Placing components'],
  ['denoising', 'Sampling'],
]);

function RunPhaseTimings({ run }: { run: SessionRun }) {
  return Object.entries(run.phase_timings ?? {}).map(([phase, seconds]) => (
    <span className="break-words" key={phase}>
      {phaseLabels.get(phase) ?? phase.replace(/[_-]+/g, ' ').replace(/^./, (c) => c.toUpperCase())} ·{' '}
      {seconds.toFixed(1)} s
    </span>
  ));
}

function ComparisonResult({ label, run, output }: { label: string; run: SessionRun; output: StudioOutput }) {
  const candidate =
    output.displayType === 'image' || output.displayType === 'image_collection'
      ? sanitizeImageArtifactUrl(output.url)
      : null;
  const src =
    candidate &&
    (candidate.startsWith('data:image/') ||
      new URL(candidate, config.serverAddress).origin === new URL(config.serverAddress).origin)
      ? candidate
      : null;
  return (
    <figure className="grid min-w-0 content-start gap-1">
      <figcaption className="font-semibold">{label}</figcaption>
      {src && (
        <ImageFrame
          src={src}
          alt={label + ' · ' + (output.prompt || output.id)}
          aspectRatio="1 / 1"
          actionLabel={'Open ' + label.toLowerCase() + ' image'}
          onClick={() => useSettingsStore.getState().setLightboxOpener(imageUrlLightboxOpener([src]))}
        />
      )}
      <span className="break-words">{attentionSummary(run.attentionObservations)}</span>
      <span>
        {typeof run.durationMs === 'number' ? (run.durationMs / 1000).toFixed(1) + ' s elapsed' : 'Elapsed unavailable'}
      </span>
      <RunResources run={run} />
      <RunPhaseTimings run={run} />
    </figure>
  );
}

function RunDifference({ before, current }: { before: SessionRun; current: SessionRun }) {
  const changes = attentionChange(before, current);
  const a = before.peakAcceleratorBytes,
    b = current.peakAcceleratorBytes;
  if (!changes.length) return null;
  return (
    <div className="grid min-w-0 gap-1">
      {a && b && a > 0 && b > 0 && Number.isFinite(a) && Number.isFinite(b) ? (
        <>
          <span>Peak device allocation</span>
          {[a, b].map((value, index) => {
            const label = index ? 'Current' : 'Previous';
            return (
              <div key={label} className="grid gap-1">
                <div className="flex flex-wrap justify-between gap-1">
                  {label}
                  <strong>{(value / 2 ** 30).toFixed(2)} GiB</strong>
                </div>
                <div aria-hidden="true">
                  <ProgressBar value={(value * 100) / Math.max(a, b)} tone={index ? 'success' : 'default'} />
                </div>
              </div>
            );
          })}
        </>
      ) : null}
      <strong>{changes.join(' · ')}</strong>
    </div>
  );
}

function AttentionLastRun({ nodeId }: { nodeId: string }) {
  const tabId = useStudioStore((state) => state.activeWorkflowTabId);
  const arm = useAttentionVerificationStore((state) => (tabId ? state.armed[tabId] : undefined));
  const run = useTaskStore((state) =>
    tabId
      ? state.sessionRuns.find(
          (entry) =>
            entry.workflow_tab_id === tabId &&
            (entry.status === 'completed' || entry.status === 'failed' || entry.status === 'cancelled'),
        )
      : undefined,
  );
  const [error, setError] = useState('');
  const view = async (id: string) => {
    setError('');
    if (!run?.attentionObservations || run.peakAcceleratorBytes === undefined) {
      try {
        const record = await requestJson<{ task?: unknown }>(config.serverAddress + '/runs/' + encodeURIComponent(id));
        const saved = coerceTask(record?.task);
        if (saved?.task_id === id && run) useTaskStore.getState().recordTaskSnapshot({ ...run, ...saved }, run.status);
      } catch (cause) {
        setError(formatRequestError(cause, 'Could not read the run record.'));
      }
    }
  };
  const rows = run?.attentionObservations;
  const matches = useFlowStore(
    (state) =>
      !!rows?.length &&
      singleAttentionOwnerMatches(
        nodeId,
        run?.workflow_snapshot,
        state.nodes,
        state.edges,
        rows.map((row) => runtimeProgressTarget(state.nodes, row.nodeId)),
      ),
  );
  const [compareTask, setCompareTask] = useState<string | undefined>();
  const previous =
    run && run.task_id === compareTask
      ? previousAttentionRun(run, useTaskStore.getState().sessionRuns, useStudioStore.getState().outputs)
      : undefined;
  return (
    <div className="grid min-w-0 gap-1">
      <p aria-live="polite" className="break-words text-xs text-modiff-subtle-text">
        {run ? 'Last workflow run · ' : ''}
        {run?.status === 'failed' || run?.status === 'cancelled'
          ? 'Run ' + run.status
          : rows?.length && !matches
            ? 'Workflow trace available in Run details'
            : attentionSummary(rows)}
      </p>
      <div className="flex flex-wrap gap-1">
        <ModiffButton
          size="dense"
          tone="ghost"
          disabled={!tabId}
          aria-pressed={!!arm}
          onClick={() => tabId && useAttentionVerificationStore.getState().toggle(tabId)}
        >
          {arm ? 'Verification armed' : 'Verify on next run'}
        </ModiffButton>
      </div>
      {run?.task_id && run.status === 'completed' && (
        <ModiffDisclosure
          label="Compare with previous run"
          onOpenChange={(open) => setCompareTask(open ? run.task_id : undefined)}
          panelClassName="grid min-w-0 gap-1 p-2 text-xs"
        >
          {previous ? (
            <>
              <RunDifference before={previous.priorRun} current={run} />
              <span className="break-all">Previous run {previous.priorRun.task_id}</span>
              <div className="grid min-w-0 grid-cols-2 gap-2">
                <ComparisonResult label="Previous output" run={previous.priorRun} output={previous.priorOutput} />
                <ComparisonResult label="Current output" run={run} output={previous.currentOutput} />
              </div>
              <span>Matching submitted graph settings apart from attention. Cache warmth can affect timing.</span>
            </>
          ) : (
            <span>No earlier traced run with matching saved inputs in this workflow’s session history.</span>
          )}
        </ModiffDisclosure>
      )}
      {run?.task_id && (
        <ModiffDisclosure
          key={run.task_id}
          label="Run details"
          onOpenChange={(open) => {
            if (open && run.task_id) void view(run.task_id);
          }}
          panelClassName="grid min-w-0 gap-1 px-2 py-1 text-xs"
        >
          <span className="break-all">Run {run.task_id}</span>
          {run.status === 'failed' && (
            <p>
              {run.message ?? run.error ?? 'Run failed.'} {run.recovery_hint}
            </p>
          )}
          {typeof run.durationMs === 'number' && <span>Elapsed {(run.durationMs / 1000).toFixed(1)} s</span>}
          {run.measuredDevice && <span>Execution device {run.measuredDevice}</span>}
          <RunResources run={run} />
          <RunPhaseTimings run={run} />
          {!rows?.length && <span>Exact kernel unverified.</span>}
          {rows?.map((row, i) => (
            <div key={row.nodeId + row.component + i} className="min-w-0 break-words">
              <strong>
                Denoiser
                {row.component &&
                  row.component !== 'denoiser' &&
                  ' · ' +
                    (row.component === 'unet' ? 'U-Net' : row.component[0]!.toUpperCase() + row.component.slice(1))}
              </strong>
              <p>
                Requested {observedProviderName(row.requested)}. {attentionSummary([row])}.
              </p>
              <ModiffDisclosure label="Execution node ID" panelClassName="px-2 py-1">
                <code className="break-all">{row.nodeId}</code>
              </ModiffDisclosure>
              {row.sourceTaskId && <SourceAttentionRun taskId={row.sourceTaskId} />}
            </div>
          ))}
          {error && <p role="status">{error}</p>}
        </ModiffDisclosure>
      )}
    </div>
  );
}

function SourceAttentionRun({ taskId }: { taskId: string }) {
  const [summary, setSummary] = useState('');
  return (
    <ModiffDisclosure
      label={'Source run ' + taskId}
      panelClassName="px-2 text-xs"
      onOpenChange={(open) => {
        if (!open || summary) return;
        void requestJson<{ task?: { attentionObservations?: unknown } }>(
          config.serverAddress + '/runs/' + encodeURIComponent(taskId),
        )
          .then((data) => setSummary(attentionSummary(readAttentionObservations(data?.task?.attentionObservations))))
          .catch((error) => setSummary(formatRequestError(error, 'Could not read the source run.')));
      }}
    >
      {summary || 'Reading source run…'}
    </ModiffDisclosure>
  );
}

export default function AttentionField({
  id,
  nodeId,
  fieldKey,
  value,
  choices,
  onChange,
  disabled,
  device,
  sourceId,
  hidden,
}: {
  id: string;
  nodeId: string;
  fieldKey: string;
  value: string;
  choices: ModiffSelectOption[];
  onChange: (value: string) => void;
  disabled?: boolean;
  device?: string;
  sourceId?: string;
  hidden?: boolean;
}) {
  const [advanced, setAdvanced] = useState(false);
  const source = useFlowStore((state) => (sourceId ? state.nodes.find((node) => node.id === sourceId) : undefined));
  const tabId = useStudioStore((state) => state.activeWorkflowTabId);
  const sourceAttention =
    source?.data.module === 'modules.DiffusersRuntime' && source.data.action === 'DiffusersExecutionRecipe'
      ? source.data.params.attention_backend
      : undefined;
  const supplied =
    sourceAttention && !sourceAttention.isConnected && !sourceAttention.signal && !sourceAttention.dataSource
      ? (sourceAttention.value ?? sourceAttention.default)
      : undefined;
  const suppliedDevice = sourceAttention ? source?.data.params.device : undefined;
  const effectiveDevice = sourceId
    ? suppliedDevice && !suppliedDevice.isConnected && !suppliedDevice.dataSource && !suppliedDevice.signal
      ? (suppliedDevice.value ?? suppliedDevice.default)
      : undefined
    : device;
  const common = choices
    .filter((choice) => ['auto', 'inherit', '_native_flash'].includes(choice.value))
    .map((choice) =>
      choice.value === '_native_flash' ? { ...choice, label: 'Require PyTorch FlashAttention' } : choice,
    );
  const advancedChoices = choices.filter((choice) => !['auto', 'inherit'].includes(choice.value));
  const basicValue = common.some((choice) => choice.value === value) && !advanced ? value : 'choose_provider';
  return (
    <FieldFrame
      dataKey={fieldKey}
      hidden={hidden}
      className="grid min-w-0 gap-1 rounded-modiff-compact border border-l-2 border-modiff-border border-l-hf-yellow bg-modiff-bg p-2"
    >
      {sourceId ? (
        <div className="grid min-w-0 gap-1 text-xs">
          <strong>Attention</strong>
          <span>{typeof supplied === 'string' ? observedProviderName(supplied) : 'Supplied by connected recipe'}</span>
          <ModiffButton
            tone="ghost"
            size="dense"
            disabled={!source || !tabId}
            onClick={() => {
              if (tabId)
                useSettingsStore.getState().setWorkflowFocusRequest({
                  workflowTabId: tabId,
                  nodeId: sourceId,
                  requestId: Date.now(),
                  requestedAt: Date.now(),
                });
            }}
          >
            Edit connected recipe
          </ModiffButton>
        </div>
      ) : (
        <>
          <ModiffFieldShell htmlFor={id} label="Attention" layout="inline" className="flex min-w-0 items-center gap-2">
            <ModiffSelect
              id={id}
              aria-label="Attention"
              size="dense"
              disabled={disabled}
              className="min-w-0 flex-1"
              value={basicValue}
              options={[
                ...common,
                ...(advancedChoices.length ? [{ value: 'choose_provider', label: 'Choose exact provider…' }] : []),
              ]}
              onValueChange={(next) => {
                setAdvanced(next === 'choose_provider');
                if (next !== 'choose_provider') onChange(next);
              }}
            />
          </ModiffFieldShell>
          {basicValue === 'choose_provider' && (
            <ModiffFieldShell
              htmlFor={id + '-provider'}
              label="Exact provider"
              layout="inline"
              className="flex min-w-0 items-center gap-2"
            >
              <ModiffSelect
                id={id + '-provider'}
                aria-label="Exact attention provider"
                size="dense"
                disabled={disabled}
                className="min-w-0 flex-1"
                placeholder="Select provider"
                options={advancedChoices}
                value={advancedChoices.some((choice) => choice.value === value) ? value : ''}
                onValueChange={onChange}
              />
            </ModiffFieldShell>
          )}
          {value === 'auto' && (
            <p className="text-xs text-modiff-subtle-text">Let PyTorch choose a compatible provider.</p>
          )}
          {value === '_native_flash' && (
            <p className="text-xs text-modiff-subtle-text">Stops if the denoiser cannot use PyTorch FlashAttention.</p>
          )}
          {recipeAttentionChoices.includes(value) && (
            <p className="text-xs text-modiff-subtle-text">
              SD 1.5 text to image only · FP16 · {recipeAttentionSizes(value)} · no offload, adapters or compilation.
              Verify on next run.
            </p>
          )}
          {value === 'inherit' && (
            <p className="text-xs text-modiff-subtle-text">Uses the pipeline’s attention setting.</p>
          )}
          {value !== 'auto' &&
            value !== 'inherit' &&
            common.some((choice) => choice.value === 'auto' && !choice.disabled) && (
              <ModiffButton
                size="dense"
                tone="ghost"
                disabled={disabled}
                className="justify-self-start"
                onClick={() => {
                  setAdvanced(false);
                  onChange('auto');
                }}
              >
                Use Automatic
              </ModiffButton>
            )}
        </>
      )}
      <AttentionLastRun nodeId={nodeId} />
      <AttentionDeviceCheck
        key={typeof effectiveDevice === 'string' ? effectiveDevice : ''}
        device={typeof effectiveDevice === 'string' ? effectiveDevice : undefined}
        requested={sourceId && typeof supplied === 'string' ? supplied : value}
      />
    </FieldFrame>
  );
}
