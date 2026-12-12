import { lazy, Suspense, useEffect, useRef, useState, type PointerEvent } from 'react';
import config from '../../../app.config';
import { ModiffCheckbox, ModiffDisclosure, ModiffFieldShell, ModiffInput, StudioButton } from '../../ui';
import { Choice, Numeric } from './Fields';
import { ImportAsset } from './ImportAsset';
import { useSourceImport } from './sourceImport';
import { ImageComparison } from './ImageComparison';
import { useImagePreview } from './imageGuidancePreview';
import { edges, handEdges, initialCoordinates, jointNames, newLandmarks, readPose, type JointGroup } from './imagePose';
import type { EditorProps, Recipe } from './types';
import { matchingDepth } from './depthResult';
import { captureWorkflowOperationContext, useStudioStore } from '../../stores/useStudioStore';
import type { fileBrowserParams } from '../../stores/useSettingsStore';
import { openSourceDepthWorkflow } from './openSourceDepthWorkflow';

const FileBrowserDialog = lazy(() => import('../FileBrowserDialog'));

const boxClass = 'grid min-w-0 items-start gap-4 md:grid-cols-[minmax(0,1fr)_14rem] lg:grid-cols-[minmax(0,1fr)_16rem]';
const previewStyle = 'mx-auto block h-[46vh] w-full rounded-modiff-panel bg-modiff-bg object-contain';
type MediaItem = { file: string; name: string };
type Control = NonNullable<Recipe['controlStack']>[number];

