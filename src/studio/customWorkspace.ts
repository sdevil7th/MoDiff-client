import config from '../../app.config';
import { requestJson } from '../utils/requestJson';
import { parseExtensionInfo, type ExtensionInfo, type ExtensionImport } from './customExtensions';
import type { NodeParams, NodesStore } from '../stores/useNodeStore';

export type Review = {
  token?: string;
  module: ExtensionInfo;
  backend: string;
  source: Record<string, string>;
  previous: Record<string, string>;
  previousDependencies: ExtensionInfo['dependencies'];
  conflicts: string[];
  canRestore?: boolean;
  usage?: { matched: { title: string; intent: string; actions: string[] }[]; checked: number; incomplete: boolean };
};
export type Definition = { label: string; category?: string; description?: string; params: Record<string, NodeParams> };
export type Output = {
  value?: unknown;
  observed: string;
  declared: string | string[];
  media?: string;
  seconds?: number;
  channels?: number;
  frames?: number;
  width?: number;
  height?: number;
};
export type Report = { outputs?: Record<string, Output>; elapsedMs?: number; message?: string; line?: number };
type Receipt = { task: { status: string; message?: string }; sample?: Report };

export function postSource<T>(path: string, body: unknown, signal?: AbortSignal) {
  return requestJson<T>(config.serverAddress + '/custom_modules/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
    timeoutMs: 150000,
  });
}
export async function reviewSource(source: ExtensionImport | string, signal?: AbortSignal) {
  const data = await postSource<Review>(
    typeof source === 'string' ? encodeURIComponent(source) + '/history' : 'review',
    typeof source === 'string' ? {} : source,
    signal,
  );
  const files = (v: Record<string, string>) =>
    v &&
    typeof v === 'object' &&
    !Array.isArray(v) &&
    Object.keys(v).length <= 256 &&
    Object.values(v).every((s) => typeof s === 'string');
  const module = parseExtensionInfo(data.module);
  if (
    !files(data.source) ||
    !files(data.previous) ||
    typeof data.backend !== 'string' ||
    !Array.isArray(data.previousDependencies) ||
    !Array.isArray(data.conflicts) ||
    data.conflicts.some((s) => typeof s !== 'string') ||
    (typeof source === 'string'
      ? data.token !== undefined || module.name !== source
      : typeof data.token !== 'string' || !data.token || module.name !== source.name || module.enabled)
  ) {
    throw new Error('Could not verify this source review. Inspect it again.');
  }
  return { ...data, module };
}
export function retire(token?: string) {
  if (token) void postSource('retire', { token }).catch(() => undefined);
}
export function pollTest(task: string) {
  return requestJson<Receipt>(config.serverAddress + '/runs/' + encodeURIComponent(task));
}
export function stopTest(task: string, queued: boolean) {
  return requestJson(config.serverAddress + (queued ? '/queue/' : '/stop?sample=') + encodeURIComponent(task), {
    method: queued ? 'DELETE' : 'POST',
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
