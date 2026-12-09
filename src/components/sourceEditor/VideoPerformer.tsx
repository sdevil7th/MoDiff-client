import { useState, type PointerEvent } from 'react';
import { StudioButton, ModiffCheckbox, ModiffDisclosure } from '../../ui';
import { Choice, Numeric } from './Fields';
import { edges, initialCoordinates, jointNames, type Joint } from './imagePose';
import type { Recipe } from './types';

type Face = [number, number, number, number];
export type PerformerKey = { time: number; joints: Joint[]; face: Face };
type Props = { recipe: Recipe; change: (r: Recipe) => void; time: number };
const clip = (n: number, min = 0, max = 1) => Math.max(min, Math.min(n, max));
const initial = (time: number): PerformerKey => ({
  time,
  joints: initialCoordinates.map(([x, y]) => [x!, y!, true]),
  face: [0.405, 0.075, 0.595, 0.26],
});
function sample(keys: PerformerKey[], time: number): PerformerKey {
  if (!keys.length) return initial(time);
  const right = keys.findIndex((k) => k.time > time + 1e-7);
  const a = keys[right < 0 ? keys.length - 1 : Math.max(0, right - 1)]!,
    b = keys[right];
  if (!b || a === b || time <= a.time + 1e-7) return { ...a, time };
  const w = (time - a.time) / (b.time - a.time),
    mix = (v: number, n: number) => v + w * (n - v);
  return {
    time,
    joints: a.joints.map(([x, y, visible], i) => [
      mix(x, b.joints[i]![0]),
      mix(y, b.joints[i]![1]),
      visible && b.joints[i]![2],
    ]),
    face: a.face.map((v, i) => mix(v, b.face[i]!)) as Face,
  };
}
function put({ recipe, change }: Props, key: PerformerKey) {
  const rest = (recipe.performerKeys ?? []).filter((k) => Math.abs(k.time - key.time) > 1e-5);
  if (rest.length < 128) change({ ...recipe, performerKeys: [...rest, key].sort((a, b) => a.time - b.time) });
}
export function PerformerControls(props: Props & { seek: (t: number) => void }) {
  const { recipe, change, time, seek } = props;
  const [index, setIndex] = useState(0);
  const keys = recipe.performerKeys;
  if (time < recipe.start || (recipe.end !== undefined && time > recipe.end))
    return <StudioButton onClick={() => seek(recipe.start)}>Go to the selected range to mark a pose</StudioButton>;
  if (!keys) return <StudioButton onClick={() => put(props, initial(time))}>Mark performer on this frame</StudioButton>;
  const p = sample(keys, time),
    joint = p.joints[index]!;
  const update = (j: Joint) => put(props, { ...p, joints: p.joints.map((old, i) => (i === index ? j : old)) });
  return (
    <div className="grid min-w-0 gap-2">
      <p className="text-sm text-modiff-subtle-text">
        Place the joints over your performer and fit the face box. Between marked frames MoDiff interpolates the
        positions, holding the first and last poses at either end.
      </p>
      <Choice
        label="Body joint"
        value={String(index)}
        values={jointNames.map((label, i) => [String(i), label])}
        change={(v) => setIndex(Number(v))}
      />
      <div className="flex flex-wrap gap-2">
        <Numeric
          label="Joint X (%)"
          value={Math.round(joint[0] * 100)}
          max={100}
          change={(n) => update([n / 100, joint[1], joint[2]])}
        />
        <Numeric
          label="Joint Y (%)"
          value={Math.round(joint[1] * 100)}
          max={100}
          change={(n) => update([joint[0], n / 100, joint[2]])}
        />
        <ModiffCheckbox
          label="Visible joint"
          checked={joint[2]}
          onCheckedChange={(v) => update([joint[0], joint[1], v])}
        />
      </div>
      <ModiffDisclosure label="Face crop">
        {(['Left', 'Top', 'Right', 'Bottom'] as const).map((side, i) => (
          <Numeric
            key={side}
            label={side + ' (%)'}
            max={100}
            value={Math.round(p.face[i]! * 100)}
            change={(n) => {
              const face = [...p.face] as Face;
              face[i] = i < 2 ? clip(n / 100, 0, face[i + 2]! - 0.005) : clip(n / 100, face[i - 2]! + 0.005, 1);
              put(props, { ...p, face });
            }}
          />
        ))}
      </ModiffDisclosure>
      <StudioButton onClick={() => put(props, p)}>Mark performer here</StudioButton>
      {keys.map((k, i) => (
        <div key={k.time} className="flex flex-wrap justify-between gap-2">
          <StudioButton onClick={() => seek(k.time)}>
            Pose {i + 1} · {k.time.toFixed(3)} s
          </StudioButton>
          <StudioButton
            aria-label={'Remove pose ' + (i + 1)}
            onClick={() => {
              const remaining = keys.filter((_, j) => j !== i);
              change({ ...recipe, performerKeys: remaining.length ? remaining : undefined });
            }}
          >
            Remove
          </StudioButton>
        </div>
      ))}
    </div>
  );
}

