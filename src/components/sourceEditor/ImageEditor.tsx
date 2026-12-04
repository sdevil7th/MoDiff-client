import { useEffect, useRef, useState, type PointerEvent } from 'react';
import config from '../../../app.config';
import { requestJson } from '../../utils/requestJson';
import { ModiffDisclosure, ModiffFieldShell, ModiffCheckbox, ModiffInput, StudioButton, StudioChip } from '../../ui';
import { Choice, Numeric } from './Fields';
import { ImportAsset } from './ImportAsset';
import { ImportedMask } from './ImportedMask';
import { newEditRegion, pixelColours, type EditorProps, type Point, type Region, type Stroke } from './types';

type Picture = {
  width: number;
  height: number;
  views: {
    image: string;
    mask?: string;
    guide?: string;
    canvas_image?: string;
    canvas_mask?: string;
    canvas_guide?: string;
  };
};
export function ImageEditor({
  recipe,
  source,
  change,
  initialTool,
  sourceImageCount,
}: EditorProps & { initialTool?: 'region' | 'guide'; sourceImageCount?: number }) {
  const [picture, setPicture] = useState<Picture>();
  const [error, setError] = useState('');
  const [layer, setLayer] = useState(
    initialTool === 'guide'
      ? 'guide'
      : initialTool === 'region'
        ? (recipe.regions.find((r) => r.role === 'edit')?.id ?? 'paint')
        : 'paint',
  );
  const [chosenTool, setTool] = useState('brush');
  const [width, setWidth] = useState(12);
  const [color, setColor] = useState<string>(pixelColours.ink);
  const [opacity, setOpacity] = useState(1);
  const [tolerance, setTolerance] = useState(16);
  const [subtract, setSubtract] = useState(false);
  const [maskOnly, setMaskOnly] = useState(false);
  const [zoom, setZoom] = useState(1);
  const draft = useRef<Point[] | null>(null);
  const [line, setLine] = useState<Point[]>([]);
  const region = recipe.regions.find((r) => r.id === layer);
  const needsBox = chosenTool === 'object-include' || chosenTool === 'object-exclude';
  const tool =
    (chosenTool === 'alpha' || chosenTool.startsWith('object-')) && !region
      ? 'brush'
      : needsBox && !region?.objectBox
        ? 'object-box'
        : chosenTool;
  const active = region ? region.id : layer === 'guide' && recipe.guide !== 'none' ? 'guide' : 'paint';
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void requestJson<Picture>(config.serverAddress + '/media/source-preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source, recipe }),
        signal: controller.signal,
        timeoutMs: 60000,
      })
        .then((value) => {
          if (!controller.signal.aborted) {
            setPicture(value);
            setError('');
          }
        })
        .catch((e) => {
          if (!controller.signal.aborted) setError(e.message);
        });
    }, 70);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [source, recipe]);
  function updateRegion(patch: Partial<Region>) {
    change({ ...recipe, regions: recipe.regions.map((r) => (r.id === active ? { ...r, ...patch } : r)) });
  }
  function addRegion() {
    const next = newEditRegion(recipe.regions.length);
    change({ ...recipe, regions: [...recipe.regions, next] });
    setLayer(next.id);
    setTool('rectangle');
  }
  function position(e: PointerEvent<SVGSVGElement>): Point {
    const bounds = e.currentTarget.getBoundingClientRect();
    const unit = (v: number) => Math.max(0, Math.min(1, v));
    return [unit((e.clientX - bounds.left) / bounds.width), unit((e.clientY - bounds.top) / bounds.height)];
  }
  function finish(e: PointerEvent<SVGSVGElement>) {
    if (!draft.current) return;
    const points = [...draft.current, position(e)];
    draft.current = null;
    setLine([]);
    if (tool === 'lasso' && points.length < 3) return;
    if (region && tool === 'object-box') {
      updateRegion({ objectBox: [points[0]!, points[points.length - 1]!], objectMarks: [] });
      return;
    }
    if (region?.objectBox && (tool === 'object-include' || tool === 'object-exclude')) {
      const point = points[points.length - 1]!;
      const [a, b] = region.objectBox;
      if (point.some((v, i) => v <= Math.min(a[i]!, b[i]!) || v >= Math.max(a[i]!, b[i]!))) {
        setError('Place the correction point inside the object box.');
        return;
      }
      updateRegion({
        objectMarks: [
          ...(region.objectMarks ?? []),
          { point, role: tool === 'object-include' ? 'include' : 'exclude' },
        ],
      });
      return;
    }
    const stroke: Stroke = {
      points,
      tool,
      width,
      color,
      opacity,
      tolerance,
      subtract: Boolean(region && subtract),
      layer: active,
    };
    change({ ...recipe, strokes: [...recipe.strokes, stroke] });
  }
  const preview =
    active === 'guide'
      ? (picture?.views.canvas_guide ?? picture?.views.guide)
      : region && maskOnly
        ? (picture?.views.canvas_mask ?? picture?.views.mask)
        : (picture?.views.canvas_image ?? picture?.views.image);
  return (
    <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1fr)_16rem]">
      <div className="min-w-0 space-y-2">
        <div className="flex flex-wrap items-center gap-1">
          <StudioChip active={active === 'paint'} onClick={() => setLayer('paint')}>
            Image
          </StudioChip>
          {recipe.regions.map((r) => (
            <StudioChip key={r.id} active={active === r.id} onClick={() => setLayer(r.id)}>
              {r.name}
            </StudioChip>
          ))}
          <StudioButton onClick={addRegion}>Add region</StudioButton>
          <StudioChip
            active={active === 'guide'}
            onClick={() => {
              if (recipe.guide === 'none') change({ ...recipe, guide: 'outline' });
              setLayer('guide');
            }}
          >
            {recipe.guide === 'none' ? 'Create outline' : 'Structure guide'}
          </StudioChip>
        </div>
        <div className="max-h-[58vh] overflow-auto rounded-modiff-panel bg-modiff-bg p-2 text-center">
          {picture && preview ? (
            <div className={'relative inline-block align-middle ' + (zoom === 1 ? 'max-w-full' : 'max-w-none')}>
              <img
                draggable={false}
                alt={region && maskOnly ? 'Exact edit mask' : active === 'guide' ? 'Structure guide' : 'Source pixels'}
                width={zoom === 1 ? undefined : picture.width * zoom}
                className={zoom === 1 ? 'block h-auto max-h-[52vh] max-w-full' : 'block h-auto max-w-none'}
                src={preview}
              />
              {region && !maskOnly && picture.views.mask && (
                <img
                  className="pointer-events-none absolute inset-0 h-full w-full opacity-60 mix-blend-difference"
                  alt="Edit mask overlay"
                  src={picture.views.canvas_mask ?? picture.views.mask}
                />
              )}
              <svg
                aria-label="Draw on the source"
                className="absolute inset-0 h-full w-full touch-none cursor-crosshair"
                viewBox={'0 0 ' + picture.width + ' ' + picture.height}
                preserveAspectRatio="none"
                onPointerDown={(e) => {
                  if (!e.isPrimary || e.button !== 0) return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  draft.current = [position(e)];
                  setLine(draft.current);
                }}
                onPointerMove={(e) => {
                  if (!draft.current || !e.isPrimary) return;
                  const p = position(e);
                  if (
                    ['line', 'rectangle', 'ellipse', 'fill', 'matching', 'alpha'].includes(tool) ||
                    tool.startsWith('object-')
                  )
                    draft.current = [draft.current[0]!, p];
                  else if (draft.current.length < 8190) draft.current.push(p);
                  setLine([...draft.current]);
                }}
                onPointerUp={(e) => {
                  if (e.isPrimary) finish(e);
                }}
                onPointerCancel={() => {
                  draft.current = null;
                  setLine([]);
                }}
              >
                {region?.objectBox && !maskOnly && tool.startsWith('object-') && (
                  <g fill="none" stroke="var(--color-hf-yellow)" pointerEvents="none">
                    <rect
                      x={Math.min(region.objectBox[0][0], region.objectBox[1][0]) * picture.width}
                      y={Math.min(region.objectBox[0][1], region.objectBox[1][1]) * picture.height}
                      width={Math.abs(region.objectBox[0][0] - region.objectBox[1][0]) * picture.width}
                      height={Math.abs(region.objectBox[0][1] - region.objectBox[1][1]) * picture.height}
                      strokeDasharray="5 3"
                      vectorEffect="non-scaling-stroke"
                    />
                    {region.objectMarks?.map((m, i) => (
                      <text
                        key={i}
                        x={m.point[0] * picture.width}
                        y={m.point[1] * picture.height}
                        fontSize={Math.max(12, picture.width / 50)}
                        stroke="var(--color-modiff-bg)"
                        strokeWidth={2}
                        paintOrder="stroke"
                        fill="var(--color-hf-yellow)"
                        dominantBaseline="middle"
                        textAnchor="middle"
                      >
                        {m.role === 'include' ? '+' : '−'}
                      </text>
                    ))}
                  </g>
                )}
                {line.length > 0 && (
                  <polyline
                    points={line.map(([x, y]) => [x * picture.width, y * picture.height].join(',')).join(' ')}
                    fill="none"
                    stroke={region ? 'var(--color-hf-yellow)' : color}
                    strokeWidth={width}
                    strokeLinecap="round"
                  />
                )}
              </svg>
            </div>
          ) : (
            <p role="status">Preparing the source…</p>
          )}
        </div>
        {error && <p role="alert">{error}</p>}
        {picture && (
          <div className="flex items-center justify-between gap-3">
            <span>
              {picture.width} × {picture.height} px
            </span>
            <StudioButton onClick={() => setZoom(zoom === 1 ? 2 : 1)}>
              {zoom === 1 ? 'Zoom in' : 'Fit canvas'}
            </StudioButton>
          </div>
        )}
      </div>
      <div className="space-y-3">
        {active === 'paint' && (
          <ModiffDisclosure label="Expand canvas for outpainting" panelClassName="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              {(['left', 'right', 'top', 'bottom'] as const).map((side) => (
                <Numeric
                  key={side}
                  label={side[0]!.toUpperCase() + side.slice(1) + ' (px)'}
                  value={recipe.expand?.[side] ?? 0}
                  max={4096}
                  change={(n) => change({ ...recipe, expand: { ...recipe.expand, [side]: n } })}
                />
              ))}
            </div>
            {picture?.views.canvas_image && (
              <>
                <img src={picture.views.image} alt="Expanded source frame" className="max-h-32 max-w-full" />
                <img
                  src={picture.views.mask}
                  alt="Outpainting mask including the added borders"
                  className="max-h-32 max-w-full"
                />
              </>
            )}
          </ModiffDisclosure>
        )}
        {!source && active === 'paint' && (
          <>
            <div className="grid grid-cols-2 gap-2">
              {(['width', 'height'] as const).map((k) => (
                <Numeric
                  key={k}
                  label={k === 'width' ? 'Width (px)' : 'Height (px)'}
                  min={1}
                  max={8192}
                  value={recipe[k]}
                  change={(n) => change({ ...recipe, [k]: n })}
                />
              ))}
            </div>
            <Choice
              label="Background"
              value={recipe.background}
              values={[
                [pixelColours.paper, 'White'],
                [pixelColours.black, 'Black'],
                ['transparent', 'Transparent'],
              ]}
              change={(v) => change({ ...recipe, background: v })}
            />
          </>
        )}
        {region && (
          <>
            <ModiffFieldShell label="Region name">
              <ModiffInput
                value={region.name}
                maxLength={80}
                onChange={(e) => updateRegion({ name: e.target.value })}
              />
            </ModiffFieldShell>
            <ImportedMask kind="image" region={region} change={updateRegion} />
            <Choice
              label="Role"
              value={region.role}
              values={[
                ['edit', 'Allow editing'],
                ['protect', 'Protect original'],
              ]}
              change={(v) => updateRegion({ role: v as Region['role'] })}
            />
            {!tool.startsWith('object-') && (
              <ModiffCheckbox label="Subtract from region" checked={subtract} onCheckedChange={setSubtract} />
            )}
            {region.objectBox && (
              <StudioButton onClick={() => updateRegion({ objectBox: undefined, objectMarks: undefined })}>
                Clear object estimate
              </StudioButton>
            )}
            <ModiffCheckbox label="Inspect exact mask" checked={maskOnly} onCheckedChange={setMaskOnly} />
          </>
        )}
        {active === 'guide' && (
          <>
            {sourceImageCount !== undefined && (
              <p className="text-sm text-modiff-subtle-text">
                Connect the Structure guide output to a control image input to use this guide.
                {sourceImageCount > 1 && ' Each image needs a guide when using a batch.'}
              </p>
            )}
            <Choice
              label="Guide source"
              value={recipe.guide}
              values={[
                ['outline', 'Outline from image'],
                ['sketch', 'Use my drawing'],
                ...(recipe.guideSource ? [['imported', 'Prepared guide'] as [string, string]] : []),
              ]}
              change={(v) => change({ ...recipe, guide: v })}
            />
            <ImportAsset
              kind="image"
              label="Import prepared guide"
              select={(guideSource) => change({ ...recipe, guide: 'imported', guideSource })}
            />
            {recipe.guide === 'outline' && (
              <>
                <Numeric
                  label="Edge threshold"
                  value={recipe.detail}
                  max={255}
                  change={(detail) => change({ ...recipe, detail })}
                />
                <Numeric
                  label="Smoothing (px)"
                  value={recipe.smooth}
                  max={16}
                  change={(smooth) => change({ ...recipe, smooth })}
                />
                {recipe.regions.length > 0 && (
                  <ModiffCheckbox
                    label="Clear lines inside edit mask"
                    checked={recipe.clearSelection}
                    onCheckedChange={(clearSelection) => change({ ...recipe, clearSelection })}
                  />
                )}
              </>
            )}
            <ModiffCheckbox
              label="Invert outline colours"
              checked={recipe.invertGuide}
              onCheckedChange={(invertGuide) => change({ ...recipe, invertGuide })}
            />
          </>
        )}
        <Choice
          label="Drawing tool"
          value={tool}
          values={[
            ['brush', 'Brush'],
            ['erase', 'Eraser'],
            ['line', 'Line'],
            ['rectangle', 'Rectangle'],
            ['ellipse', 'Ellipse'],
            ['lasso', 'Lasso'],
            ['fill', 'Connected colour fill'],
            ['matching', 'All matching colours'],
            ...(region
              ? ([
                  ['alpha', 'Select opacity'],
                  ['object-box', 'Find object in a box'],
                ] as [string, string][])
              : []),
            ...(region?.objectBox
              ? ([
                  ['object-include', 'Mark foreground'],
                  ['object-exclude', 'Mark background'],
                ] as [string, string][])
              : []),
          ]}
          change={setTool}
        />
        {region && tool.startsWith('object-') && (
          <p className="text-sm text-modiff-subtle-text">
            Box the object with a little background on each side. Mark foreground or background to refine the outline,
            then inspect the exact mask.
          </p>
        )}
        {['brush', 'erase', 'line'].includes(tool) && (
          <Numeric label="Brush width (px)" min={1} max={1024} value={width} change={setWidth} />
        )}
        {['fill', 'matching'].includes(tool) && (
          <Numeric label="Colour tolerance" max={255} value={tolerance} change={setTolerance} />
        )}
        {!region && tool !== 'erase' && (
          <>
            <ModiffFieldShell label="Paint colour">
              <ModiffInput type="color" value={color} onChange={(e) => setColor(e.target.value)} />
            </ModiffFieldShell>
            <Numeric label="Opacity" min={0} max={1} step={0.05} value={opacity} change={setOpacity} />
          </>
        )}
        {active === 'paint' && (
          <ModiffCheckbox
            label="Invert image colours"
            checked={recipe.invertImage}
            onCheckedChange={(invertImage) => change({ ...recipe, invertImage })}
          />
        )}
        {region && (
          <>
            <Numeric
              label="Grow / shrink (px)"
              min={-32}
              max={32}
              value={region.grow}
              change={(grow) => updateRegion({ grow })}
            />
            <Numeric
              label="Feather (px)"
              max={128}
              value={region.feather}
              change={(feather) => updateRegion({ feather })}
            />
            <ModiffCheckbox
              label="Invert region"
              checked={region.invert}
              onCheckedChange={(invert) => updateRegion({ invert })}
            />
          </>
        )}
        <StudioButton onClick={() => change({ ...recipe, strokes: recipe.strokes.filter((s) => s.layer !== active) })}>
          Clear layer
        </StudioButton>
        {region && (
          <StudioButton
            onClick={() => {
              change({
                ...recipe,
                regions: recipe.regions.filter((r) => r.id !== active),
                strokes: recipe.strokes.filter((s) => s.layer !== active),
              });
              setLayer('paint');
            }}
          >
            Remove region
          </StudioButton>
        )}
        {active === 'guide' && (
          <StudioButton
            onClick={() => {
              change({ ...recipe, guide: 'none' });
              setLayer('paint');
            }}
          >
            Remove guide output
          </StudioButton>
        )}
      </div>
    </div>
  );
}
