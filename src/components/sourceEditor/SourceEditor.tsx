import { useCallback, useEffect, useRef, useState } from 'react';
import config from '../../../app.config';
import { ModiffDialog, StudioButton } from '../../ui';
import { requestJson } from '../../utils/requestJson';
import { uploadBackendFile } from '../../utils/backendUpload';
import { assertWorkflowOperationContext, captureWorkflowOperationContext } from '../../stores/useStudioStore';
import { ImageEditor } from './ImageEditor';
import { TimedEditor } from './TimedEditor';
import { RecordAudio } from './RecordAudio';
import { ReviewedClip } from './ReviewedClip';
import { StillSequence } from './StillSequence';
import { Choice } from './Fields';
import { AudioGuidePreviews } from './AudioGuidance';
import { sourceTools, toolResults } from './sourceTools';
import { SourceImportContext } from './sourceImport';
import { useFlowStore } from '../../stores/useFlowStore';
import { connectedTool, sourceDestinations, type SourceDestination } from './sourceDestinations';
import {
  newRecipe,
  prepareRequestedOutput,
  type RequestedOutput,
  type Revision,
  type Kind,
  type Recipe,
} from './types';

export default function SourceEditor({
  kind,
  file,
  requestedOutput,
  sourceFiles,
  allowAdditionalImages,
  owner,
  receivingLabel,
  onClose,
  onApply,
}: {
  kind: Kind | 'record';
  file: string | null;
  requestedOutput?: RequestedOutput;
  sourceFiles?: string[];
  allowAdditionalImages?: boolean;
  owner?: string;
  receivingLabel?: string;
  onClose: () => void;
  onApply: (file: string, revision?: Revision, sketchIndex?: number, destination?: SourceDestination) => void;
}) {
  const [context] = useState(captureWorkflowOperationContext);
  const [activeTool, selectTool] = useState<string>(() => {
    if (file && !requestedOutput) {
      const tool = connectedTool(useFlowStore.getState(), owner, kind);
      if (tool) return tool;
    }
    if (kind === 'image') return requestedOutput === 'mask' ? 'mask' : file ? 'outline' : 'paint';
    if (kind === 'video')
      return !file ? 'stills' : requestedOutput === 'first' || requestedOutput === 'last' ? 'keyframes' : 'track';
    return 'audio-stems';
  });
  const sketchTargets = kind === 'image' && !file ? (sourceFiles ?? []) : [];
  const [sketchIndex, setSketchIndex] = useState<number | undefined>(() =>
    sketchTargets.length === 1 ? 0 : undefined,
  );
  const [source, setSource] = useState(file);
  const [initialGraph] = useState(() => {
    const { nodes, edges } = useFlowStore.getState();
    return { nodes, edges };
  });
  const [destinationId, setDestinationId] = useState('');
  function chooseTool(next: string) {
    selectTool(next);
    setDestinationId('');
    const requested = next === 'mask' || next === 'regional-prompt' ? 'mask' : next === 'outline' ? 'guide' : undefined;
    if (requested && kind === 'image') {
      const prepared = prepareRequestedOutput(recipe, requested);
      if (prepared !== recipe) change(prepared);
    }
  }
  const [recipe, setRecipe] = useState<Recipe>(() =>
    prepareRequestedOutput(
      {
        ...newRecipe(kind === 'record' ? 'audio' : kind),
        ...(kind === 'video' && !file ? { stills: [], fps: 24 } : {}),
      },
      requestedOutput ?? (activeTool === 'mask' ? 'mask' : undefined),
    ),
  );
  const [drawingFrame, setDrawingFrame] = useState(false);
  const destinations = sourceDestinations(initialGraph, owner, activeTool, recipe);
  const canRestore = destinations.some((d) => d.bindings.some((b) => b.input === 'restoration_mask'));
  const destination = destinations.find((candidate) => candidate.id === destinationId);
  const [sequencePreview, setSequencePreview] = useState<{ key: string; path: string } | null>(null);
  const sequenceKey = (r: Recipe) => JSON.stringify([r.fps, r.stills]);
  const [past, setPast] = useState<Recipe[]>([]),
    [future, setFuture] = useState<Recipe[]>([]);
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [ready, setReady] = useState(false);
  const cancel = useRef<AbortController | null>(null);
  const pendingImports = useRef(new Set<symbol>());
  const [importCount, setImportCount] = useState(0);
  const markImport = useCallback((key: symbol, blocked: boolean) => {
    if (blocked) pendingImports.current.add(key);
    else pendingImports.current.delete(key);
    setImportCount(pendingImports.current.size);
  }, []);
  const [audition, setAudition] = useState<{ recipe: Recipe; revision: Revision } | null>(null);
  useEffect(() => {
    const c = new AbortController();
    cancel.current = c;
    if (!file || !file.includes('/source-edits/')) setReady(true);
    else
      void requestJson<{ revision: Revision | null }>(
        config.serverAddress + '/media/source-edit?file=' + encodeURIComponent(file),
        { signal: c.signal },
      )
        .then(({ revision }) => {
          if (c.signal.aborted) return;
          if (!revision || revision.recipe.kind !== kind || revision.recipe.version !== 1)
            throw new Error('This revision cannot be reopened.');
          // The HTTP producer also accepts compact recipes with omitted defaults.
          const defaults = newRecipe(revision.recipe.kind);
          defaults.width = 768;
          setRecipe(prepareRequestedOutput({ ...defaults, ...revision.recipe }, requestedOutput));
          setSource(revision.source);
          if (!requestedOutput) {
            const savedTool = revision.recipe.editorTool;
            if (
              savedTool &&
              Object.values(sourceTools[kind]).some((group) => Object.prototype.hasOwnProperty.call(group, savedTool))
            )
              selectTool(savedTool);
            else if (revision.recipe.stills) selectTool('stills');
          }
          if (revision.recipe.stills && revision.source)
            setSequencePreview({ key: sequenceKey(revision.recipe), path: revision.source });
          setReady(true);
        })
        .catch((e) => {
          if (!c.signal.aborted) setError(e.message);
        });
    return () => c.abort();
  }, [file, kind, requestedOutput]);
  const activeGesture = useRef<symbol | undefined>(undefined);
  const change = (next: Recipe, gesture?: symbol) => {
    // Every position previews immediately, but one slider drag is one undo.
    if (!gesture || activeGesture.current !== gesture) setPast((items) => [...items.slice(-39), recipe]);
    activeGesture.current = gesture;
    setFuture([]);
    setRecipe(next);
  };
  function commit(next: string, revision?: Revision) {
    if (cancel.current?.signal.aborted) return;
    assertWorkflowOperationContext(context, { includeForm: false });
    if (
      destinationId &&
      (!destination ||
        destination.bindings.some((binding) => !revision?.outputs?.[binding.artifact]) ||
        !sourceDestinations(useFlowStore.getState(), owner, activeTool, recipe).some(
          (candidate) => candidate.id === destination.id,
        ))
    )
      throw new Error(
        'The selected connection or guide is unavailable. Check the source and destination before applying.',
      );
    onApply(next, revision, sketchIndex, destination);
    onClose();
  }
  async function apply(listen = false) {
    if (pendingImports.current.size) return;
    setBusy(true);
    setError('');
    try {
      assertWorkflowOperationContext(context, { includeForm: false });
      if (audition?.recipe === recipe && !listen) {
        commit(audition.revision.file, audition.revision);
        return;
      }
      const rev = await requestJson<Revision>(config.serverAddress + '/media/source-edit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: cancel.current?.signal,
        body: JSON.stringify({ source, recipe: { ...recipe, editorTool: activeTool } }),
        timeoutMs: 330000,
      });
      if (!cancel.current?.signal.aborted) {
        if (listen) {
          if (recipe.stills && rev.source) setSequencePreview({ key: sequenceKey(recipe), path: rev.source });
          setAudition({ recipe, revision: rev });
          setBusy(false);
        } else commit(rev.file, rev);
      }
    } catch (e) {
      if (!cancel.current?.signal.aborted) {
        setError(e instanceof Error ? e.message : String(e));
        setBusy(false);
      }
    }
  }
  const title =
    kind === 'record'
      ? 'Record audio'
      : kind === 'image'
        ? file
          ? 'Edit image and guides'
          : 'Draw sketch'
        : kind === 'audio'
          ? 'Edit audio'
          : file
            ? 'Edit clip'
            : 'Create clip from stills';
  const emptySequence = recipe.stills?.length === 0;
  let applyLabel = 'Apply to source';
  if (sketchTargets.length) {
    if (!allowAdditionalImages) applyLabel = 'Replace source';
    else applyLabel = sketchIndex === undefined ? 'Add sketch' : 'Replace image';
  }
  const dialog = (
    <ModiffDialog
      open
      title={title}
      onClose={onClose}
      // Exclude editor gestures from React Flow's Shift-drag selection capture.
      panelClassName={kind === 'record' ? 'nokey max-w-lg' : 'nokey max-w-[80rem]'}
      testId="source-editor"
      footer={
        <>
          {kind !== 'record' && (
            <div className="mr-auto min-w-0 self-center text-sm text-modiff-subtle-text">
              {importCount > 0 ? (
                <span role="status">Finish or discard the pending operation before applying.</span>
              ) : destinations.length ? (
                <Choice
                  label="Apply to"
                  value={destinationId}
                  change={setDestinationId}
                  values={[
                    ['', 'Keep on this source'],
                    ...destinations.map((d) => [d.id, d.label] as [string, string]),
                  ]}
                />
              ) : (
                receivingLabel || toolResults[activeTool] || 'Apply saves an editable revision on this source.'
              )}
            </div>
          )}
          <StudioButton onClick={onClose}>Cancel</StudioButton>
          {kind !== 'record' && (
            <>
              <StudioButton
                disabled={busy || importCount > 0 || !past.length}
                onClick={() => {
                  activeGesture.current = undefined;
                  setFuture([recipe, ...future]);
                  setRecipe(past[past.length - 1]!);
                  setPast(past.slice(0, -1));
                }}
              >
                Undo
              </StudioButton>
              <StudioButton
                disabled={busy || importCount > 0 || !future.length}
                onClick={() => {
                  activeGesture.current = undefined;
                  setPast([...past, recipe]);
                  setRecipe(future[0]!);
                  setFuture(future.slice(1));
                }}
              >
                Redo
              </StudioButton>
              {(kind === 'audio' || kind === 'video') && (
                <StudioButton
                  disabled={!ready || busy || importCount > 0 || emptySequence || audition?.recipe === recipe}
                  onClick={() => void apply(true)}
                >
                  Preview edit
                </StudioButton>
              )}
              <StudioButton
                tone="primary"
                disabled={!ready || busy || importCount > 0 || emptySequence}
                onClick={() => void apply()}
              >
                {busy ? 'Applying…' : applyLabel}
              </StudioButton>
            </>
          )}
        </>
      }
    >
      {error && <p role="alert">{error}</p>}
      {audition?.recipe === recipe && (
        <section className="space-y-2 rounded-modiff-panel border border-modiff-border p-2">
          <strong>Edited result</strong>
          {kind === 'video' ? (
            <ReviewedClip revision={audition.revision} />
          ) : (
            <>
              <audio
                aria-label="Edited result"
                controls
                className="w-full"
                src={config.serverAddress + '/file?file=' + encodeURIComponent(audition.revision.file)}
              />
              <AudioGuidePreviews revision={audition.revision} />
            </>
          )}
          {audition.revision.levels?.map((l, i) => (
            <p key={i}>
              {l.name} ·{' '}
              {l.gain > 0
                ? (20 * Math.log10(l.gain)).toFixed(1) + ' dB peak adjustment'
                : 'Layer silenced to protect peak'}
              {l.truncated ? ' · ends at clip boundary' : ''}
            </p>
          ))}
        </section>
      )}
      {ready && (
        <fieldset
          disabled={busy}
          className={kind === 'record' ? 'min-w-0' : 'grid min-w-0 gap-4 lg:grid-cols-[10.5rem_minmax(0,1fr)]'}
        >
          {kind !== 'record' && (
            <nav aria-label="Source guidance tools" className="min-w-0 lg:border-r lg:border-modiff-border lg:pr-3">
              {canRestore && (
                <p className="mb-2 text-sm">
                  Keep edit mask · White keeps edited pixels. Black uses automatic detection after generation. This does
                  not restrict where the model paints. Match the first image size.
                </p>
              )}
              <div className="lg:hidden">
                <Choice
                  label="Guidance tool"
                  value={activeTool}
                  values={Object.values(sourceTools[kind]).flatMap(
                    (group) => Object.entries(group) as [string, string][],
                  )}
                  change={chooseTool}
                />
              </div>
              <div className="hidden space-y-4 lg:block">
                {Object.entries(sourceTools[kind]).map(([group, entries]) => (
                  <div key={group}>
                    <h3 className="mb-1 px-2 text-xs font-semibold uppercase tracking-wide text-modiff-subtle-text">
                      {group}
                    </h3>
                    {(Object.entries(entries) as [string, string][]).map(([id, label]) => (
                      <StudioButton
                        align="left"
                        fullWidth
                        tone="ghost"
                        key={id}
                        type="button"
                        aria-pressed={activeTool === id}
                        className="px-2 py-1.5 aria-pressed:bg-modiff-panel aria-pressed:font-semibold aria-pressed:text-hf-yellow"
                        onClick={() => chooseTool(id)}
                      >
                        {label}
                      </StudioButton>
                    ))}
                  </div>
                ))}
              </div>
            </nav>
          )}
          <div className="min-w-0">
            {sketchTargets.length > 0 && (
              <div className="mb-3 min-w-0">
                {allowAdditionalImages ? (
                  <Choice
                    label="Sketch destination"
                    value={sketchIndex === undefined ? 'add' : String(sketchIndex)}
                    values={[
                      ...sketchTargets.map((name, index): [string, string] => [
                        String(index),
                        `Replace image ${index + 1} · ${name.split(/[/\\]/).pop()}`,
                      ]),
                      ['add', 'Add another image'],
                    ]}
                    change={(value) => setSketchIndex(value === 'add' ? undefined : Number(value))}
                  />
                ) : (
                  <p className="break-all text-sm text-modiff-subtle-text">Replaces {sketchTargets[0]}</p>
                )}
              </div>
            )}
            {kind === 'record' ? (
              <RecordAudio
                keep={async (f) => {
                  const [path] = await uploadBackendFile(f, 'audio', cancel.current?.signal);
                  if (!path) throw new Error('No recording saved.');
                  commit(path);
                }}
              />
            ) : kind === 'image' ? (
              <ImageEditor
                depthKey={owner && file ? JSON.stringify([owner, file]) : undefined}
                onDepthWorkflowOpened={onClose}
                activeTool={activeTool}
                source={source}
                recipe={recipe}
                change={change}
                initialTool={
                  activeTool === 'mask' || requestedOutput === 'mask'
                    ? 'region'
                    : requestedOutput === 'guide'
                      ? 'guide'
                      : undefined
                }
                sourceImageCount={
                  sourceFiles &&
                  (sketchTargets.length && allowAdditionalImages && sketchIndex === undefined
                    ? sourceFiles.length + 1
                    : sourceFiles.length)
                }
              />
            ) : kind === 'video' && (activeTool === 'stills' || (recipe.stills && !sequencePreview)) ? (
              <>
                {activeTool === 'stills' && !recipe.stills && source ? (
                  <StudioButton onClick={() => change({ ...recipe, stills: [], fps: recipe.fps ?? 24 })}>
                    Start a sequence from stills
                  </StudioButton>
                ) : (
                  <StillSequence recipe={recipe} change={change} draw={() => setDrawingFrame(true)} />
                )}
                {drawingFrame && (
                  <SourceEditor
                    kind="image"
                    file={null}
                    onClose={() => setDrawingFrame(false)}
                    onApply={(path) => {
                      change({
                        ...recipe,
                        stills: [
                          ...recipe.stills!,
                          { file: path, frames: recipe.fps ?? 24, name: 'Sketch ' + (recipe.stills!.length + 1) },
                        ],
                      });
                    }}
                  />
                )}
                {sequencePreview?.key === sequenceKey(recipe) && (
                  <TimedEditor
                    owner={owner}
                    destination={destination?.bindings[0]?.target}
                    activeTool={activeTool}
                    source={sequencePreview.path}
                    recipe={recipe}
                    change={change}
                  />
                )}
              </>
            ) : (
              <TimedEditor
                owner={owner}
                destination={destination?.bindings[0]?.target}
                activeTool={activeTool}
                source={sequencePreview?.key === sequenceKey(recipe) ? sequencePreview.path : source}
                recipe={recipe}
                change={change}
              />
            )}
          </div>
        </fieldset>
      )}
    </ModiffDialog>
  );
  return <SourceImportContext.Provider value={markImport}>{dialog}</SourceImportContext.Provider>;
}
