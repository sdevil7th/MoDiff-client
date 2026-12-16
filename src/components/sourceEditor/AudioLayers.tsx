import { ModiffCheckbox, ModiffDisclosure, StudioButton } from '../../ui';
import { ImportAsset } from './ImportAsset';
import { Numeric } from './Fields';
import type { Recipe } from './types';
export type SoundLayer = {
  id: string;
  file: string;
  name: string;
  level: number;
  fadeIn?: number;
  fadeOut?: number;
  offset: number;
  mute: boolean;
  solo: boolean;
  locked: boolean;
};
export function AudioLayers({
  recipe,
  change,
  time,
  duration,
}: {
  recipe: Recipe;
  change: (r: Recipe) => void;
  time: number;
  duration: number;
}) {
  const layers = recipe.soundLayers ?? [];
  const put = (id: string, patch: Partial<SoundLayer>) =>
    change({ ...recipe, soundLayers: layers.map((l) => (l.id === id ? { ...l, ...patch } : l)) });
  const offset =
    recipe.operation === 'trim'
      ? Math.max(0, time - recipe.start)
      : recipe.operation === 'delete' && time >= recipe.start
        ? Math.max(recipe.start, time - ((recipe.end ?? duration) - recipe.start))
        : time;
  return (
    <ModiffDisclosure
      className="rounded-modiff-panel border border-modiff-border p-2"
      panelClassName="space-y-2"
      label={'Sound layers' + (layers.length ? ' · ' + layers.length : '')}
    >
      {layers.length < 8 && (
        <ImportAsset
          kind="audio"
          label="Place sound at playhead"
          select={(file, name) =>
            change({
              ...recipe,
              soundLayers: [
                ...layers,
                { id: crypto.randomUUID(), file, name, offset, level: 0, mute: false, solo: false, locked: false },
              ],
            })
          }
        />
      )}
      {layers.map((layer) => (
        <section key={layer.id} className="space-y-2 border-t border-modiff-border py-2">
          <strong className="block truncate" title={layer.name}>
            {layer.name}
          </strong>
          <ModiffCheckbox
            label="Lock timing and level"
            checked={layer.locked}
            onCheckedChange={(locked) => put(layer.id, { locked })}
          />
          <fieldset disabled={layer.locked} className="grid grid-cols-2 gap-2">
            <Numeric
              label="Start in edit (s)"
              value={layer.offset}
              max={duration}
              step={0.001}
              change={(offset) => put(layer.id, { offset })}
            />
            <Numeric
              label="Layer level (dB)"
              value={layer.level}
              min={-96}
              max={24}
              step={0.1}
              change={(level) => put(layer.id, { level })}
            />
            <StudioButton onClick={() => put(layer.id, { offset: Math.max(0, layer.offset - 0.001) })}>
              −1 ms
            </StudioButton>
            <Numeric
              label="Layer fade in (s)"
              value={layer.fadeIn ?? 0}
              max={duration}
              step={0.001}
              change={(fadeIn) => put(layer.id, { fadeIn })}
            />
            <Numeric
              label="Layer fade out (s)"
              value={layer.fadeOut ?? 0}
              max={duration}
              step={0.001}
              change={(fadeOut) => put(layer.id, { fadeOut })}
            />
            <StudioButton onClick={() => put(layer.id, { offset: Math.min(duration, layer.offset + 0.001) })}>
              +1 ms
            </StudioButton>
          </fieldset>
          <div className="flex flex-wrap gap-2">
            <ModiffCheckbox label="Mute" checked={layer.mute} onCheckedChange={(mute) => put(layer.id, { mute })} />
            <ModiffCheckbox label="Solo" checked={layer.solo} onCheckedChange={(solo) => put(layer.id, { solo })} />
            <StudioButton
              disabled={layer.locked}
              onClick={() => change({ ...recipe, soundLayers: layers.filter((l) => l.id !== layer.id) })}
            >
              Remove layer
            </StudioButton>
          </div>
        </section>
      ))}
    </ModiffDisclosure>
  );
}
