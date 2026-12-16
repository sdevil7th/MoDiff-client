import config from '../../app.config';
import { type ReactNode, useMemo, useState } from 'react';
import { BoxSurface } from '../ui/BoxSurface';
import { PipelinePromptControl } from './PipelinePromptControl';
import { useFlowStore } from '../stores/useFlowStore';
import { ModiffButton, ModiffDialog, ModiffFieldShell, ModiffInput, ModiffSelect, ModiffTextarea } from '../ui';
import {
  captionSummary,
  readGuide,
  enabled,
  initialPart,
  initialRow,
  openCaption,
  saveCaption,
  type Guide,
  type Part,
  type Row,
} from './captionGuide';

function Fields({
  parts,
  row,
  update,
  ratio,
}: {
  parts: Part[];
  row: Row;
  update: (next: Row) => void;
  ratio: number;
}) {
  return (
    <div className="grid min-w-0 gap-3">
      {parts
        .filter((p) => enabled(p, row))
        .map((p) => {
          const v = row[p.key];
          const set = (value: unknown) => update({ ...row, [p.key]: value });
          const clear = () => {
            const next = { ...row };
            delete next[p.key];
            update(next);
          };
          if (p.optional && v === undefined)
            return (
              <ModiffButton key={p.key} className="justify-self-start" onClick={() => set(initialPart(p))}>
                + {p.label}
              </ModiffButton>
            );
          const remove = p.optional ? (
            <ModiffButton tone="ghost" aria-label={'Remove ' + p.label} onClick={clear}>
              Remove
            </ModiffButton>
          ) : null;
          if (p.kind === 'list') {
            const items = v as Row[];
            return (
              <section key={p.key} className="grid min-w-0 gap-2 rounded-modiff-panel border border-modiff-border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold">{p.label}</h3>
                  <ModiffButton
                    disabled={items.length >= 32}
                    aria-label={'Add to ' + p.label}
                    onClick={() => set([...items, initialRow(p.fields!)])}
                  >
                    + Add
                  </ModiffButton>
                </div>
                {items.map((item, i) => (
                  <div key={i} className="grid min-w-0 gap-1 border-t border-modiff-border pt-3">
                    <Fields
                      ratio={ratio}
                      parts={p.fields!}
                      row={item}
                      update={(change) => set(items.map((entry, j) => (j === i ? change : entry)))}
                    />
                    <ModiffButton
                      tone="ghost"
                      className="justify-self-end"
                      onClick={() => set(items.filter((_, j) => j !== i))}
                    >
                      Remove item {i + 1}
                    </ModiffButton>
                  </div>
                ))}
              </section>
            );
          }
          if (p.kind === 'group')
            return (
              <section key={p.key} className="grid min-w-0 gap-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm text-modiff-subtle-text">{p.label}</h3>
                  {remove}
                </div>
                <Fields parts={p.fields!} row={v as Row} update={set} ratio={ratio} />
              </section>
            );
          if (p.kind === 'palette') {
            const colors = v as string[];
            return (
              <section key={p.key} className="flex flex-wrap items-center gap-2">
                <span>{p.label}</span>
                {colors.map((color, i) => (
                  <div key={i} className="flex items-center">
                    <ModiffInput
                      type="color"
                      className="w-12 shrink-0 cursor-pointer px-1"
                      aria-label={'Colour ' + (i + 1)}
                      title={color}
                      value={color}
                      onChange={(e) => set(colors.map((c, j) => (i === j ? e.target.value.toUpperCase() : c)))}
                    />
                    <ModiffButton
                      tone="ghost"
                      aria-label={'Remove colour ' + (i + 1)}
                      onClick={() => (colors.length === 1 ? clear() : set(colors.filter((_, j) => i !== j)))}
                    >
                      ×
                    </ModiffButton>
                  </div>
                ))}
                {colors.length < p.limit! && (
                  <ModiffButton onClick={() => set([...colors, colors[colors.length - 1]])}>+ Colour</ModiffButton>
                )}
              </section>
            );
          }
          if (p.kind === 'box') {
            const box = v as (number | string)[];
            return (
              <fieldset key={p.key} className="grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-4">
                <legend>
                  {p.label} · 0–1000 {remove}
                </legend>
                <BoxSurface box={box} set={set} ratio={ratio} />
                {['Top', 'Left', 'Bottom', 'Right'].map((side, i) => (
                  <ModiffFieldShell key={side} label={side}>
                    <ModiffInput
                      type="number"
                      min={0}
                      max={1000}
                      step={1}
                      value={box[i]}
                      onChange={(e) =>
                        set(box.map((x, j) => (j !== i ? x : e.target.value === '' ? '' : Number(e.target.value))))
                      }
                    />
                  </ModiffFieldShell>
                ))}
              </fieldset>
            );
          }
          return (
            <ModiffFieldShell
              key={p.key}
              label={p.label}
              labelClassName="text-modiff-control font-semibold text-modiff-text"
            >
              {p.kind === 'choice' ? (
                <ModiffSelect
                  aria-label={p.label}
                  options={Object.entries(p.choices!).map(([value, label]) => ({ value, label }))}
                  value={v as string}
                  onValueChange={set}
                />
              ) : (
                <ModiffTextarea rows={2} value={String(v ?? '')} onChange={(e) => set(e.target.value)} />
              )}
            </ModiffFieldShell>
          );
        })}
    </div>
  );
}

