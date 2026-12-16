import type { RunReadinessIssue } from './types';

/** A Block can expose two missing files under the same caption and visible owner.
 * Only the lowered input key identifies duplicate reports from the two inspectors. */
export function orderedRunIssues(issues: readonly RunReadinessIssue[]): RunReadinessIssue[] {
  const unique = new Map<string, RunReadinessIssue>();
  for (const issue of issues) {
    const key = issue.missingInput
      ? JSON.stringify(['input', ...issue.missingInput])
      : JSON.stringify(['issue', issue.nodeId, issue.repoId, issue.modelPath, issue.message]);
    const existing = unique.get(key);
    // Prefer a specific media instruction with its mapped public target.
    if (
      !existing ||
      (!existing.blocking && issue.blocking) ||
      (existing.code === 'required_graph_input_missing' && issue.missingInput && issue.blocking)
    ) {
      unique.set(key, issue);
    }
  }
  const rank = (item: RunReadinessIssue) => (item.blocking ? 0 : item.severity === 'warning' ? 1 : 2);
  return Array.from(unique.values()).sort((a, b) => rank(a) - rank(b));
}

export function inputAction(issue: RunReadinessIssue) {
  if (issue.code === 'required_model_missing') return 'Choose model';
  return issue.inputAction;
}
