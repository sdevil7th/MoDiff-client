import config from '../../../app.config';
import { useEffect, useState } from 'react';
import { url, type Mark, type useObjectSelection } from './useObjectSelection';
import { ModiffFieldShell, ModiffInput, StudioButton, StudioChip } from '../../ui';
import { requestJson, formatRequestError } from '../../utils/requestJson';
import { Numeric } from './Fields';
type Model = { repo_id: string; revision: string; files: string[]; ready: boolean; bytes: number; purpose: string };
function setup(raw: unknown): Model[] {
  if (
    !Array.isArray(raw) ||
    raw.length !== 2 ||
    !raw.every((m: unknown) => {
      if (!m || typeof m !== 'object') return false;
      const v = m as Record<string, unknown>;
      return (
        typeof v.repo_id === 'string' &&
        typeof v.revision === 'string' &&
        /^[a-f0-9]{40}$/u.test(v.revision) &&
        Array.isArray(v.files) &&
        v.files.every((f) => typeof f === 'string') &&
        typeof v.ready === 'boolean' &&
        typeof v.bytes === 'number' &&
        ['point', 'name'].includes(String(v.purpose))
      );
    })
  )
    throw new Error('Check the connected backend version.');
  return raw;
}
type Selection = ReturnType<typeof useObjectSelection>;
export function ObjectMarks({ marks, width, height }: { marks: Mark[]; width: number; height: number }) {
  return marks.map(({ point, include }, i) => (
    <circle
      key={i}
      cx={point[0] * width}
      cy={point[1] * height}
      r={Math.min(width, height) * 0.012}
      fill={include ? 'var(--color-modiff-green)' : 'var(--color-modiff-red)'}
      stroke="var(--color-modiff-text)"
      strokeWidth={1.5}
      vectorEffect="non-scaling-stroke"
    />
  ));
}
export function ObjectPanel({
  state: s,
  accept,
  edge = false,
}: {
  state: Selection;
  accept?: () => void;
  edge?: boolean;
}) {
  const [models, setModels] = useState<Model[]>([]),
    [notice, setNotice] = useState(''),
    [pending, setPending] = useState(false);
  const [refresh, reload] = useState(0);
  useEffect(() => {
    if (edge) return;
    const ctl = new AbortController();
    requestJson(url, { signal: ctl.signal, timeoutMs: 15000, parse: setup })
      .then((v) => {
        if (!ctl.signal.aborted) {
          setModels(v);
          if (v.every((m) => m.ready)) setNotice('');
        }
      })
      .catch((e) => {
        if (!ctl.signal.aborted) setNotice(formatRequestError(e, 'Check the model files and try again.'));
      });
    return () => ctl.abort();
  }, [refresh, edge]);
  const needed = models.filter((m) => !m.ready && (m.purpose === 'point' || s.phrase.trim()));
  async function install() {
    setPending(true);
    try {
      for (const { repo_id, revision, files } of needed) {
        await requestJson(config.serverAddress + '/hf_download', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ repo_id, revision, files }),
          timeoutMs: 60000,
        });
      }
      setNotice('Download requested. Check progress in Models, then refresh here.');
    } catch (e) {
      setNotice(formatRequestError(e, 'Check the model files and try again.'));
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="space-y-2 text-sm">
      {edge ? (
        <Numeric
          label="Colour tolerance"
          max={255}
          value={s.tolerance}
          change={(v) => {
            s.discard();
            s.setTolerance(v);
          }}
        />
      ) : (
        <>
          <ModiffFieldShell label="Find by name">
            <ModiffInput
              maxLength={120}
              placeholder="e.g. blue jug"
              value={s.phrase}
              onChange={(e) => {
                s.discard();
                s.setPhrase(e.target.value);
              }}
            />
          </ModiffFieldShell>
          {s.phrase.trim() && (
            <Numeric
              label="Minimum confidence (%)"
              min={5}
              max={95}
              value={s.confidence}
              change={(v) => {
                s.discard();
                s.setConfidence(v);
              }}
            />
          )}
          <div className="flex flex-wrap gap-1">
            {[true, false].map((value) => (
              <StudioChip
                key={String(value)}
                active={s.include === value}
                aria-pressed={s.include === value}
                onClick={() => s.setInclude(value)}
              >
                {value ? 'Include point' : 'Exclude point'}
              </StudioChip>
            ))}
            <StudioButton disabled={!s.marks.length} onClick={s.reset}>
              Clear marks
            </StudioButton>
          </div>
          <p className="text-modiff-subtle-text">
            Click inside one object or describe it. Exclude points to refine the boundary. A name finds the strongest
            match.
          </p>
          {!models.length || needed.length > 0 ? (
            <>
              {needed.map((m) => (
                <div key={m.repo_id} className="break-words">
                  {m.repo_id} · {Math.ceil(m.bytes / 1000000)} MB
                </div>
              ))}
              <div className="flex flex-wrap gap-1">
                {!!needed.length && (
                  <StudioButton disabled={pending} onClick={() => void install()}>
                    Download required models
                  </StudioButton>
                )}
                <StudioButton onClick={() => reload((n) => n + 1)}>Refresh models</StudioButton>
              </div>
            </>
          ) : (
            <StudioButton
              disabled={s.busy || (!s.marks.some((m) => m.include) && !s.phrase.trim())}
              onClick={() => void s.run()}
            >
              Find object
            </StudioButton>
          )}
          {notice && <p role="status">{notice}</p>}
        </>
      )}
      {accept && <ProposalActions state={s} accept={accept} />}
    </div>
  );
}

export function ProposalActions({ state: s, accept }: { state: Selection; accept: () => void }) {
  return (
    <>
      {s.error && <p role="alert">{s.error}</p>}
      {s.busy && <p role="status">Preparing selection…</p>}
      {(s.proposal || s.busy) && (
        <div className="flex flex-wrap gap-1">
          {s.proposal && (
            <StudioButton disabled={s.busy} onClick={accept}>
              Use selection
            </StudioButton>
          )}
          <StudioButton onClick={s.discard}>{s.busy ? 'Cancel selection' : 'Discard'}</StudioButton>
        </div>
      )}
    </>
  );
}
