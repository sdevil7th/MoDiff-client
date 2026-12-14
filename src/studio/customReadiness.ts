import type { NodesStore } from '../stores/useNodeStore';
import { matchesSearchKeywords } from '../utils/searchKeywords';

export function customMatches(
  registry: NodesStore['nodesRegistry'],
  modules: NodesStore['customModules'],
  search: string,
) {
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
export function sourceIssue(
  moduleKey: string,
  action: string,
  state: Pick<NodesStore, 'customModules' | 'customModuleError' | 'discoveryRequests' | 'nodesRegistry'>,
) {
  if (!moduleKey.startsWith('custom.')) return '';
  if (state.customModuleError) return 'Could not check the source. Recheck the backend.';
  const item = state.customModules.find((entry) => entry.moduleKey === moduleKey);
  if (!item)
    return state.discoveryRequests.customModules.status === 'success'
      ? 'Source missing on this backend.'
      : 'Checking source on this backend…';
  const missing = item.dependencies.find((dep) => dep.status !== 'satisfied');
  if (missing) return missing.requirement + ' · ' + missing.status.replace(/_/gu, ' ');
  if (item.status === 'error') return item.diagnostic || 'Source could not be read.';
  if (item.status === 'changed') return 'Source or dependency changed.';
  if (!item.enabled) return 'Source disabled.';
  return state.nodesRegistry[moduleKey + '.' + action] ? '' : 'Action unavailable. Recheck the source.';
}
