import { useEffect, useRef, useState, type RefObject } from 'react';
import config from '../../../app.config';
import { StudioButton, ModiffFieldShell, ModiffInput } from '../../ui';
import { Numeric, Choice } from './Fields';
import { ImportAsset } from './ImportAsset';
import type { Recipe } from './types';

export type PlanPoint = { time: number; x: number; y: number; zoom?: number };
export type DrivingSpeech = { file: string; offset: number; in: number; out?: number };
type Props = { recipe: Recipe; change: (r: Recipe) => void; time: number; activeTool: string };
const clamp = (n: number, low = 0, high = 1) => Math.min(high, Math.max(n, low));
function field(tool: string) {
  return tool === 'camera' ? 'cameraKeys' : 'subjectPath';
}
function fit(x: number, y: number, zoom: number): Pick<PlanPoint, 'x' | 'y' | 'zoom'> {
  const half = 0.5 / zoom;
  return { x: clamp(x, half, 1 - half), y: clamp(y, half, 1 - half), zoom };
}
function atTime(points: PlanPoint[], time: number, camera: boolean): PlanPoint {
  const first = points[0],
    last = points[points.length - 1];
  if (!first || !last) return { time, x: 0.5, y: 0.5, ...(camera ? { zoom: 1.5 } : {}) };
  if (time <= first.time) return { ...first, time };
  if (time >= last.time) return { ...last, time };
  const idx = points.findIndex((p) => p.time >= time);
  const a = points[idx - 1]!,
    b = points[idx]!,
    w = (time - a.time) / (b.time - a.time);
  const x = a.x + (b.x - a.x) * w,
    y = a.y + (b.y - a.y) * w;
  return { time, ...(camera ? fit(x, y, a.zoom! + (b.zoom! - a.zoom!) * w) : { x, y }) };
}
function put(props: Props, point: PlanPoint) {
  const key = field(props.activeTool),
    keys = props.recipe[key] ?? [];
  const next = keys.filter((p) => Math.abs(p.time - point.time) >= 1e-5);
  if (next.length >= 256) return;
  props.change({ ...props.recipe, [key]: [...next, point].sort((a, b) => a.time - b.time) });
}
export function ShotOverlay(props: Props) {
  const { activeTool, recipe, time } = props;
  const [drag, setDrag] = useState<PlanPoint | null>(null);
  const camera = activeTool === 'camera';
  if (!camera && activeTool !== 'objectpath') return null;
  const keys = recipe[field(activeTool)] ?? [];
  const p = drag ?? atTime(keys, time, camera);
  const half = 500 / (p.zoom ?? 1);
  const marker = (x: number, y: number) => ({
    time,
    ...(camera ? fit(x, y, p.zoom ?? 1.5) : { x: clamp(x), y: clamp(y) }),
  });
  const hit = (e: React.PointerEvent<SVGSVGElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    return marker((e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height);
  };
  const outside = time < recipe.start || (recipe.end !== undefined && time > recipe.end);
  return (
    <svg
      viewBox="0 0 1000 1000"
      preserveAspectRatio="none"
      role="group"
      aria-label={camera ? 'Camera framing on source' : 'Subject path on source'}
      className="absolute inset-0 h-full w-full cursor-crosshair touch-none"
      tabIndex={0}
      onPointerDown={(e) => {
        if (outside || e.button !== 0 || !e.isPrimary) return;
        e.currentTarget.parentElement?.querySelector('video')?.pause();
        e.currentTarget.setPointerCapture(e.pointerId);
        setDrag(hit(e));
      }}
      onPointerMove={(e) => {
        if (drag && e.currentTarget.hasPointerCapture(e.pointerId)) setDrag(hit(e));
      }}
      onPointerUp={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          put(props, hit(e));
          setDrag(null);
        }
      }}
      onPointerCancel={() => setDrag(null)}
      onKeyDown={(e) => {
        if (outside) return;
        const step = e.shiftKey ? 0.05 : 0.01;
        const delta: Record<string, [number, number]> = {
          ArrowLeft: [-step, 0],
          ArrowRight: [step, 0],
          ArrowUp: [0, -step],
          ArrowDown: [0, step],
        };
        const d = delta[e.key];
        if (!d && e.key !== 'Enter') return;
        e.preventDefault();
        e.stopPropagation();
        put(props, marker(p.x + (d?.[0] ?? 0), p.y + (d?.[1] ?? 0)));
      }}
    >
      {camera ? (
        <rect
          x={p.x * 1000 - half}
          y={p.y * 1000 - half}
          width={half * 2}
          height={half * 2}
          stroke="var(--color-hf-yellow)"
          strokeWidth={2}
          vectorEffect="non-scaling-stroke"
          fill="none"
        />
      ) : (
        <polyline
          points={keys.map((k) => k.x * 1000 + ',' + k.y * 1000).join(' ')}
          fill="none"
          stroke="var(--color-hf-yellow)"
          strokeWidth={2}
          vectorEffect="non-scaling-stroke"
        />
      )}
      <path
        d={`M ${p.x * 1000 - 9} ${p.y * 1000} h18 M ${p.x * 1000} ${p.y * 1000 - 9} v18`}
        stroke="var(--color-hf-yellow)"
        strokeWidth={3}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
export function ShotControls(props: Props & { seek: (t: number) => void; duration: number; frameTimes: number[] }) {
  const { activeTool, recipe, time, change, seek, duration, frameTimes } = props;
  const camera = activeTool === 'camera',
    key = field(activeTool),
    keys = recipe[key] ?? [];
  const [movement, setMovement] = useState('pan-right');
  const [interval, setInterval] = useState('all');
  const p = atTime(keys, time, camera);
  const end = Math.min(recipe.end ?? duration, duration);
  const usable = time >= recipe.start && time <= end && end > recipe.start;
  const position = (x: number, y: number, zoom = p.zoom ?? 1.5) =>
    put(props, { time, ...(camera ? fit(x, y, zoom) : { x, y }) });
  return (
    <fieldset className="grid min-w-0 gap-2 rounded-modiff-panel border border-modiff-border p-3">
      <legend className="px-1 font-semibold">{camera ? 'Camera framing plan' : 'Subject motion plan'}</legend>
      <p className="text-sm text-modiff-subtle-text">
        Scrub and place a point on the picture. Playback previews the path. Save it with the Shot plan output for
        review. Video generation has no compatible input yet.
      </p>
      {camera ? (
        <div className="flex flex-wrap items-end gap-2">
          <Choice
            label="Movement"
            value={movement}
            change={setMovement}
            values={[
              ['pan-right', 'Pan right'],
              ['pan-left', 'Pan left'],
              ['push', 'Push in'],
              ['hold', 'Hold'],
            ]}
          />
          <Choice
            label="Interval"
            value={interval}
            change={setInterval}
            values={[
              ['all', 'Entire selection'],
              ['first', 'First half'],
              ['last', 'Second half'],
            ]}
          />
          <StudioButton
            disabled={end <= recipe.start}
            onClick={() => {
              const visible = frameTimes.filter((t) => t < end);
              const lastVisible = visible[visible.length - 1];
              // The loaded window may not contain the last frame. The selection end remains a valid path boundary.
              const last = lastVisible !== undefined && end - lastVisible < 0.08 ? lastVisible : end;
              const middle = (recipe.start + last) / 2,
                a = interval === 'last' ? middle : recipe.start,
                b = interval === 'first' ? middle : last;
              if (a === b) return;
              const ax = movement === 'pan-right' ? 0.35 : movement === 'pan-left' ? 0.65 : 0.5;
              const bx = movement === 'pan-right' ? 0.65 : movement === 'pan-left' ? 0.35 : 0.5;
              const pair = [
                { time: a, ...fit(ax, 0.5, movement === 'push' ? 1 : 1.5) },
                { time: b, ...fit(bx, 0.5, 1.5) },
              ];
              change({
                ...recipe,
                cameraKeys: [...keys.filter((k) => k.time < a || k.time > b), ...pair].sort((x, y) => x.time - y.time),
              });
            }}
          >
            {keys.length ? 'Replace interval' : 'Place movement'}
          </StudioButton>
        </div>
      ) : (
        <ModiffFieldShell label="Subject">
          <ModiffInput
            value={recipe.subjectName ?? 'Subject'}
            maxLength={120}
            onChange={(e) => change({ ...recipe, subjectName: e.target.value })}
          />
        </ModiffFieldShell>
      )}
      {usable && (
        <div className="flex flex-wrap items-end gap-2">
          <Numeric
            label="Horizontal (%)"
            max={100}
            value={Math.round(p.x * 100)}
            change={(n) => position(n / 100, p.y)}
          />
          <Numeric
            label="Vertical (%)"
            max={100}
            value={Math.round(p.y * 100)}
            change={(n) => position(p.x, n / 100)}
          />
          {camera && (
            <Numeric label="Zoom" min={1} max={8} step={0.1} value={p.zoom!} change={(n) => position(p.x, p.y, n)} />
          )}
          <StudioButton onClick={() => put(props, p)}>Mark current position</StudioButton>
        </div>
      )}
      {keys.map((k, i) => (
        <div key={k.time} className="flex items-center justify-between gap-2">
          <StudioButton onClick={() => seek(k.time)}>
            Point {i + 1} · {k.time.toFixed(3)} s
          </StudioButton>
          <StudioButton
            aria-label={'Remove point ' + (i + 1)}
            onClick={() => change({ ...recipe, [key]: keys.filter((_, j) => j !== i) })}
          >
            Remove
          </StudioButton>
        </div>
      ))}
    </fieldset>
  );
}

export function SpeechControls({
  recipe,
  change,
  position,
  player,
  duration,
}: {
  recipe: Recipe;
  change: (r: Recipe) => void;
  position: number;
  player?: RefObject<HTMLMediaElement | null>;
  duration: number;
}) {
  const guide = recipe.speechGuide,
    audio = useRef<HTMLAudioElement>(null);
  const shotEnd = recipe.end ?? duration;
  const [length, setLength] = useState(0),
    [audition, setAudition] = useState(false),
    [message, setMessage] = useState('');
  useEffect(() => {
    if (!audition || !guide || !audio.current || !player?.current) return;
    const picture = player.current,
      sound = audio.current,
      wasMuted = picture.muted;
    picture.muted = true;
    const end = Math.min(guide.out ?? sound.duration, guide.in + shotEnd - guide.offset);
    const sync = () => {
      const t = guide.in + picture.currentTime - guide.offset;
      if (picture.ended || t >= end) {
        sound.pause();
        setAudition(false);
        return;
      }
      if (picture.paused || t < guide.in) {
        sound.pause();
        return;
      }
      if (Math.abs(sound.currentTime - t) > 0.08) sound.currentTime = t;
      sound.playbackRate = picture.playbackRate;
      if (sound.paused)
        void sound.play().catch(() => {
          setMessage('Press play to allow audio in this browser.');
          setAudition(false);
        });
    };
    const events = ['play', 'pause', 'seeked', 'timeupdate', 'ratechange', 'ended'];
    for (const event of events) picture.addEventListener(event, sync);
    picture.currentTime = guide.offset;
    void picture
      .play()
      .then(sync)
      .catch(() => {
        setAudition(false);
        setMessage('Playback is unavailable. Check the clip and recording.');
      });
    return () => {
      events.forEach((event) => picture.removeEventListener(event, sync));
      sound.pause();
      picture.pause();
      picture.muted = wasMuted;
    };
  }, [audition, guide, player, shotEnd]);
  const update = (patch: Partial<DrivingSpeech>) => {
    if (guide) {
      setAudition(false);
      change({ ...recipe, speechGuide: { ...guide, ...patch } });
    }
  };
  return (
    <fieldset className="grid min-w-0 gap-2 rounded-modiff-panel border border-modiff-border p-3">
      <legend className="px-1 font-semibold">Driving speech</legend>
      <p className="text-sm text-modiff-subtle-text">
        Align a spoken passage with the picture and audition it. Its placement is saved in the Shot plan. Lip-sync
        generation needs a compatible model.
      </p>
      <ImportAsset
        kind="audio"
        label={guide ? 'Replace speech' : 'Choose speech recording'}
        select={(file) => {
          setLength(0);
          setAudition(false);
          setMessage('');
          change({ ...recipe, speechGuide: { file, offset: recipe.start, in: 0 } });
        }}
      />
      {guide && (
        <>
          <audio
            key={guide.file}
            aria-label="Driving recording"
            ref={audio}
            controls
            preload="metadata"
            className="max-w-full"
            src={config.serverAddress + '/file?file=' + encodeURIComponent(guide.file)}
            onLoadedMetadata={(e) => setLength(e.currentTarget.duration)}
            onError={() =>
              setMessage('This browser cannot audition the recording. Choose a WAV or another playable format.')
            }
          />
          <div className="flex flex-wrap items-end gap-2">
            <Numeric
              label="Place at (s)"
              min={recipe.start}
              max={shotEnd}
              step={0.01}
              value={guide.offset}
              change={(offset) => update({ offset })}
            />
            {length > 0 && (
              <>
                <Numeric
                  label="Speech in (s)"
                  max={length}
                  step={0.01}
                  value={guide.in}
                  change={(n) => update({ in: n })}
                />
                <Numeric
                  label="Speech out (s)"
                  max={length}
                  min={guide.in}
                  step={0.01}
                  value={guide.out ?? Math.min(length, guide.in + shotEnd - guide.offset)}
                  change={(out) => update({ out })}
                />
              </>
            )}
            <StudioButton
              disabled={position < recipe.start || position >= shotEnd}
              onClick={() => update({ offset: position })}
            >
              Align at playhead
            </StudioButton>
            <StudioButton disabled={!length || !player?.current} onClick={() => setAudition(!audition)}>
              {audition ? 'Stop audition' : 'Audition with picture'}
            </StudioButton>
            <StudioButton
              onClick={() => {
                setAudition(false);
                change({ ...recipe, speechGuide: undefined });
              }}
            >
              Remove recording
            </StudioButton>
          </div>
        </>
      )}
      {message && <p role="status">{message}</p>}
    </fieldset>
  );
}
