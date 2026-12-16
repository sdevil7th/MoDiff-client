import { useId, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, Circle, CircleHelp, Clock3, Gauge, RotateCcw } from 'lucide-react';
import { CustomNodeFrame, CustomNodeHeaderFrame, ModiffButton, ModiffIconButton } from '../ui';
import { cx } from '../utils/classNames';

// This is a diagram of the Resize exercise. Never mount live graph handles,
// dispatch a run or change a reader's workflow to demonstrate a connection.
function WirePractice({ es }: { es: boolean }) {
  const [step, setStep] = useState(0);
  const target = useRef<HTMLButtonElement>(null);
  const connected = step === 2;
  const socket = 'absolute size-3 rounded-sm border-2 border-modiff-bg bg-modiff-blue';
  const card =
    'relative select-none !h-auto min-h-16 !gap-1 !px-2 py-2 !leading-4 flex-col border border-modiff-border-subtle bg-modiff-surface';
  return (
    <section className="grid min-w-0 gap-2 border-t border-modiff-border-subtle pt-3">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <h5 className="font-semibold">{es ? 'Conecta dos nodos' : 'Try a connection'}</h5>
        <ModiffButton
          data-testid="guide-wire-reset"
          tone="ghost"
          size="compact"
          icon={<RotateCcw size={14} aria-hidden />}
          onClick={() => setStep(0)}
        >
          {es ? 'Reiniciar' : 'Reset'}
        </ModiffButton>
      </div>
      <p className="leading-5 text-modiff-subtle-text">
        {es
          ? 'Arrastra la salida 1 hasta la entrada 2 o activa ambos conectores en ese orden.'
          : 'Drag output 1 to input 2, or select both sockets in order.'}
      </p>
      <div className="grid grid-cols-[1fr_18%_1fr] items-center gap-y-1">
        <span className="text-right text-xs font-semibold text-modiff-subtle-text">
          {es ? '1 · Salida' : '1 · Output'}
        </span>
        <span className="col-start-3 text-xs font-semibold text-modiff-subtle-text">
          {es ? '2 · Entrada' : '2 · Input'}
        </span>
        <ModiffButton
          className={cx(card, 'touch-none cursor-crosshair', !step && 'ring-1 ring-hf-yellow')}
          tone="ghost"
          size="compact"
          data-testid="guide-wire-output"
          aria-label={(es ? 'Salida 1' : 'Output 1') + ' · Processed Image'}
          onPointerDown={(event) => {
            if (!event.isPrimary || event.button !== 0) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            setStep(1);
          }}
          onPointerUp={(event) => {
            if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
            const box = target.current!.getBoundingClientRect();
            if (
              event.clientX >= box.left - 8 &&
              event.clientX <= box.right &&
              event.clientY >= box.top &&
              event.clientY <= box.bottom
            )
              setStep(2);
          }}
          onPointerCancel={() => setStep(0)}
          onClick={() => setStep((previous) => previous || 1)}
        >
          <strong className="text-modiff-text" lang="en">
            Process Image
          </strong>
          <span lang="en">Processed Image</span>
          <span aria-hidden className={cx(socket, '-right-1.5 top-1/2 -translate-y-1/2')} />
        </ModiffButton>
        <div aria-hidden className="mx-1.5 border-b-2 border-dashed border-modiff-disabled">
          <div
            className={cx(
              'relative -mb-0.5 h-0.5 origin-left motion-safe:transition-transform motion-safe:duration-500',
              connected ? 'scale-x-100 bg-modiff-blue' : step ? 'scale-x-50 bg-hf-yellow' : 'scale-x-0',
            )}
          >
            <span
              className={cx(
                'absolute right-0 top-1/2 size-2 -translate-y-1/2 rotate-45 border-r-2 border-t-2',
                connected ? 'border-modiff-blue' : 'border-hf-yellow',
              )}
            />
          </div>
        </div>
        <ModiffButton
          ref={target}
          className={cx(card, step === 1 && 'ring-2 ring-hf-yellow')}
          tone="ghost"
          size="compact"
          data-testid="guide-wire-input"
          aria-label={(es ? 'Entrada 2' : 'Input 2') + ' · Image or latents'}
          aria-disabled={!step}
          onClick={() => {
            if (step) setStep(2);
          }}
        >
          <span aria-hidden className={cx(socket, '-left-1.5 top-1/2 -translate-y-1/2')} />
          <strong className="text-modiff-text" lang="en">
            Preview
          </strong>
          <span lang="en">Image or latents</span>
        </ModiffButton>
      </div>
      <p
        role="status"
        data-testid="guide-wire-status"
        className={cx('text-sm leading-5', connected && 'text-modiff-green')}
      >
        {connected
          ? es
            ? 'Conectado. Al ejecutar el flujo, Preview recibirá la imagen redimensionada.'
            : 'Connected. On Run, Preview receives the resized image.'
          : step
            ? es
              ? 'Suelta en Image or latents o activa la entrada resaltada.'
              : 'Drop on Image or latents or select the highlighted input.'
            : es
              ? 'Empieza en Processed Image. La práctica no afecta a tu flujo.'
              : 'Start at Processed Image. This practice leaves your workflow untouched.'}
      </p>
    </section>
  );
}

