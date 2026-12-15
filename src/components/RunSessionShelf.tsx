import { useContext, useEffect, useId, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  Clock3,
  DownloadCloud,
  LoaderCircle,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { useNodesStore } from '../stores/useNodeStore';
import { isTerminalTaskStatus, useTaskStore, type SessionRun } from '../stores/useTaskStore';
import { hasHfDownloadFailed, isHfDownloadActive, isHfDownloadComplete, recentDownloads } from '../studio/modelInstall';
import { ProgressBar } from '../ui/ProgressBar';
import { ModiffButton, ModiffIconButton, ModiffTooltip } from '../ui';
import { RunCompletionContext, closeRunCompletions, type ToastItem } from '../ui/snackbar';
import { cx } from '../utils/classNames';
import { formatRunDuration } from '../utils/formatExecutionTime';
import { ModelDownloadProgressCard } from './ModelDownloadProgressCard';
import {
  openRunActivity,
  runActivityLabelForTask,
  runActivityTargetForTask,
  sortSessionRunsNewestFirst,
} from '../studio/runActivity';
import { useSettingsStore } from '../stores/useSettingsStore';
import { executionProgressDetail, executionProgressFrom } from '../studio/executionProgress';

function runDuration(run: SessionRun, now: number) {
  if (typeof run.durationMs === 'number') return run.durationMs;
  if (run.status === 'running' && run.startedAtMs) return now - run.startedAtMs;
  return undefined;
}

const runAppearance = {
  queued: [Clock3, 'Queued', 'text-modiff-subtle-text'],
  running: [LoaderCircle, 'Running', 'animate-spin text-hf-yellow'],
  completed: [CheckCircle2, 'Completed', 'text-modiff-green'],
  failed: [AlertCircle, 'Failed', 'text-modiff-red'],
  cancelled: [XCircle, 'Cancelled', 'text-modiff-subtle-text'],
} as const;

function DismissNotification({ label, testId, dismiss }: { label: string; testId: string; dismiss: () => void }) {
  return (
    <ModiffIconButton
      label={`Dismiss ${label} notification`}
      data-testid={testId}
      onClick={(event) => {
        event.stopPropagation();
        dismiss();
      }}
      size="compact"
      className="absolute right-1 top-1 opacity-0 transition-opacity group-hover/notification:opacity-100 focus-visible:opacity-100"
    >
      <X size={13} />
    </ModiffIconButton>
  );
}

function RunCard({ now, onDismiss, run }: { now: number; onDismiss: () => void; run: SessionRun }) {
  const activityPending = useSettingsStore((state) => state.runActivityPendingTaskId === (run.task_id || run.id));
  const [Icon, statusName, iconStyle] = runAppearance[run.status ?? 'queued'];
  const failure = run.error || run.message;
  const status =
    run.status === 'failed' && failure ? `Failed: ${failure}` : (run.status === 'running' && run.message) || statusName;
  const active = run.status === 'running' || run.status === 'queued';
  const terminal = isTerminalTaskStatus(run.status);
  const duration = formatRunDuration(runDuration(run, now));
  const label = runActivityLabelForTask(run, run.task_id || run.id);
  const progressDetail =
    (!terminal && executionProgressDetail(executionProgressFrom(run))) || `${label} · ${status} · ${duration}`;

  return (
    <div className="group/notification relative min-w-0">
      <ModiffTooltip<HTMLButtonElement> content={progressDetail} placement="top">
        {(tooltipProps) => (
          <ModiffButton
            {...tooltipProps}
            align="left"
            fullWidth
            tone="secondary"
            loading={activityPending}
            data-testid={`session-run-${run.id}`}
            aria-label={`Open ${label} details, ${status}, task ${run.task_id || run.id}`}
            onClick={() => {
              void openRunActivity(runActivityTargetForTask(run, run.id));
            }}
            className={cx(
              'h-auto! min-w-0 rounded-none bg-modiff-panel p-2 pr-8 shadow-modiff-panel',
              active && 'border-hf-yellow/70',
            )}
          >
            <span className="block min-w-0 flex-1">
              <span className="flex min-w-0 items-start gap-2">
                <Icon size={15} className={cx('mt-0.5 shrink-0', iconStyle)} />
                <span className="min-w-0 flex-1">
                  <span className="modiff-activity-title">{label}</span>
                  <span className={cx('modiff-activity-description', run.status === 'failed' && 'text-modiff-red')}>
                    {status}
                  </span>
                </span>
                <span className="modiff-activity-duration">{duration}</span>
              </span>
              {active ? (
                <ProgressBar value={run.status === 'running' ? (run.progress ?? null) : null} className="mt-2 h-1" />
              ) : null}
            </span>
          </ModiffButton>
        )}
      </ModiffTooltip>
      <DismissNotification label={label} testId={`dismiss-session-run-${run.id}`} dismiss={onDismiss} />
    </div>
  );
}

function RunCompletion({ item }: { item: ToastItem }) {
  const { action, message } = item;
  const pending = useSettingsStore((state) => state.runActivityPendingTaskId === action?.taskId);
  if (!action) return null;
  const label = typeof message === 'string' ? message : 'Generation completed';
  return (
    <div data-testid="run-completion" className="flex min-w-0 items-center rounded-modiff-compact bg-modiff-green/10">
      <ModiffButton
        tone="ghost"
        size="compact"
        className="min-w-0 px-1.5 text-modiff-green"
        loading={pending}
        icon={<CheckCircle2 size={14} />}
        aria-label={`Open run details: ${label}, task ${action.taskId}`}
        title={`${label} · Open latest run`}
        onClick={() => {
          closeRunCompletions();
          void openRunActivity({ ...action, status: action.outcome });
        }}
      >
        <span key={item.id} className="sr-only @[460px]:not-sr-only @[460px]:truncate">
          {message}
        </span>
        <ArrowUpRight size={14} className="shrink-0" aria-hidden="true" />
      </ModiffButton>
      <ModiffIconButton label="Dismiss notification: completed runs" size="compact" onClick={closeRunCompletions}>
        <X size={14} />
      </ModiffIconButton>
    </div>
  );
}

const DISMISSED_ACTIVITY_STORAGE_KEY = 'modiff-dismissed-session-activity';

function restoredDismissedActivity() {
  try {
    const value = window.sessionStorage.getItem(DISMISSED_ACTIVITY_STORAGE_KEY);
    const parsed = value ? (JSON.parse(value) as unknown) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : []);
  } catch {
    return new Set<string>();
  }
}

