import { useCallback, useLayoutEffect, useRef } from 'react';
import { useReactFlow, useStoreApi, type Viewport } from '@xyflow/react';
import { useFlowStore } from '../stores/useFlowStore';
import { useStudioStore } from '../stores/useStudioStore';

type Adjustment = { original: Viewport; height: number; applied: Viewport };

function sameView(a: Viewport, b: Viewport) {
  return a.x === b.x && a.y === b.y && a.zoom === b.zoom;
}

// Session activity owns space below the canvas. Protect only the part of the
// workflow the user could see before it opened, including partially visible cards.
export function useActivityViewport(suspended: boolean) {
  const flow = useStoreApi();
  const { getViewport, setViewport } = useReactFlow();
  const saveViewport = useFlowStore((state) => state.setViewport);
  const epoch = useStudioStore((state) => state.workflowCanvasEpoch);
  const displayedEpoch = useRef(epoch);
  const adjustment = useRef<Adjustment | null>(null);
  const pending = useRef<Viewport | null>(null);

  useLayoutEffect(() => {
    const move = (viewport: Viewport) => {
      pending.current = viewport;
      void setViewport(viewport);
    };
    // React Flow reads defaultViewport only on mount. A tab switch reuses
    // the canvas, so start with the incoming document's own saved view.
    const switched = displayedEpoch.current !== epoch;
    displayedEpoch.current = epoch;
    const saved = useFlowStore.getState().viewport;
    if ((switched || adjustment.current) && !sameView(saved, getViewport())) move(saved);
    adjustment.current = null;
    const canvas = document.getElementById('workflow-canvas');
    if (suspended || !canvas) return;
    const shelf = () => canvas.parentElement?.querySelector('.modiff-activity-shelf');
    const shelfHeight = () => shelf()?.getBoundingClientRect().height ?? 0;
    // Re-entering a tab with the shelf still open has no physical resize.
    // Run the same clearance check on the observer's first delivery.
    const open = switched && shelf()?.querySelector('[aria-expanded="true"]');
    let previousShelf = open ? 0 : shelfHeight();
    let previousHeight = canvas.clientHeight + (open ? shelfHeight() : 0);
    let retry = 0;
    const resize = () => {
      cancelAnimationFrame(retry);
      const currentShelf = shelfHeight();
      const height = canvas.clientHeight;
      const oldHeight = previousHeight;
      const changed = previousShelf !== currentShelf;
      const { nodeLookup, paneDragging, connection, minZoom } = flow.getState();
      if (changed && (connection.inProgress || flow.getState().nodes.some((node) => node.dragging || node.resizing))) {
        retry = requestAnimationFrame(resize);
        return;
      }
      previousShelf = currentShelf;
      previousHeight = height;
      if (!changed || !height || !oldHeight || height === oldHeight || paneDragging) return;
      const view = getViewport();
      const last = adjustment.current;
      const keep = last && sameView(last.applied, view) ? last : null;
      if (!keep && height > oldHeight) return;
      const original = keep?.original ?? view;
      const available = keep?.height ?? oldHeight;
      const width = canvas.clientWidth;
      let top = available;
      let bottom = 0;
      for (const node of nodeLookup.values()) {
        const { width: w, height: h } = node.measured;
        if (node.hidden || !w || !h) continue;
        const { x, y } = node.internals.positionAbsolute;
        const left = original.x + x * original.zoom;
        if (left >= width || left + w * original.zoom <= 0) continue;
        const start = original.y + y * original.zoom;
        const end = start + h * original.zoom;
        if (start >= available || end <= 0) continue;
        top = Math.min(top, Math.max(0, start));
        bottom = Math.max(bottom, Math.min(available, end));
      }

      // Always work from the same view across successive rows. Pan first,
      // reducing zoom around the horizontal center only when height requires it.
      const margin = 8;
      let next = original;
      if (height < available && bottom > height - margin && bottom > top) {
        const scale = Math.max(minZoom / original.zoom, Math.min(1, (height - 2 * margin) / (bottom - top)));
        next = {
          x: width / 2 + (original.x - width / 2) * scale,
          y: height - margin - (bottom - original.y) * scale,
          zoom: original.zoom * scale,
        };
      }
      if (sameView(view, next)) return;
      adjustment.current = next === original ? null : { original, height: available, applied: next };
      move(next);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(retry);
    };
  }, [epoch, flow, getViewport, setViewport, suspended]);

  return useCallback(
    (event: MouseEvent | TouchEvent | null, viewport: Viewport) => {
      // React Flow also reports programmatic moves. Never persist a shelf
      // adjustment in a saved workflow. A user's pan or zoom takes precedence.
      const automatic = pending.current;
      pending.current = null;
      if (!event && automatic && sameView(automatic, viewport)) return;
      adjustment.current = null;
      saveViewport(viewport);
    },
    [saveViewport],
  );
}
