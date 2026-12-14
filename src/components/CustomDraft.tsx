import { useRef, useState } from 'react';
import { FileDown, Copy, RotateCcw, Cable, CircleHelp } from 'lucide-react';
import {
  ModiffButton as Button,
  ModiffInput,
  ModiffTextarea,
  ModiffFieldShell,
  ModiffSelect,
  ModiffSwitch,
  ModiffIconButton,
  CustomNodeFrame,
  CustomNodeHeaderFrame,
  ModiffDisclosure,
} from '../ui';
import { starters } from '../studio/customStarters';
import type { Definition, Report } from '../studio/customWorkspace';

export function CodeEditor({
  code,
  name,
  setName,
  update,
  starter,
  reset,
  choose,
  dirty,
}: {
  code: string;
  name: string;
  setName: (v: string) => void;
  update: (v: string) => void;
  starter: string;
  reset: () => void;
  choose: (id: string) => void;
  dirty: boolean;
}) {
  const [plain, setPlain] = useState(false);
  const [notice, setNotice] = useState('');
  const color = useRef<HTMLPreElement>(null);
  const lines = useRef<HTMLPreElement>(null);
  const highlighted = !plain && code.length < 60000;
  function download() {
    const link = document.createElement('a');
    link.download = name + '.py';
    link.href = URL.createObjectURL(new Blob([code], { type: 'text/x-python' }));
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  return (
    <div className="flex h-full min-h-80 flex-col bg-modiff-bg">
      <div className="flex flex-wrap items-center gap-2 border-b border-modiff-border bg-modiff-surface p-2">
        <div className="min-w-36 flex-1">
          <ModiffSelect
            aria-label="Starter"
            value={starter}
            onValueChange={choose}
            options={[
              ...starters.map((s) => ({ label: s.label, value: s.name })),
              ...(!starter ? [{ label: 'Editable copy', value: '' }] : []),
            ]}
          />
        </div>
        <div className="w-36">
          <ModiffInput
            aria-label="Module name"
            title="Module name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <ModiffIconButton label="Reset draft" onClick={reset}>
          <RotateCcw size={15} />
        </ModiffIconButton>
        <ModiffIconButton
          label="Copy Python"
          disabled={starter === 'ModularPrompt'}
          onClick={() =>
            void navigator.clipboard.writeText(code).then(
              () => setNotice('Copied'),
              () => setNotice('Select the code to copy it.'),
            )
          }
        >
          <Copy size={15} />
        </ModiffIconButton>
        <ModiffIconButton label="Download Python" disabled={starter === 'ModularPrompt'} onClick={download}>
          <FileDown size={15} />
        </ModiffIconButton>
      </div>
      {starter === 'ModularPrompt' ? (
        <div className="space-y-3 p-4">
          <h3 className="font-semibold">Modular Diffusers package</h3>
          <p>
            Review the included block and its Mellon sidecar together. Change the package in your backend folder to
            customize it.
          </p>
          <p className="break-all font-mono text-modiff-subtle-text">examples/custom_nodes/ModularPrompt</p>
        </div>
      ) : (
        <div className="flex min-h-48 flex-1 overflow-hidden">
          <pre
            aria-hidden
            ref={lines}
            className="w-12 shrink-0 overflow-hidden border-r border-modiff-border py-3 pr-2 text-right font-mono text-xs leading-5 text-modiff-subtle-text"
          >
            {Array.from({ length: Math.min(10000, code.split('\n').length) }, (_, i) => i + 1).join('\n')}
          </pre>
          <div className="relative min-w-0 flex-1">
            {highlighted && (
              <pre
                aria-hidden
                ref={color}
                className="pointer-events-none absolute inset-0 overflow-hidden whitespace-pre p-3 font-mono text-xs leading-5 text-modiff-text"
              >
                {code
                  .split(
                    /("[^\n"]*"|'[^\n']*'|#[^\n]*|\b(?:from|import|class|def|return|if|else|None|True|False|in|for|not|is)\b)/g,
                  )
                  .map((part, i) =>
                    i % 2 ? (
                      <span
                        key={i}
                        className={
                          part.startsWith('#')
                            ? 'text-modiff-subtle-text'
                            : /^["']/u.test(part)
                              ? 'text-modiff-green'
                              : 'text-hf-yellow'
                        }
                      >
                        {part}
                      </span>
                    ) : (
                      part
                    ),
                  )}
                {'\n'}
              </pre>
            )}
            <ModiffTextarea
              aria-label="Python source"
              wrap="off"
              value={code}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              onChange={(e) => update(e.target.value)}
              onScroll={(e) => {
                if (lines.current) lines.current.scrollTop = e.currentTarget.scrollTop;
                if (color.current) {
                  color.current.scrollTop = e.currentTarget.scrollTop;
                  color.current.scrollLeft = e.currentTarget.scrollLeft;
                }
              }}
              className={
                'absolute inset-0 h-full w-full resize-none whitespace-pre !rounded-none !border-0 !bg-transparent !p-3 font-mono !text-xs !leading-5 caret-hf-yellow ' +
                (highlighted ? '!text-transparent selection:bg-hf-yellow/30' : 'text-modiff-text')
              }
            />
          </div>
        </div>
      )}
      <div className="mt-auto flex items-center justify-between gap-2 border-t border-modiff-border p-2 text-modiff-subtle-text">
        <span role="status" className="min-w-0 truncate" title={name}>
          {notice || (dirty ? 'Unsaved draft' : 'Starter')} · {name}
          {starter === 'ModularPrompt' ? '/' : '.py'}
        </span>
        {starter !== 'ModularPrompt' && (
          <Button size="compact" tone="ghost" aria-pressed={plain} onClick={() => setPlain(!plain)}>
            Plain text
          </Button>
        )}
      </div>
    </div>
  );
}

export type Samples = Record<string, unknown>;
export function initialSamples(node?: Definition) {
  const samples: Samples = {};
  for (const [key, field] of Object.entries(node?.params ?? {})) {
    if (field.display === 'output' || field.display?.startsWith('ui_')) continue;
    if (field.default !== undefined) samples[key] = field.default;
    else if (field.required !== false && field.display === 'input' && field.type === 'string')
      samples[key] = key === 'first' ? 'ocean mist' : 'morning light';
  }
  return samples;
}

export function DraftCard({
  node,
  values,
  onChange,
  testing = false,
}: {
  node: Definition;
  values: Samples;
  onChange: (v: Samples) => void;
  testing?: boolean;
}) {
  const [small, setSmall] = useState(false);
  const [help, setHelp] = useState(false);
  const fields = Object.entries(node.params);
  const inputs = fields.filter(([, field]) => field.display === 'input');
  const outputs = fields.filter(([, field]) => field.display === 'output');
  function set(key: string, value: unknown) {
    const next = { ...values };
    if (value === undefined) delete next[key];
    else next[key] = value;
    onChange(next);
  }
  const fallback = fields.find(([, field]) => field.fallbackFor)?.[1].fallbackFor;
  function port([key, field]: (typeof fields)[number]) {
    return (
      <div key={key} className="break-words" title={String(field.type)}>
        {field.display !== 'output' && (
          <span aria-hidden className="text-hf-yellow">
            ●{' '}
          </span>
        )}
        {field.label || key}
        {field.display === 'output' && (
          <span aria-hidden className="text-modiff-green">
            {' '}
            ●
          </span>
        )}
      </div>
    );
  }
  return (
    <section className="flex h-full min-h-72 min-w-0 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-modiff-border bg-modiff-surface p-2">
        <strong className="mr-auto">{testing ? 'Sample inputs' : 'Node preview'}</strong>
        {['Standard', 'Minimum'].map((title, i) => (
          <Button
            size="compact"
            key={title}
            aria-pressed={small === Boolean(i)}
            className="aria-pressed:border-hf-yellow"
            onClick={() => setSmall(Boolean(i))}
          >
            {title}
          </Button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-auto bg-modiff-bg px-4 py-6">
        <div className={'mx-auto w-full ' + (small ? 'max-w-64' : 'max-w-[330px]')}>
          <CustomNodeFrame id="draft-node" testId="draft-node" maxWidth={small ? 256 : 330}>
            <CustomNodeHeaderFrame>
              <strong className="min-w-0 truncate text-sm" title={node.label}>
                {node.label}
              </strong>
              <ModiffIconButton label="Draft help" onClick={() => setHelp(!help)}>
                <CircleHelp size={15} />
              </ModiffIconButton>
            </CustomNodeHeaderFrame>
            <div className="grid w-full min-w-0 gap-3 p-3">
              {help && (
                <div className="break-words text-modiff-subtle-text">
                  <p>{node.description || node.category || node.label}</p>
                  {fields.map(([k, p]) => (
                    <p key={k}>
                      {p.label || k} · {String(p.type ?? 'any')} · {p.description || p.display || 'Control'}
                    </p>
                  ))}
                </div>
              )}
              {fields.map(([key, f]) => {
                const label = f.label || key[0]!.toUpperCase() + key.slice(1).replace(/_/gu, ' ');
                if (f.hidden || f.display === 'output' || f.display?.startsWith('ui_')) return null;
                if (f.fallbackFor && f.fallbackFor in values)
                  return (
                    <p key={key} className="text-modiff-green">
                      From wire · Sample {f.fallbackFor}
                    </p>
                  );
                if (f.display === 'input' && !(key in values)) {
                  if (['image', 'audio', 'video'].includes(String(f.type)))
                    return (
                      <p key={key}>
                        {label} ·{' '}
                        {f.type === 'audio' ? '1 s tone' : f.type === 'video' ? '12 frames' : '192 × 112 shapes'}
                      </p>
                    );
                  if (testing && f.type === 'string' && key !== fallback)
                    return (
                      <Button key={key} onClick={() => set(key, 'morning light')}>
                        From wire · {label}
                      </Button>
                    );
                  return null;
                }
                const numeric = f.type === 'int' || f.type === 'float';
                const value = String(values[key] ?? '');
                const change = (next: string) => set(key, numeric && next !== '' ? Number(next) : next);
                if (f.type === 'boolean' || f.type === 'bool')
                  return (
                    <ModiffSwitch
                      key={key}
                      label={label}
                      checked={Boolean(values[key])}
                      onCheckedChange={(v) => set(key, v)}
                    />
                  );
                return (
                  <ModiffFieldShell key={key} label={label}>
                    {f.display === 'textarea' ? (
                      <ModiffTextarea
                        aria-label={label}
                        rows={3}
                        value={value}
                        onChange={(e) => change(e.target.value)}
                      />
                    ) : Array.isArray(f.options) && f.options.every((x) => typeof x === 'string') ? (
                      <ModiffSelect
                        aria-label={label}
                        value={value}
                        options={f.options.map((x) => ({ value: String(x), label: String(x) }))}
                        onValueChange={change}
                      />
                    ) : (
                      <ModiffInput
                        aria-label={label}
                        type={numeric ? 'number' : 'text'}
                        value={value}
                        onChange={(e) => change(e.target.value)}
                      />
                    )}
                  </ModiffFieldShell>
                );
              })}
            </div>
            <div className="w-full border-y border-modiff-border bg-modiff-bg px-3 py-2 text-modiff-green">
              ● {testing ? 'Sample' : 'Preview'}
            </div>
            <div className="grid w-full grid-cols-2 divide-x divide-modiff-border bg-modiff-bg py-2 leading-5">
              <div className="min-w-0 px-2 text-modiff-subtle-text">{inputs.map(port)}</div>
              <div className="min-w-0 px-2 text-right text-modiff-text">{outputs.map(port)}</div>
            </div>
          </CustomNodeFrame>
        </div>
      </div>
      <div className="flex items-center justify-between gap-2 border-t border-modiff-border p-2">
        <span>
          {node.category} · {outputs.length} output{outputs.length === 1 ? '' : 's'}
        </span>
        {fallback && (
          <Button
            size="compact"
            icon={<Cable size={14} />}
            onClick={() => set(fallback, fallback in values ? undefined : 'waves at sunrise')}
          >
            {fallback in values ? 'Disconnect' : 'Connect source'}
          </Button>
        )}
      </div>
    </section>
  );
}

export function TestReport({ report, stale }: { report?: Report; stale: boolean }) {
  return (
    <section className="space-y-4 p-4">
      <h3 className="text-sm font-semibold">Test result</h3>
      {stale && <p className="text-hf-yellow">Previous result · Run again to check your changes.</p>}
      {!report ? (
        <p className="text-modiff-subtle-text">
          Run one node with the sample inputs. Your workflow stays untouched. Media inputs use small generated samples.
        </p>
      ) : report.message ? (
        <div role="alert" className="space-y-2 text-modiff-invalid">
          <strong>Test failed {report.line ? '· line ' + report.line : ''}</strong>
          <p>{report.message}</p>
          <p className="text-modiff-subtle-text">
            {report.message.includes('keys')
              ? 'Return a dictionary using the exact output keys declared in params.'
              : 'Check the sample value and the declared field type, then try again.'}
          </p>
        </div>
      ) : (
        <div role="status" className="space-y-3">
          <p className="text-modiff-green">Completed · {report.elapsedMs} ms · New sample</p>
          {Object.entries(report.outputs ?? {}).map(([key, o]) => (
            <div className="space-y-2 rounded-modiff-compact border border-modiff-border bg-modiff-bg p-3" key={key}>
              <strong>{key}</strong> · {String(o.declared)} → {o.observed}
              {o.media?.startsWith('data:image/') ? (
                <img className="max-w-full" src={o.media} alt={key} />
              ) : o.media?.startsWith('data:audio/') ? (
                <audio className="w-full" controls src={o.media} />
              ) : (
                <pre className="whitespace-pre-wrap break-words text-sm">
                  {typeof o.value === 'string' ? o.value : JSON.stringify(o.value, null, 2)}
                </pre>
              )}
              {o.width && (
                <p>
                  {o.width} × {o.height} {o.frames ? ' · ' + o.frames + ' frames' : ''}
                </p>
              )}
              {o.seconds && (
                <p>
                  {o.seconds} s · {o.channels} channel(s)
                </p>
              )}
              <ModiffDisclosure label="Raw JSON">
                <pre className="whitespace-pre-wrap break-all">
                  {JSON.stringify({ ...o, media: undefined }, null, 2)}
                </pre>
              </ModiffDisclosure>
            </div>
          ))}
          <p className="text-modiff-subtle-text">Peak memory unmeasured</p>
        </div>
      )}
    </section>
  );
}
