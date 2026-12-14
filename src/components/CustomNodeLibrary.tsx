import { useEffect, useState } from 'react';
import { Boxes, ChevronDown } from 'lucide-react';
import { useNodesStore } from '../stores/useNodeStore';
import { ModiffButton, TreeButtonRow, TreeChildrenPanel } from '../ui';
import { cx } from '../utils/classNames';
import { matchesSearchKeywords } from '../utils/searchKeywords';

type State = ReturnType<typeof useNodesStore.getState>;
export function customMatches(registry: State['nodesRegistry'], modules: State['customModules'], search: string) {
  return Object.entries(registry).flatMap(([key, node]) => {
    if (!key.startsWith('custom.') || !modules.some((item) => item.enabled && key.startsWith(item.moduleKey + '.')))
      return [];
    const label = node.label || node.action;
    const category = (typeof node.category === 'string' && node.category.trim()) || 'Uncategorized';
    if (
      !matchesSearchKeywords(search, [
        label,
        key,
        category,
        node.description,
        ...Object.entries(node.params ?? {}).flatMap(([id, field]) => [id, field.label, ...[field.type].flat()]),
        ...(node.searchTerms ?? []),
      ])
    )
      return [];
    return [{ key, label, category }];
  });
}
/** Discovery reads files only; loading remains an explicit management action. */
export default function CustomNodeLibrary({
  search,
  insert,
  manage,
}: {
  search: string;
  insert: (key: string) => void;
  manage: (name?: string) => void;
}) {
  const modules = useNodesStore((state) => state.customModules);
  const registry = useNodesStore((state) => state.nodesRegistry);
  const fetchModules = useNodesStore((state) => state.fetchCustomModules);
  const error = useNodesStore((state) => state.customModuleError);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    let pending = false;
    const refresh = async () => {
      if (pending || document.visibilityState === 'hidden') return;
      pending = true;
      try {
        await fetchModules();
      } finally {
        pending = false;
      }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 15_000);
    window.addEventListener('focus', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [fetchModules]);
  const needle = search.trim().toLowerCase();
  const open = expanded || Boolean(needle);
  const entries = customMatches(registry, modules, search);
  const categories = new Map<string, typeof entries>();
  const counts = new Map<string, number>();
  for (const entry of entries) {
    counts.set(entry.label, (counts.get(entry.label) ?? 0) + 1);
    const group = categories.get(entry.category);
    if (group) group.push(entry);
    else categories.set(entry.category, [entry]);
  }
  return (
    <section data-testid="node-group-custom-nodes" className="mb-2 rounded-modiff-compact border border-modiff-border">
      <TreeButtonRow
        aria-expanded={open}
        open={open}
        onClick={() => setExpanded(!expanded)}
        className="min-h-10 justify-between font-semibold"
      >
        <span className="flex items-center gap-2">
          <Boxes size={16} className="text-hf-yellow" />
          Custom nodes
        </span>
        <span className="flex items-center gap-2 text-xs text-modiff-subtle-text">
          {entries.length}
          <ChevronDown size={14} className={cx(open && 'rotate-180')} />
        </span>
      </TreeButtonRow>
      {open ? (
        <TreeChildrenPanel level={1}>
          {[...categories].map(([category, nodes]) => (
            <div key={category} role="group" aria-label={category} className="flex min-w-0 flex-col gap-1">
              <p className="break-words px-2 text-xs font-medium text-modiff-subtle-text">{category}</p>
              <TreeChildrenPanel level={2}>
                {nodes.map(({ key, label }) => (
                  <TreeButtonRow
                    key={key}
                    draggable
                    level={2}
                    onClick={() => insert(key)}
                    onDragStart={(event) => {
                      event.dataTransfer.setData('text/plain', key);
                      event.dataTransfer.effectAllowed = 'move';
                    }}
                  >
                    <span className="min-w-0 break-words">
                      {label}
                      {(counts.get(label) ?? 0) > 1 && (
                        <span className="block break-all text-xs text-modiff-subtle-text">{key.slice(7)}</span>
                      )}
                    </span>
                  </TreeButtonRow>
                ))}
              </TreeChildrenPanel>
            </div>
          ))}
          {modules
            .filter((item) => !item.enabled && (!needle || item.name.toLowerCase().includes(needle)))
            .map((item) => (
              <TreeButtonRow
                key={item.name}
                level={1}
                onClick={() => manage(item.name)}
                title={item.diagnostic ?? 'Load this source in Manage nodes'}
              >
                <span className="min-w-0 flex-1 truncate">{item.name}</span>
                <span className="text-xs text-modiff-subtle-text">
                  {item.status === 'disabled' && !item.approvedHash ? 'Not loaded' : item.status}
                </span>
              </TreeButtonRow>
            ))}
          {!modules.length ? (
            <p className="p-2 text-xs text-modiff-subtle-text">
              No custom nodes yet. Add a node or drop a Python node onto the canvas.
            </p>
          ) : null}
          {error ? (
            <p role="status" className="p-2 text-xs text-modiff-red">
              {error}
            </p>
          ) : null}
          <ModiffButton fullWidth tone="ghost" onClick={() => manage()}>
            Manage nodes
          </ModiffButton>
        </TreeChildrenPanel>
      ) : null}
    </section>
  );
}
