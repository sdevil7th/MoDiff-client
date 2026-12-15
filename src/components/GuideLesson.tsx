import { useState } from 'react';
import type { GuideLanguage, GuideTopic } from '../studio/userGuide';
import { ModiffButton } from '../ui';
import { cx } from '../utils/classNames';

// Diagrams are local and intentionally separate from reviewed Gallery media.
// A reader can step through the example without sharing files or running a model.
type Step = [label: string, caption: string];
function lesson(id: string, es: boolean): Step[] | undefined {
  switch (id) {
    case 'first':
      return es
        ? [
            ['Original', 'Media Input conserva la imagen original de 1200 × 600.'],
            ['Mitad', 'Resize con el mismo formato produce 600 × 300. Comprueba el encuadre en Preview.'],
          ]
        : [
            ['Source', 'Media Input keeps the original 1200 × 600 picture.'],
            ['Half size', 'Set Resize to 600 × 300. Preview shows the same composition at half the width and height.'],
          ];
    case 'mask':
      return es
        ? [
            ['Foto', 'Haz clic dentro de la canoa en Magic Select.'],
            ['Selección', 'Revisa la zona resaltada. Usa Add o Subtract para corregirla.'],
            ['Máscara', 'Conecta la máscara. En este ejemplo solo cambia la zona blanca.'],
          ]
        : [
            ['Photo', 'Click inside the canoe with Magic Select.'],
            ['Selection', 'Inspect the highlight. Use Add or Subtract to correct the boundary.'],
            ['Mask', 'Connect the mask to the edit. In this example only the white area changes.'],
          ];
    case 'source-guides':
    case 'references':
      return es
        ? [
            ['Foto', 'Image conserva el color de la imagen.'],
            ['Contornos', 'Conecta Structure guide al control para conservar las formas.'],
            ['Invertir', 'Invierte el contraste si el modelo requiere líneas oscuras.'],
          ]
        : [
            ['Photo', 'Image keeps the colours of your source.'],
            ['Outline', 'Connect Structure guide to the control input to guide the shapes.'],
            ['Invert', 'Reverse the contrast if the model expects dark lines on white.'],
          ];
    case 'magic-prompt':
      return es
        ? [
            ['Original', '«Una canoa roja en un lago con niebla al amanecer».'],
            [
              'Sugerencia',
              '«Una canoa roja en el agua en calma, vista desde la orilla. La niebla cubre las montañas al amanecer».',
            ],
            ['Revisar', 'Comprueba el color y el encuadre antes de aplicar el texto.'],
          ]
        : [
            ['Original', '“A red canoe on a misty lake at dawn.”'],
            [
              'Suggestion',
              '“A red canoe rests on still water, seen from the shore. Dawn mist softens the distant peaks.”',
            ],
            ['Review', 'Check that the colour, camera position and subject are right before applying the text.'],
          ];
    case 'continue-editing':
      return es
        ? [
            ['Original', 'Selecciona una versión anterior de la canoa.'],
            ['Edición 1', '«Cambia la canoa a azul y conserva el reflejo».'],
            ['Edición 2', 'Vuelve al original y prueba una canoa amarilla.'],
          ]
        : [
            ['Original', 'Select the original canoe in Version history.'],
            ['Edit 1', '“Turn the canoe blue and keep the reflection.”'],
            ['Edit 2', 'Return to the original and try a yellow canoe instead.'],
          ];
    case 'video':
      return es
        ? [
            ['Inicio', 'Marca la canoa en el primer fotograma.'],
            ['Centro', 'Comprueba la selección mientras se desplaza.'],
            ['Final', 'Corrige cualquier desvío antes de aplicar la máscara.'],
          ]
        : [
            ['Start', 'Mark the canoe in the first frame.'],
            ['Middle', 'Check that the selection follows the subject.'],
            ['End', 'Correct any drift before applying the moving mask.'],
          ];
    case 'audio':
      return es
        ? [
            ['Rango', 'Selecciona del segundo 2 al 4 en una grabación de 6 segundos.'],
            ['Silenciar', 'Elimina el sonido sin mover el último compás. Dura 6 segundos.'],
            ['Eliminar', 'El último compás se adelanta 2 segundos. Dura 4 segundos.'],
          ]
        : [
            ['Range', 'Select seconds 2 through 4 of a six-second recording.'],
            ['Silence', 'Mute the range. The final beat stays in place and the result lasts six seconds.'],
            ['Delete', 'Close the gap. The final beat moves two seconds earlier and the result lasts four seconds.'],
          ];
  }
}