export function ImageSetEditor({ recipe, change, source, mode }: EditorProps & { mode: 'reference' | 'stack' }) {
  const controls = mode === 'stack';
  const items = controls ? (recipe.controlStack ?? []) : (recipe.references ?? []);
  const [selection, setSelection] = useState(0);
  const index = Math.min(selection, items.length - 1);
  const selected = items[index];
  const [error, setError] = useState('');
  function save(values: MediaItem[]) {
    change(controls ? { ...recipe, controlStack: values as Control[] } : { ...recipe, references: values });
  }
  function replace(value: MediaItem) {
    save(items.map((item, i) => (i === index ? value : item)));
  }
  function move(to: number) {
    if (!selected || to < 0 || to >= items.length) return;
    const copy = [...items];
    copy.splice(index, 1);
    copy.splice(to, 0, selected);
    save(copy);
    setSelection(to);
  }
  const control = controls ? (selected as Control | undefined) : undefined;
  const { picture, error: previewError } = useImagePreview(source, recipe, undefined, Boolean(control?.use));
  const preview = control?.use
    ? picture?.views[control.use]
    : selected?.file
      ? config.serverAddress + '/preview?file=' + encodeURIComponent(selected.file)
      : undefined;
  const available = {
    guide: recipe.guide !== 'none',
    depth: Boolean(recipe.depth),
    pose: Boolean(recipe.pose || recipe.poseSource),
  };
  return (
    <div className={boxClass}>
      <section className="min-w-0 space-y-2">
        {selected && preview ? (
          <img className={previewStyle} src={preview} alt={selected.name} />
        ) : (
          <p className="p-4 text-sm text-modiff-subtle-text">
            {controls
              ? 'Add a prepared guide for each ControlNet in the same order as its connected components.'
              : 'Add the reference pictures in the order the receiving model should read them.'}
          </p>
        )}
        <ol className="flex flex-wrap gap-1">
          {items.map((item, i) => (
            <li key={i}>
              <StudioButton tone={i === index ? 'primary' : 'secondary'} onClick={() => setSelection(i)}>
                {i + 1}. {item.name}
              </StudioButton>
            </li>
          ))}
        </ol>
      </section>
      <section className="grid min-w-0 content-start gap-3">
        {controls && items.length < 4 && (
          <div className="flex flex-wrap gap-1">
            {(['guide', 'depth', 'pose'] as const)
              .filter((key) => available[key])
              .map((key) => {
                const label = key === 'guide' ? 'Structure guide' : key === 'pose' ? 'Pose drawing' : 'Depth map';
                return (
                  <StudioButton
                    key={key}
                    onClick={() => {
                      save([
                        ...items,
                        { name: label, file: '', use: key, enabled: true, strength: 1, start: 0, end: 1 } as Control,
                      ]);
                      setSelection(items.length);
                    }}
                  >
                    Use {label.toLowerCase()}
                  </StudioButton>
                );
              })}
          </div>
        )}
        {!controls && source && items.length < 10 && (
          <StudioButton
            onClick={() => {
              save([...items, { file: source, name: 'Source image' }]);
              setSelection(items.length);
            }}
          >
            Use original image
          </StudioButton>
        )}
        {items.length < (controls ? 4 : 10) && (
          <ImportAsset
            kind="image"
            label={controls ? 'Add control image' : 'Add reference'}
            select={(file, name) => {
              save([
                ...items,
                controls ? ({ file, name, strength: 1, start: 0, end: 1, enabled: true } as Control) : { file, name },
              ]);
              setSelection(items.length);
            }}
          />
        )}
        {selected && (
          <>
            <ModiffFieldShell label="Name">
              <ModiffInput
                value={selected.name}
                maxLength={120}
                onChange={(e) => replace({ ...selected, name: e.target.value })}
              />
            </ModiffFieldShell>
            <div className="flex flex-wrap gap-1">
              <StudioButton disabled={index === 0} onClick={() => move(index - 1)}>
                Move earlier
              </StudioButton>
              <StudioButton disabled={index === items.length - 1} onClick={() => move(index + 1)}>
                Move later
              </StudioButton>
            </div>
            <ImportAsset
              kind="image"
              label={controls ? 'Replace guide' : 'Replace reference'}
              select={(file, name) =>
                replace(controls ? ({ ...control!, file, name, use: undefined } as Control) : { file, name })
              }
            />
            {control && (
              <>
                <ModiffCheckbox
                  label="Use this control"
                  checked={control.enabled}
                  onCheckedChange={(enabled) => replace({ ...control, enabled } as Control)}
                />
                {control.enabled && (
                  <>
                    <Numeric
                      label="Control strength"
                      value={control.strength}
                      max={2}
                      step={0.05}
                      change={(strength) => replace({ ...control, strength } as Control)}
                    />
                    {(['start', 'end'] as const).map((key) => (
                      <Numeric
                        key={key}
                        label={key === 'start' ? 'Sampling start' : 'Sampling end'}
                        value={control[key]}
                        max={1}
                        step={0.01}
                        change={(value) => {
                          if ((key === 'start' && value > control.end) || (key === 'end' && value < control.start)) {
                            setError('Sampling start must come before the end.');
                            return;
                          }
                          setError('');
                          replace({ ...control, [key]: value } as Control);
                        }}
                      />
                    ))}
                  </>
                )}
              </>
            )}
            <StudioButton onClick={() => save(items.filter((_, i) => i !== index))}>Remove selected</StudioButton>
          </>
        )}
        {(error || previewError) && <p role="alert">{error || previewError}</p>}
        <p className="text-sm text-modiff-subtle-text">
          {controls
            ? 'Connect the images, strengths, sampling starts and ends to their matching multi-control inputs. The loaded components determine how many images can be used.'
            : 'Connect Ordered references to a model that accepts multiple images. The order and number of references affect the result.'}
        </p>
      </section>
    </div>
  );
}

