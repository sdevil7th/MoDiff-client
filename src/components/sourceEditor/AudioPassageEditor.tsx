import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { useAudioWindow, type AudioWindow } from './useAudioWindow';
import { ModiffCheckbox, StudioButton } from '../../ui';
import { fileBackedMediaPreviewUrl } from '../../studio/outputUtils';
import { Choice, Numeric } from './Fields';
import type { AudioPassage } from './audioGuidanceTypes';

function Wave({ data, color }: { data: AudioWindow; color: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 384 100"
      preserveAspectRatio="none"
      className={'absolute inset-0 h-full w-full ' + color}
    >
      {data.peaks.map((channel, i) => {
        const center = (100 * (i + 0.5)) / data.peaks.length;
        const scale = 48 / data.peaks.length;
        return (
          <path
            key={i}
            fill="none"
            stroke="currentColor"
            d={channel
              .map(([low, high], x) => 'M' + x + ' ' + (center - high * scale) + 'V' + (center - low * scale + 0.45))
              .join(' ')}
          />
        );
      })}
    </svg>
  );
}

export function AudioPassageEditor({
  source,
  passage,
  change,
  showGain = true,
  stereoSelection,
  allowContext = false,
}: {
  source: string | null;
  passage: AudioPassage;
  change: (next: AudioPassage) => void;
  showGain?: boolean;
  allowContext?: boolean;
  stereoSelection?: {
    mode: 'recording' | 'center' | 'sides';
    change: (mode: 'recording' | 'center' | 'sides') => void;
  };
}) {
  const file = passage.file || source;
  const [view, setView] = useState(0);
  const [audition, setAudition] = useState<'part' | 'source'>('part');
  const [loop, setLoop] = useState(false);
  const [context, setContext] = useState(false);
  const [error, setError] = useState('');
  const [playing, setPlaying] = useState(false);
  const [playhead, setPlayhead] = useState(0);
  const audio = useRef<HTMLAudioElement>(null);
  const audioGraph = useRef<{ ctx: AudioContext; gain: GainNode } | null>(null);
  const startGesture = useRef<{ t: number; x: number } | null>(null);
  const [range, setRange] = useState<[number, number] | null>(null);
  const window = useAudioWindow(file, view);
  const original = useAudioWindow(file !== source ? source : null, view);
  const data = window?.data;
  const duration = data?.durationSeconds || 0;
  const start = passage.start ?? 0,
    end = passage.end ?? duration;
  const heardStart = Math.max(0, start - (allowContext && context ? 0.25 : 0));
  const heardEnd = Math.min(duration, end + (allowContext && context ? 0.25 : 0));
  const monitor = audition === 'source' ? source : file;
  const monitorError = window?.error || (audition === 'source' ? original?.error : '');
  const level = audition === 'part' ? (passage.gainDb ?? 0) : 0;
  useEffect(() => {
    audio.current?.pause();
    setPlayhead(0);
    setView(0);
    setError('');
    setAudition('part');
  }, [file, source]);
  useEffect(
    () => () => {
      void audioGraph.current?.ctx.close();
    },
    [],
  );
  useEffect(() => {
    if (audioGraph.current) audioGraph.current.gain.gain.value = 10 ** (level / 20);
  }, [level]);
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const listen = () => {
      const p = audio.current;
      if (!p || p.paused) return;
      if (p.currentTime >= heardEnd && heardEnd > heardStart) {
        if (loop) p.currentTime = heardStart;
        else {
          p.pause();
          p.currentTime = heardEnd;
        }
      }
      setPlayhead(p.currentTime);
      frame = requestAnimationFrame(listen);
    };
    frame = requestAnimationFrame(listen);
    return () => cancelAnimationFrame(frame);
  }, [playing, loop, heardStart, heardEnd]);
  async function listen() {
    const p = audio.current;
    if (!p || !monitor) return;
    if (!p.paused) {
      p.pause();
      return;
    }
    try {
      if (!audioGraph.current) {
        const ctx = new AudioContext();
        const gain = ctx.createGain();
        ctx.createMediaElementSource(p).connect(gain).connect(ctx.destination);
        audioGraph.current = { ctx, gain };
      }
      audioGraph.current.gain.gain.value = 10 ** (level / 20);
      await audioGraph.current.ctx.resume();
      if (p.currentTime < heardStart || p.currentTime >= heardEnd || p.ended) p.currentTime = heardStart;
      await p.play();
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not play the selected passage.');
    }
  }
  function select(s: number, e: number) {
    if (!data || e <= s) return;
    change({ ...passage, start: s, end: e });
    audio.current?.pause();
    if (audio.current) audio.current.currentTime = s;
    setPlayhead(s);
  }
  function seek(t: number) {
    const pos = Math.max(0, Math.min(duration, t));
    if (audio.current) audio.current.currentTime = pos;
    setPlayhead(pos);
  }
  function key(e: KeyboardEvent) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End', ' '].includes(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === ' ') {
      void listen();
      return;
    }
    const at =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? duration
          : Math.max(
              0,
              Math.min(
                duration,
                (e.shiftKey ? end : playhead) + (e.key === 'ArrowLeft' ? -1 : 1) * (e.altKey ? 0.001 : 0.05),
              ),
            );
    if (e.shiftKey) select(start, at);
    else seek(at);
  }
  function timeAt(e: PointerEvent) {
    const box = e.currentTarget.getBoundingClientRect();
    return (
      data!.startSeconds +
      Math.max(0, Math.min(1, (e.clientX - box.left) / box.width)) * (data!.endSeconds - data!.startSeconds)
    );
  }
  const percent = (t: number) =>
    data ? 100 * Math.max(0, Math.min(1, (t - data.startSeconds) / (data.endSeconds - data.startSeconds))) : 0;
  return (
    <section className="min-w-0 space-y-3" aria-label="Sound passage">
      {stereoSelection && data && data.peaks.length === 2 && (
        <>
          <Choice
            label="Isolate from stereo field"
            value={stereoSelection.mode}
            values={[
              ['recording', 'Use whole recording'],
              ['center', 'Center sound shared by both channels'],
              ['sides', 'Side sound that differs between channels'],
            ]}
            change={(v) => stereoSelection.change(v as typeof stereoSelection.mode)}
          />
          {stereoSelection.mode !== 'recording' && (
            <p>Listen to the recording here. Preview edit to compare the selected sound with the rest of the mix.</p>
          )}
        </>
      )}
      {monitor && (
        <audio
          ref={audio}
          preload="metadata"
          crossOrigin="anonymous"
          src={fileBackedMediaPreviewUrl(monitor, 'audio')}
          onLoadedMetadata={() => {
            if (audio.current && start < audio.current.duration) audio.current.currentTime = start;
          }}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => {
            if (loop && audio.current) {
              audio.current.currentTime = heardStart;
              void audio.current.play().catch(() => setError('Playback stopped.'));
            }
          }}
        />
      )}
      {data && (
        <div className="space-y-1">
          <div className="flex justify-between text-xs text-modiff-subtle-text">
            <span>{data.startSeconds.toFixed(2)} s</span>
            <span>
              {data.sampleRate} Hz · {data.peaks.length} ch
            </span>
            <span>{data.endSeconds.toFixed(2)} s</span>
          </div>
          {original?.data && (
            <div className="relative h-14 overflow-hidden rounded-modiff-panel border border-modiff-border bg-modiff-bg">
              <Wave data={original.data} color="text-modiff-subtle-text" />
              <span className="relative rounded bg-modiff-bg px-1 text-xs">Source recording</span>
            </div>
          )}
          <div
            tabIndex={0}
            role="slider"
            aria-label="Passage playhead"
            aria-valuemin={0}
            aria-valuemax={duration}
            aria-valuenow={Math.min(playhead, duration)}
            aria-valuetext={playhead.toFixed(3) + ' seconds'}
            className="relative h-24 cursor-crosshair touch-none overflow-hidden rounded-modiff-panel border border-modiff-border bg-modiff-bg focus-visible:outline-modiff-focus"
            onKeyDown={key}
            onPointerDown={(e) => {
              if (!e.isPrimary || e.button !== 0) return;
              e.currentTarget.focus();
              startGesture.current = { t: timeAt(e), x: e.clientX };
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              if (!e.isPrimary || !startGesture.current || Math.abs(e.clientX - startGesture.current.x) < 3) return;
              const t = timeAt(e);
              setRange([Math.min(startGesture.current.t, t), Math.max(startGesture.current.t, t)]);
            }}
            onPointerUp={(e) => {
              if (!startGesture.current || !e.isPrimary) return;
              const t = timeAt(e);
              if (Math.abs(e.clientX - startGesture.current.x) >= 3)
                select(Math.min(startGesture.current.t, t), Math.max(startGesture.current.t, t));
              else seek(t);
              startGesture.current = null;
              setRange(null);
            }}
            onPointerCancel={() => {
              startGesture.current = null;
              setRange(null);
            }}
          >
            <Wave data={data} color="text-hf-yellow" />
            <svg aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full">
              <rect
                x={percent(range?.[0] ?? start) + '%'}
                width={Math.max(0, percent(range?.[1] ?? end) - percent(range?.[0] ?? start)) + '%'}
                height="100%"
                className="fill-hf-yellow/10 stroke-hf-yellow"
              />
              <line
                x1={percent(playhead) + '%'}
                x2={percent(playhead) + '%'}
                y1={0}
                y2="100%"
                className="stroke-modiff-text"
              />
            </svg>
          </div>
          {duration > 30 && (
            <Numeric
              label="Waveform window starts (s)"
              value={view}
              max={Math.max(0, duration - 0.001)}
              step={1}
              change={setView}
            />
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <StudioButton disabled={!data || !monitor} onClick={() => void listen()}>
          {playing ? 'Pause' : 'Play passage'}
        </StudioButton>
        <ModiffCheckbox label="Loop passage" checked={loop} onCheckedChange={setLoop} />
        {allowContext && (
          <ModiffCheckbox
            label="Hear 250 ms around each join"
            checked={context}
            onCheckedChange={(checked) => {
              audio.current?.pause();
              if (audio.current) audio.current.currentTime = checked ? Math.max(0, start - 0.25) : start;
              setContext(checked);
            }}
          />
        )}
        {source && source !== file && (
          <StudioButton
            onClick={() => {
              audio.current?.pause();
              setAudition(audition === 'source' ? 'part' : 'source');
            }}
          >
            {audition === 'source' ? 'Hear selected part' : 'Hear original recording'}
          </StudioButton>
        )}
      </div>
      {data && (
        <div className="grid gap-2 sm:grid-cols-2">
          <Numeric label="Passage in (s)" value={start} max={end} step={0.001} change={(t) => select(t, end)} />
          <Numeric
            label="Passage out (s)"
            value={end}
            min={start}
            max={duration}
            step={0.001}
            change={(t) => select(start, t)}
          />
          {showGain && (
            <Numeric
              label="Selected sound gain (dB)"
              value={passage.gainDb ?? 0}
              min={-36}
              max={6}
              step={0.5}
              change={(gainDb) => change({ ...passage, gainDb })}
            />
          )}
        </div>
      )}
      {(error || monitorError) && <p role="alert">{error || monitorError}</p>}
    </section>
  );
}