function annotations(es: boolean) {
  return {
    header: es
      ? [
          'Cabecera',
          'Process Image indica la tarea del nodo. Arrastra la cabecera para mover la tarjeta. Haz clic derecho para ver más acciones, como Collapse.',
        ]
      : [
          'Header',
          'Process Image names the job. Drag the header to move the card. Right-click the node for actions such as Collapse.',
        ],
    help: es
      ? [
          'Ayuda del nodo',
          'Abre el signo de interrogación en el lienzo para consultar qué hace este nodo, qué necesita y qué devuelve.',
        ]
      : [
          'Node help',
          'Open the question mark on the canvas to learn what this node does, what it needs and what it returns.',
        ],
    mode: es
      ? [
          'Acción actual',
          'Resize indica que este nodo cambia las dimensiones de una imagen. Las opciones de abajo corresponden a esa acción.',
        ]
      : [
          'Current action',
          'Resize tells you this card changes the image dimensions. The settings below belong to that action.',
        ],
    operation: es
      ? [
          'Operación',
          'Abre la flecha para elegir una operación. Si cambias Resize Image por otra, revisa los ajustes y conectores que aparecen.',
        ]
      : [
          'Operation',
          'Open the arrow to choose a different operation. When you switch from Resize Image, check the new settings and sockets.',
        ],
    size: es
      ? [
          'Ancho y alto',
          'Escribe los píxeles o usa las flechas a los lados para restar o sumar. Con contain, estos valores son límites máximos.',
        ]
      : [
          'Width and height',
          'Type a pixel value or use the left and right arrows to decrease or increase it. With contain, these values are upper limits.',
        ],
    fit: es
      ? [
          'Ajuste al marco',
          'contain conserva toda la imagen. cover recorta los bordes para llenar el marco. stretch puede deformar la imagen.',
        ]
      : [
          'Fit',
          'Choose contain to keep the whole image, cover to fill the frame by cropping the edges, or stretch to force both dimensions.',
        ],
    interpolation: es
      ? [
          'Interpolación',
          'Define cómo se calculan los píxeles nuevos. Prueba lanczos para fotos o nearest para conservar los bordes del arte píxel.',
        ]
      : [
          'Interpolation',
          'Choose how to calculate new pixels. Try lanczos for photos or nearest to keep the hard edges of pixel art.',
        ],
    cache: es
      ? [
          'Caché',
          'El punto verde indica que el nodo guarda datos para reutilizarlos. Haz clic para liberar la caché y los componentes cargados. El punto gris indica que no hay caché.',
        ]
      : [
          'Cache',
          'A green dot means this node has data it can reuse. Click it on the canvas to release the cache and loaded components. A grey dot means nothing is cached.',
        ],
    status: es
      ? [
          'Estado',
          'La barra muestra el progreso. Completed indica que este nodo terminó. Comprueba el resto del flujo en Queue.',
        ]
      : [
          'Run status',
          'The bar tracks progress. Completed means this node finished. Check Queue to see how the rest of the run is going.',
        ],
    memory: es
      ? [
          'Memoria de vídeo',
          'El indicador muestra el pico de memoria de vídeo del nodo. Ábrelo para comparar el último valor, el mínimo y el máximo.',
        ]
      : [
          'Peak memory',
          'The gauge shows the peak video memory this node used. Open it to compare the last, minimum and maximum measurements.',
        ],
    time: es
      ? [
          'Tiempo de ejecución',
          'Abre el reloj para comparar el tiempo de la última ejecución de este nodo con el más corto y el más largo.',
        ]
      : ['Execution time', 'Open the clock to compare the last run of this node with its fastest and slowest runs.'],
    grip: es
      ? [
          'Tamaño de la tarjeta',
          'Arrastra las líneas diagonales para ampliar la tarjeta. Las dimensiones de la imagen permanecen iguales.',
        ]
      : ['Card size', 'Drag the diagonal grip to give the controls more room. The image dimensions stay the same.'],
    input: es
      ? [
          'Entrada',
          'En la fila inferior, los conectores de la izquierda reciben datos. Lleva la salida Image de Media Input hasta aquí para proporcionar la imagen original.',
        ]
      : [
          'Input socket',
          'The sockets on the left of the bottom tray receive values. Connect Image from Media Input here to supply the original picture.',
        ],
    output: es
      ? [
          'Salida',
          'Los conectores de la derecha envían resultados. Arrastra Processed Image a una entrada compatible. La etiqueta te indica qué datos transmite.',
        ]
      : [
          'Output socket',
          'Sockets on the right send results. Drag Processed Image to a compatible input. Read the label to check what you are sending.',
        ],
  } satisfies Record<string, [string, string]>;
}

