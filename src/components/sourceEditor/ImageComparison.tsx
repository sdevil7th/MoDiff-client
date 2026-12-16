import { useId, useMemo, useState, type ReactNode } from 'react';
import { ModiffSlider, StudioChip } from '../../ui';
import { useImagePreview } from './imageGuidancePreview';
import type { Recipe } from './types';

export function ImageComparison({
  original,
  result,
  width,
  height,
  label,
  source,
  recipe,
  view,
  editAction,
}: {
  original: string;
  result: string;
  width: number;
  height: number;
  label: string;
  source: string | null;
  recipe: Recipe;
  view: 'guide' | 'depth' | 'pose';
  editAction?: ReactNode;
}) {
  const [mode, setMode] = useState('Compare');
  const [divider, setDivider] = useState(50);
  const [native, setNative] = useState(false);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const fullWidth = width,
    fullHeight = height;
  const pixelWindow = useMemo(
    () => ({ view, x: Math.min(offset.x, Math.max(0, width - 768)), y: Math.min(offset.y, Math.max(0, height - 512)) }),
    [view, offset, width, height],
  );
  const { picture, error } = useImagePreview(source, recipe, pixelWindow, native);
  if (native && picture) {
    original = picture.views.image;
    result = picture.views[view] ?? result;
    width = picture.width;
    height = picture.height;
  }
  const clip = useId();
  return (
    <div className="min-w-0 space-y-2">
      <div className="flex flex-wrap gap-1">
        {['Original', 'Compare', label].map((m) => (
          <StudioChip key={m} active={mode === m} onClick={() => setMode(m)}>
            {m}
          </StudioChip>
        ))}
        {editAction}
        <div className="ml-auto flex gap-1">
          <StudioChip active={!native} onClick={() => setNative(false)}>
            Fit
          </StudioChip>
          <StudioChip active={native} onClick={() => setNative(true)}>
            1:1
          </StudioChip>
        </div>
      </div>
      <div className="max-h-[58vh] overflow-auto bg-modiff-bg">
        {native && !picture ? (
          <p role="status">{error || 'Loading original pixels…'}</p>
        ) : (
          <svg
            viewBox={`0 0 ${width} ${height}`}
            width={native ? width : undefined}
            height={native ? height : undefined}
            className={
              native ? 'mx-auto block max-w-none touch-none' : 'mx-auto block max-h-[58vh] max-w-full touch-none'
            }
            role="img"
            aria-label={`${label} comparison`}
            onPointerDown={(e) => {
              if (mode !== 'Compare' || e.button !== 0) return;
              const matrix = e.currentTarget.getScreenCTM();
              if (!matrix) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              setDivider(
                Math.max(
                  0,
                  Math.min(100, (new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse()).x / width) * 100),
                ),
              );
            }}
            onPointerMove={(e) => {
              if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
              const matrix = e.currentTarget.getScreenCTM();
              if (matrix)
                setDivider(
                  Math.max(
                    0,
                    Math.min(
                      100,
                      (new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse()).x / width) * 100,
                    ),
                  ),
                );
            }}
          >
            <defs>
              <clipPath id={clip}>
                <rect width={(width * divider) / 100} height={height} />
              </clipPath>
            </defs>
            <image href={mode === 'Original' ? original : result} width={width} height={height} />
            {mode === 'Compare' && (
              <>
                <image href={original} width={width} height={height} clipPath={'url(#' + clip + ')'} />
                <line
                  x1={(width * divider) / 100}
                  x2={(width * divider) / 100}
                  y2={height}
                  stroke="var(--color-hf-yellow)"
                  strokeWidth={2}
                  vectorEffect="non-scaling-stroke"
                />
              </>
            )}
          </svg>
        )}
      </div>
      {native && (
        <div className="grid gap-1">
          {(['x', 'y'] as const).map((axis) => {
            const limit = Math.max(0, axis === 'x' ? fullWidth - 768 : fullHeight - 512);
            return (
              limit > 0 && (
                <div key={axis} className="flex items-center gap-2 text-xs text-modiff-subtle-text">
                  {axis === 'x' ? 'Pan horizontally' : 'Pan vertically'}
                  <ModiffSlider
                    aria-label={axis === 'x' ? 'Pan horizontally' : 'Pan vertically'}
                    className="min-w-0 flex-1 accent-hf-yellow"
                    value={Math.min(limit, offset[axis])}
                    min={0}
                    max={limit}
                    onValueChange={(value) => setOffset({ ...offset, [axis]: value })}
                  />
                </div>
              )
            );
          })}
        </div>
      )}
      {mode === 'Compare' && (
        <div className="flex items-center gap-2 text-xs text-modiff-subtle-text">
          Original
          <ModiffSlider
            className="min-w-0 flex-1 accent-hf-yellow"
            aria-label="Comparison divider"
            min={0}
            max={100}
            value={divider}
            onValueChange={setDivider}
          />
          {label}
        </div>
      )}
    </div>
  );
}