export default function RunSessionShelf() {
  const completion = useContext(RunCompletionContext);
  const sessionRuns = useTaskStore((state) => state.sessionRuns);
  const hfDownloadProgress = useNodesStore((state) => state.hfDownloadProgress);
  const hasActiveActivity =
    sessionRuns.some((run) => run.status === 'running' || run.status === 'queued') ||
    Object.values(hfDownloadProgress).some(isHfDownloadActive);
  const [disclosure, setDisclosure] = useState<boolean | null>(null);
  const expanded = disclosure ?? hasActiveActivity;
  const contentId = useId();
  const [highlightDownloads, setHighlightDownloads] = useState(false);
  const [dismissedActivity, setDismissedActivity] = useState(restoredDismissedActivity);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!hasActiveActivity) return undefined;
    // Retain the visible result or failure of work seen in this page. An
    // explicit collapse still takes precedence over active work.
    setDisclosure((current) => current ?? true);
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [hasActiveActivity]);

  useEffect(() => {
    const handleShowDownloads = () => {
      setDisclosure(true);
      setHighlightDownloads(true);
      window.setTimeout(() => setHighlightDownloads(false), 1800);
    };
    window.addEventListener('modiff:show-downloads', handleShowDownloads);
    return () => window.removeEventListener('modiff:show-downloads', handleShowDownloads);
  }, []);

  useEffect(() => {
    window.sessionStorage.setItem(DISMISSED_ACTIVITY_STORAGE_KEY, JSON.stringify([...dismissedActivity]));
  }, [dismissedActivity]);

  const dismissActivity = (key: string) => {
    setDismissedActivity((current) => new Set(current).add(key));
  };

  const visibleRuns = useMemo(
    () => sortSessionRunsNewestFirst(sessionRuns).filter((run) => !dismissedActivity.has(`run:${run.id}`)),
    [dismissedActivity, sessionRuns],
  );
  const visibleDownloads = useMemo(
    () =>
      recentDownloads(hfDownloadProgress).filter((progress) => !dismissedActivity.has(`download:${progress.repo_id}`)),
    [dismissedActivity, hfDownloadProgress],
  );
  const finishedRuns = visibleRuns.filter((run) => isTerminalTaskStatus(run.status));
  const finishedDownloads = visibleDownloads.filter(isHfDownloadComplete);
  const clearableDownloads = [...finishedDownloads, ...visibleDownloads.filter(hasHfDownloadFailed)];
  const clearFinishedNotifications = () => {
    closeRunCompletions();
    setDismissedActivity(
      (current) =>
        new Set([
          ...current,
          ...finishedRuns.map((run) => `run:${run.id}`),
          ...clearableDownloads.map((progress) => `download:${progress.repo_id}`),
        ]),
    );
  };
  const hasHistory = visibleRuns.length > 0 || visibleDownloads.length > 0;
  if (!hasHistory && !completion) return null;

  return (
    <section aria-label="Session activity" data-testid="run-session-shelf" className="modiff-activity-shelf">
      <div className="modiff-activity-heading @container">
        {hasHistory && (
          <ModiffButton
            tone="ghost"
            align="left"
            aria-label={expanded ? 'Hide session activity' : 'Show session activity'}
            aria-expanded={expanded}
            aria-controls={contentId}
            onClick={() => setDisclosure(!expanded)}
            className="h-auto! min-w-0 flex-1 gap-2 px-1 py-1"
          >
            <Clock3 size={15} className="text-hf-yellow" />
            <span className="modiff-activity-caption">
              <span className="max-w-full truncate text-xs font-bold text-modiff-text">Session activity</span>
              <span className="block text-modiff-label text-modiff-subtle-text">
                {hasActiveActivity ? 'Active now' : `${finishedRuns.length + finishedDownloads.length} finished`}
              </span>
            </span>
            <ChevronDown
              size={14}
              className={cx('shrink-0 transition-transform', expanded && 'rotate-180')}
              aria-hidden="true"
            />
          </ModiffButton>
        )}
        <div role="status" aria-live="polite" aria-atomic="true" className="flex min-w-0 max-w-[50%] empty:hidden">
          {completion && <RunCompletion item={completion} />}
        </div>
        {hasHistory && (
          <ModiffButton
            tone="ghost"
            size="compact"
            onClick={clearFinishedNotifications}
            disabled={!finishedRuns.length && !clearableDownloads.length}
            title="Clear finished notifications"
            icon={<Trash2 size={13} />}
            className="px-2 text-modiff-label"
          >
            <span className="sr-only @[340px]:not-sr-only">Clear</span>
          </ModiffButton>
        )}
      </div>
      <div
        id={contentId}
        hidden={!expanded}
        className="modiff-scrollbar-thin modiff-activity-history"
        data-testid="run-session-scrollport"
      >
        {visibleDownloads.length > 0 ? (
          <div
            className={cx('modiff-activity-downloads', highlightDownloads && 'border-hf-yellow/70 bg-hf-yellow/10')}
            data-testid="download-session-list"
          >
            <div className="modiff-activity-download-heading">
              <DownloadCloud size={13} />
              Downloads
            </div>
            {visibleDownloads.map((progress) => (
              <div key={progress.repo_id} className="group/notification relative">
                <ModelDownloadProgressCard
                  repoId={progress.repo_id}
                  progress={progress}
                  compact
                  showTechnicalDetails={false}
                  testId={`session-download-${progress.repo_id}`}
                  className="pr-8"
                />
                <DismissNotification
                  label={`${progress.repo_id} download`}
                  testId={`dismiss-session-download-${progress.repo_id}`}
                  dismiss={() => dismissActivity(`download:${progress.repo_id}`)}
                />
              </div>
            ))}
          </div>
        ) : null}
        {visibleRuns.length > 0 ? (
          <div className="grid gap-1.5">
            {visibleRuns.map((run) => (
              <RunCard key={run.id} run={run} now={now} onDismiss={() => dismissActivity(`run:${run.id}`)} />
            ))}
          </div>
        ) : null}
      </div>
    </section>
  );
}
