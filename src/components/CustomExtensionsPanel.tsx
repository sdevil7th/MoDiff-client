import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import { Code2, Download, FlaskConical, SlidersHorizontal, Play } from 'lucide-react';
import { useNodesStore } from '../stores/useNodeStore';
import { useFlowStore } from '../stores/useFlowStore';
import { useStudioStore } from '../stores/useStudioStore';
import { createNodeFromRegistry } from '../workflow/nodeFactory';
import { collisionFreeInsertPosition } from '../workflow/insertionPosition';
import { prepareWorkflowForManualInsertion } from '../studio/manualGraphInsertion';
import { type ExtensionImport, type ExtensionSource } from '../studio/customExtensions';
import { starters, initialSamples, type Samples } from '../studio/customStarters';
import {
  reviewSource,
  retire,
  pollTest,
  stopTest,
  postSource,
  type Review,
  type Report,
  type Definition,
} from '../studio/customWorkspace';
import { ModiffButton as Button, ModiffSearchInput, ModiffSelect } from '../ui';
import { formatRequestError } from '../utils/requestJson';
import ExtensionSourceForm from './ExtensionSourceForm';
import { CodeEditor, DraftCard, TestReport } from './CustomDraft';
import { ReviewDetails } from './CustomSourceReview';

const pages = [
  ['Create', Code2],
  ['Import', Download],
  ['Test', FlaskConical],
  ['Manage', SlidersHorizontal],
] as const;
type Page = (typeof pages)[number][0];
export type WorkspaceProps = {
  initialKind?: ExtensionSource['kind'];
  initialView?: 'add' | 'manage' | 'import';
  initialSource?: ExtensionImport;
  initialName?: string;
  recoverAction?: string;
  onPlace?: (key: string) => void;
  onClose?: () => void;
  reportBusy?: (busy: boolean) => void;
  closeGuard?: MutableRefObject<() => boolean>;
};

function placeAtViewport(key: string) {
  const flow = useFlowStore.getState();
  const { x, y, zoom } = flow.viewport;
  const pos = collisionFreeInsertPosition({ x: (240 - x) / zoom, y: (140 - y) / zoom }, flow.nodes, {
    width: 360,
    height: 420,
  });
  const node = createNodeFromRegistry(key, useNodesStore.getState().nodesRegistry, pos);
  if (!node) throw new Error('Refresh the library before placing this action.');
  prepareWorkflowForManualInsertion();
  flow.addNode({ ...node, selected: true });
}

