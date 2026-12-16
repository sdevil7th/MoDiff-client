import { useEffect, useState } from 'react';
import config from '../../../app.config';
import { requestJson } from '../../utils/requestJson';

export type AudioWindow = {
  durationSeconds: number;
  startSeconds: number;
  endSeconds: number;
  sampleRate: number;
  peaks: [number, number][][];
};

export function useAudioWindow(file: string | null, windowStart = 0) {
  const [result, setResult] = useState<{ file: string; start: number; data?: AudioWindow; error?: string }>();
  useEffect(() => {
    if (!file) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ file, track: 'audio', start: String(windowStart), span: '30', bins: '384' });
    void requestJson<AudioWindow>(config.serverAddress + '/media/timeline?' + query, {
      signal: controller.signal,
      timeoutMs: 35000,
    })
      .then((data) => {
        if (!controller.signal.aborted) setResult({ file, start: windowStart, data });
      })
      .catch((e) => {
        if (!controller.signal.aborted)
          setResult({
            file,
            start: windowStart,
            error: e instanceof Error ? e.message : 'Could not inspect recording.',
          });
      });
    return () => controller.abort();
  }, [file, windowStart]);
  return result?.file === file && result?.start === windowStart ? result : undefined;
}
