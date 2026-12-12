import { useEffect, useRef, useState } from 'react';
import { ModiffFieldShell, ModiffInput, StudioButton } from '../../ui';
import { AudioPassageEditor } from './AudioPassageEditor';
import { useAudioWindow } from './useAudioWindow';
import { ImportAsset } from './ImportAsset';
import { SourceTakeRecorder } from './SourceTakeRecorder';
import { Choice, Numeric } from './Fields';
import type { RepaintPassage, SpeechRepair } from './audioGuidanceTypes';
import type { EditorProps } from './types';

type Timed = { source: string; position: number; duration: number };
function Label({
  name,
  value,
  change,
  limit = 128,
}: {
  name: string;
  value: string;
  change: (s: string) => void;
  limit?: number;
}) {
  return (
    <ModiffFieldShell label={name}>
      <ModiffInput aria-label={name} value={value} maxLength={limit} onChange={(e) => change(e.target.value)} />
    </ModiffFieldShell>
  );
}
function removeAt<T>(rows: T[], i: number) {
  return rows.filter((_, j) => j !== i);
}
function replaceAt<T>(rows: T[], i: number, item: T) {
  return rows.map((row, j) => (j === i ? item : row));
}
function joined<T>(rows: T[], item: T) {
  return [...rows, item];
}
function limits(position: number, duration: number) {
  const start = Math.max(0, Math.min(position, duration - 0.05));
  return { start, end: Math.min(duration, start + 1) };
}

