import { useRef, type PointerEvent } from 'react';

export function BoxSurface({
  box,
  set,
  ratio,
}: {
  box: (string | number)[];
  set: (value: number[]) => void;
  ratio: number;
}) {
  const start = useRef<number[] | null>(null);
  const point = (event: PointerEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    return [(event.clientY - bounds.top) / bounds.height, (event.clientX - bounds.left) / bounds.width].map((n) =>
      Math.round(1000 * Math.max(0, Math.min(1, n))),
    );
  };
  const coord = (n: number) => Math.min(1000, Math.max(0, Number(box[n]) || 0));
  return (
    <div className="col-span-full grid gap-2">
      <span className="text-sm text-modiff-subtle-text">Drag to place this element or enter the edges below.</span>
      <div
        role="img"
        aria-label="Element position on the canvas"
        className="relative mx-auto w-full cursor-crosshair touch-none overflow-hidden rounded-modiff-compact border border-modiff-border bg-modiff-bg"
        style={{ aspectRatio: ratio, maxWidth: Math.min(420, ratio * 240) }}
        onPointerDown={(e) => {
          if (e.button !== 0 || !e.isPrimary) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          start.current = point(e);
        }}
        onPointerMove={(e) => {
          if (!start.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
          const [top, left] = start.current as [number, number];
          const [y, x] = point(e) as [number, number];
          set([Math.min(y, top), Math.min(x, left), Math.max(y, top), Math.max(x, left)]);
        }}
        onLostPointerCapture={() => {
          start.current = null;
        }}
      >
        <div
          className="pointer-events-none absolute border-2 border-hf-yellow bg-hf-yellow/20"
          style={{
            top: coord(0) / 10 + '%',
            left: coord(1) / 10 + '%',
            width: Math.max(0, coord(3) - coord(1)) / 10 + '%',
            height: Math.max(0, coord(2) - coord(0)) / 10 + '%',
          }}
        />
      </div>
    </div>
  );
}
