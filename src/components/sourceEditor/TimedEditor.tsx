import { useEffect, useRef, useState, type PointerEvent } from 'react';
import config from '../../../app.config';
import { requestJson } from '../../utils/requestJson';
import { fileBackedMediaPreviewUrl } from '../../studio/outputUtils';
import { ModiffCheckbox, ModiffDisclosure, ModiffFieldShell, ModiffInput, StudioButton } from '../../ui';
import type { EditorProps } from './types';
import { Choice, Numeric } from './Fields';
import { VideoRegions } from './VideoRegions';
import { VideoFraming } from './VideoFraming';
import { AudioLayers } from './AudioLayers';
import { AudioGuidance } from './AudioGuidance';
import { VideoGuidance } from './VideoGuidance';

type WindowInfo = {
  width?: number;
  height?: number;
  motionTracking?: boolean;
  startSeconds: number;
  endSeconds: number;
  durationSeconds: number;
  hasAudio: boolean;
  channelNames?: string[];
  peaks?: [number, number][][];
  frameTimes?: number[];
  frameAtStart?: number;
  filmstrip?: { time: number; image: string }[];
  spectrogram?: string;
  sampleRate?: number;
};
export function TimedEditor({
  source,
  recipe,
  change,
  activeTool,
  owner,
  destination,
}: EditorProps & { activeTool: string; owner?: string; destination?: string }) {
  const player = useRef<HTMLMediaElement | null>(null);
  const [videoAspect, setVideoAspect] = useState(16 / 9);
  const [span, setSpan] = useState(10),
    [offset, setOffset] = useState(0),
    [position, setPosition] = useState(0);
  const [info, setInfo] = useState<WindowInfo>(),
    [error, setError] = useState(''),
    [proxy, setProxy] = useState(false);
  const [loop, setLoop] = useState(false),
    [cueName, setCueName] = useState(''),
    [rangeName, setRangeName] = useState('');
  const video = recipe.kind === 'video';
  const [showSpectrum, setShowSpectrum] = useState(false);
  const [speed, setSpeed] = useState('1');
  const [snapMode, setSnapMode] = useState('zero'),
    [snapStatus, setSnapStatus] = useState('');
  const snapRequest = useRef<AbortController | null>(null);
  const currentEdit = useRef(recipe);
  currentEdit.current = recipe;
  useEffect(() => () => snapRequest.current?.abort(), [source]);
  const [dragRange, setDragRange] = useState<[number, number] | null>(null);
  const drag = useRef<{ start: number; x: number } | null>(null);
  const url = source
    ? proxy
      ? fileBackedMediaPreviewUrl(source, video ? 'video' : 'audio')
      : config.serverAddress + '/file?file=' + encodeURIComponent(source)
    : '';
  useEffect(() => {
    if (!source) return;
    const c = new AbortController();
    const query = new URLSearchParams({
      file: source,
      track: video ? 'video' : 'audio',
      start: String(offset),
      span: String(span),
      bins: '256',
      details: video || showSpectrum ? '1' : '0',
    });
    void requestJson<WindowInfo>(config.serverAddress + '/media/timeline?' + query, {
      signal: c.signal,
      timeoutMs: 35000,
    })
      .then(async (data) => {
        if (video && data.hasAudio && recipe.linkedAudio && !c.signal.aborted) {
          query.set('track', 'audio');
          query.set('details', '0');
          const sound = await requestJson<WindowInfo>(config.serverAddress + '/media/timeline?' + query, {
            signal: c.signal,
            timeoutMs: 35000,
          });
          data = { ...data, peaks: sound.peaks, channelNames: sound.channelNames, sampleRate: sound.sampleRate };
        }
        if (!c.signal.aborted) {
          setInfo(data);
          setError('');
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [source, offset, span, video, showSpectrum, recipe.linkedAudio]);
  const duration = info?.durationSeconds ?? 0,
    end = recipe.end ?? duration;
  const column = (t: number) =>
    info ? 256 * Math.max(0, Math.min(1, (t - info.startSeconds) / (info.endSeconds - info.startSeconds))) : 0;
  const waveTime = (e: PointerEvent<SVGSVGElement>) => {
    const bounds = e.currentTarget.getBoundingClientRect();
    return (
      info!.startSeconds +
      Math.max(0, Math.min(1, (e.clientX - bounds.left) / bounds.width)) * (info!.endSeconds - info!.startSeconds)
    );
  };
  const seek = (t: number) => {
    if (player.current && Number.isFinite(t)) {
      player.current.currentTime = Math.min(Math.max(t, 0), duration);
      setPosition(player.current.currentTime);
    }
  };
  const snapBoundary = async (side: 'start' | 'end') => {
    if (!source) return;
    snapRequest.current?.abort();
    const controller = new AbortController();
    snapRequest.current = controller;
    const at = side === 'start' ? recipe.start : end;
    const radius = snapMode === 'zero' ? 0.012 : 0.1;
    const query = new URLSearchParams({
      file: source,
      track: 'audio',
      bins: '1',
      start: String(Math.max(0, at - radius)),
      span: String(radius * 2),
      target: String(at),
      snap: snapMode,
    });
    setSnapStatus('');
    try {
      const { snapTime } = await requestJson<{ snapTime: number | null }>(
        config.serverAddress + '/media/timeline?' + query,
        { signal: controller.signal, timeoutMs: 35000 },
      );
      if (controller.signal.aborted || currentEdit.current !== recipe) return;
      if (snapTime === null || (side === 'start' ? snapTime >= end : snapTime <= recipe.start)) {
        setSnapStatus('No matching boundary nearby. The selection is unchanged.');
        return;
      }
      change({ ...recipe, [side]: snapTime });
      seek(snapTime);
      setSnapStatus((side === 'start' ? 'In' : 'Out') + ' moved to ' + snapTime.toFixed(5) + ' s.');
    } catch (err) {
      if (!controller.signal.aborted)
        setSnapStatus(err instanceof Error ? err.message : 'Could not inspect this boundary.');
    }
  };
  const move = (direction: -1 | 1) => {
    const times = info?.frameTimes ?? [];
    const next =
      direction === 1
        ? times.find((t) => t > position + 0.000001)
        : [...times].reverse().find((t) => t < position - 0.000001);
    if (next !== undefined) seek(next);
    else if (info) {
      setOffset(Math.max(0, Math.min(duration - 0.001, offset + direction * span)));
    }
  };
  const mediaProps = {
    controls: true,
    preload: 'metadata',
    src: url,
    onError: () => {
      if (!proxy) setProxy(true);
      else setError('Playback is unavailable for this source.');
    },
    onTimeUpdate: () => {
      const p = player.current;
      if (!p) return;
      setPosition(p.currentTime);
      if (loop && !p.paused && end > recipe.start && p.currentTime >= end) seek(recipe.start);
    },
    onEnded: () => {
      if (loop && player.current) {
        seek(recipe.start);
        void player.current.play().catch((e) => setError(e.message));
      }
    },
  };
  return (
    <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_16rem]">
      <div className="min-w-0 space-y-3">
        {video ? (
          <VideoRegions
            source={source}
            pictureAspect={videoAspect}
            activeTool={activeTool}
            tracking={activeTool === 'track'}
            motionAvailable={!!info?.motionTracking}
            recipe={recipe}
            change={change}
            time={position}
            seek={seek}
            pause={() => player.current?.pause()}
          >
            <video
              aria-label="Source clip"
              ref={(e) => {
                player.current = e;
              }}
              {...mediaProps}
              onLoadedMetadata={({ currentTarget: video }) => {
                if (video.videoWidth && video.videoHeight) setVideoAspect(video.videoWidth / video.videoHeight);
              }}
              className="block h-auto w-full rounded-modiff-panel bg-modiff-bg"
            />
          </VideoRegions>
        ) : (
          <audio
            aria-label="Source audio"
            ref={(e) => {
              player.current = e;
            }}
            {...mediaProps}
            className="w-full"
          />
        )}
        {video && activeTool === 'camera' && info?.width && info?.height && (
          <VideoFraming width={info.width} height={info.height} recipe={recipe} change={change} />
        )}
        {info && (
          <>
            <div className="rounded-modiff-panel bg-modiff-bg p-2">
              {info.filmstrip && (
                <div className="flex gap-1 overflow-x-auto">
                  {info.filmstrip.map((f) => (
                    <StudioButton
                      key={f.time}
                      aria-label={'Seek to ' + f.time.toFixed(3) + ' seconds'}
                      onClick={() => seek(f.time)}
                    >
                      <img className="max-h-14" alt="" src={f.image} />
                    </StudioButton>
                  ))}
                </div>
              )}
              {info.peaks?.map((channel, i) => (
                <div key={i}>
                  <span className="text-xs text-modiff-subtle-text">
                    {info.channelNames?.[i] === 'NONE' ? 'Channel ' + (i + 1) : info.channelNames?.[i]}
                  </span>
                  <svg
                    role="img"
                    aria-label={'Waveform channel ' + (i + 1)}
                    viewBox="0 0 256 60"
                    preserveAspectRatio="none"
                    className="h-14 w-full cursor-crosshair touch-none text-hf-yellow"
                    onPointerDown={(e) => {
                      if (!e.isPrimary || e.button !== 0) return;
                      e.currentTarget.setPointerCapture(e.pointerId);
                      drag.current = { start: waveTime(e), x: e.clientX };
                    }}
                    onPointerMove={(e) => {
                      if (drag.current && e.isPrimary && Math.abs(e.clientX - drag.current.x) > 3) {
                        const current = waveTime(e);
                        setDragRange([Math.min(current, drag.current.start), Math.max(current, drag.current.start)]);
                      }
                    }}
                    onPointerUp={(e) => {
                      if (!drag.current || !e.isPrimary) return;
                      const current = waveTime(e);
                      if (Math.abs(e.clientX - drag.current.x) > 3 && current !== drag.current.start) {
                        const start = Math.min(current, drag.current.start);
                        change({ ...recipe, start, end: Math.max(current, drag.current.start) });
                        seek(start);
                      } else seek(current);
                      drag.current = null;
                      setDragRange(null);
                    }}
                    onPointerCancel={() => {
                      drag.current = null;
                      setDragRange(null);
                    }}
                  >
                    <rect
                      x={column(dragRange?.[0] ?? recipe.start)}
                      width={Math.max(0, column(dragRange?.[1] ?? end) - column(dragRange?.[0] ?? recipe.start))}
                      y={0}
                      height={60}
                      fill="currentColor"
                      opacity=".12"
                    />
                    <path
                      stroke="currentColor"
                      d={channel
                        .map(([low, high], x) => 'M' + x + ' ' + (30 - 29 * high) + 'V' + (30 - 29 * low + 0.4))
                        .join(' ')}
                    />
                    <path
                      d={'M' + column(position) + ' 0v60'}
                      stroke="var(--color-modiff-text)"
                      vectorEffect="non-scaling-stroke"
                    />
                  </svg>
                </div>
              ))}
              <div className="flex items-center justify-between gap-2 text-sm">
                <span>{info.startSeconds.toFixed(3)} s</span>
                <span>{info.endSeconds.toFixed(3)} s</span>
              </div>
              {!video && (
                <ModiffCheckbox
                  label="Show spectrogram for channel 1"
                  checked={showSpectrum}
                  onCheckedChange={setShowSpectrum}
                />
              )}
              {showSpectrum && info.spectrogram && (
                <figure>
                  <img
                    src={info.spectrogram}
                    alt="Channel 1 frequency content over the selected window"
                    className="h-24 w-full"
                  />
                  <figcaption>
                    0–{((info.sampleRate ?? 0) / 2000).toFixed(1)} kHz · brighter frequencies are louder
                  </figcaption>
                </figure>
              )}
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <Numeric label="Time (s)" value={position} max={duration} step={0.001} change={seek} />
              <Numeric
                label="Window starts at (s)"
                value={offset}
                max={Math.max(0, duration - 0.001)}
                step={0.001}
                change={setOffset}
              />
              <Numeric label="Window length (s)" value={span} min={0.001} max={30} step={0.001} change={setSpan} />
            </div>
            {video && (
              <div className="flex flex-wrap gap-1">
                <StudioButton onClick={() => move(-1)}>Previous frame</StudioButton>
                <StudioButton onClick={() => move(1)}>Next frame</StudioButton>
              </div>
            )}
          </>
        )}
        {info && (activeTool === 'audio-layers' || activeTool === 'performanceaudio') && (
          <AudioLayers recipe={recipe} change={change} time={position} duration={duration} />
        )}
        {error && <p role="alert">{error}</p>}
        {(video || activeTool === 'audio-layers') && (
          <>
            <ModiffFieldShell label="Cue name">
              <ModiffInput value={cueName} maxLength={128} onChange={(e) => setCueName(e.target.value)} />
            </ModiffFieldShell>
            <StudioButton
              disabled={!cueName.trim()}
              onClick={() => {
                change({ ...recipe, cues: [...recipe.cues, { name: cueName.trim(), time: position }] });
                setCueName('');
              }}
            >
              Place cue at playhead
            </StudioButton>
            {recipe.cues.map((cue, i) => (
              <div key={i} className="flex gap-2">
                <StudioButton onClick={() => seek(cue.time)}>
                  {cue.name} · {cue.time.toFixed(3)} s
                </StudioButton>
                <StudioButton
                  aria-label={'Remove ' + cue.name}
                  onClick={() => change({ ...recipe, cues: recipe.cues.filter((_, j) => j !== i) })}
                >
                  Remove
                </StudioButton>
              </div>
            ))}
          </>
        )}
      </div>
      <div className="min-w-0 space-y-3">
        {video ? (
          <VideoGuidance
            owner={owner}
            destination={destination}
            activeTool={activeTool}
            source={source}
            recipe={recipe}
            change={change}
            position={position}
            seek={seek}
            duration={duration}
            frameTimes={info?.frameTimes ?? []}
            player={player}
          />
        ) : (
          <AudioGuidance
            activeTool={activeTool}
            source={source}
            recipe={recipe}
            change={change}
            position={position}
            duration={duration}
          />
        )}
        {!video && (
          <Choice
            label="Range action"
            value={recipe.operation}
            values={[
              ['trim', 'Keep selected range'],
              ['silence', 'Silence range · keep timing'],
              ['delete', 'Delete range · close gap'],
              ['gain', 'Adjust range level'],
              ['fade_in', 'Fade range in'],
              ['fade_out', 'Fade range out'],
            ]}
            change={(operation) => change({ ...recipe, operation })}
          />
        )}
        {!video && recipe.operation === 'silence' && (
          <p className="text-sm text-modiff-subtle-text">Keeps the duration and later cues in place.</p>
        )}
        {recipe.operation === 'gain' && (
          <Numeric
            label="Range gain (dB)"
            min={-96}
            max={24}
            step={0.1}
            value={recipe.gain ?? 0}
            change={(gain) => change({ ...recipe, gain })}
          />
        )}
        {!video && recipe.operation === 'delete' && recipe.start > 0 && end < duration && (
          <Numeric
            label="Crossfade at join (ms)"
            value={recipe.crossfadeMs ?? 0}
            max={Math.floor(1000 * Math.min(2, recipe.start, duration - end))}
            change={(crossfadeMs) => change({ ...recipe, crossfadeMs })}
          />
        )}
        <Numeric
          label="In (s)"
          value={recipe.start}
          max={duration}
          step={0.001}
          change={(start) => change({ ...recipe, start })}
        />
        <StudioButton onClick={() => change({ ...recipe, start: position })}>Mark in at playhead</StudioButton>
        <Numeric
          label="Out (s)"
          value={end}
          max={duration}
          step={0.001}
          change={(n) => change({ ...recipe, end: n })}
        />
        <StudioButton onClick={() => change({ ...recipe, end: position })}>Mark out at playhead</StudioButton>
        {!video && (
          <ModiffDisclosure
            className="rounded-modiff-panel border border-modiff-border p-2"
            label="Snap a sound boundary"
          >
            <div className="mt-2 grid gap-2">
              <Choice
                label="Find on channel 1"
                value={snapMode}
                values={[
                  ['zero', 'Nearest zero crossing'],
                  ['attack', 'Nearby sound onset'],
                ]}
                change={setSnapMode}
              />
              <div className="flex flex-wrap gap-2">
                <StudioButton onClick={() => void snapBoundary('start')}>Snap in point</StudioButton>
                <StudioButton onClick={() => void snapBoundary('end')}>Snap out point</StudioButton>
              </div>
              {snapStatus && <p role="status">{snapStatus}</p>}
            </div>
          </ModiffDisclosure>
        )}
        <ModiffFieldShell label="Range name">
          <ModiffInput
            aria-label="Range name"
            maxLength={128}
            value={rangeName}
            onChange={(e) => setRangeName(e.target.value)}
          />
        </ModiffFieldShell>
        <StudioButton
          disabled={!rangeName.trim() || end <= recipe.start || (recipe.ranges?.length ?? 0) >= 256}
          onClick={() => {
            change({
              ...recipe,
              ranges: [...(recipe.ranges ?? []), { name: rangeName.trim(), start: recipe.start, end }],
            });
            setRangeName('');
          }}
        >
          Save selection as range
        </StudioButton>
        <StudioButton
          disabled={position <= recipe.start || position >= end || (recipe.ranges?.length ?? 0) > 254}
          onClick={() => {
            const name = rangeName.trim().slice(0, 115) || 'Selection';
            change({
              ...recipe,
              ranges: [
                ...(recipe.ranges ?? []),
                { name: name + ' · first', start: recipe.start, end: position },
                { name: name + ' · second', start: position, end },
              ],
            });
            setRangeName('');
          }}
        >
          Split selection at playhead
        </StudioButton>
        {recipe.ranges?.map((range, i) => (
          <div className="flex flex-wrap gap-1" key={i}>
            <StudioButton
              onClick={() => {
                change({ ...recipe, start: range.start, end: range.end });
                seek(range.start);
              }}
            >
              {range.name} · {range.start.toFixed(3)}–{range.end.toFixed(3)} s
            </StudioButton>
            <StudioButton
              aria-label={'Remove range ' + range.name}
              onClick={() => change({ ...recipe, ranges: recipe.ranges?.filter((_, j) => i !== j) })}
            >
              Remove
            </StudioButton>
          </div>
        ))}
        {!info ? (
          <p role="status">Reading clip duration…</p>
        ) : end > recipe.start ? (
          <p>
            {recipe.start.toFixed(3)}–{end.toFixed(3)} s · {(end - recipe.start).toFixed(3)} s selected
          </p>
        ) : (
          <p role="alert">Set the out point after the in point.</p>
        )}
        {video && info?.hasAudio && (
          <ModiffCheckbox
            label="Keep picture and sound linked"
            checked={recipe.linkedAudio}
            onCheckedChange={(linkedAudio) => change({ ...recipe, linkedAudio })}
          />
        )}
        <ModiffCheckbox label="Loop selection" checked={loop} onCheckedChange={setLoop} />
        <Choice
          label="Playback speed"
          value={speed}
          values={['0.25', '0.5', '1', '1.5', '2'].map((v) => [v, v + '×'])}
          change={(v) => {
            setSpeed(v);
            if (player.current) player.current.playbackRate = Number(v);
          }}
        />
        <StudioButton
          disabled={!info || end <= recipe.start}
          onClick={() => {
            seek(recipe.start);
            void player.current?.play().catch((e) => setError(e.message));
          }}
        >
          Play from in point
        </StudioButton>
      </div>
    </div>
  );
}
