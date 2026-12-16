import { useEffect, useState } from 'react';
import config from '../../../app.config';
import { requestJson } from '../../utils/requestJson';
import type { Recipe } from './types';

type Picture = {
  width: number;
  height: number;
  views: Record<string, string> & { image: string };
};

export function useImagePreview(
  source: string | null,
  recipe: Recipe,
  pixelWindow?: { view: string; x: number; y: number },
  enabled = true,
  activeRegion?: string,
) {
  const [result, setResult] = useState<{ picture: Picture; region?: string; recipe: Recipe }>();
  const [error, setError] = useState('');
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void requestJson<Picture>(config.serverAddress + '/media/source-preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source, recipe, pixelWindow, activeRegion }),
        signal: controller.signal,
        timeoutMs: 60000,
      })
        .then((value) => {
          if (!controller.signal.aborted) {
            setResult({ picture: value, region: activeRegion, recipe });
            setError('');
          }
        })
        .catch((e) => {
          if (!controller.signal.aborted) {
            setResult(undefined);
            setError(e.message);
          }
        });
    }, 70);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [source, recipe, pixelWindow, enabled, activeRegion]);
  return {
    picture: result?.picture,
    error,
    selection: result?.region === activeRegion ? result?.picture.views.selection : undefined,
    pending: !error && (result?.recipe !== recipe || result?.region !== activeRegion),
  };
}
