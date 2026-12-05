import { useEffect, useRef, useState } from 'react';
import { StudioButton, ModiffInput } from '../../ui';
import { uploadBackendFile } from '../../utils/backendUpload';
import { mediaAcceptString } from '../../studio/mediaImport';

export function ImportAsset({
  kind,
  label,
  select,
}: {
  kind: 'image' | 'audio' | 'video';
  label: string;
  select: (file: string, name: string) => void;
}) {
  const picker = useRef<HTMLInputElement>(null),
    pending = useRef<AbortController | null>(null);
  const latest = useRef(select);
  latest.current = select;
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  useEffect(() => () => pending.current?.abort(), []);
  return (
    <>
      <ModiffInput
        type="file"
        hidden
        ref={picker}
        accept={mediaAcceptString([kind])}
        onChange={(e) => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = '';
          if (!file) return;
          const ctl = new AbortController();
          pending.current = ctl;
          setBusy(true);
          setError('');
          void uploadBackendFile(file, kind === 'image' ? 'images' : kind === 'video' ? 'videos' : 'audio', ctl.signal)
            .then(([path]) => {
              if (path && !ctl.signal.aborted) latest.current(path, file.name);
            })
            .catch((e) => {
              if (!ctl.signal.aborted) setError(e.message);
            })
            .finally(() => {
              if (!ctl.signal.aborted) setBusy(false);
            });
        }}
      />
      <StudioButton disabled={busy} onClick={() => picker.current?.click()}>
        {busy ? 'Importing…' : label}
      </StudioButton>
      {error && <span role="alert">{error}</span>}
    </>
  );
}
