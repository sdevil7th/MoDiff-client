import { workflowModelArtifactRows, workflowModelArtifactStatus } from '../workflow/workflowModelInventory';
import type { WorkflowModelDescriptor } from '../workflow/workflowChoices';
import type { TemplateBrowserFilter } from './templateBrowser';
import { isRecord } from './outputContracts';
import { matchesSearchKeywords } from '../utils/searchKeywords';
import { STUDIO_MODE_LABELS } from './modelProfiles';
import { focusNewTemplateSource } from './templateSourceFocus';
import { useStudioStore } from '../stores/useStudioStore';
import { useSettingsStore } from '../stores/useSettingsStore';
import { requestJson } from '../utils/requestJson';
import { normalizeBlockInstanceV2 } from './blockSchemaV2';
import { setBlockInstanceValueV2 } from './blockRuntimeV2';
import type { WorkflowTabSnapshot } from './types';

/** Kept separate from public StudioTemplate IDs and Auto admission. */
export type ExpertTemplate = {
  id: string;
  label: string;
  title: string;
  description: string;
  mode: 'text_to_image' | 'edit_image';
  repo: string;
  revision: string;
  preview: string | null;
  source: string | null;
  descriptor: WorkflowModelDescriptor;
};

export function parseExpertTemplates(raw: unknown, profiles: readonly WorkflowModelDescriptor[]): ExpertTemplate[] {
  if (!Array.isArray(raw) || raw.length > 32) throw new Error('Invalid Expert template list.');
  const seen = new Set<string>();
  const media = (value: unknown) => {
    if (value === null) return null;
    if (typeof value !== 'string' || !/^inputs\/expert-templates\/[a-z0-9-]{1,80}\.png$/.test(value))
      throw new Error('Invalid Expert template image.');
    return value;
  };
  return raw.map((row) => {
    if (!isRecord(row)) throw new Error('Invalid Expert template.');
    const { id, title, description, mode, repo, revision } = row;
    const matches = profiles.filter((p) => p.evaluationOnly && p.profileId === row.profileId && p.repo === repo);
    if (
      matches.length !== 1 ||
      typeof id !== 'string' ||
      !/^[a-z0-9-]{1,80}$/.test(id) ||
      seen.has(id) ||
      typeof repo !== 'string' ||
      typeof revision !== 'string' ||
      !/^[a-f0-9]{40}$/.test(revision) ||
      typeof title !== 'string' ||
      !title.trim() ||
      title.length > 128 ||
      typeof description !== 'string' ||
      description.length > 512 ||
      (mode !== 'text_to_image' && mode !== 'edit_image')
    )
      throw new Error('This template needs a matching Expert runtime.');
    const descriptor = matches[0]!;
    const pinned = descriptor.inventory?.nativeSelection;
    if (pinned && (pinned.revision !== revision || pinned.repo !== repo))
      throw new Error('The private template needs a different model revision.');
    seen.add(id);
    return {
      id,
      title,
      description,
      repo,
      revision,
      descriptor,
      label: descriptor.label,
      mode,
      preview: media(row.preview),
      source: media(row.source),
    };
  });
}

export function expertReadiness(
  item: ExpertTemplate,
  termsPending: boolean,
  cache: unknown[],
  local: unknown[],
  diagnostics: Parameters<typeof workflowModelArtifactStatus>[4],
) {
  const { descriptor } = item;
  const inventory = descriptor.inventory;
  const row = workflowModelArtifactRows(descriptor).find(
    (r) =>
      r.selection?.repo === item.repo &&
      r.selection?.revision === item.revision &&
      r.weightFormat === 'native' &&
      (!('modes' in r.selection) || (Array.isArray(r.selection.modes) && r.selection.modes.includes(item.mode))),
  );
  if (!row || !inventory?.executionStatus) return 'Check runtime and model revision';
  const runtime = inventory.optionalRuntimeRequirement;
  if (runtime?.requiredNow && runtime.state !== 'active') return 'Runtime required';
  if (termsPending) return 'Review terms';
  const { status } = workflowModelArtifactStatus(row, descriptor, cache, local, diagnostics);
  if (!status.runnable) return status.repairRequired ? 'Repair model files' : 'Set up model files';
  if (item.mode === 'edit_image' && !item.source) return 'Choose a source image';
  return 'Ready in Custom';
}

export function expertMatches(item: ExpertTemplate, filter: TemplateBrowserFilter) {
  const category = item.mode === 'edit_image' ? 'edit' : 'image';
  return (
    ['all', 'experimental', 'recommended', category].includes(filter.category) &&
    (filter.modelType === 'all' || filter.modelType === `label:${item.label}`) &&
    (!filter.mode || filter.mode === 'all' || filter.mode === item.mode) &&
    (filter.difficulty === 'all' || filter.difficulty === 'advanced') &&
    matchesSearchKeywords(filter.query, [
      item.label,
      item.title,
      item.repo,
      item.description,
      STUDIO_MODE_LABELS[item.mode],
    ])
  );
}

/** A private example opens in Custom without changing the policy on the originating tab. */
export function expertTab(snapshot: WorkflowTabSnapshot): WorkflowTabSnapshot {
  return { ...snapshot, studioForm: { ...snapshot.studioForm, resourceMode: 'expert' } };
}

/** Apply the current device only to a new template. Reopening a user's save never comes through here. */
export async function openExpertTemplate(item: ExpertTemplate, url: string, device?: string) {
  const { openImportedWorkflow } = await import('../workflow/readWorkflowJson');
  let tabId: string | undefined;
  const opened = await openImportedWorkflow(
    async () => {
      const graph = await requestJson(`${url}?id=${encodeURIComponent(item.id)}`);
      if (!isRecord(graph) || !Array.isArray(graph.nodes) || !Array.isArray(graph.edges) || graph.studioForm)
        throw new Error('The Expert workflow is unavailable.');
      if (device && !device.startsWith('cpu')) {
        for (const node of graph.nodes) {
          if (!isRecord(node) || !isRecord(node.data) || !node.data.blockInstanceV2) continue;
          const block = normalizeBlockInstanceV2(node.data.blockInstanceV2);
          const controls = block.effectiveInterface.controls.filter((c) => c.binding.fieldId === 'device');
          if (controls.length === 1)
            node.data.blockInstanceV2 = setBlockInstanceValueV2(block, controls[0]!.controlId, device);
        }
      }
      return graph;
    },
    item.title,
    item.title,
    useSettingsStore.getState().edgeType,
    (title, snapshot, source, label) => {
      if (!snapshot) throw new Error('Missing Expert workflow.');
      tabId = useStudioStore.getState().createWorkflowTab(title, expertTab(snapshot), source, label);
      return tabId;
    },
  );
  if (opened) focusNewTemplateSource(tabId);
  return opened;
}