function Waveform({ step }: { step: number }) {
  const bars = [
    3, 5, 11, 8, 14, 31, 24, 16, 9, 7, 4, 4, 8, 9, 12, 6, 3, 5, 2, 3, 5, 9, 19, 26, 21, 31, 15, 12, 10, 7, 5, 8, 11, 6,
    3, 4, 4, 2, 9, 6, 16, 27, 37, 25, 17, 10, 18, 9, 5, 4, 3, 2, 3, 1,
  ];
  return (
    <svg aria-hidden viewBox="0 0 300 130" className="w-full bg-modiff-bg">
      {step < 2 && (
        <rect x="100" width="100" y="12" height="90" rx="3" className="fill-hf-yellow/10 stroke-hf-yellow" />
      )}
      {bars.map((height, i) => {
        const middle = i >= 18 && i < 36;
        if (step === 2 && middle) return null;
        const h = step === 1 && middle ? 1 : height;
        return (
          <rect
            key={i}
            x={2 + ((i - (step === 2 && i >= 36 ? 18 : 0)) * 100) / 18}
            y={57 - h}
            height={2 * h}
            width="3"
            rx="1.5"
            className={middle ? 'fill-hf-yellow' : 'fill-modiff-green'}
          />
        );
      })}
      {[0, 2, 4, 6].map((i) => (
        <text
          key={i}
          x={i === 0 ? 2 : i === 6 ? 298 : i * 50}
          y="120"
          textAnchor={i === 0 ? 'start' : i === 6 ? 'end' : 'middle'}
          className="fill-modiff-subtle-text text-xs"
        >
          {i}s
        </text>
      ))}
    </svg>
  );
}

function Scene({ id, step }: { id: string; step: number }) {
  const lines = (id === 'source-guides' || id === 'references') && step > 0;
  const mask = id === 'mask' && step === 2;
  const selected = (id === 'mask' && step === 1) || id === 'video';
  const boat =
    id === 'continue-editing' && step > 0 ? (step === 1 ? 'text-modiff-blue' : 'text-hf-yellow') : 'text-modiff-red';
  return (
    <div className="grid aspect-[2/1] w-full place-items-center bg-modiff-bg">
      <svg
        aria-hidden
        viewBox="0 0 300 150"
        className={cx(
          id === 'first' && step === 1 ? 'w-1/2' : 'w-full',
          mask || lines ? 'bg-modiff-bg text-modiff-text' : 'bg-modiff-blue/25',
          lines && step === 2 && 'invert',
        )}
      >
        {!mask && (
          <g fill={lines ? 'none' : 'currentColor'} stroke={lines ? 'currentColor' : 'none'}>
            <circle cx="205" cy="47" r="22" className={lines ? '' : 'text-hf-yellow'} />
            <path
              d="M0 70 55 20 104 65 143 36 223 77 261 51 300 71V97H0Z"
              className={lines ? '' : 'text-modiff-subtle-text'}
            />
            <path d="M0 74 41 51 98 78 154 60 231 85 300 54V97H0Z" className={lines ? '' : 'text-modiff-panel'} />
            <path d="M0 91H300V150H0Z" className={lines ? '' : 'text-modiff-surface'} />
            {!lines && (
              <path
                d="M0 96H300M186 100h37m-25 5h36m-41 7h25M42 112h22m-44 19h32m126 6h17m57-9h29"
                className="stroke-modiff-subtle-text/50"
              />
            )}
          </g>
        )}
        <g
          transform={id === 'video' ? 'translate(' + (step - 1) * 75 + ' 0)' : undefined}
          className={mask || lines ? '' : boat}
        >
          <path
            d="M107 106Q150 111 193 106L181 119H119Z"
            fill={lines ? 'none' : 'currentColor'}
            stroke={lines ? 'currentColor' : 'none'}
          />
          {!mask && !lines && (
            <path d="M117 123h66m-58 4h48m-38 4h32" stroke="currentColor" strokeOpacity=".6" strokeWidth="2" />
          )}
          {selected && (
            <path
              d="M105 104Q150 109 195 104L182 121H118Z"
              className="fill-hf-yellow/40 stroke-hf-yellow"
              strokeWidth="2"
              strokeDasharray="4 2"
            />
          )}
        </g>
      </svg>
    </div>
  );
}

export default function GuideLesson({ topic, language }: { topic: GuideTopic; language: GuideLanguage }) {
  const [step, setStep] = useState(0);
  const es = language === 'es';
  const steps = lesson(topic.id, es);
  if (!steps) return null;
  const title = es ? 'Ejemplo ilustrado' : 'Illustrated example';
  return (
    <figure
      data-testid="guide-lesson"
      className="mt-4 grid items-center gap-3 rounded-modiff-panel border border-modiff-border bg-modiff-panel p-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"
    >
      {topic.id === 'audio' ? <Waveform step={step} /> : <Scene id={topic.id} step={step} />}
      <figcaption className="min-w-0">
        <p className="text-xs font-semibold text-modiff-subtle-text">
          {title} · {step + 1} / {steps.length}
        </p>
        <div className="my-2 flex flex-wrap gap-1" role="group" aria-label={title}>
          {steps.map(([label], index) => (
            <ModiffButton
              key={label}
              size="compact"
              tone="ghost"
              aria-pressed={step === index}
              className="bg-modiff-bg aria-pressed:bg-hf-yellow/10 aria-pressed:text-hf-yellow"
              onClick={() => setStep(index)}
            >
              {label}
            </ModiffButton>
          ))}
        </div>
        <p className="leading-5" aria-live="polite">
          {steps[step]?.[1]}
        </p>
      </figcaption>
    </figure>
  );
}
