import { StudioButton } from '../../ui';
import { ImportAsset } from './ImportAsset';
import type { EditorProps } from './types';
import type { RefObject } from 'react';
import { ShotControls, SpeechControls } from './VideoShotPlan';
import { useFlowStore } from '../../stores/useFlowStore';
import { videoReferenceGrid } from './videoReferenceGrid';
import { PerformerControls } from './VideoPerformer';

type Props = EditorProps & {
  activeTool: string;
  position: number;
  seek: (time: number) => void;
  duration: number;
  frameTimes: number[];
  player?: RefObject<HTMLMediaElement | null>;
  owner?: string;
  destination?: string;
};

export function VideoGuidance({
  activeTool,
  source,
  recipe,
  change,
  position,
  seek,
  duration,
  frameTimes,
  player,
  owner,
  destination,
}: Props) {
  const nodes = useFlowStore((state) => state.nodes);
  const edges = useFlowStore((state) => state.edges);
  if (activeTool === 'camera' || activeTool === 'objectpath')
    return (
      <ShotControls
        activeTool={activeTool}
        recipe={recipe}
        change={change}
        time={position}
        duration={duration}
        seek={seek}
        frameTimes={frameTimes}
      />
    );
  if (activeTool === 'performanceaudio')
    return <SpeechControls recipe={recipe} change={change} position={position} duration={duration} player={player} />;
  if (activeTool === 'performance') {
    const clips = recipe.performanceClips ?? {};
    return (
      <fieldset className="grid min-w-0 gap-2 rounded-modiff-panel border border-modiff-border p-3">
        <legend className="px-1 font-semibold">Performance guides</legend>
        {!recipe.performanceClips && <PerformerControls recipe={recipe} change={change} time={position} seek={seek} />}
        {!recipe.performerKeys && (
          <>
            <p className="text-sm text-modiff-subtle-text">
              Choose the body-pose and close-up face clips prepared from the same performance. Preview checks their
              timing against the source.
            </p>
            {(['pose', 'face'] as const).map((role) => (
              <div key={role} className="flex min-w-0 flex-wrap items-center gap-2">
                <ImportAsset
                  kind="video"
                  label={(clips[role] ? 'Replace ' : 'Choose ') + (role === 'pose' ? 'body-pose clip' : 'face clip')}
                  select={(file) => change({ ...recipe, performanceClips: { ...clips, [role]: file } })}
                />
                {clips[role] && (
                  <span className="min-w-0 truncate text-sm" title={clips[role]}>
                    {clips[role]?.split('/').pop()}
                  </span>
                )}
              </div>
            ))}
            {recipe.performanceClips && (
              <StudioButton onClick={() => change({ ...recipe, performanceClips: undefined })}>
                Remove guides
              </StudioButton>
            )}
          </>
        )}
      </fieldset>
    );
  }
  if (activeTool !== 'keyframes') return null;
  const times = recipe.videoReferenceTimes ?? [];
  const grid = videoReferenceGrid({ nodes, edges }, owner, destination);
  const indices = grid ? times.map((t) => Math.floor(((t - recipe.start) * grid.fps) / grid.stride + 0.5)) : [];
  const end = recipe.end ?? duration;
  // A frame stays on screen until the following PTS, especially in variable-rate footage.
  const time = frameTimes.reduce<number | null>((held, t) => (t <= position + 1e-6 ? t : held), null);
  // The loaded time window may cover only part of the clip. Never substitute a distant frame for the playhead.
  const inWindow =
    time !== null && position >= frameTimes[0]! - 1e-6 && position <= frameTimes[frameTimes.length - 1]! + 1e-6;
  const canAdd =
    source &&
    inWindow &&
    time !== null &&
    time >= recipe.start &&
    time < end &&
    times.length < 16 &&
    !times.some((t) => Math.abs(t - time) < 1e-6);
  return (
    <fieldset className="min-w-0 space-y-2 rounded-modiff-panel border border-modiff-border p-3">
      <legend className="px-1 font-semibold">Ordered reference frames</legend>
      <p className="text-sm text-modiff-subtle-text">
        Scrub the clip, then mark a frame. Each picture keeps its time relative to the start of the selection.
      </p>
      <StudioButton
        disabled={!canAdd}
        onClick={() => {
          if (canAdd && time !== null)
            change({ ...recipe, videoReferenceTimes: [...times, time].sort((a, b) => a - b) });
        }}
      >
        Mark this frame
      </StudioButton>
      {times.map((t, index) => (
        <div key={t} className="flex flex-wrap items-center justify-between gap-2">
          <StudioButton onClick={() => seek(t)}>
            Frame {index + 1} · {t.toFixed(3)} s
          </StudioButton>
          {t < recipe.start || t >= end ? (
            <span role="status">Outside selection</span>
          ) : (
            <span className="text-sm text-modiff-subtle-text">Output {(t - recipe.start).toFixed(3)} s</span>
          )}
          {grid && (
            <span role="status" className="text-sm">
              {(t - recipe.start) * grid.fps > grid.frames - 1 + 1e-6
                ? 'Outside the receiving shot'
                : indices.filter((value) => value === indices[index]).length > 1
                  ? 'Shares a model position. Move or remove one reference.'
                  : grid.label +
                    ' · position ' +
                    indices[index] +
                    ' · ' +
                    ((indices[index]! * grid.stride) / grid.fps).toFixed(3) +
                    ' s'}
            </span>
          )}
          <StudioButton
            aria-label={'Remove reference frame ' + (index + 1)}
            onClick={() => change({ ...recipe, videoReferenceTimes: times.filter((_, i) => i !== index) })}
          >
            Remove
          </StudioButton>
        </div>
      ))}
    </fieldset>
  );
}
