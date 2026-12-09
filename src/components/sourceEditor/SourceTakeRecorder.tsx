import { useEffect, useRef, useState } from 'react';
import { ModiffDisclosure } from '../../ui';
import { uploadBackendFile } from '../../utils/backendUpload';
import { RecordAudio } from './RecordAudio';

export function SourceTakeRecorder({ select }: { select: (file: string, name: string) => void }) {
  const active = useRef<AbortController | null>(null);
  const [take, setTake] = useState(0);
  useEffect(() => () => active.current?.abort(), []);
  return (
    <ModiffDisclosure label="Record a take">
      <RecordAudio
        key={take}
        keep={async (file) => {
          const controller = new AbortController();
          active.current = controller;
          const [saved] = await uploadBackendFile(file, 'audio', controller.signal);
          if (controller.signal.aborted) return;
          if (!saved) throw new Error('The take could not be saved.');
          select(saved, file.name);
          setTake((n) => n + 1);
        }}
      />
    </ModiffDisclosure>
  );
}
