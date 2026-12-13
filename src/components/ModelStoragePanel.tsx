import { useState, useEffect, useRef } from 'react';
import config from '../../app.config';
import { useStudioStore } from '../stores/useStudioStore';
import { readModelStorage, storageRows, type StorageFilter, type ModelStorage } from '../studio/modelStorage';
import { formatResourceBytes as size } from '../studio/runtimeResources';
import { ModiffButton, ModiffDisclosure, ProgressBar } from '../ui';
import { formatRequestError, requestJson } from '../utils/requestJson';

type CachedModel = { id: string; size: number; revisions: { hash: string; size: number }[] };
type Props = {
  models: CachedModel[];
  busy: boolean;
  onReview: (hash: string, label: string) => Promise<void>;
  onCleanup: () => Promise<void>;
};
const filters = [
  ['all', 'Largest first'],
  ['duplicates', 'Possible duplicates'],
  ['unused', 'No recorded use'],
] as const;
export default function ModelStoragePanel({ models, busy, onCleanup, onReview }: Props) {
  const [filter, setFilter] = useState<StorageFilter>('all');
  const [report, setReport] = useState<ModelStorage | null>(null);
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const outputs = useStudioStore((state) => state.outputs);
  useEffect(() => () => pending.current?.abort(), []);
  const inspect = async () => {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setChecking(true);
    setError('');
    setReport(null);
    try {
      const data = await requestJson(config.serverAddress + '/model_cache/storage?refresh=true', {
        timeoutMs: 30000,
        signal: controller.signal,
        parse: readModelStorage,
      });
      if (!controller.signal.aborted) setReport(data);
    } catch (cause) {
      if (!controller.signal.aborted) setError(formatRequestError(cause, 'Could not check model storage.'));
    } finally {
      if (!controller.signal.aborted) setChecking(false);
      pending.current = null;
    }
  };
  const used = new Set(outputs.map((row) => row.repo).filter((id): id is string => !!id));
  const rows = report ? storageRows(models, filter, report, used) : [];
  return (
    <section
      aria-label="Storage on this machine"
      className="grid min-w-0 gap-3 rounded-modiff-panel border border-modiff-border bg-modiff-bg p-3 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Storage on this machine</h3>
        <ModiffButton size="dense" disabled={busy || checking} onClick={() => void inspect()}>
          {checking ? 'Checking storage…' : 'Check storage'}
        </ModiffButton>
      </div>
      {error && <p role="alert">{error}</p>}
      {report && (
        <>
          {report.indexedBytes > 0 && (
            <div aria-hidden="true">
              <ProgressBar value={(100 * report.possibleDuplicateBytes) / report.indexedBytes} />
            </div>
          )}
          <div role="status" className="grid gap-3 @[460px]:grid-cols-3">
            <div>
              Model cache<strong className="block text-base">{size(report.indexedBytes)}</strong>
              {size(report.cacheFreeBytes)} free on this drive
            </div>
            <div>
              Possible duplicates
              <strong className="block text-base text-hf-yellow">{size(report.possibleDuplicateBytes)}</strong>Matching
              blob IDs and sizes
            </div>
            <div>
              App data drive<strong className="block text-base">{size(report.dataFreeBytes)} free</strong>
              {report.sameDrive === null
                ? 'Drive unknown'
                : report.sameDrive
                  ? 'Same drive as the cache'
                  : 'Separate from the cache'}
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-modiff-subtle-text">
              {report.partial ? 'Partial estimate. Some files could not be checked. ' : ''}Configured Hub cache only.
              Shared files count once.
            </span>
            <ModiffButton size="dense" disabled={busy} onClick={() => void onCleanup()}>
              Review partial files
            </ModiffButton>
          </div>
          <div className="flex flex-wrap gap-1">
            {filters.map(([id, label]) => (
              <ModiffButton
                size="dense"
                key={id}
                aria-pressed={filter === id}
                tone={filter === id ? 'primary' : 'secondary'}
                onClick={() => setFilter(id)}
              >
                {label}
              </ModiffButton>
            ))}
          </div>
          <p className="text-modiff-subtle-text">
            Use is based on model names in loaded result history. A workflow may still need these files. Matching IDs
            are only a clue. Removing a revision can also remove unique files.
          </p>
          {rows.length === 0 ? (
            <span role="status">No matching cached models.</span>
          ) : (
            rows.map((model) => (
              <div key={model.id} className="grid min-w-0 gap-1 border-t border-modiff-border pt-2">
                <div className="flex flex-wrap justify-between gap-1">
                  <strong className="break-all">{model.id}</strong>
                  <span>{size(model.size)}</span>
                </div>
                <span className="text-modiff-subtle-text">
                  {used.has(model.id) ? 'Used in local history' : 'No recorded use'}
                  {report.possibleDuplicateRepos.includes(model.id) ? ' · Possible duplicates' : ''}
                </span>
                <ModiffDisclosure label={'Review files · ' + model.id} panelClassName="grid gap-2 p-2">
                  <span>Check dependencies and affected files before confirming removal.</span>
                  {model.revisions.map((r) => (
                    <div key={r.hash} className="flex flex-wrap items-center justify-between gap-2">
                      <code className="break-all">{r.hash}</code>
                      <ModiffButton
                        size="dense"
                        disabled={busy || !r.hash}
                        onClick={() => void onReview(r.hash, model.id + ' revision ' + r.hash)}
                      >
                        Review removal · {size(r.size)}
                      </ModiffButton>
                    </div>
                  ))}
                </ModiffDisclosure>
              </div>
            ))
          )}
        </>
      )}
    </section>
  );
}