export function BeatEditor({ source, recipe, change, position, duration }: EditorProps & Timed) {
  const [at, setAt] = useState<number | null>(null),
    [status, setStatus] = useState('');
  const tap = useRef<{ clock: number; start: number } | null>(null);
  const context = useRef<AudioContext | null>(null);
  const start = at ?? position;
  const visible = Math.floor(position / 30) * 30;
  const window = useAudioWindow(source, visible);
  useEffect(
    () => () => {
      void context.current?.close();
    },
    [],
  );
  useEffect(() => {
    tap.current = null;
    setAt(null);
    setStatus('');
  }, [source]);
  function mark(t: number) {
    if (t > duration || recipe.cues.length >= 256 || recipe.cues.some((c) => Math.abs(t - c.time) < 0.015)) return;
    change({ ...recipe, cues: [...recipe.cues, { name: 'Beat ' + (recipe.cues.length + 1), time: t }] });
  }
  function find() {
    const data = window?.data;
    if (!data?.peaks[0]?.length) return;
    const count = data.peaks[0].length,
      span = data.endSeconds - data.startSeconds;
    const peaks = Array.from({ length: count }, (_, i) =>
      Math.max(...data.peaks.map((c) => Math.max(Math.abs(c[i]?.[0] ?? 0), Math.abs(c[i]?.[1] ?? 0)))),
    );
    const cues = [...recipe.cues];
    for (let i = 2; i < count - 1 && cues.length < 256; i++) {
      const before = peaks.slice(Math.max(0, i - 6), i);
      const average = before.reduce((total, value) => total + value, 0) / before.length;
      const time = data.startSeconds + (i * span) / count;
      if (
        peaks[i]! > 0.04 &&
        peaks[i]! > average * 1.8 &&
        peaks[i]! > peaks[i - 1]! + 0.025 &&
        !cues.some((c) => Math.abs(c.time - time) < 0.14)
      )
        cues.push({ name: 'Onset ' + (cues.length + 1), time });
    }
    setStatus(cues.length - recipe.cues.length + ' candidate onsets found in this waveform window.');
    if (cues.length > recipe.cues.length) change({ ...recipe, cues });
  }
  async function audition() {
    try {
      if (context.current) {
        await context.current.close();
        context.current = null;
        setStatus('Cue playback stopped.');
        return;
      }
      const marks = recipe.cues
        .filter((c) => c.time >= visible && c.time <= Math.min(duration, visible + 30))
        .sort((a, b) => a.time - b.time);
      if (!marks.length) {
        setStatus('There are no cues in this window.');
        return;
      }
      const ctx = new AudioContext();
      context.current = ctx;
      await ctx.resume();
      for (const [i, m] of marks.entries()) {
        const tick = ctx.createOscillator(),
          g = ctx.createGain();
        const t = ctx.currentTime + 0.03 + (m.time - visible);
        tick.frequency.value = 900;
        g.gain.setValueAtTime(0.12, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
        tick.connect(g).connect(ctx.destination);
        tick.start(t);
        tick.stop(t + 0.04);
        if (i === marks.length - 1)
          tick.onended = () => {
            if (context.current === ctx) {
              context.current = null;
              void ctx.close();
              setStatus('Cue playback finished.');
            }
          };
      }
      setStatus('Playing cues from ' + visible.toFixed(2) + ' s.');
    } catch {
      setStatus('Cue playback is unavailable.');
    }
  }
  return (
    <div data-audio-tool="audio-beats" className="space-y-3">
      <Numeric
        label="Cue time (s)"
        value={start}
        max={duration}
        step={0.001}
        change={(time) => {
          tap.current = null;
          setAt(time);
        }}
      />
      <div className="flex flex-wrap gap-2">
        <StudioButton disabled={duration <= 0 || recipe.cues.length >= 256} onClick={() => mark(start)}>
          Place beat
        </StudioButton>
        <StudioButton
          disabled={!duration || recipe.cues.length >= 256}
          onClick={() => {
            const now = performance.now();
            if (!tap.current || now - tap.current.clock > 30000) tap.current = { clock: now, start };
            const t = tap.current.start + (now - tap.current.clock) / 1000;
            mark(t);
            if (t >= duration) tap.current = null;
          }}
        >
          Tap rhythm
        </StudioButton>
        <StudioButton disabled={!window?.data} onClick={find}>
          Find onsets in this window
        </StudioButton>
        <StudioButton disabled={!recipe.cues.length} onClick={() => void audition()}>
          Audition cue clicks
        </StudioButton>
      </div>
      {recipe.cues.map((cue, i) => (
        <fieldset key={i} className="grid grid-cols-2 gap-2">
          <legend>Cue {i + 1}</legend>
          <Label
            name="Cue label"
            value={cue.name}
            change={(name) => change({ ...recipe, cues: replaceAt(recipe.cues, i, { ...cue, name }) })}
          />
          <Numeric
            label="Cue position (s)"
            value={cue.time}
            max={duration}
            step={0.001}
            change={(time) => change({ ...recipe, cues: replaceAt(recipe.cues, i, { ...cue, time }) })}
          />
          <StudioButton onClick={() => change({ ...recipe, cues: removeAt(recipe.cues, i) })}>Remove cue</StudioButton>
        </fieldset>
      ))}
      {status && <p role="status">{status}</p>}
    </div>
  );
}

export function RepaintEditor({
  source,
  position,
  duration,
  edits,
  save,
}: Timed & { edits: RepaintPassage[]; save: (v: RepaintPassage[]) => void }) {
  const [index, setIndex] = useState(0);
  const current = Math.max(0, Math.min(index, edits.length - 1)),
    v = edits[current];
  const put = (p: Partial<RepaintPassage>) => v && save(replaceAt(edits, current, { ...v, ...p }));
  function move(d: number) {
    const next = [...edits];
    [next[current + d], next[current]] = [next[current]!, next[current + d]!];
    save(next);
    setIndex(current + d);
  }
  return (
    <div data-audio-tool="audio-repaint" className="space-y-3">
      <StudioButton
        disabled={!duration || edits.length >= 32}
        onClick={() => {
          setIndex(edits.length);
          save(
            joined(edits, { ...limits(position, duration), name: 'Passage ' + (edits.length + 1), instruction: '' }),
          );
        }}
      >
        Add repaint passage
      </StudioButton>
      {v && (
        <>
          <Choice
            label="Passage in render order"
            values={edits.map((e, i) => [String(i), i + 1 + '. ' + e.name])}
            value={String(current)}
            change={(v) => setIndex(Number(v))}
          />
          <Label name="Passage name" value={v.name} change={(name) => put({ name })} />
          <Label
            name="Repaint instruction"
            value={v.instruction}
            limit={1000}
            change={(instruction) => put({ instruction })}
          />
          <AudioPassageEditor
            source={source}
            passage={v}
            allowContext
            showGain={false}
            change={(p) => put({ start: p.start, end: p.end })}
          />
          <div className="flex flex-wrap gap-2">
            <StudioButton disabled={current === 0} onClick={() => move(-1)}>
              Move earlier
            </StudioButton>
            <StudioButton disabled={current === edits.length - 1} onClick={() => move(1)}>
              Move later
            </StudioButton>
            <StudioButton onClick={() => save(removeAt(edits, current))}>Remove passage</StudioButton>
          </div>
        </>
      )}
      <p>
        Apply saves the ordered ranges and instructions. Listen here to the source passage before running a compatible
        repaint operation.
      </p>
    </div>
  );
}

function transcriptTimes(value: unknown, duration: number): SpeechRepair[] {
  if (!value || typeof value !== 'object') throw new Error('Choose a transcript with timed words or chunks.');
  const data = value as { words?: unknown; chunks?: unknown };
  const rows = Array.isArray(value) ? value : Array.isArray(data.words) ? data.words : data.chunks;
  if (!Array.isArray(rows) || rows.length > 5000)
    throw new Error('Use a JSON transcript with up to 5,000 timed words or chunks.');
  return rows.map((row) => {
    if (!row || typeof row !== 'object') throw new Error('A transcript entry is missing its timing.');
    const start = row.start ?? row.timestamp?.[0],
      end = row.end ?? row.timestamp?.[1],
      name = row.word ?? row.text ?? row.name;
    if (
      typeof name !== 'string' ||
      !name.trim() ||
      typeof start !== 'number' ||
      typeof end !== 'number' ||
      !(start >= 0 && end > start && end <= duration)
    )
      throw new Error('Each transcript entry needs text and a valid start and end in this recording.');
    return { name: name.trim().slice(0, 128), start, end, mode: 'silence' };
  });
}
export function SpeechEditor({
  source,
  position,
  duration,
  edits,
  save,
}: Timed & { edits: SpeechRepair[]; save: (v: SpeechRepair[]) => void }) {
  const [index, setIndex] = useState(0),
    [words, setWords] = useState<SpeechRepair[]>([]),
    [word, setWord] = useState('0'),
    [message, setMessage] = useState('');
  const picker = useRef<HTMLInputElement>(null);
  const current = Math.max(0, Math.min(index, edits.length - 1)),
    v = edits[current];
  const put = (p: Partial<SpeechRepair>) => v && save(replaceAt(edits, current, { ...v, ...p }));
  const add = (entry: SpeechRepair) => {
    if (edits.some((e) => entry.start < e.end && entry.end > e.start)) {
      setMessage('The selected phrase overlaps an existing repair.');
      return;
    }
    setIndex(edits.length);
    save(joined(edits, entry));
    setMessage('');
  };
  return (
    <div data-audio-tool="audio-speech" className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <StudioButton
          disabled={!duration || edits.length >= 32}
          onClick={() =>
            add({ ...limits(position, duration), name: 'Phrase ' + (edits.length + 1), mode: 'silence', fadeMs: 8 })
          }
        >
          Mark phrase at playhead
        </StudioButton>
        <StudioButton disabled={!duration} onClick={() => picker.current?.click()}>
          Import timed transcript
        </StudioButton>
        <ModiffInput
          ref={picker}
          type="file"
          hidden
          accept=".json,application/json"
          onChange={async (e) => {
            const f = e.currentTarget.files?.[0];
            e.currentTarget.value = '';
            if (!f) return;
            try {
              if (f.size > 2_000_000) throw new Error('Choose a transcript smaller than 2 MB.');
              setWords(transcriptTimes(JSON.parse(await f.text()), duration));
              setWord('0');
              setMessage('');
            } catch (error) {
              setMessage(error instanceof Error ? error.message : 'Could not import transcript.');
            }
          }}
        />
      </div>
      {words.length > 0 && (
        <>
          <Choice
            label="Transcript phrase"
            value={word}
            values={words.map((w, i) => [String(i), w.start.toFixed(2) + ' s · ' + w.name])}
            change={setWord}
          />
          <StudioButton disabled={edits.length >= 32} onClick={() => add(words[Number(word)]!)}>
            Repair selected phrase
          </StudioButton>
        </>
      )}
      {v && (
        <>
          <Choice
            label="Speech passage"
            value={String(current)}
            values={edits.map((e, i) => [String(i), e.name])}
            change={(v) => setIndex(Number(v))}
          />
          <Label name="Phrase" value={v.name} change={(name) => put({ name })} />
          <AudioPassageEditor
            source={source}
            passage={{ start: v.start, end: v.end }}
            allowContext
            showGain={false}
            change={(p) => put({ start: p.start, end: p.end })}
          />
          <Choice
            label="Fill phrase with"
            value={v.mode}
            values={[
              ['silence', 'Silence'],
              ['room', 'Room tone'],
              ['take', 'Replacement take'],
            ]}
            change={(mode) => put({ mode: mode as SpeechRepair['mode'], file: undefined })}
          />
          {v.mode !== 'silence' && (
            <>
              <ImportAsset
                key={current + '-' + v.mode}
                kind="audio"
                label={v.mode === 'room' ? 'Import room tone' : 'Import replacement take'}
                select={(file) => put({ file })}
              />
              {v.mode === 'take' && <SourceTakeRecorder key={current} select={(file) => put({ file })} />}
              {v.file && (
                <p className="truncate" title={v.file}>
                  {v.file.split('/').pop()}
                </p>
              )}
            </>
          )}
          <Numeric label="Edge crossfade (ms)" value={v.fadeMs ?? 8} max={250} change={(fadeMs) => put({ fadeMs })} />
          <StudioButton onClick={() => save(removeAt(edits, current))}>Remove repair</StudioButton>
        </>
      )}
      {message && <p role="status">{message}</p>}
    </div>
  );
}
