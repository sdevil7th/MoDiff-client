import { useRef, useState, type PointerEvent } from 'react';
import { DepthEditor, ImageSetEditor, PoseEditor } from './ImageGuidanceEditor';
import { ImageComparison } from './ImageComparison';
import { useImagePreview } from './imageGuidancePreview';
import {
  ModiffDisclosure,
  ModiffFieldShell,
  ModiffCheckbox,
  ModiffInput,
  ModiffSlider,
  StudioButton,
  StudioChip,
} from '../../ui';
import { Choice, Numeric } from './Fields';
import { ImportAsset } from './ImportAsset';
import { ImportedMask } from './ImportedMask';
import { WandSparkles } from 'lucide-react';
import { useObjectSelection } from './useObjectSelection';
import { SelectionWorkflowPanel } from './SelectionWorkflowPanel';
import { ObjectMarks, ObjectPanel } from './ObjectSelection';
import { MagicSelectSettings, SelectionOverlay, SelectionToolbar } from './MagicSelect';
import {
  adjustClick,
  initialSelection,
  latestClick,
  operationFor,
  resetSelection,
  selectPoint,
  type SelectionOperation,
} from './magicSelection';
import { newEditRegion, pixelColours, type EditorProps, type Point, type Region, type Stroke } from './types';

