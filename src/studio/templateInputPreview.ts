import { resolveTemplateAssetUrl } from './templateAssets';
import { PLANNING_STUDIO_TEMPLATES, RETIRED_STUDIO_TEMPLATES, STUDIO_TEMPLATES } from './templates';

const BUNDLED_INPUT_ASSETS = [...STUDIO_TEMPLATES, ...PLANNING_STUDIO_TEMPLATES, ...RETIRED_STUDIO_TEMPLATES]
  .flatMap((template) => template.inputBindings ?? [])
  .flatMap((binding) => (binding.origin === 'template' ? binding.defaultAssets : []))
  .filter((asset) => Boolean(asset.fileName?.trim()));

function escapedPattern(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** The browser may need a different encoding. Keep the recorded runtime file for downloads and graph inputs. */
export function videoPlaybackUrls(source: string, serverAddress: string, selectedFile?: string): string[] {
  const asset = BUNDLED_INPUT_ASSETS.find(
    (item) => item.mediaType === 'video' && resolveTemplateAssetUrl(item.runtimePath) === source,
  );
  if (!asset?.fileName) return [source];
  const derivative =
    asset.previewPath && /\.(?:mp4|webm|m4v)$/i.test(asset.previewPath)
      ? resolveTemplateAssetUrl(asset.previewPath)
      : undefined;
  // Only ask the server to convert a managed local copy of this same reviewed input.
  const localFile =
    selectedFile?.startsWith('@data/videos/') && bundledTemplateInputPreviewUrl(selectedFile) === source
      ? selectedFile
      : '@data/videos/' + asset.fileName;
  const localPreview = `${serverAddress}/media/preview?file=${encodeURIComponent(localFile)}&media_kind=video`;
  return [...new Set(derivative ? [derivative, source, localPreview] : [source, localPreview])];
}

/**
 * Resolve a backend-uploaded copy of a bundled template input back to its
 * byte-identical public asset. Backend uploads add a six-character suffix when
 * the deterministic filename already exists.
 */
export function bundledTemplateInputPreviewUrl(value: string) {
  const normalized = value.replace(/\\/g, '/');
  const basename = normalized.split('/').pop() ?? normalized;

  for (const asset of BUNDLED_INPUT_ASSETS) {
    const fileName = asset.fileName?.trim();
    if (!fileName) continue;
    const dot = fileName.lastIndexOf('.');
    const stem = dot >= 0 ? fileName.slice(0, dot) : fileName;
    const extension = dot >= 0 ? fileName.slice(dot) : '';
    const uploadName = new RegExp(`^${escapedPattern(stem)}(?:_[A-Za-z0-9_-]{6})?${escapedPattern(extension)}$`);
    if (uploadName.test(basename)) return resolveTemplateAssetUrl(asset.runtimePath) ?? asset.runtimePath;
  }

  return null;
}
