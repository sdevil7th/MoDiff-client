import { useEffect, useRef, useState } from 'react';
import config from '../../../app.config';
import { ModiffDisclosure, ModiffInput, StudioButton } from '../../ui';
import { requestJson } from '../../utils/requestJson';
import { assertWorkflowOperationContext, captureWorkflowOperationContext } from '../../stores/useStudioStore';

export function SourceBackup({
  files,
  kinds,
  disabled,
  restore,
}: {
  files: string[];
  kinds: string[];
  disabled?: boolean;
  restore: (file: string, previous: string[]) => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const pending = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => () => pending.current?.abort(), []);
  async function importBackup(file: File) {
    const controller = new AbortController();
    const context = captureWorkflowOperationContext();
    const previous = [...files];
    pending.current = controller;
    setBusy(true);
    setError('');
    try {
      const value = await requestJson<{ file: string }>(
        config.serverAddress + '/media/source-restore?kinds=' + encodeURIComponent(kinds.join(',')),
        {
          method: 'POST',
          body: file,
          signal: controller.signal,
          timeoutMs: 300000,
          headers: { 'Content-Type': 'application/zip' },
        },
      );
      if (!controller.signal.aborted) {
        assertWorkflowOperationContext(context);
        restore(value.file, previous);
      }
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  const edits = files.filter((p) => p.startsWith('@data/source-edits/'));
  return (
    <ModiffDisclosure label="Transfer source" className="w-full" panelClassName="space-y-2">
      {edits.length > 0 && (
        <p className="text-sm text-modiff-subtle-text">
          An editable backup includes the original recording or image, its layers and the rendered result.
        </p>
      )}
      {edits.map((p, i) => (
        <a
          key={p}
          className="block text-sm underline"
          download
          href={config.serverAddress + '/media/source-backup?file=' + encodeURIComponent(p)}
        >
          Download editable backup{edits.length > 1 ? ' · ' + (i + 1) : ''}
        </a>
      ))}
      <ModiffInput
        hidden
        type="file"
        aria-label="Editable source backup"
        accept=".zip"
        ref={picker}
        onChange={(e) => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = '';
          if (file) void importBackup(file);
        }}
      />
      <StudioButton disabled={disabled || busy} onClick={() => picker.current?.click()}>
        {busy ? 'Restoring…' : 'Restore from backup'}
      </StudioButton>
      {error && <p role="alert">{error}</p>}
    </ModiffDisclosure>
  );
}
