export type ModelStorage = {
  indexedBytes: number;
  possibleDuplicateBytes: number;
  possibleDuplicateRepos: string[];
  cacheFreeBytes: number | null;
  dataFreeBytes: number | null;
  sameDrive: boolean | null;
  partial: boolean;
};

const bytes = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
export function readModelStorage(value: unknown): ModelStorage {
  const report = value as Partial<ModelStorage> | null;
  if (
    !report ||
    !bytes(report.indexedBytes) ||
    !bytes(report.possibleDuplicateBytes) ||
    report.possibleDuplicateBytes > report.indexedBytes ||
    !Array.isArray(report.possibleDuplicateRepos) ||
    report.possibleDuplicateRepos.some((id) => typeof id !== 'string' || !id || id.length > 193) ||
    !(report.cacheFreeBytes === null || bytes(report.cacheFreeBytes)) ||
    !(report.dataFreeBytes === null || bytes(report.dataFreeBytes)) ||
    !(report.sameDrive === null || typeof report.sameDrive === 'boolean') ||
    typeof report.partial !== 'boolean'
  )
    throw new Error('Incomplete model storage report.');
  return report as ModelStorage;
}
export type StorageFilter = 'all' | 'duplicates' | 'unused';
export function storageRows<T extends { id: string; size: number }>(
  models: T[],
  filter: StorageFilter,
  report: ModelStorage,
  used: Set<string>,
) {
  const dupes = new Set(report.possibleDuplicateRepos);
  return models
    .filter((m) => filter === 'all' || (filter === 'duplicates' ? dupes.has(m.id) : !used.has(m.id)))
    .sort((a, b) => b.size - a.size || a.id.localeCompare(b.id));
}
