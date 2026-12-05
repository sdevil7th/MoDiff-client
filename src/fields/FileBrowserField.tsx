// Derived from cubiq/Mellon-client and modified by the MoDiff project.

import { lazy, Suspense, useEffect, useState, useRef, type ReactNode } from 'react';
import { useUpdateNodeInternals } from '@xyflow/react';

import { FieldProps } from '../components/NodeContent';

import { FolderOpen, X } from 'lucide-react';
import config from '../../app.config';
import { isSourceFileField } from '../components/sourceEditor/sourceField';
import { useSettingsStore } from '../stores/useSettingsStore';
import InputField from './InputField';
import { SourceVideoPlayer } from './SourceVideoPlayer';
import { FieldFrame, FileDropFrame, StudioButton } from '../ui';
import { uploadBackendFile } from '../utils/backendUpload';
import fieldAction from '../utils/fieldAction';
import { GraphControlInput, GraphIconButton } from '../ui/GraphControls';
import {
  bundledPublicAssetUrl,
  fileBackedMediaPreviewUrl,
  resolveStudioAudioUrl,
  resolveStudioVideoUrl,
} from '../studio/outputUtils';
import { useCurrentStudioPreview } from '../studio/previewState';
import { inferImportedMediaKind, mediaAcceptString } from '../studio/mediaImport';
import { enqueueSnackbar } from '../ui/snackbar';
import { MEDIA_PLACEHOLDER_DATA_URL } from '../utils/mediaViewer';
import {
  assertWorkflowOperationContext,
  captureWorkflowOperationContext,
  isWorkflowOperationCancelled,
} from '../stores/useStudioStore';

const SourceEditor = lazy(() => import('../components/sourceEditor/SourceEditor'));
const SourceBackup = lazy(() =>
  import('../components/sourceEditor/SourceBackup').then((m) => ({ default: m.SourceBackup })),
);
type EditKind = 'image' | 'audio' | 'video' | 'record';

function asStringArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === 'string');
  return typeof value === 'string' && value ? [value] : [];
}

/** A restored result may differ from the newly selected file. Keep both players in that case. */
function SharedSourcePlayer({
  kind,
  source,
  nodeId,
  children,
}: {
  kind: 'audio' | 'video';
  source: string;
  nodeId: string;
  children: ReactNode;
}) {
  const preview = useCurrentStudioPreview(nodeId, 'preview');
  const resolve = kind === 'audio' ? resolveStudioAudioUrl : resolveStudioVideoUrl;
  const shown =
    !preview.hasAuthority || asStringArray(preview.value).some((item) => resolve(item, nodeId, 'preview') === source);
  return shown ? (
    <span className="block py-2 pl-2 pr-9 text-sm text-modiff-subtle-text">Drop to replace {kind}</span>
  ) : (
    children
  );
}

