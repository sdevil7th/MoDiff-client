import { useEffect, useRef, useState } from 'react';
import config from '../../../app.config';
import { uploadBackendFile } from '../../utils/backendUpload';
import { requestJson, formatRequestError } from '../../utils/requestJson';
import type { Point, Recipe } from './types';
import { useSourceImport } from './sourceImport';
export type Mark = { point: Point; include: boolean };
type Proposal = { png: string } | { time: number; contour: number[] };
function parseProposal(raw: unknown): Proposal {
  if (raw && typeof raw === 'object') {
    if (
      'png' in raw &&
      typeof raw.png === 'string' &&
      raw.png.startsWith('data:image/png;base64,') &&
      raw.png.length < 24000000
    )
      return { png: raw.png };
    if (
      'time' in raw &&
      typeof raw.time === 'number' &&
      Number.isFinite(raw.time) &&
      'contour' in raw &&
      Array.isArray(raw.contour) &&
      raw.contour.length >= 6 &&
      raw.contour.length <= 512 &&
      raw.contour.length % 2 === 0 &&
      raw.contour.every((n: unknown) => typeof n === 'number' && n >= 0 && n <= 1)
    )
      return { time: raw.time, contour: raw.contour };
  }
  throw new Error('Could not read the suggested selection.');
}
export const url = config.serverAddress + '/media/source-selection';
export function useObjectSelection(
  active: boolean,
  source: string | null,
  recipe: Recipe,
  region: string,
  time?: number,
) {
  const [marks, setMarks] = useState<Mark[]>([]),
    [phrase, setPhrase] = useState(''),
    [confidence, setConfidence] = useState(30);
  const [proposal, setProposal] = useState<Proposal>();
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [include, setInclude] = useState(true);
  const [tolerance, setTolerance] = useState(84);
  const job = useRef<AbortController | null>(null);
  const operation = useSourceImport();
  const clear = operation.clear;
  function discard() {
    job.current?.abort();
    job.current = null;
    clear();
    setBusy(false);
    setProposal(undefined);
    setError('');
  }
  useEffect(() => {
    discard();
    setMarks([]);
    setInclude(true);
    return () => {
      job.current?.abort();
      clear();
    };
    // An outline is valid only for the exact draft and frame it was measured on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, recipe, region, time, active, clear]);
  function mark(point: Point, exclude = false) {
    discard();
    if (marks.length >= 16) {
      setError('Use up to 16 points. Clear marks to start over.');
      return;
    }
    setMarks([...marks, { point, include: include && !exclude }]);
  }
  async function run(edge?: Point) {
    discard();
    const ctl = operation.begin();
    job.current = ctl;
    setBusy(true);
    try {
      const result = await requestJson(url, {
        method: 'POST',
        signal: ctl.signal,
        headers: { 'Content-Type': 'application/json' },
        timeoutMs: 120000,
        body: JSON.stringify({
          source,
          recipe,
          selection: {
            time,
            method: edge ? 'edge' : phrase.trim() ? 'name' : 'object',
            points: edge ? [{ point: edge, include: true }] : marks,
            phrase: phrase.trim(),
            confidence: confidence / 100,
            tolerance,
          },
        }),
        parse: parseProposal,
      });
      if (!ctl.signal.aborted) setProposal(result);
    } catch (e) {
      if (!ctl.signal.aborted) {
        setError(formatRequestError(e, 'Check the model files and try again.'));
        operation.finish(ctl);
      }
    } finally {
      if (!ctl.signal.aborted) setBusy(false);
    }
  }
  async function acceptImage(accept: (file: string) => void) {
    if (!proposal || !('png' in proposal)) return;
    const ctl = operation.begin();
    job.current = ctl;
    setBusy(true);
    try {
      const bytes = Uint8Array.from(atob(proposal.png.split(',')[1]!), (c) => c.charCodeAt(0));
      const [file] = await uploadBackendFile(
        new File([bytes], 'selection-' + crypto.randomUUID() + '.png', { type: 'image/png' }),
        'images',
        ctl.signal,
      );
      if (!file) throw new Error('Unable to save the selection.');
      if (!ctl.signal.aborted) {
        operation.finish(ctl);
        accept(file);
      }
    } catch (e) {
      if (!ctl.signal.aborted) setError(formatRequestError(e, 'Check the model files and try again.'));
    } finally {
      if (!ctl.signal.aborted) setBusy(false);
    }
  }
  return {
    marks,
    mark,
    include,
    setInclude,
    phrase,
    setPhrase,
    confidence,
    setConfidence,
    tolerance,
    setTolerance,
    proposal,
    error,
    busy,
    run,
    acceptImage,
    discard,
    reset() {
      discard();
      setMarks([]);
    },
  };
}
