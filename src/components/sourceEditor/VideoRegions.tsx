import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { useObjectSelection } from './useObjectSelection';
import { ObjectMarks, ObjectPanel, ProposalActions } from './ObjectSelection';
import { Choice, Numeric } from './Fields';
import { ImportedMask, type ImportedRegion } from './ImportedMask';
import { ModiffFieldShell, ModiffInput, ModiffCheckbox, StudioButton } from '../../ui';
import type { Recipe } from './types';
import { sampleContour } from './sourceContour';
import type { Point } from './types';
import { ShotOverlay } from './VideoShotPlan';
import { PerformerOverlay } from './VideoPerformer';
export type Rect = [number, number, number, number];
export type VideoRegion = ImportedRegion & {
  id: string;
  name: string;
  role: 'edit' | 'protect';
  interpolate: boolean;
  followMotion?: boolean;
  matchOutline?: boolean;
  direction?: 'forward' | 'backward' | 'both';
  grow?: number;
  feather?: number;
  keys: { time: number; rect: Rect | null; contour?: number[] }[];
};
function rectAt(region: VideoRegion, time: number): number[] | null {
  const keys = region.keys;
  const after = keys.findIndex((k) => k.time > time + 0.0000001);
  const index = (after === -1 ? keys.length : after) - 1;
  if (index < 0) return null;
  const current = keys[index]!,
    rect = current.contour ?? current.rect,
    next = keys[index + 1],
    nextShape = next?.contour ?? next?.rect;
  if (!rect || !region.interpolate || !next || !nextShape || rect.length !== nextShape.length) return rect;
  const ratio = Math.max(0, Math.min(1, (time - current.time) / (next.time - current.time)));
  return rect.map((v, i) => v + (nextShape[i]! - v) * ratio);
}
export function VideoRegions({
  children,
  source,
  pictureAspect,
  recipe,
  change,
  time,
  pause,
  seek,
  motionAvailable,
  tracking = false,
  activeTool = '',
}: {
  children: ReactNode;
  source: string | null;
  pictureAspect: number;
  recipe: Recipe;
  change: (v: Recipe) => void;
  time: number;
  pause: () => void;
  seek: (n: number) => void;
  motionAvailable: boolean;
  tracking?: boolean;
  activeTool?: string;
}) {
  const [drawing, setDrawing] = useState(false),
    [selected, setSelected] = useState('');
  const [tool, setTool] = useState('box'),
    path = useRef<Point[]>([]);
  const [draft, setDraft] = useState<number[] | null>(null),
    start = useRef<[number, number] | null>(null);
  const regions = recipe.videoRegions ?? [],
    region = regions.find((r) => r.id === selected) ?? regions.find((r) => r.role === 'edit') ?? regions[0];
  const showRegions = !activeTool || activeTool === 'track';
  const picking = showRegions && !!region && (tool === 'edge' || tool === 'smart');
  const object = useObjectSelection(picking, source, recipe, region?.id ?? '', time);
  const proposal = picking && object.proposal && 'contour' in object.proposal ? object.proposal : undefined;
  const picture = useRef<HTMLDivElement>(null);
  // Find object can be a full screen below the picture on short displays.
  // Show the proposed outline with its decision buttons without moving focus.
  useEffect(() => {
    if (proposal || (picking && object.error)) picture.current?.scrollIntoView({ block: 'start', inline: 'nearest' });
  }, [proposal, picking, object.error]);
  function accept() {
    if (!region || !proposal) return;
    const { contour, time: at } = proposal;
    const xs = contour.filter((_, i) => i % 2 === 0),
      ys = contour.filter((_, i) => i % 2 === 1);
    const rect: Rect = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    put({
      ...region,
      matchOutline: true,
      keys: [...region.keys.filter((k) => Math.abs(k.time - at) > 0.000001), { time: at, rect, contour }].sort(
        (a, b) => a.time - b.time,
      ),
    });
    setDrawing(false);
    seek(at);
  }
  const showAnchors = !activeTool || activeTool === 'keyframes';
  const put = (next: VideoRegion) =>
    change({ ...recipe, videoRegions: regions.map((r) => (r.id === next.id ? next : r)) });
  const anchor = (rect: Rect | null, contour?: number[]) => {
    if (!region) return;
    put({
      ...region,
      keys: [...region.keys.filter((k) => Math.abs(k.time - time) > 0.000001), { time, rect, contour }].sort(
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
  const shape = (points: number[], label: string, protect: boolean, suggested = false) => {
    if (points.length !== 4)
      return (
        <polygon
          key={label}
          aria-label={label}
          fill={suggested ? 'var(--color-modiff-green)' : 'none'}
          fillOpacity={0.33}
          stroke={
            suggested ? 'var(--color-hf-yellow)' : protect ? 'var(--color-hf-yellow)' : 'var(--color-modiff-text)'
          }
          strokeWidth={2}
          vectorEffect="non-scaling-stroke"
          strokeDasharray={protect ? '7 4' : undefined}
          points={points.map((v) => v * 1000).join(' ')}
        />
      );
    const r = points as Rect;
    return (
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
  };
  return (
    <>
      <div ref={picture} className="flex justify-center bg-modiff-bg">
        <div
          className="relative w-full max-w-(--source-video-display-width)"
          ref={(frame) => {
            frame?.style.setProperty('--source-video-display-width', 42 * pictureAspect + 'vh');
          }}
        >
          {children}
          <svg
            viewBox="0 0 1000 1000"
            preserveAspectRatio="none"
            aria-label="Clip region overlay"
            className={
              'absolute inset-0 h-full w-full ' +
              ((drawing || picking) && showRegions ? 'touch-none cursor-crosshair' : 'pointer-events-none')
            }
            onPointerDown={(e) => {
              if ((!drawing && !picking) || !showRegions || !e.isPrimary || e.button !== 0) return;
              if (picking) {
                pause();
                if (tool === 'edge') void object.run(point(e));
                else object.mark(point(e), e.altKey);
                return;
              }
              pause();
              e.currentTarget.setPointerCapture(e.pointerId);
              const p = point(e);
              start.current = p;
              path.current = [p];
              setDraft([...p, ...p]);
            }}
            onPointerMove={(e) => {
              if (!start.current || !e.isPrimary) return;
              const p = point(e);
              if (tool === 'freehand') {
                if (path.current.length < 2048) path.current.push(p);
                setDraft(path.current.flat());
              } else setDraft([...start.current, ...p]);
            }}
            onPointerUp={(e) => {
              if (!start.current || !e.isPrimary) return;
              if (tool === 'freehand') {
                const contour = sampleContour([...path.current, point(e)]);
                if (contour) {
                  const xs = contour.filter((_, i) => i % 2 === 0),
                    ys = contour.filter((_, i) => i % 2 === 1);
                  anchor([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], contour);
                }
              } else anchor([...start.current, ...point(e)]);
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
            {showRegions &&
              regions.map((r) => {
                const key = r.keys.find((k) => Math.abs(k.time - time) < 0.0001);
                const current = r.followMotion ? (key?.contour ?? key?.rect) : rectAt(r, time);
                return current ? shape(current, r.name, r.role === 'protect') : null;
              })}
            {proposal && shape(proposal.contour, 'Proposed outline', false, true)}
            {picking && tool === 'smart' && <ObjectMarks marks={object.marks} width={1000} height={1000} />}
            {showRegions && draft && shape(draft, 'New anchor', false)}
            {recipe.framing && (
              <rect
                aria-label="Retained crop"
                fill="none"
                stroke="var(--color-hf-yellow)"
                strokeDasharray="6 3"
                vectorEffect="non-scaling-stroke"
                x={(recipe.framing.left ?? 0) * 10}
                y={(recipe.framing.top ?? 0) * 10}
                width={Math.max(0, 100 - (recipe.framing.left ?? 0) - (recipe.framing.right ?? 0)) * 10}
                height={Math.max(0, 100 - (recipe.framing.top ?? 0) - (recipe.framing.bottom ?? 0)) * 10}
              />
            )}
          </svg>
          <ShotOverlay activeTool={activeTool} recipe={recipe} change={change} time={time} />
          {activeTool === 'performance' && <PerformerOverlay recipe={recipe} change={change} time={time} />}
        </div>
      </div>
      {showRegions && (
        <div className="flex flex-wrap gap-2">
          {picking && <ProposalActions state={object} accept={accept} />}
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
                  {
                    id,
                    name: 'Object ' + (regions.length + 1),
                    role: 'edit',
                    keys: [],
                    interpolate: true,
                    ...(tracking && motionAvailable ? { followMotion: true, interpolate: false } : {}),
                  },
                ],
              });
            }}
          >
            {tracking && motionAvailable ? 'Mark an object to track' : 'Add object region'}
          </StudioButton>
          {region && !picking && (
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
      )}
      {showRegions && region && (
        <div className="grid gap-2 rounded-modiff-panel border border-modiff-border p-2 sm:grid-cols-2">
          <Choice label="Object" value={region.id} values={regions.map((r) => [r.id, r.name])} change={setSelected} />
          <ImportedMask kind="video" region={region} change={(mask) => put({ ...region, ...mask })} />
          <Choice
            label="Correction shape"
            value={tool}
            values={[
              ['box', 'Box'],
              ['freehand', 'Freehand outline'],
              ...(motionAvailable
                ? ([
                    ['edge', 'Magic Select'],
                    ['smart', 'Smart Object'],
                  ] as [string, string][])
                : []),
            ]}
            change={(v) => {
              pause();
              object.reset();
              setTool(v);
            }}
          />
          {picking && (
            <div className="space-y-2 sm:col-span-2">
              <p className="text-sm text-modiff-subtle-text">
                Pause on the subject and click it. The largest outer outline becomes an anchor. Use Follow motion and
                Preview edit to check tracking.
              </p>
              <ObjectPanel state={object} edge={tool === 'edge'} />
            </div>
          )}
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
            <Choice
              label="Track direction"
              value={region.direction ?? 'forward'}
              values={[
                ['forward', 'Forward from anchors'],
                ['backward', 'Backward from anchors'],
                ['both', 'Both directions'],
              ]}
              change={(direction) => put({ ...region, direction: direction as VideoRegion['direction'] })}
            />
          )}
          {region.followMotion && (
            <p className="text-sm text-modiff-subtle-text sm:col-span-2">
              Draw an anchor inside the selected range. Choose Preview edit to inspect the moving mask and any gaps.
            </p>
          )}
          <Numeric
            label="Grow or shrink edge (px)"
            min={-32}
            max={32}
            value={region.grow ?? 0}
            change={(grow) => put({ ...region, grow })}
          />
          <Numeric
            label="Feather edge (px)"
            max={128}
            value={region.feather ?? 0}
            change={(feather) => put({ ...region, feather })}
          />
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
        {showAnchors && (
          <ModiffCheckbox
            label="Output opening and closing frames"
            checked={!!recipe.anchors}
            onCheckedChange={(anchors) => change({ ...recipe, anchors })}
          />
        )}
        {showRegions && (
          <ModiffCheckbox
            label="Output outline video"
            checked={!!recipe.videoOutline}
            onCheckedChange={(videoOutline) => change({ ...recipe, videoOutline })}
          />
        )}
      </div>
    </>
  );
}