export function DepthEditor({
  recipe,
  source,
  change,
  onDepthWorkflowOpened,
  depthKey,
}: EditorProps & { onDepthWorkflowOpened?: () => void; depthKey?: string }) {
  const returnKey = depthKey ? JSON.stringify([captureWorkflowOperationContext().workflowTabId, depthKey]) : undefined;
  const saved = useStudioStore((state) => (returnKey ? matchingDepth(returnKey, state.outputs) : undefined));
  const { picture, error } = useImagePreview(source, recipe);
  const depth = recipe.depth;
  const [picker, setPicker] = useState<Omit<fileBrowserParams, 'fieldKey' | 'nodeId'>>();
  const [confirm, setConfirm] = useState(false);
  const [opening, setOpening] = useState(false);
  const [workflowError, setWorkflowError] = useState('');
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const choose = (file: string) => change({ ...recipe, depth: { file, low: 0, high: 1, invert: false } });
  async function openWorkflow() {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setOpening(true);
    setWorkflowError('');
    try {
      if (await openSourceDepthWorkflow(source, recipe, controller.signal, returnKey)) onDepthWorkflowOpened?.();
    } catch (cause) {
      if (!controller.signal.aborted)
        setWorkflowError(cause instanceof Error ? cause.message : 'Could not open the depth workflow.');
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setOpening(false);
    }
  }
  return (
    <div className={boxClass}>
      <div>
        {picture &&
          (picture.views.depth ? (
            <ImageComparison
              original={picture.views.canvas_image ?? picture.views.image}
              result={picture.views.canvas_depth ?? picture.views.depth}
              width={picture.width}
              height={picture.height}
              label="Depth"
              source={source}
              recipe={recipe}
              view="depth"
            />
          ) : (
            <img className={previewStyle} src={picture.views.image} alt="Source for prepared depth" />
          ))}
        {error && <p role="alert">{error}</p>}
      </div>
      <div className="grid min-w-0 content-start gap-3">
        {saved && saved !== depth?.file && (
          <StudioButton tone="primary" onClick={() => choose(saved)}>
            Use depth result
          </StudioButton>
        )}
        <ImportAsset label={depth ? 'Replace depth map' : 'Import depth map'} kind="image" select={choose} />
        <StudioButton
          onClick={() => {
            const { workflowTabId, canvasEpoch } = captureWorkflowOperationContext();
            setPicker({ workflowTabId, workflowCanvasEpoch: canvasEpoch, fileTypes: ['image'], path: '@data/images' });
          }}
        >
          Choose from saved images
        </StudioButton>
        {picker && (
          <Suspense fallback={null}>
            <FileBrowserDialog
              opener={picker}
              onClose={() => setPicker(undefined)}
              onSelect={([file]) => {
                if (file) choose(file);
              }}
            />
          </Suspense>
        )}
        <p className="text-sm text-modiff-subtle-text">
          Choose a grayscale map that matches the source or its expanded canvas.
        </p>
        {confirm ? (
          <div className="grid gap-2 rounded-modiff-panel border border-modiff-border p-2">
            <p className="text-sm">
              Open Predict Map in a new Custom tab with an editable copy. Press Run there.{' '}
              {returnKey ? 'Come back to Depth map and select Use depth result.' : 'Choose the saved PNG here.'}
            </p>
            <StudioButton tone="primary" disabled={opening} onClick={() => void openWorkflow()}>
              {opening ? 'Opening…' : 'Open with editable copy'}
            </StudioButton>
            <StudioButton
              disabled={opening}
              onClick={() => {
                setConfirm(false);
                setWorkflowError('');
              }}
            >
              Back
            </StudioButton>
          </div>
        ) : (
          <StudioButton onClick={() => setConfirm(true)}>Estimate with Predict Map</StudioButton>
        )}
        {workflowError && <p role="alert">{workflowError}</p>}
        {depth && (
          <>
            <Numeric
              label="Lower depth limit"
              value={depth.low}
              min={0}
              max={Math.max(0, depth.high - 0.01)}
              step={0.01}
              change={(low) => change({ ...recipe, depth: { ...depth, low } })}
            />
            <Numeric
              label="Upper depth limit"
              value={depth.high}
              min={Math.min(1, depth.low + 0.01)}
              max={1}
              step={0.01}
              change={(high) => change({ ...recipe, depth: { ...depth, high } })}
            />
            <ModiffCheckbox
              label="Invert depth"
              checked={depth.invert}
              onCheckedChange={(invert) => change({ ...recipe, depth: { ...depth, invert } })}
            />
            <p className="text-sm text-modiff-subtle-text">
              Prepared depth supplies relative grayscale values. The original depth file is retained for editing.
            </p>
            <StudioButton onClick={() => change({ ...recipe, depth: undefined })}>Remove depth map</StudioButton>
          </>
        )}
      </div>
    </div>
  );
}

