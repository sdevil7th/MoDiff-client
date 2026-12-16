import { useRef, useState } from 'react';
import { ModiffDisclosure, StudioButton } from '../../ui';
import { uploadBackendFile } from '../../utils/backendUpload';
import { RecordAudio } from './RecordAudio';
import { useSourceImport } from './sourceImport';

export function SourceTakeRecorder({ select }: { select: (file: string, name: string) => void }) {
  const operation = useSourceImport();
  const latest = useRef(select);
  latest.current = select;
  const [failed, setFailed] = useState(false);
  const [take, setTake] = useState(0);
  return (
    <ModiffDisclosure label="Record a take">
      <RecordAudio
        key={take}
        keep={async (file) => {
          const controller = operation.begin();
          setFailed(false);
          try {
            const [saved] = await uploadBackendFile(file, 'audio', controller.signal);
            if (controller.signal.aborted) return;
            if (!saved) throw new Error('The take could not be saved.');
            latest.current(saved, file.name);
            operation.finish(controller);
            setTake((n) => n + 1);
          } catch (e) {
            if (controller.signal.aborted) return;
            setFailed(true);
            throw e;
          }
        }}
      />
      {failed && (
        <StudioButton
          onClick={() => {
            operation.clear();
            setFailed(false);
            setTake((n) => n + 1);
          }}
        >
          Discard failed take
        </StudioButton>
      )}
    </ModiffDisclosure>
  );
}