export function PerformerOverlay(props: Props) {
  const [drag, setDrag] = useState<{ id: number; key: PerformerKey } | null>(null);
  const { recipe, time } = props;
  if (!recipe.performerKeys?.length || time < recipe.start || (recipe.end !== undefined && time > recipe.end))
    return null;
  const key = drag?.key ?? sample(recipe.performerKeys, time);
  function move(k: PerformerKey, id: number, x: number, y: number) {
    if (id >= 0) return { ...k, joints: k.joints.map((j, i): Joint => (i === id ? [clip(x), clip(y), j[2]] : j)) };
    const face = [...k.face] as Face;
    if (id === -1) {
      face[0] = clip(x, 0, face[2] - 0.005);
      face[1] = clip(y, 0, face[3] - 0.005);
    } else {
      face[2] = clip(x, face[0] + 0.005, 1);
      face[3] = clip(y, face[1] + 0.005, 1);
    }
    return { ...k, face };
  }
  const begin = (e: PointerEvent<SVGCircleElement>, id: number) => {
    if (!e.isPrimary || e.button !== 0) return;
    const svg = e.currentTarget.ownerSVGElement!;
    svg.parentElement?.querySelector('video')?.pause();
    svg.setPointerCapture(e.pointerId);
    setDrag({ id, key });
  };
  const dragged = (e: PointerEvent<SVGSVGElement>) => {
    if (!drag) return;
    const box = e.currentTarget.getBoundingClientRect();
    return move(drag.key, drag.id, (e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height);
  };
  const grip = (id: number, x: number, y: number, label: string) => (
    <circle
      key={id}
      cx={x * 1000}
      cy={y * 1000}
      r={12}
      role="slider"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(x * 100)}
      aria-valuetext={'X ' + Math.round(x * 100) + '%, Y ' + Math.round(y * 100) + '%'}
      tabIndex={0}
      className="pointer-events-auto cursor-move"
      stroke="var(--color-modiff-bg)"
      strokeWidth={2}
      fill="var(--color-hf-yellow)"
      onPointerDown={(e) => begin(e, id)}
      onKeyDown={(e) => {
        const d: Record<string, [number, number]> = {
          ArrowLeft: [-0.01, 0],
          ArrowRight: [0.01, 0],
          ArrowUp: [0, -0.01],
          ArrowDown: [0, 0.01],
        };
        const v = d[e.key];
        if (!v) return;
        e.preventDefault();
        e.stopPropagation();
        put(props, move(key, id, x + v[0], y + v[1]));
      }}
    />
  );
  return (
    <svg
      viewBox="0 0 1000 1000"
      preserveAspectRatio="none"
      aria-label="Performer joints and face crop"
      role="group"
      className="pointer-events-none absolute inset-0 h-full w-full touch-none"
      onPointerMove={(e) => {
        const k = dragged(e);
        if (k && drag) setDrag({ ...drag, key: k });
      }}
      onPointerUp={(e) => {
        const k = dragged(e);
        if (k) put(props, k);
        setDrag(null);
      }}
      onPointerCancel={() => setDrag(null)}
    >
      {edges.map(([a, b]) => {
        const p = key.joints[a!]!,
          q = key.joints[b!]!;
        return (
          p[2] &&
          q[2] && (
            <line
              key={a + '-' + b}
              x1={p[0] * 1000}
              y1={p[1] * 1000}
              x2={q[0] * 1000}
              y2={q[1] * 1000}
              stroke="var(--color-hf-yellow)"
              strokeWidth={3}
              vectorEffect="non-scaling-stroke"
            />
          )
        );
      })}
      <rect
        x={key.face[0] * 1000}
        y={key.face[1] * 1000}
        width={(key.face[2] - key.face[0]) * 1000}
        height={(key.face[3] - key.face[1]) * 1000}
        fill="none"
        stroke="white"
        strokeDasharray="5 3"
        strokeWidth={2}
        vectorEffect="non-scaling-stroke"
      />
      {key.joints.map(([x, y, visible], i) => visible && grip(i, x, y, jointNames[i]!))}
      {grip(-1, key.face[0], key.face[1], 'Face upper left')}
      {grip(-2, key.face[2], key.face[3], 'Face lower right')}
    </svg>
  );
}
