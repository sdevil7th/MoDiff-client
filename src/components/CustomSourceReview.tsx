import { useState } from 'react';
import { Copy } from 'lucide-react';
import { useStudioStore } from '../stores/useStudioStore';
import { useFlowStore } from '../stores/useFlowStore';
import { ModiffBadge, ModiffDisclosure, ModiffIconButton, ModiffSelect } from '../ui';
import type { Review } from '../studio/customWorkspace';

function SourceDiff({ before, after }: { before: string; after: string }) {
  const previous = before.split('\n'),
    next = after.split('\n');
  let start = 0,
    end = 0;
  while (start < previous.length && previous[start] === next[start]) start++;
  while (
    end < Math.min(previous.length, next.length) - start &&
    previous[previous.length - end - 1] === next[next.length - end - 1]
  )
    end++;
  return (
    <div className="overflow-auto rounded-modiff-compact border border-modiff-border">
      <pre className="bg-modiff-invalid/10 p-2 text-modiff-invalid">
        − {previous.slice(start, previous.length - end).join('\n')}
      </pre>
      <pre className="bg-modiff-green/10 p-2 text-modiff-green">
        + {next.slice(start, next.length - end).join('\n')}
      </pre>
    </div>
  );
}

function Impact({ review }: { review: Review }) {
  const tabs = useStudioStore((s) => s.workflowTabs);
  const active = useStudioStore((s) => s.activeWorkflowTabId);
  const nodes = useFlowStore((s) => s.nodes);
  const edges = useFlowStore((s) => s.edges);
  const docs = [
    { title: tabs.find((x) => x.id === active)?.title ?? 'Canvas', nodes, edges },
    ...tabs
      .filter((x) => x.id !== active)
      .map((t) => ({
        title: t.title,
        nodes: t.snapshot.nodes as typeof nodes,
        edges: t.snapshot.edges as typeof edges,
      })),
  ];
  const usages = docs.flatMap((doc) =>
    doc.nodes
      .filter((n) => n?.data?.module === review.module.moduleKey)
      .map((n) => {
        const ports = doc.edges
          .filter((e) => e.source === n.id || e.target === n.id)
          .map((e) => {
            const name = (id: string) => doc.nodes.find((x) => x.id === id)?.data?.label || 'Stage';
            return name(e.source) + '.' + e.sourceHandle + ' → ' + name(e.target) + '.' + e.targetHandle;
          });
        return (
          doc.title +
          ' · ' +
          (n.parentId ? 'Block · ' : '') +
          n.data.label +
          (ports.length ? ' · ' + ports.join(', ') : '')
        );
      }),
  );
  return (
    <div className="space-y-1">
      <strong>Open workflows · {usages.length} instance(s)</strong>
      {usages.map((u, i) => (
        <p key={i} className="break-words">
          {u}
        </p>
      ))}
      {review.usage && (
        <div>
          <strong>Backend library · {review.usage.checked} documents checked</strong>
          {review.usage.matched.map((m, i) => (
            <p key={i} className="break-words">
              {m.title} · {m.intent} · {m.actions.join(', ')}
            </p>
          ))}
          {review.usage.incomplete && <p className="text-hf-yellow">Some saved workflows could not be inspected.</p>}
        </div>
      )}
    </div>
  );
}