export function GuideNodeTour({ es }: { es: boolean }) {
  const id = useId();
  const notes = annotations(es);
  type Part = keyof typeof notes;
  const [part, setPart] = useState<Part>('header');
  const parts = Object.keys(notes) as Part[];
  const detail = useRef<HTMLDivElement>(null);
  const index = parts.indexOf(part);
  const [title, explanation] = notes[part];

  function point(key: Part) {
    return {
      'aria-pressed': key === part,
      'aria-controls': id,
      onClick: () => {
        setPart(key);
        requestAnimationFrame(() => detail.current?.scrollIntoView({ block: 'nearest' }));
      },
    };
  }

  const spotlight =
    'aria-pressed:ring-1 aria-pressed:ring-inset aria-pressed:ring-hf-yellow aria-pressed:bg-hf-yellow/10 aria-pressed:text-hf-yellow';
  const row = 'w-full !h-auto min-h-7 !justify-between bg-modiff-bg !px-2 py-1 !leading-4 text-modiff-text';
  const setting = (key: 'operation' | 'size' | 'fit' | 'interpolation', label: string, value: string) => (
    <ModiffButton tone="ghost" size="compact" lang="en" className={cx(row, spotlight)} {...point(key)}>
      {key === 'size' && <ChevronLeft size={13} aria-hidden className="shrink-0" />}
      <span className="mr-auto text-left">{label}</span>
      <span className="font-normal">{value}</span>
      {key === 'size' ? (
        <ChevronRight size={13} aria-hidden className="shrink-0" />
      ) : (
        <ChevronDown size={13} aria-hidden className="shrink-0" />
      )}
    </ModiffButton>
  );
  const icon = (key: Part, content: ReactNode) => (
    <ModiffIconButton
      {...point(key)}
      label={notes[key][0]}
      size="compact"
      className={spotlight}
      data-testid={key === 'help' ? 'guide-node-help' : undefined}
    >
      {content}
    </ModiffIconButton>
  );
  const socket = <span aria-hidden className="size-2.5 shrink-0 rounded-sm bg-modiff-blue" />;
  return (
    <section className="@container mt-4" data-testid="guide-node-tour">
      <h4 className="font-semibold">{es ? 'Explora un nodo' : 'Explore a node'}</h4>
      <p className="mb-3 leading-5 text-modiff-subtle-text">
        {es
          ? 'Selecciona cualquier parte de esta ilustración para saber cómo se usa en el lienzo.'
          : 'Select any part of this example to learn how to use it on the canvas.'}
      </p>
      <div className="grid items-start gap-4 rounded-modiff-panel border border-modiff-border bg-modiff-panel p-3 @xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <CustomNodeFrame id={id + '-node'} className="!h-auto justify-self-center" maxWidth={352}>
          <CustomNodeHeaderFrame>
            <ModiffButton
              {...point('header')}
              tone="ghost"
              size="compact"
              lang="en"
              className={cx('!px-2 !text-sm text-modiff-text', spotlight)}
            >
              Process Image
            </ModiffButton>
            {icon('help', <CircleHelp size={16} aria-hidden />)}
          </CustomNodeHeaderFrame>
          <div className="grid w-full min-w-0 gap-1.5 px-3 pb-3 pt-1">
            <ModiffButton
              {...point('mode')}
              lang="en"
              tone="ghost"
              size="compact"
              align="left"
              className={cx('!px-2', spotlight)}
            >
              Resize
            </ModiffButton>
            {setting('operation', 'Operation', 'Resize Image')}
            {setting('size', 'Resize Width', '1024')}
            {setting('size', 'Resize Height', '1024')}
            {setting('fit', 'Resize Fit', 'contain')}
            {setting('interpolation', 'Resize Interpolation', 'lanczos')}
          </div>
          <div className="flex w-full flex-wrap items-center gap-1 border-t-4 border-modiff-border-subtle bg-modiff-bg p-1">
            {icon('cache', <Circle size={14} className="fill-modiff-green text-modiff-green" aria-hidden />)}
            <ModiffButton
              tone="ghost"
              size="compact"
              lang="en"
              className={cx('!px-1 bg-modiff-surface', spotlight)}
              {...point('status')}
            >
              Completed
            </ModiffButton>
            {icon('memory', <Gauge size={14} aria-hidden />)}
            {icon('time', <Clock3 size={14} aria-hidden />)}
            <div className="ml-auto">
              {icon(
                'grip',
                <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
                  <path d="M4 16 16 4M9 16l7-7M14 16l2-2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>,
              )}
            </div>
          </div>
          <div className="grid w-full grid-cols-[2fr_3fr] border-t border-modiff-border bg-modiff-bg py-1">
            <ModiffButton
              tone="ghost"
              size="compact"
              lang="en"
              align="left"
              className={cx('!px-1', spotlight)}
              {...point('input')}
            >
              {socket}Image
            </ModiffButton>
            <ModiffButton
              tone="ghost"
              size="compact"
              lang="en"
              className={cx('!h-auto !justify-end !px-1 !leading-4', spotlight)}
              {...point('output')}
            >
              Processed Image{socket}
            </ModiffButton>
          </div>
        </CustomNodeFrame>
        <div className="grid min-w-0 gap-3">
          <div id={id} data-testid="guide-node-detail" ref={detail} className="scroll-m-4">
            <div className="mb-1 flex items-center gap-2">
              <h5 className="flex-1 font-semibold text-hf-yellow" aria-live="polite">
                {title}
              </h5>
              <ModiffIconButton
                label={es ? 'Parte anterior' : 'Previous part'}
                size="compact"
                onClick={() => setPart(parts[(index + parts.length - 1) % parts.length]!)}
              >
                <ChevronLeft size={15} aria-hidden />
              </ModiffIconButton>
              <span className="text-xs tabular-nums text-modiff-subtle-text">
                {index + 1} / {parts.length}
              </span>
              <ModiffIconButton
                label={es ? 'Parte siguiente' : 'Next part'}
                size="compact"
                onClick={() => setPart(parts[(index + 1) % parts.length]!)}
              >
                <ChevronRight size={15} aria-hidden />
              </ModiffIconButton>
            </div>
            <p aria-live="polite" className="leading-5">
              {explanation}
            </p>
          </div>
          <WirePractice es={es} />
        </div>
      </div>
    </section>
  );
}
