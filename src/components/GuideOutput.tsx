import { useEffect, useRef, useState } from 'react';
import { AudioLines, Film, Images } from 'lucide-react';
import { guideOutputFor, loadGuideOutput, type GuideOutputSpec } from '../studio/guideOutput';
import type { GuideLanguage, GuideTopic } from '../studio/userGuide';
import { ModiffButton, PreviewMediaFrame } from '../ui';

type Media = NonNullable<Awaited<ReturnType<typeof loadGuideOutput>>>;

export default function GuideOutput({ topic, language }: { topic: GuideTopic; language: GuideLanguage }) {
  const example = guideOutputFor(topic);
  if (!example) return null;
  return <PublicOutput key={topic.id + '/' + example.template} example={example} language={language} />;
}

function PublicOutput({ example, language }: { example: GuideOutputSpec; language: GuideLanguage }) {
  const pending = useRef<AbortController | null>(null);
  const [view, setView] = useState<Media | 'closed' | 'loading' | 'error'>('closed');
  useEffect(() => () => pending.current?.abort(), []);
  const es = language === 'es';
  const open = view === 'loading' || typeof view === 'object';
  const Icon = example.kind === 'image' ? Images : example.kind === 'video' ? Film : AudioLines;

  async function toggle() {
    if (open) {
      pending.current?.abort();
      setView('closed');
      return;
    }
    const request = new AbortController();
    pending.current = request;
    setView('loading');
    try {
      const media = await loadGuideOutput(example, request.signal);
      if (!request.signal.aborted) setView(media ?? 'error');
    } catch {
      if (!request.signal.aborted) setView('error');
    }
  }

  const label = open
    ? es
      ? 'Ocultar ejemplo'
      : 'Hide example'
    : view === 'error'
      ? es
        ? 'Reintentar'
        : 'Try again'
      : es
        ? 'Ver ejemplo de la galería pública'
        : 'Show public Gallery example';

  return (
    <div className="min-w-0 space-y-2 text-sm" data-testid="guide-output">
      <ModiffButton size="compact" icon={<Icon size={15} />} aria-expanded={open} onClick={toggle}>
        {label}
      </ModiffButton>
      {view === 'loading' && <p role="status">{es ? 'Cargando ejemplo…' : 'Loading example…'}</p>}
      {view === 'error' && (
        <p role="status" className="text-modiff-subtle-text">
          {es ? 'No se pudo cargar el ejemplo revisado.' : 'The reviewed Gallery example is unavailable.'}
        </p>
      )}
      {typeof view === 'object' && (
        <figure className="space-y-2 rounded-modiff-panel border border-modiff-border bg-modiff-panel p-3">
          <figcaption>
            <strong lang="en">{view.title}</strong>
            <p className="text-modiff-subtle-text">{example[language]}</p>
          </figcaption>
          <ExampleMedia media={view} kind={example.kind} es={es} onError={() => setView('error')} />
        </figure>
      )}
    </div>
  );
}

function ExampleMedia({
  media,
  kind,
  es,
  onError,
}: {
  media: Media;
  kind: GuideOutputSpec['kind'];
  es: boolean;
  onError: () => void;
}) {
  const { src, before, title } = media;
  if (kind === 'audio')
    return (
      <PreviewMediaFrame kind="audio">
        <audio controls preload="metadata" src={src} aria-label={title} onError={onError} className="min-w-0 w-full" />
      </PreviewMediaFrame>
    );
  if (kind === 'video')
    return (
      <PreviewMediaFrame>
        <video
          controls
          playsInline
          preload="metadata"
          src={src}
          aria-label={title}
          onError={onError}
          className="h-full w-full object-contain"
        />
      </PreviewMediaFrame>
    );
  const images = [
    ...(before ? [{ path: before, name: es ? 'Entrada' : 'Input' }] : []),
    { path: src, name: es ? 'Resultado' : 'Result' },
  ];
  return (
    <div className={before ? 'grid grid-cols-2 gap-2' : undefined}>
      {images.map(({ path, name }) => (
        <div className="min-w-0" key={name}>
          {before && <p className="mb-1 font-semibold">{name}</p>}
          <img
            className="mx-auto max-h-72 max-w-full rounded-modiff-compact object-contain"
            src={path}
            referrerPolicy="no-referrer"
            onError={onError}
            alt={name + ' · ' + title}
          />
        </div>
      ))}
    </div>
  );
}
