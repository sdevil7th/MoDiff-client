import { useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { Choice } from './Fields';
import { ModiffFieldShell, ModiffInput, ModiffCheckbox, StudioButton } from '../../ui';
import type { Recipe } from './types';
export type Rect = [number, number, number, number];
export type VideoRegion = {
  id: string;
  name: string;
  role: 'edit' | 'protect';
  interpolate: boolean;
  followMotion?: boolean;
  keys: { time: number; rect: Rect | null }[];
};
function rectAt(region: VideoRegion, time: number): Rect | null {
  const keys = region.keys;
  const after = keys.findIndex((k) => k.time > time + 0.0000001);
  const index = (after === -1 ? keys.length : after) - 1;
  if (index < 0) return null;
  const current = keys[index]!,
    rect = current.rect,
    next = keys[index + 1];
  if (!rect || !region.interpolate || !next?.rect) return rect;
  const ratio = Math.max(0, Math.min(1, (time - current.time) / (next.time - current.time)));
  return rect.map((v, i) => v + (next.rect![i]! - v) * ratio) as Rect;
}
export function VideoRegions({
  children,
  recipe,
  change,
  time,
  pause,
  seek,
  motionAvailable,
}: {
  children: ReactNode;
  recipe: Recipe;
  change: (v: Recipe) => void;
  time: number;
  pause: () => void;
  seek: (n: number) => void;
  motionAvailable: boolean;
}) {
  const [drawing, setDrawing] = useState(false),
    [selected, setSelected] = useState('');
  const [draft, setDraft] = useState<Rect | null>(null),
    start = useRef<[number, number] | null>(null);
  const regions = recipe.videoRegions ?? [],
    region = regions.find((r) => r.id === selected) ?? regions[0];
  const put = (next: VideoRegion) =>
    change({ ...recipe, videoRegions: regions.map((r) => (r.id === next.id ? next : r)) });
  const anchor = (rect: Rect | null) => {
    if (!region) return;
    put({
      ...region,
      keys: [...region.keys.filter((k) => Math.abs(k.time - time) > 0.000001), { time, rect }].sort(
        (a, b) => a.time - b.time,
      ),
    });
  };
  const point = (event: PointerEvent<SVGSVGElement>): [number, number] => {
    const b = event.currentTarget.getBoundingClientRect();
    return [
      Math.max(0, Math.min(1, (event.clientX - b.left) / b.width)),
      Math.max(0, Math.min(1, (event.clientY - b.top) / b.height)),
    ];
  };
  const box = (r: Rect, label: string, protect: boolean) => (
    <rect
      key={label}
      aria-label={label}
      x={Math.min(r[0], r[2]) * 1000}
      y={Math.min(r[1], r[3]) * 1000}
      width={Math.abs(r[2] - r[0]) * 1000}
      height={Math.abs(r[3] - r[1]) * 1000}
      fill="none"
      stroke={protect ? 'var(--color-hf-yellow)' : 'var(--color-modiff-text)'}
      strokeWidth={2}
      vectorEffect="non-scaling-stroke"
      strokeDasharray={protect ? '7 4' : undefined}
    />
  );
  return (
    <>
      <div className="flex justify-center bg-modiff-bg">
        <div className="relative inline-block max-w-full">
          {children}
          <svg
            viewBox="0 0 1000 1000"
            preserveAspectRatio="none"
            aria-label="Clip region overlay"
            className={
              'absolute inset-0 h-full w-full ' + (drawing ? 'touch-none cursor-crosshair' : 'pointer-events-none')
            }
            onPointerDown={(e) => {
              if (!drawing || !e.isPrimary || e.button !== 0) return;
              pause();
              e.currentTarget.setPointerCapture(e.pointerId);
              const p = point(e);
              start.current = p;
              setDraft([...p, ...p]);
            }}
            onPointerMove={(e) => {
              if (start.current && e.isPrimary) setDraft([...start.current, ...point(e)]);
            }}
            onPointerUp={(e) => {
              if (!start.current || !e.isPrimary) return;
              anchor([...start.current, ...point(e)]);
              start.current = null;
              setDraft(null);
              setDrawing(false);
            }}
            onPointerCancel={() => {
              start.current = null;
              setDraft(null);
              setDrawing(false);
            }}
          >
            {regions.map((r) => {
              const rect = r.followMotion
                ? r.keys.find((k) => Math.abs(k.time - time) < 0.0001)?.rect
                : rectAt(r, time);
              return rect ? box(rect, r.name, r.role === 'protect') : null;
            })}
            {draft && box(draft, 'New anchor', false)}
          </svg>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <StudioButton
          onClick={() => {
            const id = crypto.randomUUID();
            setSelected(id);
            pause();
            setDrawing(true);
            change({
              ...recipe,
              videoRegions: [
                ...regions,
                { id, name: 'Object ' + (regions.length + 1), role: 'edit', keys: [], interpolate: true },
              ],
            });
          }}
        >
          Add object region
        </StudioButton>
        {region && (
          <StudioButton
            onClick={() => {
              pause();
              setDrawing(!drawing);
            }}
          >
            {drawing ? 'Cancel drawing' : 'Draw correction here'}
          </StudioButton>
        )}
      </div>
      {region && (
        <div className="grid gap-2 rounded-modiff-panel border border-modiff-border p-2 sm:grid-cols-2">
          <Choice label="Object" value={region.id} values={regions.map((r) => [r.id, r.name])} change={setSelected} />
          <ModiffFieldShell label="Object name">
            <ModiffInput value={region.name} onChange={(e) => put({ ...region, name: e.target.value })} />
          </ModiffFieldShell>
          <Choice
            label="Mask role"
            value={region.role}
            values={[
              ['edit', 'Edit'],
              ['protect', 'Protect'],
            ]}
            change={(v) => put({ ...region, role: v as VideoRegion['role'] })}
          />
          <Choice
            label="Between anchors"
            value={region.followMotion ? 'motion' : region.interpolate ? 'interpolate' : 'hold'}
            values={[
              ['hold', 'Hold position'],
              ['interpolate', 'Interpolate positions'],
              ...(motionAvailable || region.followMotion ? [['motion', 'Follow motion'] as [string, string]] : []),
            ]}
            change={(v) => put({ ...region, interpolate: v === 'interpolate', followMotion: v === 'motion' })}
          />
          {region.followMotion && (
            <p className="text-sm text-modiff-subtle-text sm:col-span-2">
              Draw an anchor inside the selected range. Choose Preview edit to inspect the moving mask and any gaps.
            </p>
          )}
          <StudioButton
            onClick={() => {
              pause();
              anchor(null);
            }}
          >
            Mark absent here
          </StudioButton>
          <StudioButton
            onClick={() => {
              change({ ...recipe, videoRegions: regions.filter((r) => r.id !== region.id) });
              setDrawing(false);
            }}
          >
            Remove object
          </StudioButton>
          {region.keys.map((k) => (
            <div className="flex gap-1" key={k.time}>
              <StudioButton onClick={() => seek(k.time)}>
                {k.rect ? 'Anchor' : 'Absent'} · {k.time.toFixed(3)} s
              </StudioButton>
              <StudioButton
                aria-label={'Remove anchor at ' + k.time}
                onClick={() => put({ ...region, keys: region.keys.filter((p) => p.time !== k.time) })}
              >
                Remove
              </StudioButton>
            </div>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <ModiffCheckbox
          label="Output opening and closing frames"
          checked={!!recipe.anchors}
          onCheckedChange={(anchors) => change({ ...recipe, anchors })}
        />
        <ModiffCheckbox
          label="Output outline video"
          checked={!!recipe.videoOutline}
          onCheckedChange={(videoOutline) => change({ ...recipe, videoOutline })}
        />
      </div>
    </>
  );
}
