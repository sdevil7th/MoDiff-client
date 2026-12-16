import { useId, useState } from 'react';
import { ModiffButton } from '../ui';

type Setting = 'resize' | 'blur';
type Issue = 'mask' | 'protect';
type Fit = 'Stretch' | 'Contain' | 'Cover';
type Blur = 0 | 2 | 8;
type Props = { es: boolean; mode: 'settings' | 'troubleshoot'; initialSetting?: Setting };

function Choices<T extends string | number>({
  label,
  choices,
  value,
  choose,
}: {
  label: string;
  choices: readonly (readonly [T, string])[];
  value: T;
  choose: (choice: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex min-w-0 flex-wrap gap-1.5">
      {choices.map(([id, title]) => (
        <ModiffButton
          key={id}
          size="compact"
          aria-pressed={value === id}
          tone={value === id ? 'primary' : 'secondary'}
          onClick={() => choose(id)}
        >
          {title}
        </ModiffButton>
      ))}
    </div>
  );
}

const canoe = 'M71 82Q120 90 169 82L153 99H87Z';

// A local diagram of the 2:1 picture in the first lesson. No source media or model is needed.
function Lake({ fit, blur = 0 }: { fit?: Fit; blur?: number }) {
  const id = useId();
  const contained = fit === 'Contain';
  return (
    <svg aria-hidden="true" viewBox="0 0 240 120" className="block w-full rounded-modiff-compact">
      <svg
        x={fit ? 60 : 0}
        y={contained ? 30 : 0}
        width={fit ? 120 : 240}
        height={contained ? 60 : 120}
        viewBox="0 0 240 120"
        preserveAspectRatio={fit === 'Cover' ? 'xMidYMid slice' : 'none'}
        overflow="hidden"
      >
        {blur > 0 && (
          <defs>
            <filter id={id}>
              <feGaussianBlur stdDeviation={blur} edgeMode="duplicate" />
            </filter>
          </defs>
        )}
        <g filter={blur > 0 ? `url(#${id})` : undefined}>
          <rect x="-24" y="-24" width="288" height="168" className="fill-modiff-surface" />
          <rect x="-24" y="-24" width="288" height="98" className="fill-modiff-blue/25" />
          <circle cx="150" cy="28" r="18" className="fill-hf-yellow" />
          <path d="M-24 55L29 14 69 51 107 23 164 63 208 37 264 62V76H-24Z" className="fill-modiff-subtle-text" />
          <path d="M-24 72L43 42 83 66 114 52 173 73 215 54 264 67V77H-24Z" className="fill-modiff-panel" />
          <path
            d="M0 78H240 M14 88H48 M33 95H65 M171 90H201 M198 101H229 M181 111H194"
            className="stroke-modiff-subtle-text/60"
          />
          <path d={canoe} className="fill-modiff-red" />
          <path d="M86 104H154 M96 109H144 M113 114H127" strokeWidth="2" className="stroke-modiff-red/60" />
        </g>
      </svg>
    </svg>
  );
}

function Settings({ es, initialSetting }: Pick<Props, 'es' | 'initialSetting'>) {
  const [setting, setSetting] = useState<Setting>(initialSetting ?? 'resize');
  const [fit, setFit] = useState<Fit>('Stretch');
  const [blur, setBlur] = useState<Blur>(2);
  const resize = setting === 'resize';
  const field = resize ? 'Resize Fit' : 'Filter Amount';
  const title = es ? 'Compara los ajustes' : 'Compare settings';
  const captions = {
    Stretch: es
      ? 'El sol se vuelve ovalado al forzar la imagen a un cuadrado.'
      : 'The sun turns oval as the whole scene is squeezed into a square.',
    Contain: es
      ? 'Conserva toda la escena. El alto se reduce a 300 px para mantener las proporciones.'
      : 'Keeps the whole scene. The height drops to 300 px to preserve the proportions.',
    Cover: es
      ? 'Recorta los lados para llenar el cuadrado. El sol sigue redondo.'
      : 'Crops both sides to fill the square. The sun stays round.',
  };
  const blurCaptions = {
    0: es ? 'Con 0 se conservan los bordes originales.' : 'At 0 the original edges stay sharp.',
    2: es ? 'Con 2 se suavizan las ondas del agua.' : 'At 2 the fine ripples in the water soften.',
    8: es ? 'Con 8 se difumina incluso el contorno de la canoa.' : 'At 8 even the outline of the canoe blurs.',
  };
  return (
    <figure data-comparison={setting} className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-semibold">{title}</span>
        <Choices<Setting>
          label={title}
          choices={[
            ['resize', 'Resize'],
            ['blur', 'Gaussian Blur'],
          ]}
          value={setting}
          choose={setSetting}
        />
      </div>
      <div className="mx-auto grid w-full max-w-lg grid-cols-2 gap-3 text-center text-xs font-semibold">
        <div className="grid gap-1">
          <Lake />
          <span>
            {es ? 'Antes' : 'Before'} · {resize ? '1200 × 600' : '0'}
          </span>
        </div>
        <div className="grid gap-1">
          <Lake fit={resize ? fit : undefined} blur={resize ? 0 : blur} />
          <span>
            {es ? 'Después' : 'After'} · {resize ? (fit === 'Contain' ? '600 × 300' : '600 × 600') : blur}
          </span>
        </div>
      </div>
      <div lang="en" className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-semibold">{field}</span>
        {resize ? (
          <Choices<Fit>
            label={field}
            choices={[
              ['Stretch', 'Stretch'],
              ['Contain', 'Contain'],
              ['Cover', 'Cover'],
            ]}
            value={fit}
            choose={setFit}
          />
        ) : (
          <Choices<Blur>
            label={field}
            choices={[
              [0, '0'],
              [2, '2'],
              [8, '8'],
            ]}
            value={blur}
            choose={setBlur}
          />
        )}
      </div>
      <figcaption aria-live="polite" aria-atomic="true" className="leading-5">
        {resize ? (
          <>
            {es
              ? 'En Process Image, elige Resize y fija 600 × 600.'
              : 'In Process Image, choose Resize and set both dimensions to 600.'}{' '}
            {captions[fit]}
          </>
        ) : (
          <>
            {es ? 'En Process Image, elige Gaussian blur.' : 'In Process Image, choose Gaussian blur.'}{' '}
            {blurCaptions[blur]}
          </>
        )}
      </figcaption>
    </figure>
  );
}

function Troubleshoot({ es }: { es: boolean }) {
  const [issue, setIssue] = useState<Issue>('mask');
  const wiring = issue === 'mask';
  const title = es ? 'Cómo editar solo la canoa' : 'How to edit just the canoe';
  const fix = wiring
    ? es
      ? 'En una foto opaca, Alpha mask es blanca por completo. Selecciona la canoa con Magic Select, pulsa Apply to source y conecta Edit mask a Mask.'
      : 'An opaque photo has an all-white Alpha mask. Use Magic Select on the canoe, choose Apply to source and connect Edit mask to Mask.'
    : es
      ? 'Protect selection conserva la canoa y permite cambiar el fondo. En Edit with a model, elige Automatic · edit selection only.'
      : 'Protect selection keeps the canoe and edits its surroundings. In Edit with a model, choose Automatic · edit selection only.';
  return (
    <figure data-comparison={issue} className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-semibold">{title}</span>
        <Choices<Issue>
          label={es ? 'Problema' : 'Symptom'}
          choices={[
            ['mask', es ? 'Cambia todo' : 'Whole image changes'],
            ['protect', es ? 'Cambia el fondo' : 'Wrong area changes'],
          ]}
          value={issue}
          choose={setIssue}
        />
      </div>
      <div className="mx-auto grid w-full max-w-lg grid-cols-2 items-start gap-3 text-center text-xs">
        {[false, true].map((fixed) => (
          <div key={String(fixed)} className="grid min-w-0 gap-1">
            <span className="font-semibold">{fixed ? (es ? 'Solución' : 'Fix') : es ? 'Problema' : 'Problem'}</span>
            <svg
              viewBox="0 0 240 120"
              aria-hidden="true"
              className="block w-full rounded-modiff-compact border border-modiff-border-subtle"
            >
              <rect
                width="240"
                height="120"
                className={fixed ? 'fill-modiff-media-backdrop' : 'fill-modiff-overlay-text'}
              />
              {(fixed || !wiring) && (
                <path d={canoe} className={fixed ? 'fill-modiff-overlay-text' : 'fill-modiff-media-backdrop'} />
              )}
            </svg>
            <span lang="en">
              {wiring ? (fixed ? 'Edit mask → Mask' : 'Alpha mask → Mask') : fixed ? 'Automatic' : 'Protect selection'}
            </span>
          </div>
        ))}
      </div>
      <figcaption aria-live="polite" aria-atomic="true" className="leading-5">
        <strong>{es ? 'El blanco indica dónde editar.' : 'White marks the area to edit.'}</strong> {fix}
      </figcaption>
    </figure>
  );
}

export function GuideComparisons({ es, mode, initialSetting }: Props) {
  return (
    <div
      data-testid="guide-comparisons"
      lang={es ? 'es' : 'en'}
      className="mt-4 rounded-modiff-panel border border-modiff-border bg-modiff-panel p-3"
    >
      {mode === 'settings' ? (
        <Settings key={initialSetting} es={es} initialSetting={initialSetting} />
      ) : (
        <Troubleshoot es={es} />
      )}
    </div>
  );
}
