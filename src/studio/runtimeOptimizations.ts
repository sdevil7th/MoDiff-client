export type OptimizationCapability = {
  id: string;
  label: string;
  kind: 'package' | 'profile' | 'external' | 'runtime';
  summary: string;
  documentation: string;
  disabledReason?: string | null;
  enabled: boolean;
  canInstall: boolean;
  canEnable: boolean;
  automaticEligible?: boolean;
};

export type OptimizationCatalog = {
  capabilities: OptimizationCapability[];
};

export type OptimizationReceipt = {
  id: string;
  kind: string;
  status: string;
  capabilityId: string | null;
  modelType?: string;
  artifact?: string;
};

type JsonRecord = Record<string, unknown>;

export function invalidRuntimeContract(): never {
  throw new Error('Invalid runtime contract.');
}

export function runtimeRecord(value: unknown): JsonRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalidRuntimeContract();
  return value as JsonRecord;
}

export function runtimeText(value: unknown, pattern?: RegExp, optional = false) {
  if (optional && value === undefined) return;
  if (typeof value !== 'string' || !value.trim() || value.length > 1024 || (pattern && !pattern.test(value)))
    invalidRuntimeContract();
  return value;
}

function capability(value: unknown) {
  const item = runtimeRecord(value);
  ['id', 'label', 'summary', 'documentation', 'kind'].forEach((key) => runtimeText(item[key]));
  if (!['package', 'profile', 'external', 'runtime'].includes(item.kind as string)) invalidRuntimeContract();
  if (['enabled', 'canInstall', 'canEnable'].some((key) => typeof item[key] !== 'boolean')) invalidRuntimeContract();
  if (item.automaticEligible !== undefined && typeof item.automaticEligible !== 'boolean') invalidRuntimeContract();
  if (item.kind === 'package' && (item.canInstall || item.canEnable)) invalidRuntimeContract();
  if (item.disabledReason != null) runtimeText(item.disabledReason);
  return item as OptimizationCapability;
}

export function parseOptimizationCatalog(value: unknown): OptimizationCatalog {
  const payload = runtimeRecord(value);
  if (payload.schemaVersion !== 1 || !Array.isArray(payload.capabilities)) invalidRuntimeContract();
  const capabilities = payload.capabilities.map(capability);
  if (new Set(capabilities.map((item) => item.id)).size !== capabilities.length) invalidRuntimeContract();
  return { capabilities };
}

function receipt(value: unknown) {
  const item = runtimeRecord(value);
  ['id', 'kind', 'status'].forEach((key) => runtimeText(item[key]));
  // A baseline measures the same workload without a selected optimization.
  if (item.kind !== 'workload_baseline' || item.capabilityId !== null) runtimeText(item.capabilityId);
  runtimeText(item.modelType, undefined, true);
  runtimeText(item.artifact, undefined, true);
  return item as OptimizationReceipt;
}

export function parseOptimizationReceipts(value: unknown) {
  const payload = runtimeRecord(value);
  if (payload.schemaVersion !== 1 || !Array.isArray(payload.receipts)) invalidRuntimeContract();
  return { receipts: payload.receipts.map(receipt) };
}

export function reviewableOptimizationReceipts(receipts: OptimizationReceipt[], catalog: OptimizationCatalog | null) {
  const eligible = new Set(catalog?.capabilities.filter((item) => item.automaticEligible).map((item) => item.id));
  return receipts.filter(
    (item) =>
      item.kind === 'workload' &&
      item.status === 'observed' &&
      item.capabilityId !== null &&
      eligible.has(item.capabilityId),
  );
}

export function parseOptimizationMutationResponse(value: unknown, expectedProbeId?: string) {
  const payload = runtimeRecord(value);
  if (payload.error !== false) invalidRuntimeContract();
  const message = runtimeText(payload.message, undefined, true);
  if (expectedProbeId !== undefined) {
    // A completed probe can return HTTP success even if the runtime failed its check.
    const result = receipt(payload.receipt);
    if (result.kind !== 'compatibility_probe' || result.capabilityId !== expectedProbeId) invalidRuntimeContract();
    if (result.status === 'probe_failed') return { message: message ?? 'Action failed.', variant: 'error' as const };
    if (result.status !== 'probe_passed') invalidRuntimeContract();
  }
  return { message: message ?? 'Updated.', variant: 'success' as const };
}

export function safeOptimizationDocumentationUrl(value: string) {
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) ? url.toString() : null;
  } catch {
    return null;
  }
}
