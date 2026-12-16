import { StudioButton } from '../../ui';
import { ImportAsset } from './ImportAsset';
import { Numeric } from './Fields';
import type { Recipe } from './types';
import config from '../../../app.config';

export function StillSequence({
  recipe,
  change,
  draw,
}: {
  recipe: Recipe;
  change: (value: Recipe) => void;
  draw: () => void;
}) {
  const stills = recipe.stills ?? [];
  const fps = recipe.fps ?? 24;
  const update = (next: typeof stills) => change({ ...recipe, stills: next });
  return (
    <section className="space-y-3 pb-4">
      <div className="flex flex-wrap items-end gap-2">
        {stills.length < 32 && (
          <>
            <ImportAsset
              kind="image"
              label="Add still"
              select={(file, name) => update([...stills, { file, name, frames: fps }])}
            />
            <StudioButton onClick={draw}>Draw a frame</StudioButton>
          </>
        )}
        <Numeric label="Frames per second" min={1} max={60} value={fps} change={(n) => change({ ...recipe, fps: n })} />
      </div>
      {!stills.length && (
        <p>Add a still or draw the first frame. Each starts at one second. Change its duration below.</p>
      )}
      {stills.map((s, i) => (
        <div key={i} className="flex flex-wrap items-end gap-2 rounded-modiff-panel border border-modiff-border p-2">
          <img
            src={config.serverAddress + '/preview?file=' + encodeURIComponent(s.file)}
            alt={s.name}
            className="h-14 max-w-28 object-contain"
          />
          <Numeric
            label={'Frames for ' + s.name}
            min={1}
            max={3600}
            value={s.frames}
            change={(frames) => update(stills.map((old, j) => (j === i ? { ...old, frames } : old)))}
          />
          <StudioButton
            disabled={i === 0}
            onClick={() => {
              const next = [...stills];
              [next[i - 1], next[i]] = [next[i]!, next[i - 1]!];
              update(next);
            }}
          >
            Move earlier
          </StudioButton>
          <StudioButton aria-label={'Remove ' + s.name} onClick={() => update(stills.filter((_, j) => j !== i))}>
            Remove
          </StudioButton>
        </div>
      ))}
      {stills.length > 0 && (
        <p>
          {(stills.reduce((total, s) => total + s.frames, 0) / fps).toFixed(3)} s · silent sequence, fitted to the first
          frame
        </p>
      )}
    </section>
  );
}
