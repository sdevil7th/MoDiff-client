import { Choice, Numeric } from './Fields';
import { ModiffCheckbox, ModiffDisclosure, StudioButton } from '../../ui';
import type { EditorProps } from './types';

export function VideoFraming({
  recipe,
  change,
  width,
  height,
}: Omit<EditorProps, 'source'> & { width: number; height: number }) {
  const frame = recipe.framing ?? {};
  const set = (values: typeof frame) => change({ ...recipe, framing: { ...frame, ...values } });
  const rotated = (frame.rotation ?? 0) % 180 !== 0;
  const cropWidth = Math.max(
    2,
    width - Math.round((width * (frame.left ?? 0)) / 100) - Math.round((width * (frame.right ?? 0)) / 100),
  );
  const cropHeight = Math.max(
    2,
    height - Math.round((height * (frame.top ?? 0)) / 100) - Math.round((height * (frame.bottom ?? 0)) / 100),
  );
  return (
    <ModiffDisclosure label="Clip framing" className="rounded-modiff-panel border border-modiff-border p-2">
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        {(['left', 'right', 'top', 'bottom'] as const).map((side) => (
          <Numeric
            key={side}
            label={'Crop ' + side + ' (%)'}
            value={frame[side] ?? 0}
            max={99}
            change={(v) => set({ [side]: v })}
          />
        ))}
        <Choice
          label="Rotate picture"
          value={String(frame.rotation ?? 0)}
          values={[
            ['0', 'Original orientation'],
            ['90', '90° clockwise'],
            ['180', '180°'],
            ['270', '90° counterclockwise'],
          ]}
          change={(v) => set({ rotation: Number(v) })}
        />
        <ModiffCheckbox
          label="Set output size"
          checked={frame.width !== undefined}
          onCheckedChange={(on) =>
            set({
              width: on ? (rotated ? cropHeight : cropWidth) : undefined,
              height: on ? (rotated ? cropWidth : cropHeight) : undefined,
            })
          }
        />
        {frame.width !== undefined && (
          <>
            <Numeric label="Output width" min={2} max={16384} value={frame.width} change={(width) => set({ width })} />
            <Numeric
              label="Output height"
              min={2}
              max={16384}
              value={frame.height!}
              change={(height) => set({ height })}
            />
            <Choice
              label="Fit picture"
              value={frame.fit ?? 'contain'}
              values={[
                ['contain', 'Fit with padding'],
                ['cover', 'Fill and crop'],
              ]}
              change={(fit) => set({ fit: fit as 'contain' | 'cover' })}
            />
          </>
        )}
        {recipe.framing && (
          <StudioButton onClick={() => change({ ...recipe, framing: undefined })}>Reset framing</StudioButton>
        )}
      </div>
    </ModiffDisclosure>
  );
}