export default function FileBrowserField(props: FieldProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const setFileBrowserOpener = useSettingsStore((state) => state.setFileBrowserOpener);
  const [isDropActive, setIsDropActive] = useState(false);
  const [uploadCount, setUploadCount] = useState(0);
  const uploadInProgress = useRef(false);
  const updateNodeInternals = useUpdateNodeInternals();
  const currentValues = asStringArray(props.value);
  const currentValuesRef = useRef(currentValues);
  currentValuesRef.current = currentValues;
  const currentPath = currentValues.length > 0 ? String(currentValues[0]).split(/[/\\]/).slice(0, -1).join('/') : '.';

  const fieldTypes = asStringArray(props.fieldOptions?.fileTypes);
  const allowedFieldTypes = fieldTypes.length > 0 ? fieldTypes : ['image'];
  const multiple = Boolean(props.fieldOptions?.multiple);
  const allowImages = allowedFieldTypes.includes('image');
  const allowVideos = allowedFieldTypes.includes('video');
  const allowAudio = allowedFieldTypes.includes('audio');
  const sourceTools = isSourceFileField(props.module, props.action, props.fieldKey, props.fieldOptions?.sourceEditor);
  const [edit, setEdit] = useState<{ kind: EditKind; file: string | null; snapshot: string } | null>(null);
  const editSource = (kind: EditKind, file: string | null = null) =>
    setEdit({ kind, file, snapshot: JSON.stringify(currentValuesRef.current) });

  const allowedMediaKinds = [
    ...(allowImages ? (['image'] as const) : []),
    ...(allowVideos ? (['video'] as const) : []),
    ...(allowAudio ? (['audio'] as const) : []),
  ];
  const getAcceptString = () => mediaAcceptString(allowedMediaKinds);

  const isImage = (file: string) => allowImages && Boolean(file.match(/\.(jpe?g|png|webp|avif|gif|bmp|ico|tiff?)$/i));
  const isVideo = (file: string) =>
    allowVideos && Boolean(file.match(/\.(mp4|m4v|mov|webm|mkv|avi|mpeg|mpg|ts|mts|m2ts|wmv|flv)$/i));
  const isAudio = (file: string) =>
    allowAudio &&
    !isVideo(file) &&
    Boolean(file.match(/\.(wav|wave|bwf|aiff?|flac|mp3|m4a|aac|ogg|oga|opus|wma|mp4)$/i));
  const isUrl = (file: string) => file.startsWith('http://') || file.startsWith('https://');
  const imagePreviewUrl = (file: string) =>
    bundledPublicAssetUrl(file) ??
    (isUrl(file) ? file : `${config.serverAddress}/preview?file=${encodeURIComponent(file)}`);
  const videoPreviewUrl = (file: string) => fileBackedMediaPreviewUrl(file, 'video');
  const audioPreviewUrl = (file: string) => fileBackedMediaPreviewUrl(file, 'audio');
  function inlinePlayer(kind: 'audio' | 'video', file: string, player: ReactNode) {
    return props.sourcePreview === kind ? (
      <SharedSourcePlayer kind={kind} source={fileBackedMediaPreviewUrl(file, kind)} nodeId={props.nodeId}>
        {player}
      </SharedSourcePlayer>
    ) : (
      player
    );
  }

  // if none of the values is empty, add an empty string to allow adding more files
  const baseFieldValue =
    multiple && allowImages && currentValues.length > 0 && !currentValues.includes('')
      ? [...currentValues, '']
      : currentValues;
  const fieldValue = baseFieldValue.length > 0 ? baseFieldValue : [''];
  const displayValue = fieldValue.filter((file: string) => isImage(file) || isVideo(file) || isAudio(file)) || [];
  const isTextFieldEditable = props.fieldOptions?.editable !== false;
  // File selection, upload, removal and reopening all update the same store value.
  // Read-only path displays have no InputField to dispatch their schema action.
  const selectionKey =
    (!isTextFieldEditable || props.onChange === 'show_authored_outputs') && props.onChange
      ? JSON.stringify([props.nodeId, props.fieldKey, currentValues])
      : '';
  const latestProps = useRef(props);
  latestProps.current = props;
  useEffect(() => {
    if (selectionKey) void fieldAction(latestProps.current, latestProps.current.value);
  }, [selectionKey]);

  async function uploadFiles(candidates: File[]) {
    if (props.disabled || uploadInProgress.current) return;
    const validFiles = candidates.filter((file) => inferImportedMediaKind(file, allowedMediaKinds));
    const first = validFiles[0];
    const mediaKind = first && inferImportedMediaKind(first, allowedMediaKinds);
    const context = captureWorkflowOperationContext();
    if (!mediaKind) {
      enqueueSnackbar('That file is not a supported media type for this input.', {
        variant: 'error',
        autoHideDuration: 5000,
      });
      return;
    }
    // Video/audio inputs remain single. Multiple images form one transaction:
    // never commit each awaited file against a stale render's currentValues.
    const append = multiple && mediaKind === 'image';
    const files = append
      ? validFiles.filter((file) => inferImportedMediaKind(file, allowedMediaKinds) === 'image')
      : [first!];
    const fileType = mediaKind === 'image' ? 'images' : mediaKind === 'audio' ? 'audio' : 'videos';
    uploadInProgress.current = true;
    setUploadCount(files.length);
    try {
      const newFiles: string[] = [];
      for (const file of files) {
        assertWorkflowOperationContext(context, { includeForm: false });
        newFiles.push(...(await uploadBackendFile(file, fileType)));
      }
      assertWorkflowOperationContext(context, { includeForm: false });
      const updatedFiles = append
        ? Array.from(new Set([...currentValuesRef.current.filter(Boolean), ...newFiles]))
        : newFiles;
      currentValuesRef.current = updatedFiles;
      props.updateStore(props.fieldKey, updatedFiles);
    } catch (error) {
      if (isWorkflowOperationCancelled(error)) return;
      enqueueSnackbar(error instanceof Error ? error.message : 'The media file could not be imported.', {
        variant: 'error',
        autoHideDuration: 6000,
      });
    } finally {
      uploadInProgress.current = false;
      setUploadCount(0);
    }
  }

  async function handleFileDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    setIsDropActive(false);
    if (e.dataTransfer.files.length) await uploadFiles([...e.dataTransfer.files]);
  }

  async function handleFileInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.currentTarget.files ?? []);
    // Allow retry/reselection of the same files after success or failure.
    e.currentTarget.value = '';
    if (files.length) await uploadFiles(files);
  }

  const handleMediaLoad = () => {
    // Update node internals after the image/video has loaded and the node has re-rendered
    setTimeout(() => {
      updateNodeInternals(props.nodeId);
    }, 100);
  };

  const updateArrayValues = (value: string, key?: number) => {
    const newValues = currentValues ? [...currentValues] : [];
    if (key !== undefined) {
      newValues[key] = value;
    } else {
      newValues.push(value);
    }
    props.updateStore(props.fieldKey, Array.from(new Set(newValues.filter((f) => f))));
  };

  const getGridColumns = (count: number) => {
    if (count <= 1) return 1;
    const maxCols = 4;
    const cols = Math.ceil(Math.sqrt(count));
    return Math.min(cols, maxCols);
  };

  const removeMedia = (fileToRemove: string) => {
    const newValues = currentValues.filter((file: string) => file !== fileToRemove) || [];
    if (newValues.length === 0) {
      props.updateStore(props.fieldKey, ['']);
    } else {
      props.updateStore(props.fieldKey, newValues);
    }
    queueMicrotask(() => {
      updateNodeInternals(props.nodeId);
    });
  };

  return (
    <FieldFrame
      dataKey={props.fieldKey}
      hidden={props.hidden}
      disabled={props.disabled}
      layoutStyle={props.style}
      className="modiff-field flex flex-col items-center justify-between"
    >
      <div className="flex w-full flex-row items-center">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          {isTextFieldEditable
            ? fieldValue.map((file: string, index: number) => (
                <InputField
                  key={index}
                  {...props}
                  value={file}
                  onChange={props.onChange === 'show_authored_outputs' ? undefined : props.onChange}
                  updateStore={(key, file, property) => {
                    if (property && property !== 'value') props.updateStore(key, file, property);
                    else updateArrayValues(String(file), index);
                  }}
                />
              ))
            : fieldValue.map((file: string, index: number) => (
                <div
                  key={index}
                  className="flex-grow break-all rounded-modiff-compact bg-modiff-bg px-2 py-1 text-sm text-modiff-subtle-text"
                >
                  {file}
                </div>
              ))}
        </div>
        <GraphIconButton
          label="Open file browser"
          size="dense"
          className="ml-1 shrink-0 hover:text-hf-yellow"
          disabled={props.disabled || uploadCount > 0}
          onClick={() => {
            const context = captureWorkflowOperationContext();
            setFileBrowserOpener({
              workflowTabId: context.workflowTabId,
              workflowCanvasEpoch: context.canvasEpoch,
              nodeId: props.nodeId,
              fieldKey: props.fieldKey,
              fileTypes: allowedFieldTypes,
              path: currentPath,
              multiple,
              initialValues: currentValues,
            });
          }}
        >
          <FolderOpen size={16} />
        </GraphIconButton>
      </div>

      {/* Hidden file input for OS file dialog */}
      <GraphControlInput
        ref={fileInputRef}
        type="file"
        accept={getAcceptString()}
        hidden
        disabled={props.disabled || uploadCount > 0}
        onChange={handleFileInputChange}
        multiple={multiple && allowImages}
      />

      {/** File drop area */}
      <FileDropFrame
        activationLabel="Upload files"
        disabled={props.disabled || uploadCount > 0}
        onClick={() => fileInputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDropActive(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          setIsDropActive(false);
        }}
        onDrop={handleFileDrop}
        isActive={isDropActive}
        gridColumns={getGridColumns(displayValue.length)}
      >
        {uploadCount > 0 ? (
          <span role="status" className="text-sm text-modiff-subtle-text">
            Uploading {uploadCount} {uploadCount === 1 ? 'file' : 'files'}…
          </span>
        ) : null}
        {displayValue && displayValue.length > 0 ? (
          displayValue.map((file: string, index: number) => (
            <div key={index} className="relative min-w-0">
              {isImage(file) ? (
                <img
                  // Reserve the same frame before and after the image loads.
                  // A portrait or multi-image input must not grow into nearby stages.
                  className="mx-auto block aspect-video w-[360px] max-w-full object-contain"
                  src={imagePreviewUrl(file)}
                  alt={file}
                  onLoad={handleMediaLoad}
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).src = MEDIA_PLACEHOLDER_DATA_URL;
                  }}
                />
              ) : isVideo(file) ? (
                inlinePlayer(
                  'video',
                  file,
                  <SourceVideoPlayer
                    // Reserve the same bounded frame before and after metadata arrives.
                    // Intrinsic video dimensions must not resize an already arranged node.
                    className="pointer-events-auto mx-auto block aspect-video w-[360px] max-w-full object-contain"
                    src={videoPreviewUrl(file)}
                    selectedFile={file}
                    controls
                    onClick={(e) => {
                      e.stopPropagation();
                    }}
                    onLoadedData={(e) => {
                      (e.currentTarget as HTMLVideoElement).poster = '';
                      handleMediaLoad();
                    }}
                    onError={(e) => {
                      (e.currentTarget as HTMLVideoElement).poster = MEDIA_PLACEHOLDER_DATA_URL;
                    }}
                  />,
                )
              ) : isAudio(file) ? (
                inlinePlayer(
                  'audio',
                  file,
                  <audio
                    className="pointer-events-auto mx-auto block w-full min-w-0 max-w-80"
                    src={audioPreviewUrl(file)}
                    controls
                    preload="metadata"
                    onClick={(event) => event.stopPropagation()}
                    onLoadedMetadata={handleMediaLoad}
                  />,
                )
              ) : null}
              <GraphIconButton
                label="Remove media"
                onClick={(e) => {
                  e.stopPropagation();
                  removeMedia(file);
                }}
                className="pointer-events-auto absolute right-1 top-1 bg-modiff-media-backdrop/40 text-modiff-text hover:bg-modiff-media-backdrop/70 hover:text-modiff-red"
              >
                <X size={14} />
              </GraphIconButton>
            </div>
          ))
        ) : (
          <div className="text-sm text-modiff-subtle-text">Drop files here to upload</div>
        )}
      </FileDropFrame>
      {sourceTools && (
        <div className="flex w-full flex-wrap gap-1 pt-1">
          {displayValue.map((file, index) => {
            if (isUrl(file)) return null;
            const kind = isImage(file) ? 'image' : isVideo(file) ? 'video' : 'audio';
            const title = kind === 'image' ? 'Edit image and guides' : kind === 'video' ? 'Edit clip' : 'Edit audio';
            return (
              <StudioButton key={file} disabled={props.disabled} onClick={() => editSource(kind, file)}>
                {title}
                {displayValue.length > 1 ? ' · ' + (index + 1) : ''}
              </StudioButton>
            );
          })}
          {allowImages && (
            <StudioButton disabled={props.disabled} onClick={() => editSource('image')}>
              Draw sketch
            </StudioButton>
          )}
          {allowAudio && (
            <StudioButton disabled={props.disabled} onClick={() => editSource('record')}>
              Record audio
            </StudioButton>
          )}
          {allowVideos && (
            <StudioButton disabled={props.disabled} onClick={() => editSource('video')}>
              Create clip from stills
            </StudioButton>
          )}
          <Suspense fallback={null}>
            <SourceBackup
              kinds={allowedMediaKinds}
              files={currentValues}
              disabled={props.disabled}
              restore={(path, previous) => {
                if (
                  latestProps.current.disabled ||
                  JSON.stringify(currentValuesRef.current) !== JSON.stringify(previous)
                )
                  throw new Error('The source changed. Open the backup again on the current source.');
                const next = multiple && isImage(path) ? [...new Set([...previous.filter(Boolean), path])] : [path];
                props.updateStore(props.fieldKey, next);
                updateNodeInternals(props.nodeId);
              }}
            />
          </Suspense>
        </div>
      )}
      {edit && (
        <Suspense fallback={<span role="status">Opening editor…</span>}>
          <SourceEditor
            key={JSON.stringify([props.nodeId, props.fieldKey, edit.kind, edit.file])}
            kind={edit.kind}
            file={edit.file}
            sourceFiles={currentValues.filter(Boolean)}
            allowAdditionalImages={multiple}
            onClose={() => setEdit(null)}
            onApply={(path, _revision, sketchIndex) => {
              if (latestProps.current.disabled || edit.snapshot !== JSON.stringify(currentValuesRef.current))
                throw new Error('The source changed. Reopen the editor to apply an edit.');
              const selected = currentValuesRef.current.filter(Boolean);
              let next = [path];
              if (edit.file) next = selected.map((value) => (value === edit.file ? path : value));
              else if (sketchIndex !== undefined) next = selected.map((value, i) => (i === sketchIndex ? path : value));
              else if (multiple && edit.kind === 'image') next = [...selected, path];
              props.updateStore(props.fieldKey, next);
              updateNodeInternals(props.nodeId);
            }}
          />
        </Suspense>
      )}
    </FieldFrame>
  );
}
