import { useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, ChevronRight, List } from 'lucide-react';

import { useNodesStore } from '../stores/useNodeStore';
import { useSettingsStore } from '../stores/useSettingsStore';
import { guideTopics, matchingTopics, stageTopics } from '../studio/userGuide';
import { visualStageMatches } from '../studio/visualNodeCatalog';
import { ModiffButton, ModiffDialog, ModiffSearchInput } from '../ui';
import { cx } from '../utils/classNames';

export default function UserGuideDialog() {
  const catalog = useNodesStore((s) => s.visualNodeCatalog);
  const registry = useNodesStore((s) => s.nodesRegistry);
  const reference = useMemo(
    () => (catalog ? stageTopics(visualStageMatches(catalog, registry, '', { all: true })) : []),
    [catalog, registry],
  );
  const [nodes, setNodes] = useState(false);
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const [contents, setContents] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const current = useRef<HTMLButtonElement>(null);
  const article = useRef<HTMLDivElement>(null);
  const searching = Boolean(query.trim());
  const topics = useMemo(
    () => (searching ? matchingTopics([...guideTopics, ...reference], query) : nodes ? reference : guideTopics),
    [nodes, query, reference, searching],
  );
  const selected = topics[index] ? index : 0;
  const topic = topics[selected];
  const StepList = topic?.actionAliases ? 'ul' : 'ol';

  function browse(showNodes: boolean) {
    setQuery('');
    setNodes(showNodes);
    setContents(true);
    setIndex(0);
  }

  function filter(text: string) {
    setQuery(text);
    setIndex(0);
    setContents(true);
  }

  function read(next: number) {
    setIndex(next);
    setContents(false);
    requestAnimationFrame(() => {
      current.current?.scrollIntoView({ block: 'nearest' });
      article.current?.scrollTo({ top: 0 });
      article.current?.focus({ preventScroll: true });
    });
  }

  return (
    <ModiffDialog
      open
      onClose={() => useSettingsStore.getState().setUserGuideOpen(false)}
      title={
        <span className="flex items-center gap-2">
          <BookOpen size={18} aria-hidden />
          MoDiff guide
        </span>
      }
      testId="user-guide"
      panelClassName="max-w-5xl h-[min(48rem,90dvh)]"
      bodyClassName="flex flex-1 !overflow-hidden !p-0"
      toolbar={
        <div className="flex flex-wrap items-center gap-2 px-3 py-2">
          <ModiffSearchInput
            ref={search}
            data-autofocus
            aria-label="Search guides and nodes"
            placeholder="Search guides and nodes"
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
          <div className="flex min-w-0 flex-wrap items-center gap-1" role="group" aria-label="Guide sections">
            <ModiffButton
              aria-pressed={!searching && !nodes}
              icon={<List size={15} />}
              size="compact"
              tone="ghost"
              className="aria-pressed:bg-hf-yellow/10 aria-pressed:text-hf-yellow"
              onClick={() => browse(false)}
            >
              Guides
            </ModiffButton>
            <ModiffButton
              aria-pressed={!searching && nodes}
              size="compact"
              tone="ghost"
              className="aria-pressed:bg-hf-yellow/10 aria-pressed:text-hf-yellow"
              onClick={() => browse(true)}
            >
              Node reference ({reference.length})
            </ModiffButton>
          </div>
        </div>
      }
    >
      {topic ? (
        <>
          <nav
            className={cx(
              'w-full shrink-0 overflow-auto overscroll-contain border-modiff-border bg-modiff-bg p-2 md:block md:w-64 md:border-r lg:w-72',
              !contents && 'hidden',
            )}
            aria-label="Guide contents"
            key={searching ? query : nodes ? 'nodes' : 'guides'}
          >
            {searching && (
              <p role="status" className="px-2 py-1 text-sm text-modiff-subtle-text">
                {topics.length === 1 ? '1 topic' : topics.length + ' topics'}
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
                    {item.title}
                    {searching && (
                      <span className="block text-xs font-normal text-modiff-subtle-text">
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
            key={topic.title + (topic.matchedAction ?? '')}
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
              {searching ? 'Back to results' : 'Contents'}
            </ModiffButton>
            <p className="text-xs font-semibold uppercase tracking-wide text-hf-yellow">{topic.group}</p>
            <h3 id="guide-page-title" className="mt-1 text-xl font-semibold leading-tight">
              {topic.title}
            </h3>
            <p className="mt-2">{topic.summary}</p>
            {topic.path && (
              <ol aria-label="Workflow path" className="mt-3 flex flex-wrap items-center gap-1.5">
                {topic.path.map((label, i) => (
                  <li key={label} className="flex items-center gap-1.5">
                    {i > 0 && <ArrowRight size={14} aria-hidden className="text-modiff-subtle-text" />}
                    <span className="rounded-modiff-compact border border-modiff-border bg-modiff-panel px-2 text-sm font-semibold">
                      {label}
                    </span>
                  </li>
                ))}
              </ol>
            )}
            <StepList className="mt-5 grid gap-4">
              {topic.steps.map(([title, body], i) => (
                <li className="flex gap-3" key={i}>
                  <span
                    aria-hidden
                    className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-modiff-panel text-xs font-semibold text-hf-yellow"
                  >
                    {topic.actionAliases ? <ChevronRight size={14} /> : i + 1}
                  </span>
                  <div className="min-w-0">
                    <h4 className="font-semibold">{title}</h4>
                    <p className="mt-0.5">{body}</p>
                  </div>
                </li>
              ))}
            </StepList>
            {topic.tip && (
              <aside className="mt-5 rounded-modiff-compact border-l-2 border-hf-yellow bg-modiff-panel px-3 py-2">
                {topic.tip}
              </aside>
            )}
            <div className="mt-6 flex flex-wrap justify-between gap-2 border-t border-modiff-border pt-3">
              {selected > 0 && (
                <ModiffButton tone="ghost" icon={<ArrowLeft size={14} />} onClick={() => read(selected - 1)}>
                  Previous
                </ModiffButton>
              )}
              {selected + 1 < topics.length && (
                <ModiffButton className="ml-auto" onClick={() => read(selected + 1)}>
                  Next <ArrowRight size={14} aria-hidden />
                </ModiffButton>
              )}
            </div>
          </div>
        </>
      ) : (
        <div className="overflow-auto p-4">
          <p role="status" className="mb-3 text-sm">
            {searching
              ? 'No matching topics. Try “mask”, “audio” or “memory”.'
              : 'Node reference needs a connected backend with a node catalog. The guides are still available.'}
          </p>
          <ModiffButton
            onClick={() => {
              browse(false);
              search.current?.focus();
            }}
          >
            Show all guides
          </ModiffButton>
        </div>
      )}
    </ModiffDialog>
  );
}