function CaptionDialog({
  nodeId,
  guide,
  value,
  close,
  commit,
}: {
  nodeId: string;
  guide: Guide;
  value: string;
  close: () => void;
  commit: (text: string) => void;
}) {
  // Only display the current ordered file input. Processed upstream images
  // may differ from their originals and must not be represented as originals.
  const referenceKey = useFlowStore((state) => {
    const wire = state.edges.find((e) => e.target === nodeId && e.targetHandle === 'image');
    if (!wire || wire.sourceHandle !== 'image') return '';
    const reader = state.nodes.find((n) => n.id === wire.source)?.data;
    if (!reader || !['Load', 'ReadLocalMedia'].includes(reader.action)) return '';
    const files = reader.params.file;
    if (!files || files.isConnected) return '';
    return JSON.stringify(
      [files.value]
        .flat()
        .filter((v) => typeof v === 'string' && v)
        .slice(0, 16),
    );
  });
  const refs: string[] = referenceKey ? JSON.parse(referenceKey) : [];
  const [originalReferences] = useState(referenceKey);
  const ratio = useFlowStore((state) => {
    const fields = state.nodes.find((n) => n.id === nodeId)?.data.params;
    const value = Number(fields?.width?.value) / Number(fields?.height?.value);
    return Number.isFinite(value) && value > 0 ? Math.min(6, Math.max(1 / 6, value)) : 1;
  });
  const [initial] = useState(() => {
    try {
      return { row: openCaption(guide, value), value, guide };
    } catch {
      return null;
    }
  });
  const [draft, setDraft] = useState(initial?.row);
  const [error, setError] = useState('');
  const stale =
    initial &&
    (originalReferences !== referenceKey ||
      initial.value !== value ||
      JSON.stringify(initial.guide) !== JSON.stringify(guide));
  const apply = () => {
    if (!draft || stale) return;
    try {
      commit(saveCaption(guide, draft));
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Check the values before applying.');
    }
  };
  return (
    <ModiffDialog
      open
      onClose={close}
      title={guide.title}
      testId="caption-editor"
      bodyClassName="p-4 text-modiff-text"
      footer={
        <>
          <span role="alert" className="mr-auto text-sm text-modiff-invalid">
            {stale ? 'Prompt changed. Reopen the editor.' : error}
          </span>
          <ModiffButton onClick={close}>Cancel</ModiffButton>
          <ModiffButton tone="primary" disabled={!draft || !!stale} onClick={apply}>
            Apply prompt
          </ModiffButton>
        </>
      }
    >
      {refs.length > 0 && (
        <ol aria-label="Connected images" className="mb-3 flex gap-3 overflow-x-auto">
          {refs.map((file, i) => (
            <li className="shrink-0 text-xs" key={i}>
              <img
                className="mb-1 h-20 w-28 rounded-modiff-compact object-contain"
                alt={'Image ' + (i + 1)}
                src={config.serverAddress + '/preview?file=' + encodeURIComponent(file)}
              />
              Image {i + 1} · {i === 0 ? 'Base' : 'Reference'}
            </li>
          ))}
        </ol>
      )}
      {draft ? (
        <Fields
          ratio={ratio}
          parts={guide.fields}
          row={draft}
          update={(row) => {
            setDraft(row);
            setError('');
          }}
        />
      ) : (
        <p>This prompt has a different structure. Close this window to edit its original text.</p>
      )}
    </ModiffDialog>
  );
}

export default function CaptionEditor({
  nodeId,
  spec,
  disabled,
  value,
  commit,
  children,
}: {
  nodeId: string;
  spec: unknown;
  disabled?: boolean;
  value: string;
  commit: (value: string) => void;
  children: ReactNode;
}) {
  const guide = useMemo(() => readGuide(spec), [spec]);
  const [editing, setEditing] = useState(false);
  const [showText, setShowText] = useState(false);
  const summary = useMemo(() => guide && captionSummary(guide, value), [guide, value]);
  if (!guide) return <>{children}</>;
  const folded = summary && !showText;
  return (
    <>
      <div className="flex flex-wrap items-center gap-1">
        <ModiffButton disabled={disabled} onClick={() => setEditing(true)}>
          {guide.title}
        </ModiffButton>
        <PipelinePromptControl nodeId={nodeId} guide={guide} disabled={disabled} />
        {summary && (
          <ModiffButton tone="ghost" onClick={() => setShowText(!showText)}>
            {folded ? 'View JSON' : 'Hide JSON'}
          </ModiffButton>
        )}
      </div>
      {editing && !disabled && (
        <CaptionDialog nodeId={nodeId} guide={guide} value={value} close={() => setEditing(false)} commit={commit} />
      )}
      {folded ? (
        <p title={summary} className="line-clamp-3 break-words text-sm text-modiff-text [contain:inline-size]">
          {summary}
        </p>
      ) : (
        children
      )}
    </>
  );
}