export default function CustomExtensionsPanel({
  initialKind = 'local',
  initialView,
  initialSource,
  initialName,
  recoverAction,
  onClose,
  onPlace = placeAtViewport,
  reportBusy,
  closeGuard,
}: WorkspaceProps) {
  const start =
    initialView === 'manage'
      ? 'Manage'
      : initialSource || initialView === 'import' || initialKind !== 'local'
        ? 'Import'
        : 'Create';
  const [tab, setTab] = useState<Page>(start);
  const [origin, setOrigin] = useState<Page>(start);
  const [starter, setStarter] = useState(starters[0]!);
  const [code, setCode] = useState(starter.content);
  const [name, setName] = useState(starter.name);
  const [review, setReview] = useState<Review>();
  const [lastValid, setLastValid] = useState<Definition>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [action, setAction] = useState('');
  const [checking, setChecking] = useState(false);
  const [report, setReport] = useState<Report>();
  const [stale, setStale] = useState(false);
  const [samples, setSamples] = useState<Samples>({});
  const [running, setRunning] = useState('');
  const [queued, setQueued] = useState(false);
  const [selected, setSelected] = useState(initialName ?? '');
  const [placed, setPlaced] = useState(false);
  const [fromDraft, setFromDraft] = useState(false);
  const [saved, setSaved] = useState(false);
  const [target] = useState(() => useStudioStore.getState().activeWorkflowTabId);
  const modules = useNodesStore((s) => s.customModules);
  const [dropped, setDropped] = useState(initialSource);
  const [importSource, setImportSource] = useState<ExtensionImport | undefined>(initialSource);
  const request = useRef<AbortController | null>(null);
  const token = useRef<string | undefined>(undefined);
  const dirty = !saved && (code !== starter.content || name !== starter.name || !starter.name);
  const item = review?.module;
  const entries = Object.entries(item?.preview?.nodes ?? {});
  const node: Definition | undefined = item?.preview?.nodes[action];
  const recovering = Boolean(
    recoverAction && initialName && (tab === 'Import' || (tab === 'Test' && origin === 'Import')),
  );
  const mismatch =
    recovering &&
    item &&
    (item.name !== initialName || !Object.prototype.hasOwnProperty.call(item.preview?.nodes ?? {}, recoverAction!));
  // A portable workflow can point at an unrelated package with the same name.
  // Check every saved socket on this canvas before offering a recovery.
  const graph = useFlowStore((s) => s.nodes);
  const incompatible =
    recovering &&
    item &&
    !mismatch &&
    graph.some((n) => {
      if (n.data.module !== item.moduleKey) return false;
      const candidate = item.preview?.nodes[n.data.action];
      if (!candidate) return true;
      return Object.entries(n.data.params ?? {}).some(([key, field]) => {
        if (field.display !== 'input' && field.display !== 'output' && !field.isInput) return false;
        const current = candidate.params[key];
        return (
          !current || current.display !== field.display || JSON.stringify(current.type) !== JSON.stringify(field.type)
        );
      });
    });
  const blocked =
    !item?.codeHash ||
    !!mismatch ||
    !!incompatible ||
    checking ||
    busy ||
    !!running ||
    !!review?.conflicts.length ||
    item?.dependencies.some((dep) => dep.status !== 'satisfied');
  const backend = review?.backend;
  const permission =
    'Only enable trusted Python. It runs with your account’s permissions on ' + (backend || 'the backend') + '.';
  const clear = useCallback(() => {
    request.current?.abort();
    retire(token.current);
    token.current = undefined;
    setReview(undefined);
    setChecking(false);
    setError('');
    setNotice('');
    setStale(true);
  }, []);
  const inspect = useCallback(
    async (input: ExtensionImport | string, preserve = false) => {
      clear();
      const ctrl = new AbortController();
      request.current = ctrl;
      setChecking(true);
      try {
        const data = await reviewSource(input, ctrl.signal);
        if (ctrl.signal.aborted) {
          retire(data.token);
          return;
        }
        token.current = data.token;
        setReview(data);
        const names = Object.keys(data.module.preview?.nodes ?? {});
        if (!preserve) {
          const key =
            recoverAction && names.includes(recoverAction) ? recoverAction : names.length === 1 ? names[0]! : '';
          const definition = data.module.preview?.nodes[key];
          setAction(key);
          setLastValid(definition);
          setSamples(initialSamples(definition));
          setReport(undefined);
        }
      } catch (e) {
        if (!ctrl.signal.aborted) setError(formatRequestError(e, 'Could not review this source.'));
      } finally {
        if (!ctrl.signal.aborted) setChecking(false);
      }
    },
    [clear, recoverAction],
  );
  useEffect(
    () => () => {
      request.current?.abort();
      retire(token.current);
    },
    [],
  );
  useEffect(() => {
    void useNodesStore.getState().fetchCustomModules();
  }, []);
  useEffect(() => {
    if (!closeGuard) return;
    closeGuard.current = () =>
      !busy &&
      (!running || window.confirm('This test will keep running in the queue. Close the workspace?')) &&
      (!dirty || window.confirm('Discard your unsaved Python draft?'));
  }, [dirty, closeGuard, busy, running]);
  useEffect(() => {
    if (tab !== 'Create' || saved) return;
    const timer = setTimeout(
      () =>
        void inspect(
          starter.name === 'ModularPrompt'
            ? { kind: 'local', name, source: 'examples/custom_nodes/ModularPrompt' }
            : { kind: 'file', name, content: code },
        ),
      350,
    );
    return () => clearTimeout(timer);
  }, [tab, name, code, starter, saved, inspect]);
  useEffect(() => {
    if (tab === 'Import' && dropped && !fromDraft && !review && !checking && !error) void inspect(dropped);
  }, [dropped, inspect, tab, fromDraft, review, checking, error]);
  const currentName = selected || modules[0]?.name || '';
  useEffect(() => {
    if (tab === 'Manage' && currentName) void inspect(currentName);
  }, [tab, currentName, inspect]);
  useEffect(() => {
    if (!running) return;
    let closed = false;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const { task, sample } = await pollTest(running);
        if (closed) return;
        setQueued(task.status === 'queued');
        if (['failed', 'completed', 'cancelled', 'error', 'succeeded'].includes(task.status)) {
          setReport(
            task.status === 'cancelled'
              ? { message: 'Test cancelled.' }
              : (sample ?? { message: task.message || 'No result was returned.' }),
          );
          setRunning('');
          setNotice('');
          return;
        }
        setNotice('Test ' + task.status + ' · ' + running);
      } catch (e) {
        if (!closed) setNotice('Reconnecting to the same task · ' + formatRequestError(e, 'Backend unavailable'));
      }
      if (!closed) timer = setTimeout(() => void poll(), 800);
    }
    void poll();
    return () => {
      closed = true;
      clearTimeout(timer);
    };
  }, [running]);

  function changePage(page: Page) {
    if (page === tab) return;
    if (page === 'Test') {
      if (!review || !node || checking) return;
      setOrigin(tab);
      setTab('Test');
      return;
    }
    if (tab === 'Test' && page === origin) {
      setTab(page);
      return;
    }
    clear();
    setFromDraft(false);
    setLastValid(undefined);
    setReport(undefined);
    setTab(page);
    if (page === 'Create') setSaved(false);
  }
  function changeStarter(id: string) {
    if (dirty && !window.confirm('Discard the current draft and start again?')) return;
    const example = starters.find((s) => s.name === id) ?? starter;
    clear();
    setStarter(example);
    setCode(example.content);
    setName(example.name);
    setSaved(false);
  }
  function changeCode(value: string) {
    if (saved && item?.name === name) setName(name.slice(0, 60) + 'Copy');
    setCode(value);
    setSaved(false);
    clear();
  }
  function choose(key: string) {
    setAction(key);
    setSamples(initialSamples(item?.preview?.nodes[key]));
    setReport(undefined);
  }
  function place(moduleKey: string) {
    if (useStudioStore.getState().activeWorkflowTabId !== target)
      throw new Error('The workflow changed. Your node is in the library. Return to the original tab to place it.');
    if (!useNodesStore.getState().nodesRegistry[moduleKey + '.' + action])
      throw new Error('Action unavailable. Recheck it in Manage.');
    onPlace(moduleKey + '.' + action);
    setPlaced(true);
    onClose?.();
  }
  async function perform(job: () => Promise<void>) {
    setBusy(true);
    reportBusy?.(true);
    setError('');
    setNotice('');
    try {
      await job();
    } catch (e) {
      setError(formatRequestError(e, 'Check the installed copy in Manage before retrying.'));
    } finally {
      setBusy(false);
      reportBusy?.(false);
    }
  }
  async function activate(intent: 'library' | 'place' | 'test' | 'load') {
    if (!review || !item?.codeHash || blocked || (!action && (intent === 'place' || intent === 'test'))) return;
    const hash = item.codeHash;
    const store = useNodesStore.getState();
    await perform(async () => {
      if (review.token) {
        await store.activateCustomModule(review.token, hash);
        token.current = undefined;
        if (fromDraft || tab === 'Create' || (tab === 'Test' && origin === 'Create')) setSaved(true);
      } else if (intent === 'load' || !item.enabled) {
        await store.setCustomModuleEnabled(item.name, true, hash);
      }
      if (intent === 'place') {
        place(item.moduleKey);
        return;
      }
      await inspect(item.name, true);
      if (intent === 'test') {
        setReport(undefined);
        setStale(false);
        const data = await postSource<{ task_id: string }>('test', {
          name: item.name,
          action,
          codeHash: hash,
          values: samples,
        });
        setRunning(data.task_id);
        setQueued(true);
      } else setNotice(item.name + ' is available in Custom nodes.');
    });
  }
  async function manage(intent: 'restore' | 'disable') {
    if (!item) return;
    if (
      intent === 'restore' &&
      !window.confirm(
        'Replace the edited files with the last approved copy? The node will stay disabled until you load it.',
      )
    )
      return;
    await perform(async () => {
      const store = useNodesStore.getState();
      if (intent === 'disable') await store.setCustomModuleEnabled(item.name, false);
      else {
        await postSource(encodeURIComponent(item.name) + '/restore', {
          confirm: true,
          codeHash: item.codeHash,
          approvedHash: item.approvedHash,
        });
        await Promise.all([store.fetchNodes(), store.fetchCustomModules()]);
      }
      await inspect(item.name);
      setNotice(
        intent === 'disable'
          ? 'Disabled. Files and wires are preserved. Restart to clear Python side effects.'
          : 'Restored. Review before loading.',
      );
    });
  }

  function copyDraft() {
    if (!review?.source['main.py'] || !item || (dirty && !window.confirm('Replace your current draft?'))) return;
    clear();
    setFromDraft(false);
    setTab('Create');
    setSaved(false);
    setStarter({ label: 'Editable copy', name: '', content: review.source['main.py'] });
    setName(item.name.slice(0, 60) + 'Copy');
    setCode(review.source['main.py']);
  }
  const picker = entries.length > 1 && (
    <div className="p-2">
      <ModiffSelect
        aria-label="Action to place"
        value={action}
        onValueChange={choose}
        options={[
          { value: '', label: 'Choose a node to place', disabled: true },
          ...entries.map(([key, d]) => ({ value: key, label: d.label + ' · ' + key })),
        ]}
      />
    </div>
  );
  const visible = modules.filter((x) =>
    (
      x.name +
      ' ' +
      x.status +
      ' ' +
      Object.values(x.preview?.nodes ?? {})
        .map((n) => n.label)
        .join(' ')
    )
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );
  const shown = node ?? (!review ? lastValid : undefined);
  const testOK = item?.runtimeRole === 'data';
  const preview = shown ? (
    <DraftCard
      node={shown}
      values={samples}
      testing={tab === 'Test'}
      onChange={(values) => {
        setSamples(values);
        setStale(true);
      }}
    />
  ) : (
    <p className="p-4 text-modiff-subtle-text">
      {checking
        ? 'Checking…'
        : entries.length > 1
          ? 'Choose an action to see its ports.'
          : 'A valid declaration will appear here.'}
    </p>
  );
  const locked = !!running || busy;
  return (
    <section
      className="flex h-[min(74dvh,720px)] min-h-96 min-w-0 flex-col bg-modiff-surface text-xs text-modiff-text"
      aria-label="Custom nodes"
      data-testid="custom-extensions-panel"
    >
      <div
        className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-modiff-border bg-modiff-panel px-2"
        role="group"
        aria-label="Custom node actions"
      >
        {pages.map(([page, Icon]) => (
          <Button
            key={page}
            tone="ghost"
            disabled={locked || (page === 'Test' && (!node || checking))}
            aria-pressed={tab === page}
            className="shrink-0 !rounded-none !border-b-2 aria-pressed:!border-b-hf-yellow aria-pressed:text-hf-yellow"
            icon={<Icon size={15} />}
            onClick={() => changePage(page)}
          >
            {page}
          </Button>
        ))}
        <span className="ml-auto hidden truncate pr-2 text-modiff-subtle-text sm:block">{backend}</span>
      </div>
      <div
        className={
          'grid min-h-0 flex-1 grid-cols-1 overflow-auto md:overflow-hidden ' +
          (tab === 'Manage'
            ? 'md:grid-cols-[31%_69%]'
            : tab === 'Create'
              ? 'md:grid-cols-[57%_43%]'
              : 'md:grid-cols-[44%_56%]')
        }
      >
        <div className="min-h-72 min-w-0 overflow-auto border-r border-modiff-border md:min-h-0">
          {tab === 'Create' ? (
            <CodeEditor
              starter={starter.name}
              choose={changeStarter}
              reset={() => changeStarter(starter.name)}
              dirty={dirty}
              name={name}
              setName={(v) => {
                clear();
                setSaved(false);
                setName(v);
              }}
              code={code}
              update={changeCode}
            />
          ) : tab === 'Test' ? (
            preview
          ) : tab === 'Import' ? (
            <div className="space-y-3 p-4">
              {fromDraft ? (
                <div className="space-y-2">
                  <strong>{name}.py · Current draft</strong>
                  <p>Check the source and ports before enabling this copy.</p>
                  <Button onClick={() => changePage('Create')}>Back to editor</Button>
                </div>
              ) : dropped ? (
                <>
                  <p className="text-sm font-semibold">{dropped.name}.py · dropped file</p>
                  <Button
                    onClick={() => {
                      setDropped(undefined);
                      setImportSource(undefined);
                      clear();
                    }}
                  >
                    Choose another source
                  </Button>
                </>
              ) : (
                <ExtensionSourceForm
                  initialKind={initialKind}
                  initialName={initialName}
                  busy={busy || checking}
                  onEdit={() => {
                    clear();
                    setImportSource(undefined);
                  }}
                  onAdd={async (source) => {
                    setImportSource(source);
                    await inspect(source);
                  }}
                />
              )}
              {recovering && (
                <p>
                  To restore this workflow, use the exact module name <strong>{initialName}</strong>. No code is loaded
                  from the graph.
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-2 p-3">
              <ModiffSearchInput
                aria-label="Find a custom node"
                placeholder="Find a custom node"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onClear={() => setSearch('')}
              />
              {visible.map((x) => (
                <Button
                  fullWidth
                  key={x.name}
                  disabled={locked}
                  className="!h-auto !justify-start !py-2 text-left aria-pressed:border-hf-yellow"
                  aria-pressed={currentName === x.name}
                  onClick={() => {
                    setSelected(x.name);
                    if (currentName === x.name) void inspect(x.name);
                    else clear();
                  }}
                >
                  <span className="grid min-w-0 gap-1">
                    <strong className="break-all">{Object.values(x.preview?.nodes ?? {})[0]?.label || x.name}</strong>
                    <span className="break-all font-normal text-modiff-subtle-text">
                      {x.name} · {x.status}
                    </span>
                  </span>
                </Button>
              ))}
              {!visible.length && <p className="p-2">No matching custom nodes.</p>}
              <Button
                size="compact"
                disabled={locked}
                onClick={() =>
                  void perform(async () => {
                    await useNodesStore.getState().refreshCustomModules();
                    if (currentName) await inspect(currentName);
                  })
                }
              >
                Recheck
              </Button>
            </div>
          )}
        </div>
        <div className="flex min-h-72 min-w-0 flex-col overflow-auto md:min-h-0">
          {tab !== 'Test' && picker}
          {tab === 'Create' ? (
            <div className="min-h-0 flex-1">{preview}</div>
          ) : tab === 'Test' ? (
            <div>
              {review && !item?.enabled && <ReviewDetails review={review} />}
              {!testOK && (
                <p className="p-4 text-hf-yellow">
                  Connect a reviewed owner in Model Setup and test this action in its workflow. This test never starts a
                  model.
                </p>
              )}
              <TestReport report={report} stale={stale} />
            </div>
          ) : review ? (
            <div>
              <ReviewDetails review={review} manage={tab === 'Manage'} />
              {node && <div className="h-96">{preview}</div>}
            </div>
          ) : (
            <p className="p-6 text-sm text-modiff-subtle-text">
              {checking
                ? 'Inspecting source…'
                : tab === 'Manage'
                  ? 'Choose an installed copy.'
                  : 'Inspect source files and requirements here. Nothing runs during review.'}
            </p>
          )}
        </div>
      </div>
      <footer className="flex max-h-[29dvh] shrink-0 flex-wrap items-center gap-2 overflow-y-auto border-t border-modiff-border bg-modiff-panel p-3">
        <div className="min-w-48 flex-1 break-words" aria-live="polite">
          {incompatible && (
            <p role="alert" className="text-modiff-invalid">
              This source changes a saved port. Choose a matching version to keep the wires.
            </p>
          )}
          {mismatch && (
            <p role="alert" className="text-modiff-invalid">
              Choose the source that defines {initialName} · {recoverAction}.
            </p>
          )}
          {error && (
            <p className="text-modiff-invalid" role="alert">
              {error}
              {lastValid && !review && tab === 'Create' ? ' · Showing last valid preview.' : ''}
            </p>
          )}
          {notice && <p className="text-modiff-green">{notice}</p>}
          <p className="text-modiff-subtle-text">
            {checking
              ? 'Inspecting without execution…'
              : tab === 'Create' && !item?.enabled
                ? 'Draft only. Check the card, then review or test.'
                : item?.enabled && !['Manage'].includes(tab)
                  ? 'Ready to use · ' + item.name
                  : permission}
          </p>
        </div>
        {tab === 'Manage' && item && (
          <>
            {review?.source['main.py'] && (
              <Button size="compact" disabled={locked} onClick={copyDraft}>
                Edit a copy
              </Button>
            )}
            {item.canDisable && (
              <Button size="compact" disabled={locked} onClick={() => void manage('disable')}>
                Disable
              </Button>
            )}
            {review?.canRestore && (
              <Button size="compact" disabled={locked} onClick={() => void manage('restore')}>
                Restore approved copy
              </Button>
            )}
            <Button tone="primary" disabled={blocked} onClick={() => void activate('load')}>
              {item.enabled || item.status === 'changed' ? 'Reload' : 'Load'}
            </Button>
          </>
        )}
        {tab === 'Create' && !item?.enabled && (
          <>
            <Button
              disabled={blocked}
              onClick={() => {
                setFromDraft(true);
                setTab('Import');
              }}
            >
              Review and add
            </Button>
            <Button
              tone="primary"
              icon={<Play size={15} />}
              disabled={blocked || !action}
              onClick={() => changePage('Test')}
            >
              Test node
            </Button>
          </>
        )}
        {tab === 'Import' && (
          <>
            {onClose && (
              <Button
                disabled={locked}
                onClick={() => {
                  if (!closeGuard || closeGuard.current()) onClose();
                }}
              >
                Cancel
              </Button>
            )}
            {!fromDraft && importSource && error && (
              <Button disabled={locked} onClick={() => void inspect(importSource)}>
                Recheck
              </Button>
            )}
            {!item?.enabled && (
              <Button disabled={blocked} onClick={() => void activate('library')}>
                {recovering ? 'Enable and restore' : 'Enable in library'}
              </Button>
            )}
          </>
        )}
        {tab === 'Test' &&
          (running ? (
            <Button
              onClick={() =>
                void perform(async () => {
                  await stopTest(running, queued);
                  setNotice('Waiting for cancellation…');
                })
              }
            >
              Stop test
            </Button>
          ) : (
            <Button
              disabled={blocked || !testOK}
              tone="primary"
              icon={<FlaskConical size={15} />}
              onClick={() => void activate('test')}
            >
              {item?.enabled ? 'Run test' : 'Enable and test'}
            </Button>
          ))}
        {tab !== 'Manage' && !recovering && (tab === 'Import' || item?.enabled) && (
          <Button
            tone={tab === 'Test' ? 'secondary' : 'primary'}
            disabled={blocked || !action || placed}
            onClick={() => void activate('place')}
          >
            {item?.enabled ? 'Place on canvas' : 'Enable and place'}
          </Button>
        )}
      </footer>
    </section>
  );
}
