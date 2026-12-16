import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import config from '../../../app.config';
import { requestJson } from '../../utils/requestJson';
import { ModiffSlider } from '../../ui';
import type { Revision } from './types';

const views: Record<string, [string, string]> = {
  outline: ['guide', 'Outline'],
  mask: ['mask', 'Edit mask'],
  depth: ['depth', 'Depth'],
  pose: ['pose', 'Pose'],
};

export function SourceCardPreview({
  file,
  kind,
  enabled,
  children,
}: {
  file: string;
  kind: string;
  enabled: boolean;
  children: ReactNode;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const [result, setResult] = useState<{
    file: string;
    comparison?: { image: string; label: string };
    peaks?: [number, number][];
  }>();
  const [split, setSplit] = useState(50);
  const clip = useId();
  useEffect(() => {
    const controller = new AbortController();
    const edited = kind === 'image' && file.startsWith('@data/source-edits/');
    if (!enabled || (!edited && kind !== 'audio') || !frame.current) return;
    // Request only the visible card. Opening a template with many source nodes
    // must not decode every audio file merely to paint its first frame.
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      const signal = controller.signal;
      if (edited) {
        void requestJson<{ revision: Revision | null }>(
          config.serverAddress + '/media/source-edit?file=' + encodeURIComponent(file),
          { signal },
        )
          .then(({ revision }) => {
            const view = revision && views[revision.recipe.editorTool ?? 'outline'];
            const output = view && revision?.outputs?.[view[0]];
            if (!signal.aborted && view && output)
              setResult({
                file,
                comparison: {
                  image: config.serverAddress + '/preview?file=' + encodeURIComponent(output),
                  label: view[1],
                },
              });
          })
          .catch(() => {});
      } else {
        const q = new URLSearchParams({ file, track: 'audio', bins: '96', span: '3', start: '0', details: '0' });
        void requestJson<{ peaks?: [number, number][][] }>(config.serverAddress + '/media/timeline?' + q, {
          signal,
          timeoutMs: 35000,
        })
          .then((data) => {
            if (!signal.aborted) setResult({ file, peaks: data.peaks?.[0] });
          })
          .catch(() => {});
      }
    });
    observer.observe(frame.current);
    return () => {
      observer.disconnect();
      controller.abort();
    };
  }, [enabled, kind, file]);
  const current = enabled && result?.file === file ? result : undefined;
  return (
    <div ref={frame} className="min-w-0">
      {current?.peaks?.length ? (
        <svg
          role="img"
          aria-label="Waveform of the first three seconds"
          viewBox={'0 0 ' + current.peaks.length + ' 32'}
          preserveAspectRatio="none"
          className="h-9 w-full text-hf-yellow"
        >
          <path
            stroke="currentColor"
            d={current.peaks
              .map(([low, high], i) => 'M' + i + ' ' + (16 - 15 * high) + 'V' + (16 - 15 * low + 0.25))
              .join(' ')}
          />
        </svg>
      ) : null}
      <div className={current?.comparison ? 'relative mx-auto max-w-[360px]' : 'relative'}>
        {children}
        {current?.comparison && (
          <svg
            role="img"
            aria-label={current.comparison.label}
            className="pointer-events-none absolute inset-0 h-full w-full"
          >
            <defs>
              <clipPath id={clip}>
                <rect x={split + '%'} width={100 - split + '%'} height="100%" />
              </clipPath>
            </defs>
            <image href={current.comparison.image} width="100%" height="100%" clipPath={'url(#' + clip + ')'} />
            <line x1={split + '%'} x2={split + '%'} y2="100%" stroke="var(--color-hf-yellow)" strokeWidth="2" />
            <line
              aria-hidden="true"
              className="nodrag nopan pointer-events-auto cursor-ew-resize touch-none"
              x1={split + '%'}
              x2={split + '%'}
              y2="100%"
              stroke="transparent"
              strokeWidth="22"
              onPointerDown={(event) => {
                if (event.isPrimary && event.button === 0) event.currentTarget.setPointerCapture(event.pointerId);
              }}
              onPointerMove={(event) => {
                if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
                const box = event.currentTarget.ownerSVGElement!.getBoundingClientRect();
                setSplit(Math.round(Math.max(0, Math.min(100, ((event.clientX - box.left) * 100) / box.width))));
              }}
            />
          </svg>
        )}
      </div>
      {current?.comparison && (
        <div className="nodrag nopan pointer-events-auto flex items-center gap-2 py-1 text-xs text-modiff-subtle-text">
          Image
          <ModiffSlider
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
            aria-label={'Compare image and ' + current.comparison.label}
            min={0}
            max={100}
            value={split}
            onValueChange={setSplit}
            className="min-w-0 flex-1 accent-hf-yellow"
          />
          {current.comparison.label}
        </div>
      )}
    </div>
  );
}
