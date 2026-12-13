import config from '../../app.config';
import { uploadBackendFile } from '../utils/backendUpload';
import { inferImportedMediaKind } from './mediaImport';
import type { StudioImportedAsset } from './types';
function importedDisplayType(file: File): StudioImportedAsset['displayType'] {
  return inferImportedMediaKind(file, ['image', 'video', 'audio']) ?? 'unknown';
}

function importedBackendType(displayType: StudioImportedAsset['displayType']) {
  if (displayType === 'audio') return 'audio';
  if (displayType === 'video') return 'videos';
  return 'images';
}

async function uploadImportedAsset(file: File, displayType: StudioImportedAsset['displayType']) {
  const [backendPath] = await uploadBackendFile(file, importedBackendType(displayType));
  if (!backendPath) throw new Error('Imported asset upload did not return a file path.');
  return backendPath;
}

export async function importedAssetsFromFiles(files: FileList | null): Promise<StudioImportedAsset[]> {
  if (!files) return [];
  const values = await Promise.all(
    Array.from(files).map(async (file, index): Promise<StudioImportedAsset | null> => {
      const displayType = importedDisplayType(file);
      if (displayType === 'unknown') return null;
      const id =
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `${Date.now()}-${index}-${file.name}`;
      try {
        const backendPath = await uploadImportedAsset(file, displayType);
        return {
          id,
          kind: 'imported' as const,
          name: file.name,
          url: `${config.serverAddress}/file?file=${encodeURIComponent(backendPath)}`,
          backendPath,
          displayType,
          mimeType: file.type,
          byteSize: file.size,
          createdAt: Date.now() - index,
          source: 'upload' as const,
          storage: 'backend' as const,
        };
      } catch (error) {
        throw new Error(
          `${file.name}: ${error instanceof Error ? error.message : 'The backend could not validate this media file.'}`,
        );
      }
    }),
  );
  return values.filter((asset): asset is StudioImportedAsset => asset !== null);
}
