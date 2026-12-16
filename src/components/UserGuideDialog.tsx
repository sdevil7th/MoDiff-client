import { useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, ChevronRight, List } from 'lucide-react';

import { useNodesStore } from '../stores/useNodeStore';
import { useSettingsStore } from '../stores/useSettingsStore';
import { guideLanguage, localizedGuides, matchingTopics, stageTopics, type GuideLanguage } from '../studio/userGuide';
import { visualStageMatches } from '../studio/visualNodeCatalog';
import { ModiffButton, ModiffDialog, ModiffSearchInput } from '../ui';
import { cx } from '../utils/classNames';
import { guideNodeDetails, type GuideConnection } from '../studio/guideNodeDetails';
import GuideNodeCard, { type FieldRef } from './GuideNodeCard';
import GuideExample from './GuideExample';
import GuideOutput from './GuideOutput';
import GuideLesson from './GuideLesson';
import { GuideNodeTour } from './GuideNodeTour';
import { GuideComparisons } from './GuideComparisons';
import { useGuideHighlight } from './useGuideHighlight';

type View = { action?: string; field?: FieldRef };
type Origin = View & { id: string; title: string; query: string };

export default function UserGuideDialog() {
  const catalog = useNodesStore((s) => s.visualNodeCatalog);
  const registry = useNodesStore((s) => s.nodesRegistry);
  const preference = useSettingsStore((s) => s.guideLanguage);
  const language = guideLanguage(preference, typeof navigator === 'undefined' ? '' : navigator.language);
  const spanish = language === 'es';
  const { show, active } = useGuideHighlight(spanish);
  const guides = useMemo(() => localizedGuides(language), [language]);
  const matches = useMemo(
    () => (catalog ? visualStageMatches(catalog, registry, '', { all: true }) : []),
    [catalog, registry],
  );
  const reference = useMemo(() => stageTopics(matches, language), [matches, language]);
  const details = useMemo(() => guideNodeDetails(matches), [matches]);
  const [view, setView] = useState<View>({});
  const [origins, setOrigins] = useState<Origin[]>([]);
  const [nodes, setNodes] = useState(false);
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const [contents, setContents] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const current = useRef<HTMLButtonElement>(null);
  const article = useRef<HTMLDivElement>(null);
  const searching = Boolean(query.trim());
  const topics = useMemo(
    () => (searching ? matchingTopics([...guides, ...reference], query) : nodes ? reference : guides),
    [guides, nodes, query, reference, searching],
  );
  const selected = topics[index] ? index : 0;
  const topic = topics[selected];
  const actions = topic?.actionAliases ? details.filter((action) => 'stage-' + action.stageId === topic.id) : [];
  const action = actions.find((a) => a.label === (view.action ?? topic?.matchedAction)) ?? actions[0];
  const imageTool = action?.nodeKey === 'modules.ImageOperations.ProcessImage' ? action.label : undefined;
  const exampleTopic = topic && action ? { ...topic, matchedAction: action.label } : topic;
  const origin = origins[origins.length - 1];
  const searchLabel = spanish ? 'Buscar en guías y nodos' : 'Search guides and nodes';
  const referenceLabel = spanish ? 'Referencia de nodos' : 'Node reference';

  function switchLanguage(next: GuideLanguage) {
    useSettingsStore.getState().setGuideLanguage(next);
    if (language === next || !searching) return;
    // An old search may have no translation. Keep the current page by stable id.
    const showNodes = Boolean(topic?.actionAliases);
    setView({ action: action?.label, field: view.field });
    setQuery('');
    setNodes(showNodes);
    setIndex(
      Math.max(
        0,
        (showNodes ? reference : guides).findIndex((item) => item.id === topic?.id),
      ),
    );
  }

  function browse(showNodes: boolean) {
    setView({});
    setOrigins([]);
    setQuery('');
    setNodes(showNodes);
    setContents(true);
    setIndex(0);
  }

  function filter(text: string) {
    setView({});
    setOrigins([]);
    setQuery(text);
    setIndex(0);
    setContents(true);
  }

  function read(next: number, target: View = {}, stack: Origin[] = []) {
    setView(target);
    setOrigins(stack);
    setIndex(next);
    setContents(false);
    requestAnimationFrame(() => {
      current.current?.scrollIntoView({ block: 'nearest' });
      article.current?.scrollTo({ top: 0 });
      article.current?.focus({ preventScroll: true });
    });
  }

  function follow(peer: GuideConnection, kind: FieldRef['kind'], from: FieldRef) {
    const next = reference.findIndex((item) => item.id === 'stage-' + peer.stageId);
    if (next < 0 || !topic || !action) return;
    setQuery('');
    setNodes(true);
    read(next, { action: peer.actionLabel, field: { key: peer.portKey, kind } }, [
      ...origins.slice(-19),
      { id: topic.id, title: topic.title, action: action.label, field: from, query },
    ]);
  }

  function goBack(previous: Origin) {
    const section = previous.action ? reference : guides;
    const list = previous.query ? matchingTopics([...guides, ...reference], previous.query) : section;
    const next = list.findIndex((item) => item.id === previous.id);
    setQuery(next < 0 ? '' : previous.query);
    setNodes(Boolean(previous.action));
    read(
      next < 0
        ? Math.max(
            0,
            section.findIndex((item) => item.id === previous.id),
          )
        : next,
      previous,
      origins.slice(0, -1),
    );
  }

  function openTour() {
    const next = guides.findIndex((item) => item.id === 'nodes');
    if (!topic || next < 0) return;
    setQuery('');
    setNodes(false);
    read(next, {}, [
      ...origins.slice(-19),
      { id: topic.id, title: topic.title, action: action?.label, field: view.field, query },
    ]);
  }

  return (
    <ModiffDialog
      open
      backdrop={active?.backdrop}
      lang={language}
      closeLabel={spanish ? 'Cerrar' : 'Close'}
      description={
        !active && (
          <span className="sr-only">
            {spanish ? 'Elige un tema o busca y pulsa Intro.' : 'Choose a topic or search and press Enter.'}
          </span>
        )
      }
      onClose={active?.close ?? (() => useSettingsStore.getState().setUserGuideOpen(false))}
      title={
        active?.title ?? (
          <span className="flex items-center gap-2">
            <BookOpen size={18} aria-hidden />
            {spanish ? 'Guía de MoDiff' : 'MoDiff guide'}
          </span>
        )
      }
      testId="user-guide"
      panelClassName={active?.panel ?? 'max-w-6xl h-[min(53rem,92dvh)]'}
      bodyClassName={active ? 'hidden' : 'flex flex-1 !overflow-hidden !p-0'}
      footer={active?.footer}
      toolbar={
        !active && (
          <div className="flex flex-wrap items-center gap-2 px-3 py-2">
            <ModiffSearchInput
              ref={search}
              data-autofocus
              aria-label={searchLabel}
              placeholder={searchLabel}
              clearLabel={spanish ? 'Borrar búsqueda' : 'Clear search'}
              className="min-w-0 w-full sm:w-auto sm:flex-1"
              value={query}
              maxLength={120}
              onChange={(event) => filter(event.target.value)}
              onClear={() => filter('')}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && topic && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  event.stopPropagation();
                  read(selected);
                }
              }}
            />
            <div
              className="flex min-w-0 flex-wrap items-center gap-1"
              role="group"
              aria-label={spanish ? 'Secciones de la guía' : 'Guide sections'}
            >
              <ModiffButton
                aria-pressed={!searching && !nodes}
                icon={<List size={15} />}
                size="compact"
                tone="ghost"
                className="aria-pressed:bg-hf-yellow/10 aria-pressed:text-hf-yellow"
                onClick={() => browse(false)}
              >
                {spanish ? 'Guías' : 'Guides'}
              </ModiffButton>
              <ModiffButton
                aria-pressed={!searching && nodes}
                aria-label={referenceLabel + ' (' + reference.length + ')'}
                size="compact"
                tone="ghost"
                className="aria-pressed:bg-hf-yellow/10 aria-pressed:text-hf-yellow"
                onClick={() => browse(true)}
              >
                <span>
                  <span className="hidden sm:inline">{referenceLabel}</span>
                  <span className="sm:hidden">{spanish ? 'Nodos' : 'Nodes'}</span> ({reference.length})
                </span>
              </ModiffButton>
            </div>
            <div
              className="ml-auto flex gap-1 border-l border-modiff-border pl-2"
              role="group"
              aria-label={spanish ? 'Idioma de la guía' : 'Guide language'}
            >
              {(['en', 'es'] as const).map((code) => {
                const name = code === 'es' ? 'Español' : 'English';
                return (
                  <ModiffButton
                    key={code}
                    lang={code}
                    aria-label={name}
                    title={name}
                    aria-pressed={language === code}
                    size="compact"
                    tone="ghost"
                    className="aria-pressed:bg-hf-yellow/10 aria-pressed:text-hf-yellow"
                    onClick={() => switchLanguage(code)}
                  >
                    <span className="hidden sm:inline">{name}</span>
                    <span className="sm:hidden">{code.toUpperCase()}</span>
                  </ModiffButton>
                );
              })}
            </div>
          </div>
        )
      }
    >
      {topic ? (
        <>
          <nav
            className={cx(
              'w-full shrink-0 overflow-auto overscroll-contain border-modiff-border bg-modiff-bg p-2 md:block md:w-64 md:border-r lg:w-72',
              !contents && 'hidden',
            )}
            aria-label={spanish ? 'Índice de la guía' : 'Guide contents'}
            key={searching ? query : nodes ? 'nodes' : 'guides'}
          >
            {searching && (
              <p role="status" className="px-2 py-1 text-sm text-modiff-subtle-text">
                {spanish
                  ? topics.length === 1
                    ? '1 tema'
                    : topics.length + ' temas'
                  : topics.length === 1
                    ? '1 topic'
                    : topics.length + ' topics'}
              </p>
            )}
            {topics.map((item, i) => (
              <div key={i}>
                {!searching && topics[i - 1]?.group !== item.group && (
                  <h3 className="px-2 pb-1 pt-3 text-xs font-semibold uppercase tracking-wide text-modiff-subtle-text">
                    {item.group}
                  </h3>
                )}
                <ModiffButton
                  ref={i === selected ? current : undefined}
                  align="left"
                  fullWidth
                  tone="ghost"
                  aria-current={i === selected ? 'page' : undefined}
                  className="!h-auto min-h-9 px-2 py-1.5 leading-5 aria-[current=page]:bg-hf-yellow/10 aria-[current=page]:text-hf-yellow"
                  onClick={() => read(i)}
                >
                  <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                    <span lang={item.actionAliases ? 'en' : item.language}>{item.title}</span>
                    {searching && (
                      <span
                        lang={item.matchedAction ? 'en' : undefined}
                        className="block text-xs font-normal text-modiff-subtle-text"
                      >
                        {item.matchedAction ?? item.group}
                      </span>
                    )}
                  </span>
                  <ChevronRight size={14} aria-hidden className="shrink-0" />
                </ModiffButton>
              </div>
            ))}
          </nav>
          <div
            role="region"
            key={language + topic.id + (topic.matchedAction ?? '') + origins.length}
            ref={article}
            tabIndex={0}
            aria-labelledby="guide-page-title"
            className={cx(
              'min-w-0 flex-1 overflow-auto overscroll-contain p-4 text-sm leading-6 text-modiff-text [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-modiff-focus sm:p-6 md:block',
              contents && 'hidden',
            )}
          >
            <ModiffButton
              size="compact"
              tone="ghost"
              className="mb-2 md:hidden"
              icon={<ArrowLeft size={14} />}
              onClick={() => {
                setContents(true);
                requestAnimationFrame(() => current.current?.focus());
              }}
            >
              {spanish ? (searching ? 'Volver a resultados' : 'Índice') : searching ? 'Back to results' : 'Contents'}
            </ModiffButton>
            {origin && (
              <ModiffButton
                tone="ghost"
                className="mb-2 max-w-full"
                size="compact"
                icon={<ArrowLeft size={14} />}
                onClick={() => goBack(origin)}
              >
                <span className="truncate">
                  {spanish ? 'Volver a ' : 'Back to '}
                  {origin.title}
                </span>
              </ModiffButton>
            )}
            <p className="text-xs font-semibold uppercase tracking-wide text-hf-yellow">{topic.group}</p>
            <h3
              lang={topic.actionAliases ? 'en' : topic.language}
              id="guide-page-title"
              className="mt-1 text-xl font-semibold leading-tight"
            >
              {topic.title}
            </h3>
            <p lang={topic.language} className="mt-2">
              {topic.summary}
            </p>
            {topic.path && (
              <ol
                aria-label={spanish ? 'Ruta del flujo' : 'Workflow path'}
                className="mt-3 flex flex-wrap items-center gap-1.5"
              >
                {topic.path.map((label, i) => (
                  <li key={label} lang="en" className="flex items-center gap-1.5">
                    {i > 0 && <ArrowRight size={14} aria-hidden className="text-modiff-subtle-text" />}
                    <span className="rounded-modiff-compact border border-modiff-border bg-modiff-panel px-2 text-sm font-semibold">
                      {label}
                    </span>
                  </li>
                ))}
              </ol>
            )}
            {action && (
              <GuideNodeCard
                action={action}
                show={show}
                actions={actions}
                language={language}
                topic={topic}
                picked={view.field}
                onSelect={(label, field) => setView({ action: label, field })}
                follow={follow}
              />
            )}
            {!action && <GuideLesson language={language} topic={topic} />}
            {topic.id === 'nodes' && <GuideNodeTour es={spanish} />}
            {topic.id === 'trouble' && <GuideComparisons es={spanish} mode="troubleshoot" />}
            {(topic.id === 'first' || action) && (
              <ModiffButton
                className="mt-3"
                tone="ghost"
                size="compact"
                icon={<BookOpen size={15} />}
                onClick={openTour}
              >
                {spanish ? 'Cómo leer un nodo' : 'How to read a node'}
              </ModiffButton>
            )}
            {exampleTopic && (
              <div className="mt-4 grid gap-3 empty:hidden">
                <GuideOutput key={topic.id + action?.modeKey} topic={exampleTopic} language={language} />
                <GuideExample
                  key={language + ':' + topic.id + ':' + action?.modeKey}
                  topic={exampleTopic}
                  language={language}
                />
              </div>
            )}
            {!action && (
              <ol className="mt-5 grid gap-4">
                {topic.steps.map(([title, body, detailLanguage], i) => (
                  <li className="flex gap-3" key={i}>
                    <span
                      aria-hidden
                      className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-modiff-panel text-xs font-semibold text-hf-yellow"
                    >
                      {topic.actionAliases ? <ChevronRight size={14} /> : i + 1}
                    </span>
                    <div className="min-w-0">
                      <h4 lang={topic.actionAliases ? 'en' : topic.language} className="font-semibold">
                        {title}
                      </h4>
                      <p lang={detailLanguage ?? topic.language} className="mt-0.5">
                        {body}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
            {(topic.id === 'first' || imageTool === 'Resize' || imageTool === 'Gaussian blur') && (
              <GuideComparisons
                es={spanish}
                mode="settings"
                initialSetting={imageTool === 'Gaussian blur' ? 'blur' : 'resize'}
              />
            )}
            {topic.id === 'mask' && <GuideComparisons es={spanish} mode="troubleshoot" />}
            {topic.tip && (
              <aside
                lang={topic.actionAliases ? language : topic.language}
                className="mt-5 rounded-modiff-compact border-l-2 border-hf-yellow bg-modiff-panel px-3 py-2"
              >
                {topic.tip}
              </aside>
            )}
            <div className="mt-6 flex flex-wrap justify-between gap-2 border-t border-modiff-border pt-3">
              {selected > 0 && (
                <ModiffButton tone="ghost" icon={<ArrowLeft size={14} />} onClick={() => read(selected - 1)}>
                  {spanish ? 'Anterior' : 'Previous'}
                </ModiffButton>
              )}
              {selected + 1 < topics.length && (
                <ModiffButton className="ml-auto" onClick={() => read(selected + 1)}>
                  {spanish ? 'Siguiente' : 'Next'} <ArrowRight size={14} aria-hidden />
                </ModiffButton>
              )}
            </div>
          </div>
        </>
      ) : (
        <div className="overflow-auto p-4">
          <p role="status" className="mb-3 text-sm">
            {spanish
              ? searching
                ? 'No hay resultados. Prueba con «máscara», «audio» o «memoria».'
                : 'Conecta un servidor con un catálogo de nodos para ver la referencia. Las guías siguen disponibles.'
              : searching
                ? 'No matching topics. Try “mask”, “audio” or “memory”.'
                : 'Node reference needs a connected backend with a node catalog. The guides are still available.'}
          </p>
          <ModiffButton
            onClick={() => {
              browse(false);
              search.current?.focus();
            }}
          >
            {spanish ? 'Ver todas las guías' : 'Show all guides'}
          </ModiffButton>
        </div>
      )}
    </ModiffDialog>
  );
}