type ImageEditorProps = EditorProps & {
  depthKey?: string;
  onDepthWorkflowOpened?: () => void;
  activeTool?: string;
  initialTool?: 'region' | 'guide';
  sourceImageCount?: number;
};
export function ImageEditor(props: ImageEditorProps) {
  const [lastRegion, rememberRegion] = useState('');
  switch (props.activeTool) {
    case 'depth':
      return <DepthEditor {...props} />;
    case 'pose':
      return <PoseEditor {...props} />;
    case 'stack':
    case 'reference':
      return <ImageSetEditor key={props.activeTool} {...props} mode={props.activeTool} />;
    default:
      return (
        <DrawingEditor key={props.activeTool} {...props} lastRegion={lastRegion} rememberRegion={rememberRegion} />
      );
  }
}
function DrawingEditor({
  recipe,
  source,
  change,
  initialTool,
  sourceImageCount,
  activeTool,
  lastRegion,
  onDepthWorkflowOpened,
  rememberRegion,
}: ImageEditorProps & { lastRegion: string; rememberRegion: (id: string) => void }) {
  const regionMode = activeTool === 'regional-prompt' || activeTool === 'mask';
  const outlineMode = activeTool === 'outline';
  const [compare, setCompare] = useState(outlineMode);
  const [error, setError] = useState('');
  const [layer, setLayer] = useState(
    (!activeTool && initialTool === 'guide') || outlineMode
      ? 'guide'
      : (!activeTool && initialTool === 'region') || regionMode
        ? (recipe.regions.find((r) => r.id === lastRegion)?.id ??
          recipe.regions.find((r) => r.role === 'edit')?.id ??
          'paint')
        : 'paint',
  );
  const [chosenTool, setTool] = useState(() => (regionMode && latestClick(recipe, layer) ? 'magic-v1' : 'brush'));
  const [operation, setOperation] = useState<SelectionOperation>('add');
  const [defaults, setDefaults] = useState(initialSelection);
  const [cursor, setCursor] = useState<Point>();
  const [width, setWidth] = useState(12);
  const [color, setColor] = useState<string>(pixelColours.ink);
  const [opacity, setOpacity] = useState(1);
  const [tolerance, setTolerance] = useState(16);
  const [subtract, setSubtract] = useState(false);
  const [inspectMask, setMaskOnly] = useState(false);
  const [zoom, setZoom] = useState(1);
  const draft = useRef<Point[] | null>(null);
  const [line, setLine] = useState<Point[]>([]);
  const region = recipe.regions.find((r) => r.id === layer) ?? (regionMode ? recipe.regions[0] : undefined);
  const smart = chosenTool === 'smart' && Boolean(region);
  const magic = (chosenTool === 'magic-v1' || smart) && Boolean(region);
  const object = useObjectSelection(smart, source, recipe, region?.id ?? '');
  const maskOnly = inspectMask && !object.proposal;
  const suggestion = smart && object.proposal && 'png' in object.proposal ? object.proposal.png : undefined;
  function acceptMask(file: string) {
    if (!region) return;
    const next = operation === 'replace' ? resetSelection(recipe, region.id) : recipe;
    const stroke: Stroke = {
      file,
      tool: 'accepted-mask-v1',
      layer: region.id,
      points: [],
      width: 1,
      opacity: 1,
      color: pixelColours.ink,
      tolerance: 0,
      subtract: (operation === 'subtract') !== Boolean(next.regions.find((r) => r.id === region.id)?.invert),
    };
    change({ ...next, strokes: [...next.strokes, stroke] });
  }
  const lastClick = region && latestClick(recipe, region.id);
  const settings = lastClick ?? defaults;
  const {
    picture,
    selection,
    pending,
    error: previewError,
  } = useImagePreview(source, recipe, undefined, true, region?.id);
  const hasTarget = (!regionMode || Boolean(region)) && (!outlineMode || recipe.guide !== 'none');
  const needsBox = chosenTool === 'object-include' || chosenTool === 'object-exclude';
  const tool =
    (chosenTool === 'alpha' || chosenTool === 'magic-v1' || chosenTool.startsWith('object-')) && !region
      ? 'brush'
      : needsBox && !region?.objectBox
        ? 'object-box'
        : chosenTool;
  const active = region ? region.id : layer === 'guide' && recipe.guide !== 'none' ? 'guide' : 'paint';
  function updateRegion(patch: Partial<Region>) {
    change({ ...recipe, regions: recipe.regions.map((r) => (r.id === active ? { ...r, ...patch } : r)) });
  }
  function addRegion() {
    const next = newEditRegion(recipe.regions.length);
    change({ ...recipe, regions: [...recipe.regions, next] });
    setLayer(next.id);
    rememberRegion(next.id);
    if (!magic) setTool('rectangle');
    setOperation('add');
  }
  function position(e: PointerEvent<SVGSVGElement>): Point {
    const bounds = e.currentTarget.getBoundingClientRect();
    const unit = (v: number) => Math.max(0, Math.min(1, v));
    return [unit((e.clientX - bounds.left) / bounds.width), unit((e.clientY - bounds.top) / bounds.height)];
  }
  function magicClick(point: Point, keys: { altKey: boolean; shiftKey: boolean }) {
    if (!region) return;
    setError('');
    if (smart) {
      object.mark(point, keys.altKey);
      return;
    }
    change(selectPoint(recipe, region.id, point, settings, operationFor(operation, keys)));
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
      <div className={magic ? 'min-w-0 space-y-2 md:sticky md:top-0' : 'min-w-0 space-y-2'}>
        <div className="flex flex-wrap items-center gap-1">
          {!regionMode && !outlineMode && (
            <StudioChip active={active === 'paint'} onClick={() => setLayer('paint')}>
              Image
            </StudioChip>
          )}
          {(!activeTool || regionMode) &&
            recipe.regions.map((r) => (
              <StudioChip
                key={r.id}
                active={active === r.id}
                onClick={() => {
                  setLayer(r.id);
                  rememberRegion(r.id);
                }}
              >
                <span className="max-w-40 truncate" title={r.name}>
                  {r.name}
                </span>
              </StudioChip>
            ))}
          {(!activeTool || regionMode) && <StudioButton onClick={addRegion}>Add region</StudioButton>}
          {region && (
            <StudioChip
              active={magic && !smart}
              aria-pressed={magic && !smart}
              title={magic && !smart ? 'Return to brush' : 'Select by colour and edges'}
              className="gap-1"
              onClick={() => {
                setTool(magic && !smart ? 'brush' : 'magic-v1');
                setError('');
              }}
            >
              <WandSparkles size={15} aria-hidden="true" /> Magic Select
            </StudioChip>
          )}
          {region && (
            <StudioChip
              active={smart}
              aria-pressed={smart}
              onClick={() => {
                setMaskOnly(false);
                setTool(smart ? 'brush' : 'smart');
              }}
            >
              Smart Object
            </StudioChip>
          )}
          {magic && <StudioButton onClick={() => setTool('brush')}>Brush</StudioButton>}
          {(!activeTool || (outlineMode && recipe.guide === 'none')) && (
            <StudioChip
              active={active === 'guide'}
              onClick={() => {
                if (recipe.guide === 'none') change({ ...recipe, guide: 'outline' });
                setLayer('guide');
              }}
            >
              {recipe.guide === 'none' ? 'Create outline' : 'Structure guide'}
            </StudioChip>
          )}
          {outlineMode && recipe.guide !== 'none' && !compare && (
            <StudioButton onClick={() => setCompare(true)}>Compare outline</StudioButton>
          )}
          {magic && (
            <SelectionToolbar
              mode={operation}
              choose={setOperation}
              reset={() => {
                setError('');
                change(resetSelection(recipe, active));
              }}
            />
          )}
        </div>
        {outlineMode && compare && picture?.views.guide ? (
          <ImageComparison
            original={picture.views.canvas_image ?? picture.views.image}
            result={picture.views.canvas_guide ?? picture.views.guide}
            width={picture.width}
            height={picture.height}
            label="Outline"
            source={source}
            recipe={recipe}
            view="guide"
            editAction={<StudioButton onClick={() => setCompare(false)}>Draw on guide</StudioButton>}
          />
        ) : (
          <div className="max-h-[58vh] overflow-auto rounded-modiff-panel bg-modiff-bg p-2 text-center">
            {picture && preview ? (
              <div className={'relative inline-block align-middle ' + (zoom === 1 ? 'max-w-full' : 'max-w-none')}>
                <img
                  draggable={false}
                  alt={
                    region && maskOnly ? 'Exact edit mask' : active === 'guide' ? 'Structure guide' : 'Source pixels'
                  }
                  width={zoom === 1 ? undefined : picture.width * zoom}
                  className={
                    zoom !== 1
                      ? 'block h-auto max-w-none'
                      : magic
                        ? 'block h-auto max-h-[49vh] max-w-full'
                        : 'block h-auto max-h-[52vh] max-w-full'
                  }
                  src={preview}
                />
                {suggestion && !maskOnly ? (
                  <SelectionOverlay url={suggestion} protect={operation === 'subtract' || region?.role === 'protect'} />
                ) : region && !maskOnly && selection ? (
                  <SelectionOverlay url={selection} protect={region.role === 'protect'} />
                ) : (
                  region &&
                  !maskOnly &&
                  !pending &&
                  picture.views.mask && (
                    <img
                      className="pointer-events-none absolute inset-0 h-full w-full opacity-60 mix-blend-difference"
                      alt="Edit mask overlay"
                      src={picture.views.canvas_mask ?? picture.views.mask}
                    />
                  )
                )}
                <svg
                  aria-label={
                    smart
                      ? 'Smart Object. Move with arrow keys and press Enter to mark a point.'
                      : magic
                        ? 'Magic Select. Move with arrow keys and press Enter to select.'
                        : 'Draw on the source'
                  }
                  tabIndex={magic ? 0 : undefined}
                  className="absolute inset-0 h-full w-full touch-none cursor-crosshair focus-visible:outline focus-visible:outline-modiff-focus"
                  viewBox={'0 0 ' + picture.width + ' ' + picture.height}
                  preserveAspectRatio="none"
                  onFocus={(e) => {
                    if (magic && e.currentTarget.matches(':focus-visible')) setCursor([0.5, 0.5]);
                  }}
                  onBlur={() => setCursor(undefined)}
                  onKeyDown={(e) => {
                    if (!magic) return;
                    const [x, y] = cursor ?? [0.5, 0.5];
                    const step = e.shiftKey ? 10 : 1;
                    const bound = (v: number) => Math.max(0, Math.min(1, v));
                    const dx = step / Math.max(1, picture.width - 1);
                    const dy = step / Math.max(1, picture.height - 1);
                    switch (e.key) {
                      case 'ArrowLeft':
                        setCursor([bound(x - dx), y]);
                        break;
                      case 'ArrowRight':
                        setCursor([bound(x + dx), y]);
                        break;
                      case 'ArrowUp':
                        setCursor([x, bound(y - dy)]);
                        break;
                      case 'ArrowDown':
                        setCursor([x, bound(y + dy)]);
                        break;
                      case 'Enter':
                      case ' ':
                        magicClick([x, y], e);
                        break;
                      default:
                        return;
                    }
                    e.preventDefault();
                    e.stopPropagation();
                  }}
                  onPointerDown={(e) => {
                    if (!hasTarget || !e.isPrimary || e.button !== 0) return;
                    if (magic) {
                      setCursor(undefined);
                      magicClick(position(e), e);
                      return;
                    }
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
                  {smart && <ObjectMarks marks={object.marks} width={picture.width} height={picture.height} />}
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
                  {magic && cursor && (
                    <circle
                      cx={cursor[0] * picture.width}
                      cy={cursor[1] * picture.height}
                      r="1.4%"
                      stroke="var(--color-hf-yellow)"
                      fill="none"
                      strokeWidth={2}
                      vectorEffect="non-scaling-stroke"
                    />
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
        )}
        {(error || previewError) && <p role="alert">{error || previewError}</p>}
        {magic && (
          <p className="text-sm text-modiff-subtle-text" aria-busy={pending}>
            {smart
              ? suggestion
                ? 'Check the proposed outline. Use selection to commit it to the current region.'
                : 'Click to mark the subject. Alt + click to exclude. Choose Find object.'
              : pending
                ? 'Updating selection…'
                : 'Shift + click to add · Alt + click to subtract · Reset clears this region only.'}
          </p>
        )}
        {picture && !(outlineMode && compare) && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm">
              {picture.width} × {picture.height} px
            </span>
            {region && !suggestion && (
              <ModiffCheckbox label="Inspect exact mask" checked={maskOnly} onCheckedChange={setMaskOnly} />
            )}
            <StudioButton onClick={() => setZoom(zoom === 1 ? 2 : 1)}>
              {zoom === 1 ? 'Zoom in' : 'Fit canvas'}
            </StudioButton>
          </div>
        )}
      </div>
      {hasTarget ? (
        <div className="grid min-w-0 content-start gap-3">
          {!regionMode && !outlineMode && active === 'paint' && (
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
              {smart && <ObjectPanel state={object} accept={() => void object.acceptImage(acceptMask)} />}
              {magic && !smart && (
                <MagicSelectSettings
                  value={settings}
                  hasClick={!!lastClick}
                  change={(value, gesture) => {
                    setDefaults(value);
                    const adjusted = adjustClick(recipe, active, value);
                    if (adjusted !== recipe) change(adjusted, gesture);
                  }}
                />
              )}
              {regionMode && (
                <div hidden={Boolean(object.proposal || object.busy)}>
                  <SelectionWorkflowPanel
                    key={activeTool}
                    source={source}
                    recipe={recipe}
                    regional={activeTool === 'regional-prompt'}
                    close={onDepthWorkflowOpened}
                  />
                </div>
              )}
              {recipe.protectSelection && (
                <StudioButton onClick={() => change({ ...recipe, protectSelection: false })}>
                  Editing outside selection · Restore normal mask
                </StudioButton>
              )}
              <ModiffFieldShell label="Region name">
                <ModiffInput
                  value={region.name}
                  maxLength={80}
                  onChange={(e) => updateRegion({ name: e.target.value })}
                />
              </ModiffFieldShell>
              {activeTool === 'regional-prompt' && region.role === 'edit' && (
                <>
                  <ModiffFieldShell label="Regional prompt">
                    <ModiffInput
                      value={region.prompt ?? ''}
                      maxLength={4096}
                      onChange={(e) => updateRegion({ prompt: e.target.value })}
                    />
                  </ModiffFieldShell>
                  <ModiffFieldShell label="Regional negative prompt">
                    <ModiffInput
                      value={region.negativePrompt ?? ''}
                      maxLength={4096}
                      onChange={(e) => updateRegion({ negativePrompt: e.target.value })}
                    />
                  </ModiffFieldShell>
                  <Numeric
                    label="Regional strength"
                    value={region.strength ?? 1}
                    max={2}
                    step={0.05}
                    change={(strength) => updateRegion({ strength })}
                  />
                  <p className="text-sm text-modiff-subtle-text">
                    Use Edit with a model for one pass per prompted region. Regional prompts also exports the text and
                    masks together.
                  </p>
                  <ModiffCheckbox
                    label="Also expose layout boxes"
                    checked={Boolean(recipe.regionLayout)}
                    onCheckedChange={(regionLayout) => change({ ...recipe, regionLayout })}
                  />
                  {recipe.regionLayout && (
                    <p className="text-sm text-modiff-subtle-text">
                      Connect Regional prompt boxes to a Layout Conditioning input. Use{' '}
                      {recipe.regions
                        .filter((r) => r.role === 'edit' && r.prompt?.trim())
                        .map((_, i) => `<Region${i + 1}>`)
                        .join(', ') || '<Region1>'}{' '}
                      in the global prompt. This route uses each mask's bounding box and caption. Negative prompts and
                      strength stay with the separate mask data.
                    </p>
                  )}
                </>
              )}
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
              {!magic && !tool.startsWith('object-') && (
                <ModiffCheckbox label="Subtract from region" checked={subtract} onCheckedChange={setSubtract} />
              )}
              {region.objectBox && (
                <StudioButton onClick={() => updateRegion({ objectBox: undefined, objectMarks: undefined })}>
                  Clear object estimate
                </StudioButton>
              )}
            </>
          )}
          {active === 'guide' && (
            <>
              {recipe.guide === 'outline' && (
                <ModiffFieldShell label="Edge detail">
                  <ModiffSlider
                    aria-label="Edge detail"
                    className="w-full accent-hf-yellow"
                    min={0}
                    max={255}
                    value={255 - recipe.detail}
                    onValueChange={(value) => change({ ...recipe, detail: 255 - value })}
                  />
                </ModiffFieldShell>
              )}
              <ModiffDisclosure label="Outline settings" panelClassName="grid gap-3">
                <Choice
                  label="Guide source"
                  value={recipe.guide}
                  values={[
                    ['outline', 'Outline from image'],
                    ['sketch', 'Use my drawing'],
                    ...(recipe.guideSource ? [['imported', 'Prepared guide'] as [string, string]] : []),
                  ]}
                  change={(guide) => change({ ...recipe, guide })}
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
                <StudioButton
                  onClick={() => {
                    change({ ...recipe, guide: 'none' });
                    setLayer('paint');
                  }}
                >
                  Remove guide output
                </StudioButton>
              </ModiffDisclosure>
              {sourceImageCount !== undefined && (
                <p className="text-sm text-modiff-subtle-text">
                  Connect Structure guide to a compatible control image input.
                  {sourceImageCount > 1 && ' Each image needs a guide when using a batch.'}
                </p>
              )}
            </>
          )}
          {(!outlineMode || !compare) && (
            <>
              {!magic && (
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
              )}
              {region && tool.startsWith('object-') && (
                <p className="text-sm text-modiff-subtle-text">
                  Box the object with a little background on each side. Mark foreground or background to refine the
                  outline, then inspect the exact mask.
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
              {!magic && (
                <StudioButton
                  onClick={() => change({ ...recipe, strokes: recipe.strokes.filter((s) => s.layer !== active) })}
                >
                  Clear layer
                </StudioButton>
              )}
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
            </>
          )}
        </div>
      ) : (
        <p className="text-sm text-modiff-subtle-text">
          {regionMode
            ? 'Add a region to mark the area you want to change.'
            : 'Choose Create outline to prepare a guide from this image.'}
        </p>
      )}
    </div>
  );
}
