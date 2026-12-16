import { useLayoutEffect, useRef, useState } from 'react';
import { useSettingsStore } from '../stores/useSettingsStore';
import { ModiffButton } from '../ui';

type Kind = 'input' | 'output' | 'control';
type Box = { left: number; top: number; width: number; height: number };
type Highlight = {
  element: HTMLElement;
  opener: HTMLButtonElement;
  label: string;
  purpose: string;
  kind: Kind;
  box: Box;
};

// Use only mounted controls in the current canvas. Never pan a saved workflow,
// expand a collapsed node or guess a field by its caption.
function bounds(element: HTMLElement): Box | null {
  const canvas = element.closest('#workflow-canvas');
  if (!canvas || element.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) === false) return null;
  const area = canvas.getBoundingClientRect();
  const field = element.getBoundingClientRect();
  const left = Math.max(area.left, field.left - 8, 4);
  const top = Math.max(area.top, field.top - 6, 4);
  const width = Math.min(area.right, field.right + 8, window.innerWidth - 4) - left;
  const height = Math.min(area.bottom, field.bottom + 6, window.innerHeight - 4) - top;
  if (width < 12 || height < 12 || !field.width || !field.height) return null;
  return { left, top, width, height };
}

export function findField(id: string, kind: Kind, key: string) {
  const canvas = document.getElementById('workflow-canvas');
  if (!canvas) return null;
  const cards = [...canvas.querySelectorAll<HTMLElement>('.react-flow__node')];
  const card = cards.find((item) => item.dataset.id === id);
  if (!card) return null;
  for (const element of card.querySelectorAll<HTMLElement>('[data-key]')) {
    if (element.dataset.key !== key || element.closest('.react-flow__node') !== card) continue;
    const port = element.querySelector<HTMLElement>('.react-flow__handle');
    if (kind === 'control' ? port : !port?.classList.contains(kind === 'output' ? 'source' : 'target')) continue;
    const box = bounds(element);
    if (box && (!port || bounds(port))) return { element, box };
  }
  return null;
}

export type ShowField = (target: Highlight) => void;

export function useGuideHighlight(es: boolean) {
  const [target, show] = useState<Highlight | null>(null);
  const back = useRef<HTMLButtonElement>(null);
  const opener = target?.opener;
  const element = target?.element;
  useLayoutEffect(() => {
    if (!element || !opener) return;
    back.current?.focus({ preventScroll: true });
    const update = () => {
      const box = bounds(element);
      show((previous) => (previous && box ? { ...previous, box } : null));
    };
    const observer = new ResizeObserver(update);
    observer.observe(element);
    window.addEventListener('resize', update);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
      requestAnimationFrame(() => opener.focus({ preventScroll: true }));
    };
  }, [element, opener]);
  if (!target) return { show };
  const { left, top, width, height } = target.box;
  const above = top > window.innerHeight - top - height;
  const close = () => show(null);
  const hint =
    target.kind === 'control'
      ? es
        ? 'Vuelve al lienzo para cambiar el ajuste resaltado.'
        : 'Return to the canvas to change the highlighted setting.'
      : target.kind === 'input'
        ? es
          ? 'Aquí termina el cable que trae el valor de otro nodo.'
          : 'Drop a wire here to use another node’s output.'
        : es
          ? 'Arrastra desde aquí hasta la entrada de otro nodo.'
          : 'Drag from here to an input on another node.';
  return {
    show,
    active: {
      close,
      title: <span lang="en">{target.label}</span>,
      panel: above ? 'self-start max-w-md !max-h-[42dvh]' : 'self-end max-w-md !max-h-[42dvh]',
      backdrop: (
        <svg aria-hidden className="fixed inset-0 size-full">
          <path
            fillRule="evenodd"
            className="fill-modiff-dialog-backdrop/70"
            d={`M0 0H${window.innerWidth}V${window.innerHeight}H0Z M${left} ${top}h${width}v${height}h-${width}Z`}
          />
          <rect
            data-testid="guide-highlight"
            x={left}
            y={top}
            width={width}
            height={height}
            rx={5}
            strokeWidth={3}
            className="fill-none stroke-hf-yellow"
          />
        </svg>
      ),
      footer: (
        <div className="w-full text-sm leading-5 text-modiff-text">
          <p>{hint}</p>
          {target.purpose && (
            <p className="mt-1" lang="en">
              {target.purpose}
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <ModiffButton ref={back} size="compact" onClick={close}>
              {es ? 'Volver a la guía' : 'Back to guide'}
            </ModiffButton>
            <ModiffButton
              size="compact"
              tone="primary"
              onClick={() => useSettingsStore.getState().setUserGuideOpen(false)}
            >
              {es ? 'Volver al lienzo' : 'Return to canvas'}
            </ModiffButton>
          </div>
        </div>
      ),
    },
  };
}
