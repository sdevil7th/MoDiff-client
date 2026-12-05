import { useEffect, useRef, useState } from 'react';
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
  onClose,
  onApply,
}: {
  kind: Kind | 'record';
  file: string | null;
  requestedOutput?: RequestedOutput;
  sourceFiles?: string[];
  allowAdditionalImages?: boolean;
  onClose: () => void;
  onApply: (file: string, revision?: Revision, sketchIndex?: number) => void;
}) {
  const [context] = useState(captureWorkflowOperationContext);
  const sketchTargets = kind === 'image' && !file ? (sourceFiles ?? []) : [];
  const [sketchIndex, setSketchIndex] = useState<number | undefined>(() =>
    sketchTargets.length === 1 ? 0 : undefined,
  );
  const [source, setSource] = useState(file);
  const [recipe, setRecipe] = useState<Recipe>(() =>
    prepareRequestedOutput(
      {
        ...newRecipe(kind === 'record' ? 'audio' : kind),
        ...(kind === 'video' && !file ? { stills: [], fps: 24 } : {}),
      },
      requestedOutput,
    ),
  );
  const [drawingFrame, setDrawingFrame] = useState(false);
  const [sequencePreview, setSequencePreview] = useState<{ key: string; path: string } | null>(null);
  const sequenceKey = (r: Recipe) => JSON.stringify([r.fps, r.stills]);
  const [past, setPast] = useState<Recipe[]>([]),
    [future, setFuture] = useState<Recipe[]>([]);
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [ready, setReady] = useState(false);
  const cancel = useRef<AbortController | null>(null);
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
          if (revision.recipe.stills && revision.source)
            setSequencePreview({ key: sequenceKey(revision.recipe), path: revision.source });
          setReady(true);
        })
        .catch((e) => {
          if (!c.signal.aborted) setError(e.message);
        });
    return () => c.abort();
  }, [file, kind, requestedOutput]);
  const change = (next: Recipe) => {
    setPast((items) => [...items.slice(-39), recipe]);
    setFuture([]);
    setRecipe(next);
  };
  function commit(next: string, revision?: Revision) {
    if (cancel.current?.signal.aborted) return;
    assertWorkflowOperationContext(context, { includeForm: false });
    onApply(next, revision, sketchIndex);
    onClose();
  }
  async function apply(listen = false) {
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
        body: JSON.stringify({ source, recipe }),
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
  return (
    <ModiffDialog
      open
      title={title}
      onClose={onClose}
      panelClassName="max-w-5xl"
      testId="source-editor"
      footer={
        <>
          <StudioButton onClick={onClose}>Cancel</StudioButton>
          {kind !== 'record' && (
            <>
              <StudioButton
                disabled={busy || !past.length}
                onClick={() => {
                  setFuture([recipe, ...future]);
                  setRecipe(past[past.length - 1]!);
                  setPast(past.slice(0, -1));
                }}
              >
                Undo
              </StudioButton>
              <StudioButton
                disabled={busy || !future.length}
                onClick={() => {
                  setPast([...past, recipe]);
                  setRecipe(future[0]!);
                  setFuture(future.slice(1));
                }}
              >
                Redo
              </StudioButton>
              {(kind === 'audio' || kind === 'video') && (
                <StudioButton
                  disabled={!ready || busy || emptySequence || audition?.recipe === recipe}
                  onClick={() => void apply(true)}
                >
                  Preview edit
                </StudioButton>
              )}
              <StudioButton tone="primary" disabled={!ready || busy || emptySequence} onClick={() => void apply()}>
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
            <audio
              aria-label="Edited result"
              controls
              className="w-full"
              src={config.serverAddress + '/file?file=' + encodeURIComponent(audition.revision.file)}
            />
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
        <fieldset disabled={busy} className="min-w-0">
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
              source={source}
              recipe={recipe}
              change={change}
              initialTool={requestedOutput === 'mask' ? 'region' : requestedOutput === 'guide' ? 'guide' : undefined}
              sourceImageCount={
                sourceFiles &&
                (sketchTargets.length && allowAdditionalImages && sketchIndex === undefined
                  ? sourceFiles.length + 1
                  : sourceFiles.length)
              }
            />
          ) : recipe.stills ? (
            <>
              <StillSequence recipe={recipe} change={change} draw={() => setDrawingFrame(true)} />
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
                <TimedEditor source={sequencePreview.path} recipe={recipe} change={change} />
              )}
            </>
          ) : (
            <TimedEditor source={source} recipe={recipe} change={change} />
          )}
        </fieldset>
      )}
    </ModiffDialog>
  );
}
