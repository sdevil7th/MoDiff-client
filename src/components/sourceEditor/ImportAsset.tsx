import { useRef, useState } from 'react';
import { StudioButton, ModiffInput } from '../../ui';
import { uploadBackendFile } from '../../utils/backendUpload';
import { mediaAcceptString } from '../../studio/mediaImport';
import { useSourceImport } from './sourceImport';

export function ImportAsset({
  kind,
  label,
  select,
}: {
  kind: 'image' | 'audio' | 'video';
  label: string;
  select: (file: string, name: string) => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const operation = useSourceImport();
  const latest = useRef(select);
  latest.current = select;
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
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
          const ctl = operation.begin();
          setBusy(true);
          setError('');
          void uploadBackendFile(file, kind === 'image' ? 'images' : kind === 'video' ? 'videos' : 'audio', ctl.signal)
            .then(([path]) => {
              if (ctl.signal.aborted) return;
              if (!path) throw new Error('The file could not be imported.');
              latest.current(path, file.name);
              operation.finish(ctl);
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
      {error && (
        <>
          <span role="alert">{error}</span>
          <StudioButton
            onClick={() => {
              operation.clear();
              setError('');
            }}
          >
            Keep current draft
          </StudioButton>
        </>
      )}
    </>
  );
}