export function PoseEditor({ recipe, source, change }: EditorProps) {
  const { picture, error } = useImagePreview(source, recipe);
  const fileImport = useSourceImport();
  const latest = useRef({ recipe, change });
  latest.current = { recipe, change };
  const [selected, setSelected] = useState(1);
  const [group, setGroup] = useState<JointGroup>('joints');
  const [importError, setImportError] = useState('');
  const [drag, setDrag] = useState<{ index: number; point: [number, number, boolean] }>();
  const [view, setView] = useState('overlay');
  const pose = recipe.pose;
  const joints = pose?.[group]?.map((point, i) => (i === drag?.index ? drag.point : point));
  const names =
    group === 'joints'
      ? jointNames
      : group === 'face'
        ? Array.from({ length: 68 }, (_, i) => 'Face landmark ' + (i + 1))
        : [
            'Wrist',
            ...['Thumb', 'Index', 'Middle', 'Ring', 'Little'].flatMap((digit) =>
              [1, 2, 3, 4].map((n) => digit + ' ' + n),
            ),
          ];
  const selectedJoint = joints?.[selected];
  function place(index: number, point: [number, number, boolean]) {
    if (!pose || !pose[group]) return;
    change({ ...recipe, pose: { ...pose, [group]: pose[group].map((joint, i) => (i === index ? point : joint)) } });
  }
  function position(e: PointerEvent<SVGSVGElement>): [number, number, boolean] {
    const matrix = e.currentTarget.getScreenCTM();
    if (!matrix || !picture) return [0.5, 0.5, true];
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
    return [Math.max(0, Math.min(1, p.x / picture.width)), Math.max(0, Math.min(1, p.y / picture.height)), true];
  }
  return (
    <div className={boxClass}>
      <div>
        {picture && (
          <svg
            className="mx-auto block max-h-[58vh] max-w-full touch-none bg-modiff-media-backdrop"
            viewBox={`0 0 ${picture.width} ${picture.height}`}
            aria-label="Place pose joints on the source image"
            role="img"
            onPointerMove={(e) => {
              if (drag && e.currentTarget.hasPointerCapture(e.pointerId)) setDrag({ ...drag, point: position(e) });
            }}
            onPointerUp={(e) => {
              if (drag) {
                place(drag.index, position(e));
                setDrag(undefined);
              }
            }}
            onPointerCancel={() => setDrag(undefined)}
          >
            {view === 'overlay' && (
              <image
                href={picture.views.canvas_image ?? picture.views.image}
                width={picture.width}
                height={picture.height}
              />
            )}
            {joints && (
              <>
                {(group === 'joints' ? edges : group === 'face' ? [] : handEdges).map(([a, b], i) => {
                  const p = joints[a!],
                    q = joints[b!];
                  return p?.[2] && q?.[2] ? (
                    <line
                      key={i}
                      x1={p[0] * picture.width}
                      y1={p[1] * picture.height}
                      x2={q[0] * picture.width}
                      y2={q[1] * picture.height}
                      stroke="var(--color-hf-yellow)"
                      strokeWidth={3}
                      vectorEffect="non-scaling-stroke"
                    />
                  ) : null;
                })}
                {joints.map(
                  (p, i) =>
                    p[2] && (
                      <circle
                        key={i}
                        cx={p[0] * picture.width}
                        cy={p[1] * picture.height}
                        r={Math.max(picture.width, picture.height) / (group === 'joints' ? 78 : 230)}
                        stroke="var(--color-modiff-bg)"
                        strokeWidth={2}
                        vectorEffect="non-scaling-stroke"
                        fill={i === selected ? 'var(--color-hf-yellow)' : 'white'}
                        onPointerDown={(e) => {
                          if (e.button !== 0) return;
                          e.currentTarget.ownerSVGElement?.setPointerCapture(e.pointerId);
                          setSelected(i);
                          setDrag({ index: i, point: p });
                        }}
                      >
                        <title>{names[i]}</title>
                      </circle>
                    ),
                )}
              </>
            )}
          </svg>
        )}
        {error && <p role="alert">{error}</p>}
        {recipe.poseSource && picture?.views.pose && (
          <ImageComparison
            original={picture.views.canvas_image ?? picture.views.image}
            result={picture.views.canvas_pose ?? picture.views.pose}
            width={picture.width}
            height={picture.height}
            label="Prepared pose"
            source={source}
            recipe={recipe}
            view="pose"
          />
        )}
      </div>
      <div className="grid min-w-0 content-start gap-3">
        <ImportAsset
          kind="image"
          label="Import prepared pose map"
          select={(poseSource) => change({ ...recipe, poseSource, pose: undefined })}
        />
        <ModiffFieldShell label="Import normalized pose JSON">
          <ModiffInput
            type="file"
            accept=".json,application/json"
            onChange={async (event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (!file) return;
              const request = fileImport.begin();
              try {
                if (file.size > 65536) throw new Error('Pose JSON must fit within 64 KiB.');
                const parsed = readPose(JSON.parse(await file.text()));
                if (request.signal.aborted) return;
                latest.current.change({ ...latest.current.recipe, pose: parsed, poseSource: undefined });
                setImportError('');
                setGroup('joints');
                setSelected(1);
                fileImport.finish(request);
              } catch (e) {
                if (!request.signal.aborted)
                  setImportError(e instanceof Error ? e.message : 'Could not open joint data.');
              }
            }}
          />
        </ModiffFieldShell>
        {importError && (
          <>
            <p role="alert">{importError}</p>
            <StudioButton
              onClick={() => {
                fileImport.clear();
                setImportError('');
              }}
            >
              Keep current pose
            </StudioButton>
          </>
        )}
        {!pose ? (
          <StudioButton
            onClick={() =>
              change({
                ...recipe,
                poseSource: undefined,
                pose: { schema: 'coco18', joints: initialCoordinates.map(([x, y]) => [x!, y!, true]) },
              })
            }
          >
            Add body pose
          </StudioButton>
        ) : (
          <>
            <Choice
              label="Landmark set"
              value={group}
              values={[
                ['joints', 'Body'],
                ['leftHand', 'Left hand'],
                ['rightHand', 'Right hand'],
                ['face', 'Face'],
              ]}
              change={(g) => {
                setGroup(g as JointGroup);
                setSelected(0);
                setDrag(undefined);
              }}
            />
            {group !== 'joints' && !pose[group] && (
              <StudioButton
                onClick={() => change({ ...recipe, pose: { ...pose, [group]: newLandmarks(pose, group) } })}
              >
                Add landmarks
              </StudioButton>
            )}
            <Choice
              label="Pose view"
              value={view}
              values={[
                ['overlay', 'Pose on source'],
                ['joints', 'Pose only'],
              ]}
              change={setView}
            />
            {joints && (
              <Choice
                label={group === 'joints' ? 'Body joint' : 'Landmark'}
                value={String(selected)}
                values={names.map((name, i) => [String(i), name])}
                change={(s) => setSelected(Number(s))}
              />
            )}
            {selectedJoint && (
              <>
                <ModiffCheckbox
                  label="Visible joint"
                  checked={selectedJoint[2]}
                  onCheckedChange={(on) => place(selected, [selectedJoint[0], selectedJoint[1], on])}
                />
                <Numeric
                  label="Horizontal position (%)"
                  value={Math.round(selectedJoint[0] * 100)}
                  max={100}
                  change={(v) => place(selected, [v / 100, selectedJoint[1], selectedJoint[2]])}
                />
                <Numeric
                  label="Vertical position (%)"
                  value={Math.round(selectedJoint[1] * 100)}
                  max={100}
                  change={(v) => place(selected, [selectedJoint[0], v / 100, selectedJoint[2]])}
                />
              </>
            )}
            {picture?.views.pose && (
              <ModiffDisclosure label="View rendered pose map">
                <img className={previewStyle} alt="Exported colour pose guide" src={picture.views.pose} />
              </ModiffDisclosure>
            )}
            <StudioButton onClick={() => change({ ...recipe, pose: undefined })}>Remove body pose</StudioButton>
          </>
        )}
        <p className="text-sm text-modiff-subtle-text">
          Place body joints manually. A hidden joint removes its connected limbs. Apply exposes the colour drawing and
          normalized COCO-18 coordinates.
        </p>
      </div>
    </div>
  );
}
