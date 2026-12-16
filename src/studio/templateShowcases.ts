import { featured, workflowAssets, templateExports } from './templateShowcases.json';
import { resolveTemplateAssetUrl } from './templateAssets';
import { getTemplateInputContractHash, getTemplateLockHash } from './templateExactness';
import type { StudioTemplate, StudioTemplateId } from './types';

function showcasePaths(id: string, extension: 'webp' | 'mp4') {
  const base = `/template-gallery/showcases/${id}`;
  return {
    mediaPath: resolveTemplateAssetUrl(`${base}.${extension}`),
    recordPath: resolveTemplateAssetUrl(`${base}.json`),
  };
}

/** Accepted display media with its own recipe. Never qualifies a template lock. */
export function getTemplateShowcase(templateId: StudioTemplateId) {
  const entry = featured.find((asset) => asset.featuredTemplateId === templateId);
  return entry?.status === 'approved' ? { title: entry.title, ...showcasePaths(entry.id, 'webp') } : undefined;
}

/** Public display files for a verified replay. The release checker owns the actual run proof. */
export function reviewedTemplateExport(template: StudioTemplate) {
  const entry = templateExports.find((row) => row.templateId === template.id && row.status === 'approved');
  if (
    !entry ||
    entry.templateLockHash !== getTemplateLockHash(template) ||
    entry.inputContractHash !== getTemplateInputContractHash(template)
  )
    return undefined;
  const { mediaPath, recordPath } = showcasePaths(entry.id, 'mp4');
  const thumbnailPath = resolveTemplateAssetUrl(entry.posterPath);
  return mediaPath && thumbnailPath && recordPath ? { mediaPath, thumbnailPath, recordPath } : undefined;
}

/** An approved post-production edit can illustrate its receiving recipe without replacing a run receipt. */
export function editedTemplateExample(template: StudioTemplate) {
  const edit = workflowAssets.find((row) => row.editedTemplateId === template.id && row.status === 'approved');
  if (
    !edit ||
    edit.templateLockHash !== getTemplateLockHash(template) ||
    edit.inputContractHash !== getTemplateInputContractHash(template)
  )
    return undefined;
  const { mediaPath, recordPath } = showcasePaths(edit.id, 'mp4');
  const thumbnailPath = resolveTemplateAssetUrl(edit.posterPath);
  return mediaPath && thumbnailPath && recordPath ? { mediaPath, thumbnailPath, recordPath } : undefined;
}

/** The checked-in catalog's file and workflow identities are verified by the showcase test. */
export function getWorkflowShowcases(search: string) {
  const query = search.trim().toLowerCase();
  return workflowAssets.flatMap((entry) => {
    if (entry.status !== 'approved' || !`${entry.title} ${entry.modelLabel}`.toLowerCase().includes(query)) return [];
    const paths = showcasePaths(entry.id, 'mp4');
    const posterPath = resolveTemplateAssetUrl(entry.posterPath);
    return paths.mediaPath && paths.recordPath && posterPath ? [{ ...entry, ...paths, posterPath }] : [];
  });
}