export function ReviewDetails({ review, manage = false }: { review: Review; manage?: boolean }) {
  const { module: item, source, previous, conflicts } = review;
  const [file, setFile] = useState('');
  const [copied, setCopied] = useState('');
  const names = Object.keys(source);
  const chosen = names.includes(file) ? file : source['main.py'] ? 'main.py' : (names[0] ?? '');
  const changes = [...new Set([...names, ...Object.keys(previous)])].filter((k) => source[k] !== previous[k]);
  const old = Object.keys(previous).length > 0;
  return (
    <div className="space-y-4 p-4 text-xs">
      <div className="flex items-center justify-between gap-2">
        <h3 className="min-w-0 break-all text-base font-semibold">
          {Object.values(item.preview?.nodes ?? {})
            .map((n) => n.label)
            .join(' · ') || item.name}
        </h3>
        <ModiffBadge tone={item.enabled ? 'success' : 'warning'}>{review.token ? 'Review' : item.status}</ModiffBadge>
      </div>
      {item.diagnostic && <p className="break-words text-modiff-invalid">{item.diagnostic}</p>}
      {item.preview?.diagnostics.map((d) => (
        <p className="text-hf-yellow" key={d}>
          {d}
        </p>
      ))}
      {manage && old && changes.length > 0 && (
        <div className="space-y-2">
          <strong>What changed</strong>
          {changes.map((k) => (
            <div key={k} className="space-y-1">
              <p>{k}</p>
              <SourceDiff before={previous[k] ?? ''} after={source[k] ?? ''} />
            </div>
          ))}
        </div>
      )}
      {manage && !old && <p>Earlier contents unavailable. Review this copy before loading.</p>}
      {conflicts.length > 0 ? (
        <div role="alert" className="space-y-1 text-modiff-invalid">
          {conflicts.map((c) => (
            <p key={c}>{c}</p>
          ))}
          <p>Keep the original port keys or add a separate copy. No wires will be removed.</p>
        </div>
      ) : (
        manage && old && <p className="text-modiff-green">Declared ports compatible</p>
      )}
      <dl className="grid grid-cols-[minmax(5rem,auto)_1fr] items-start gap-x-4 gap-y-3 border-y border-modiff-border py-3">
        <dt>Backend</dt>
        <dd className="break-all font-semibold">{review.backend}</dd>
        <dt>Installed copy</dt>
        <dd className="flex min-w-0 items-center justify-between gap-2">
          <code className="break-all">{item.path}</code>
          <ModiffIconButton
            label="Copy backend path"
            onClick={() =>
              void navigator.clipboard.writeText(item.path).then(
                () => setCopied('Copied'),
                () => setCopied('Select the path to copy.'),
              )
            }
          >
            <Copy size={14} />
          </ModiffIconButton>
          {copied}
        </dd>
        <dt>Source</dt>
        <dd className="break-all">
          {item.kind === 'file' ? 'Uploaded Python · backend copy' : item.kind} {item.revision}
        </dd>
        <dt>Resource role</dt>
        <dd>{item.runtimeRole}</dd>
        <dt>Dependencies</dt>
        <dd className="break-all">
          {!item.dependencies.length
            ? 'None declared'
            : item.dependencies.map((d) => (
                <p
                  key={d.requirement}
                  className={d.status === 'satisfied' ? 'text-modiff-green' : 'text-modiff-invalid'}
                >
                  {d.requirement} · {d.installed ?? 'absent'} · {d.status}
                </p>
              ))}
          {old && JSON.stringify(review.previousDependencies) !== JSON.stringify(item.dependencies) && (
            <p>
              Previously ·{' '}
              {review.previousDependencies.map((d) => d.requirement + ' ' + d.installed).join(', ') || 'None declared'}
            </p>
          )}
        </dd>
      </dl>
      {manage && <Impact review={review} />}
      <ModiffDisclosure
        label={'Inspect code and versions · ' + names.length + ' files'}
        panelClassName="space-y-2 py-2"
      >
        <p className="break-all">Reviewed · {item.codeHash}</p>
        {item.approvedHash && <p className="break-all">Last approved · {item.approvedHash}</p>}
        <ModiffSelect
          aria-label="Source file"
          value={chosen}
          onValueChange={setFile}
          options={names.map((k) => ({ value: k, label: k }))}
        />
        <pre className="max-h-80 overflow-auto rounded-modiff-compact bg-modiff-bg p-3">{source[chosen]}</pre>
      </ModiffDisclosure>
      <p className="text-modiff-subtle-text">
        Enabling makes every action in this package available. Dependencies are never installed automatically.
      </p>
    </div>
  );
}
