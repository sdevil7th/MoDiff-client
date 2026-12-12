import type { StudioOutput } from '../../studio/types';

export type DepthHandoff = {
  tab: string;
  output: string;
  reader: string;
  predictor: string;
  digest: string;
};

// Only the current editing session can offer a shortcut. Saved files and the
// regular picker remain usable across reloads and on older backends.
const pending = new Map<string, DepthHandoff>();
export function rememberDepth(key: string, request: DepthHandoff) {
  pending.delete(key);
  if (pending.size >= 32) pending.delete(pending.keys().next().value!);
  pending.set(key, request);
}

export function matchingDepth(key: string, outputs: readonly StudioOutput[]) {
  const job = pending.get(key);
  if (!job) return;
  // The most recent output from this exact Save node supersedes earlier runs,
  // even if the user has since rewired or replaced the input.
  const result = outputs.find((o) => o.nodeId === job.output && o.fieldKey === 'saved_images');
  const proof = result?.resolvedExecutionInputs;
  const path = result?.backendMediaPath;
  if (
    !path ||
    (result.workflowTabId && result.workflowTabId !== job.tab) ||
    !/^@data\/studio\/outputs\/[\w-]+\.png$/u.test(path) ||
    proof?.nodeId !== job.output ||
    !proof.nodes.some(
      (n) => n.nodeId === job.predictor && n.action === 'PredictMap' && n.module === 'modules.DiffusersImage',
    )
  )
    return;
  const hashes = proof.nodes.find((n) => n.nodeId === job.reader && n.action === 'Load' && n.module === 'modules.Image')
    ?.fields.source_hashes?.value;
  if (Array.isArray(hashes) && hashes.length === 1 && hashes[0] === job.digest) return path;
}
