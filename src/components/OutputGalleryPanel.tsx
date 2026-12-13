import { importedAssetsFromFiles } from '../studio/importMediaFiles';
import { mediaAcceptString } from '../studio/mediaImport';
import { useMemo, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { enqueueSnackbar } from '../ui/snackbar';
import {
  outputInputDisplay,
  outputMediaSizeLabel,
  outputModelKey,
  outputNumericInputValue,
} from '../studio/resolvedExecutionInputs';
import {
  ArrowLeftRight,
  Copy,
  Download,
  GitBranch,
  Grid2X2,
  Heart,
  Info,
  Pencil,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { useSettingsStore } from '../stores/useSettingsStore';
import { useNodesStore } from '../stores/useNodeStore';
import { observedOutputModelLabel } from '../studio/observedOutputModel';
import {
  captureWorkflowOperationContext,
  isWorkflowOperationCancelled,
  useStudioStore,
} from '../stores/useStudioStore';
import { useWebsocketStore } from '../stores/useWebsocketStore';
import { outputWorkflowTitle } from '../studio/outputContracts';
import { ModiffMenuRoot, ModiffMenuTrigger, ModiffMenuSurface, ModiffMenuAction } from '../ui/menus';
import { outputTaskDisplay } from '../studio/outputTaskDisplay';
import { encodedVideoMetadata, videoOutputSummary } from '../studio/outputUtils';
import { outputText, outputTextType, textOutputViewerOpener } from '../studio/outputText';
import { exportMedia } from '../studio/mediaCapabilities';
import { prepareExecutionScope } from '../workflow/prepareExecutionScope';
import { coordinateGraphRun } from '../studio/runCoordinator';
import { ensureStudioAutoPlanReadyForRun } from '../studio/useStudioRunActions';
import type { StudioImportedAsset, StudioOutput } from '../studio/types';
import {
  buildOutputWorkflowPackage,
  downloadJson,
  downloadPngWithWorkflowMetadata,
  readWorkflowPackageFile,
} from '../studio/workflowPackage';
import {
  ImageFrame,
  ModiffBadge,
  ModiffButton,
  ModiffDisclosure,
  ModiffChip,
  ModiffFileInput,
  ModiffIconButton,
} from '../ui';
import { PreviewMediaFrame } from '../ui/PreviewFrame';
import { cx } from '../utils/classNames';
import { imageUrlLightboxOpener, outputImageLightboxOpener } from '../utils/mediaViewer';

type GalleryView = 'grid' | 'inspect' | 'compare' | 'lineage';
type GalleryAssetKind = 'generated' | 'imported';

async function copyMetadata(output: StudioOutput) {
  try {
    await navigator.clipboard.writeText(JSON.stringify(output, null, 2));
    enqueueSnackbar('Metadata copied', { variant: 'success', autoHideDuration: 1800 });
  } catch {
    enqueueSnackbar('Could not copy metadata. Allow clipboard access and try again.', { variant: 'error' });
  }
}

function downloadOutputPackage(output: StudioOutput) {
  downloadJson(`modiff-${outputModelKey(output)}-${output.id}-workflow.json`, buildOutputWorkflowPackage(output));
}

async function downloadOutputPngPackage(output: StudioOutput) {
  await downloadPngWithWorkflowMetadata(
    `modiff-${outputModelKey(output)}-${output.id}-workflow.png`,
    output.url,
    buildOutputWorkflowPackage(output),
  );
}

function outputSubtitle(output: StudioOutput, modelLabel: string) {
  const template = output.templateLabel ? ` | ${output.templateLabel}` : '';
  const audioDuration =
    output.mediaItems?.find((item) => item.durationSeconds)?.durationSeconds ??
    (output.resolvedExecutionInputs ? undefined : output.formSnapshot.audioDuration);
  const size = outputMediaSizeLabel(output);
  const seed = outputNumericInputValue(output, 'seed');
  const textType = outputTextType(output);
  const media = textType
    ? ` | ${textType === 'json' ? 'JSON' : 'Text'}`
    : isAudioOutput(output)
      ? ` | ${audioDuration ? `${audioDuration.toFixed(1)} sec` : 'audio'}`
      : isVideoOutput(output)
        ? ` | ${videoOutputSummary(output)}`
        : ` | ${size || 'image'}`;
  return `${modelLabel}${template} | ${outputTaskDisplay(output)}${media} | ${seed === undefined ? 'Seed not captured' : `Seed ${seed}`}`;
}

function isAudioOutput(output: StudioOutput) {
  return (
    !outputTextType(output) &&
    (output.displayType === 'audio' || /\.(wav|mp3|flac|ogg|m4a|aac)(\?.*)?$/i.test(output.url))
  );
}

function isVideoOutput(output: StudioOutput) {
  return (
    !outputTextType(output) && (output.displayType === 'video' || /\.(mp4|webm|mov|mkv|m4v)(\?.*)?$/i.test(output.url))
  );
}

function isImageOutput(output: StudioOutput) {
  return !outputTextType(output) && !isAudioOutput(output) && !isVideoOutput(output);
}

function GalleryMedia({
  output,
  aspectRatio,
  maxHeight,
  onImageClick,
}: {
  output: StudioOutput;
  aspectRatio?: string;
  maxHeight?: number;
  onImageClick?: () => void;
}) {
  if (outputTextType(output)) {
    return (
      <PreviewMediaFrame kind="text" testId="gallery-output-text">
        <pre
          className={cx(
            'w-full overflow-auto whitespace-pre-wrap break-words p-3 font-mono text-xs text-modiff-text',
            maxHeight === 210 && 'max-h-[210px]',
          )}
        >
          <code>{outputText(output)}</code>
        </pre>
      </PreviewMediaFrame>
    );
  }
  if (isAudioOutput(output)) {
    return (
      <div
        className={cx(
          'grid min-h-24 w-full place-items-center border border-modiff-border bg-modiff-surface p-3',
          aspectRatio === '1 / 1' && 'aspect-square',
        )}
      >
        <audio src={output.url} controls className="w-full" />
      </div>
    );
  }

  if (isVideoOutput(output)) {
    return (
      <div className={cx('border border-transparent bg-modiff-surface', aspectRatio === '1 / 1' && 'aspect-square')}>
        <video
          src={output.url}
          controls
          controlsList="nodownload noremoteplayback"
          className={cx(
            'block h-full w-full bg-modiff-media-backdrop object-contain',
            maxHeight === 210 && 'max-h-[210px]',
            maxHeight === 460 && 'max-h-[460px]',
          )}
        />
      </div>
    );
  }

  if (output.mediaItems && output.mediaItems.length > 1 && output.displayType === 'image_collection') {
    return (
      <div className="grid grid-cols-[repeat(auto-fit,minmax(96px,1fr))] gap-1 bg-modiff-surface">
        {output.mediaItems.slice(0, 12).map((item) => (
          <ImageFrame
            key={`${item.index}-${item.url}`}
            src={item.url}
            alt={item.label || `${output.id} item ${item.index + 1}`}
            onClick={onImageClick}
            aspectRatio={aspectRatio ?? '1 / 1'}
            maxHeight={maxHeight}
            bordered={false}
          />
        ))}
      </div>
    );
  }

  return (
    <ImageFrame
      src={output.url}
      alt={output.prompt || output.id}
      onClick={onImageClick}
      aspectRatio={aspectRatio}
      maxHeight={maxHeight}
      bordered={false}
    />
  );
}

export default function OutputGalleryPanel({ modalView = false }: { modalView?: boolean }) {
  const [assetKind, setAssetKind] = useState<GalleryAssetKind>('generated');
  const tabs = useStudioStore((state) => state.workflowTabs);
  const [filter, setFilter] = useState('all');
  const [view, setView] = useState<GalleryView>('grid');
  const [selectedOutputIds, setSelectedOutputIds] = useState<string[]>([]);
  const mediaInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const importMedia = async (files: FileList | null) => {
    if (!files?.length || uploading) return;
    setUploading(true);
    try {
      const assets = await importedAssetsFromFiles(files);
      if (!assets.length) throw new Error('Choose an image, video or audio file.');
      useStudioStore.getState().addImportedAssets(assets);
      setAssetKind('imported');
    } catch (error) {
      enqueueSnackbar(error instanceof Error ? error.message : 'Could not import media.', { variant: 'error' });
    } finally {
      setUploading(false);
    }
  };
  const importInputRef = useRef<HTMLInputElement>(null);
  const outputs = useStudioStore((state) => state.outputs);
  const modelDescriptors = useNodesStore((state) => state.workflowModelDescriptors);
  const importedAssets = useStudioStore((state) => state.importedAssets);
  const galleryBackendStatus = useStudioStore((state) => state.galleryBackendStatus);
  const galleryBackendError = useStudioStore((state) => state.galleryBackendError);
  const fetchBackendOutputs = useStudioStore((state) => state.fetchBackendOutputs);
  const toggleFavoriteOutput = useStudioStore((state) => state.toggleFavoriteOutput);
  const deleteOutput = useStudioStore((state) => state.deleteOutput);
  const deleteImportedAsset = useStudioStore((state) => state.deleteImportedAsset);
  const sendOutputToReference = useStudioStore((state) => state.useOutputAsReference);
  const sendImportedAssetToReference = useStudioStore((state) => state.useImportedAssetAsReference);
  const restoreWorkflowFromOutput = useStudioStore((state) => state.restoreWorkflowFromOutput);
  const createWorkflowTab = useStudioStore((state) => state.createWorkflowTab);
  const setRightPanelOpen = useSettingsStore((state) => state.setRightPanelOpen);
  const setRightPanelTab = useSettingsStore((state) => state.setRightPanelTab);
  const setGalleryLibraryOpen = useSettingsStore((state) => state.setGalleryLibraryOpen);
  const setLightboxOpener = useSettingsStore((state) => state.setLightboxOpener);
  const setMediaViewerOpener = useSettingsStore((state) => state.setMediaViewerOpener);
  const setMediaExportOpener = useSettingsStore((state) => state.setMediaExportOpener);
  const sid = useWebsocketStore((state) => state.sid);
  const isConnected = useWebsocketStore((state) => state.isConnected);

  const modelLabels = useMemo(
    () => new Map(outputs.map((output) => [output.id, observedOutputModelLabel(output, modelDescriptors)])),
    [outputs, modelDescriptors],
  );
  const modelLabelFor = (output: StudioOutput) => modelLabels.get(output.id) ?? output.modelLabel;
  const modelFilters = useMemo(() => {
    const byModel = new Map<string, string>();
    for (const output of outputs) {
      const key = outputModelKey(output);
      const label = modelLabels.get(output.id) ?? output.modelLabel;
      const previous = byModel.get(key);
      const fallback = key === 'uncaptured-model' ? 'Model not captured' : key;
      byModel.set(key, previous !== undefined && previous !== label ? fallback : label);
    }
    return Array.from(byModel.entries());
  }, [outputs, modelLabels]);

  const filteredOutputs = useMemo(() => {
    if (filter === 'favorites') return outputs.filter((output) => output.favorite);
    if (filter === 'all') return outputs;
    return outputs.filter((output) => `model:${outputModelKey(output)}` === filter);
  }, [filter, outputs]);
  const selectedOutputs = useMemo(() => {
    const selected = selectedOutputIds
      .map((id) => filteredOutputs.find((output) => output.id === id))
      .filter((output): output is StudioOutput => Boolean(output));
    return selected.length > 0 ? selected : filteredOutputs.slice(0, 2);
  }, [filteredOutputs, selectedOutputIds]);
  const inspectedOutput = selectedOutputs[0] ?? filteredOutputs[0];
  const compareLeft = selectedOutputs[0];
  const compareRight = selectedOutputs[1];

  const selectForCompare = (output: StudioOutput) => {
    setSelectedOutputIds((current) => {
      if (current.includes(output.id)) return current.filter((id) => id !== output.id);
      return [output.id, ...current].slice(0, 2);
    });
  };

  const openOutput = (output: StudioOutput) => {
    const textType = outputTextType(output);
    if (textType) {
      setMediaViewerOpener(
        textOutputViewerOpener(
          output,
          `Gallery ${textType} output`,
          `modiff-${outputModelKey(output)}-${output.id}.${textType === 'json' ? 'json' : 'txt'}`,
        ),
      );
    } else if (isVideoOutput(output) || isAudioOutput(output)) {
      setSelectedOutputIds([output.id]);
      setView('inspect');
    } else {
      setLightboxOpener(outputImageLightboxOpener(output));
    }
  };

  const handleRestore = (output: StudioOutput) => {
    restoreWorkflowFromOutput(output);
    setRightPanelTab('studio');
    setGalleryLibraryOpen(false);
    enqueueSnackbar('Workflow restored from gallery item', { variant: 'success', autoHideDuration: 2200 });
  };

  const handleImportWorkflowFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const imported = await readWorkflowPackageFile(file);
      if (!imported) throw new Error('No MoDiff workflow metadata was found in that file.');
      createWorkflowTab(imported.title, imported.snapshot, 'import', imported.sourceLabel);
      setRightPanelTab('studio');
      setGalleryLibraryOpen(false);
      enqueueSnackbar('Workflow package imported', { variant: 'success', autoHideDuration: 2200 });
    } catch (error) {
      enqueueSnackbar(String(error), { variant: 'error', autoHideDuration: 6000 });
    }
  };

  const importButton = (
    <>
      <ModiffFileInput
        ref={importInputRef}
        aria-label="Import workflow package"
        accept="application/json,.json,image/png,.png"
        className="sr-only"
        data-testid="gallery-import-workflow-input"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          void handleImportWorkflowFile(file);
        }}
      />
      <GalleryIconButton
        title="Import workflow package"
        data-testid="gallery-import-workflow"
        onClick={() => importInputRef.current?.click()}
      >
        <Upload size={15} />
      </GalleryIconButton>
    </>
  );

  const handleRerun = async (output: StudioOutput) => {
    if (!sid || !isConnected) {
      enqueueSnackbar('Connect to the MoDiff server before rerunning.', { variant: 'error', autoHideDuration: 4000 });
      return;
    }

    restoreWorkflowFromOutput(output);
    const context = captureWorkflowOperationContext();
    try {
      const pending = prepareExecutionScope({ workflowContext: context });
      const executionScope = pending ? await pending : undefined;
      const autoReady = executionScope ? true : await ensureStudioAutoPlanReadyForRun(context);
      if (!autoReady) return;
      await coordinateGraphRun({
        sid,
        studioContext: executionScope ? undefined : {},
        workflowContext: context,
        executionScope,
      });
      setGalleryLibraryOpen(false);
      setRightPanelOpen(true);
      setRightPanelTab('queue');
    } catch (error) {
      if (isWorkflowOperationCancelled(error)) return;
      enqueueSnackbar(String(error), { variant: 'error', autoHideDuration: 7000 });
    }
  };

  const galleryStatusLabel =
    galleryBackendStatus === 'idle'
      ? 'Backend history'
      : galleryBackendStatus === 'syncing'
        ? 'Syncing history'
        : galleryBackendStatus === 'loading'
          ? 'Loading history'
          : 'History offline';
  const activeAssetKind: GalleryAssetKind =
    assetKind === 'generated' && outputs.length === 0 && importedAssets.length > 0 ? 'imported' : assetKind;

  if (outputs.length === 0 && importedAssets.length === 0) {
    return (
      <section className={cx('p-3', modalView && 'min-h-[520px]')} data-testid="gallery-panel">
        <div className="mb-1 flex items-center gap-2">
          <h2 className="text-sm font-bold text-modiff-text">Gallery</h2>
          <GalleryPill
            active={galleryBackendStatus !== 'error'}
            error={galleryBackendStatus === 'error'}
            data-testid="gallery-backend-status"
          >
            {galleryStatusLabel}
          </GalleryPill>
          <GalleryIconButton
            title="Refresh history"
            data-testid="gallery-refresh-history"
            onClick={() => {
              void fetchBackendOutputs();
            }}
          >
            <RefreshCw size={15} />
          </GalleryIconButton>
          {importButton}
        </div>
        <div className="grid place-items-center gap-3 px-2 py-10 text-center">
          <h3 className="text-lg font-semibold text-modiff-text">
            {galleryBackendStatus === 'error' ? 'History unavailable' : 'Your media'}
          </h3>
          <p className="max-w-sm text-sm text-modiff-subtle-text">Generated and imported media appear here.</p>
          <div className="flex flex-wrap justify-center gap-2">
            <ModiffFileInput
              ref={mediaInputRef}
              multiple
              accept={mediaAcceptString(['image', 'video', 'audio'])}
              className="sr-only"
              tabIndex={-1}
              aria-label="Choose media files"
              onChange={(event) => {
                void importMedia(event.currentTarget.files);
                event.currentTarget.value = '';
              }}
            />
            <ModiffButton tone="primary" disabled={uploading} onClick={() => mediaInputRef.current?.click()}>
              {uploading ? 'Importing…' : 'Import media'}
            </ModiffButton>
            <ModiffButton
              onClick={() => {
                setGalleryLibraryOpen(false);
                useSettingsStore.getState().setTemplateBrowserOpen(true);
              }}
            >
              Browse templates
            </ModiffButton>
          </div>
        </div>
        {galleryBackendError && <p className="mt-1 text-xs text-modiff-red">{galleryBackendError}</p>}
      </section>
    );
  }

  return (
    <section className={cx('p-3', modalView && 'min-h-[520px]')} data-testid="gallery-panel">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <GalleryPill
          active={galleryBackendStatus !== 'error'}
          error={galleryBackendStatus === 'error'}
          data-testid="gallery-backend-status"
        >
          {galleryStatusLabel}
        </GalleryPill>
        <GalleryIconButton
          title="Refresh history"
          data-testid="gallery-refresh-history"
          onClick={() => {
            void fetchBackendOutputs();
          }}
        >
          <RefreshCw size={15} />
        </GalleryIconButton>
        {importButton}
        <GalleryPill
          active={activeAssetKind === 'generated'}
          onClick={() => setAssetKind('generated')}
          data-testid="gallery-kind-generated"
        >
          Generated {outputs.length}
        </GalleryPill>
        <GalleryPill
          active={activeAssetKind === 'imported'}
          onClick={() => setAssetKind('imported')}
          data-testid="gallery-kind-imported"
        >
          Imported {importedAssets.length}
        </GalleryPill>
        {activeAssetKind === 'generated' ? (
          <>
            <GalleryPill active={filter === 'all'} onClick={() => setFilter('all')} data-testid="gallery-filter-all">
              All
            </GalleryPill>
            <GalleryPill
              active={filter === 'favorites'}
              onClick={() => setFilter('favorites')}
              data-testid="gallery-filter-favorites"
            >
              Favorites
            </GalleryPill>
            {modelFilters.map(([modelType, label]) => (
              <GalleryPill
                key={modelType}
                active={filter === `model:${modelType}`}
                onClick={() => setFilter(`model:${modelType}`)}
                data-testid={`gallery-filter-${modelType}`}
              >
                {label}
              </GalleryPill>
            ))}
          </>
        ) : null}
      </div>
      {activeAssetKind === 'generated' ? (
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <GalleryPill
            active={view === 'grid'}
            onClick={() => setView('grid')}
            data-testid="gallery-view-grid"
            icon={<Grid2X2 size={14} />}
          >
            Grid
          </GalleryPill>
          <GalleryPill
            active={view === 'inspect'}
            onClick={() => setView('inspect')}
            data-testid="gallery-view-inspect"
            icon={<Info size={14} />}
          >
            Inspect
          </GalleryPill>
          <GalleryPill
            active={view === 'compare'}
            onClick={() => setView('compare')}
            data-testid="gallery-view-compare"
            icon={<ArrowLeftRight size={14} />}
          >
            Compare
          </GalleryPill>
          <GalleryPill
            active={view === 'lineage'}
            onClick={() => setView('lineage')}
            data-testid="gallery-view-lineage"
            icon={<GitBranch size={14} />}
          >
            Lineage
          </GalleryPill>
        </div>
      ) : null}
      {galleryBackendError && <p className="mb-2 text-xs text-modiff-red">{galleryBackendError}</p>}

      {activeAssetKind === 'imported' ? (
        <ImportedAssetGrid
          assets={importedAssets}
          onDelete={deleteImportedAsset}
          onDownload={(asset) => {
            if (asset.displayType === 'unknown') {
              const anchor = document.createElement('a');
              anchor.href = asset.url;
              anchor.download = asset.name;
              anchor.rel = 'noopener noreferrer';
              document.body.append(anchor);
              anchor.click();
              anchor.remove();
              return;
            }
            setMediaExportOpener({
              source: asset.url,
              filename: asset.name,
              kind: asset.displayType,
              defaultFormat: asset.displayType === 'audio' ? 'wav' : asset.displayType === 'video' ? 'mp4' : 'png',
              title: `Download ${asset.displayType}`,
            });
          }}
          onUse={(asset) => {
            sendImportedAssetToReference(asset);
            setRightPanelTab('studio');
            setGalleryLibraryOpen(false);
          }}
        />
      ) : filteredOutputs.length === 0 ? (
        <p className="text-xs text-modiff-subtle-text">No gallery items match this filter.</p>
      ) : view === 'inspect' && inspectedOutput ? (
        <GalleryInspect output={inspectedOutput} modelLabel={modelLabelFor(inspectedOutput)} />
      ) : view === 'compare' ? (
        <div data-testid="gallery-compare-view" className="grid gap-2">
          <div className="grid gap-2 sm:grid-cols-2">
            {selectedOutputs.slice(0, 2).map((output) => (
              <GalleryCompareCard key={`compare-${output.id}`} output={output} modelLabel={modelLabelFor(output)} />
            ))}
          </div>
          {compareLeft && compareRight && (
            <GallerySettingsDiff left={compareLeft} right={compareRight} modelLabelFor={modelLabelFor} />
          )}
        </div>
      ) : view === 'lineage' ? (
        <div data-testid="gallery-lineage-view" className="grid gap-2">
          {outputs.slice(0, 24).map((output) => (
            <LineageButton
              key={`lineage-full-${output.id}`}
              output={output}
              modelLabel={modelLabelFor(output)}
              onClick={() => {
                setSelectedOutputIds([output.id]);
                setView('inspect');
              }}
            />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,250px),1fr))] items-start gap-3">
          {filteredOutputs.map((output, index) => {
            const previous = filteredOutputs[index + 1];
            const selected = selectedOutputIds.includes(output.id);
            return (
              <article
                key={output.id}
                data-testid={`gallery-output-${index}`}
                className={cx('border bg-modiff-surface', selected ? 'border-hf-yellow' : 'border-modiff-border')}
              >
                <GalleryMedia
                  output={output}
                  maxHeight={210}
                  onImageClick={() => {
                    setSelectedOutputIds([output.id]);
                    setView('inspect');
                  }}
                />
                <div className="p-2">
                  <h3 className="break-words text-sm font-bold">
                    {outputWorkflowTitle(output, tabs.find((tab) => tab.id === output.workflowTabId)?.title)}
                  </h3>
                  <p className="text-xs text-modiff-subtle-text">
                    {new Date(output.createdAt).toLocaleString()} · {modelLabelFor(output)}
                  </p>
                  {output.prompt && <p className="mt-1 line-clamp-2 text-sm text-modiff-text">{output.prompt}</p>}
                  <ModiffDisclosure className="mt-1 text-xs text-modiff-subtle-text" label="Result details">
                    <GalleryMeta output={output} modelLabel={modelLabelFor(output)} />
                  </ModiffDisclosure>
                  <div className="mt-2 flex flex-wrap gap-1">
                    <GalleryIconButton
                      title={
                        outputTextType(output)
                          ? `Open ${outputTextType(output) === 'json' ? 'JSON' : 'text'} preview`
                          : isAudioOutput(output)
                            ? 'Inspect audio'
                            : isVideoOutput(output)
                              ? 'Inspect video'
                              : 'Open full size'
                      }
                      data-testid={`gallery-open-${index}`}
                      onClick={() => openOutput(output)}
                    >
                      <Search size={15} />
                    </GalleryIconButton>
                    {isImageOutput(output) && (
                      <GalleryIconButton
                        title="Compare with previous visible item"
                        disabled={!previous || !isImageOutput(previous)}
                        data-testid={`gallery-compare-${index}`}
                        onClick={() =>
                          previous && setLightboxOpener(imageUrlLightboxOpener([previous.url, output.url], 1))
                        }
                      >
                        <Search size={15} />
                      </GalleryIconButton>
                    )}
                    <ModiffButton
                      className="h-7 px-2 text-xs"
                      tone={selected ? 'primary' : 'secondary'}
                      onClick={() => selectForCompare(output)}
                    >
                      Select
                    </ModiffButton>
                    <GalleryIconButton
                      title="Favorite"
                      data-testid={`gallery-favorite-${index}`}
                      onClick={() => toggleFavoriteOutput(output.id)}
                    >
                      <Heart size={15} className={output.favorite ? 'fill-hf-yellow text-hf-yellow' : undefined} />
                    </GalleryIconButton>
                    <ModiffMenuRoot>
                      <ModiffMenuTrigger>
                        <ModiffButton
                          size="compact"
                          icon={<Download size={14} />}
                          data-testid={`gallery-download-menu-${index}`}
                        >
                          Download
                        </ModiffButton>
                      </ModiffMenuTrigger>
                      <ModiffMenuSurface anchor="bottom start">
                        {' '}
                        <ModiffMenuAction
                          title={
                            outputTextType(output)
                              ? `Download ${outputTextType(output)}`
                              : isAudioOutput(output)
                                ? 'Download audio'
                                : isVideoOutput(output)
                                  ? 'Download video'
                                  : 'Download image'
                          }
                          data-testid={`gallery-download-image-${index}`}
                          onClick={() => {
                            const textType = outputTextType(output);
                            if (textType) {
                              void exportMedia(
                                output.url,
                                `modiff-${outputModelKey(output)}-${output.id}.${textType === 'json' ? 'json' : 'txt'}`,
                                'text',
                                null,
                                { format: 'original' },
                              ).catch((error) =>
                                enqueueSnackbar(String(error), { variant: 'error', autoHideDuration: 6000 }),
                              );
                              return;
                            }
                            const kind = isAudioOutput(output) ? 'audio' : isVideoOutput(output) ? 'video' : 'image';
                            setMediaExportOpener({
                              source: output.url,
                              filename: `modiff-${outputModelKey(output)}-${output.id}${
                                kind === 'audio' ? '.wav' : kind === 'video' ? '.mp4' : '.png'
                              }`,
                              kind,
                              defaultFormat: kind === 'audio' ? 'wav' : kind === 'video' ? 'mp4' : 'png',
                              title: `Download ${kind}`,
                            });
                          }}
                        >
                          {outputTextType(output) ? 'Original text or JSON' : 'Media file…'}
                        </ModiffMenuAction>
                        <ModiffMenuAction
                          title="Download metadata package"
                          data-testid={`gallery-download-package-${index}`}
                          onClick={() => downloadOutputPackage(output)}
                        >
                          Workflow metadata (JSON)
                        </ModiffMenuAction>
                        {isImageOutput(output) && (
                          <ModiffMenuAction
                            title="Download PNG package"
                            data-testid={`gallery-download-png-package-${index}`}
                            onClick={() => {
                              void downloadOutputPngPackage(output)
                                .then(() =>
                                  enqueueSnackbar('PNG package exported', {
                                    variant: 'success',
                                    autoHideDuration: 1800,
                                  }),
                                )
                                .catch((error) =>
                                  enqueueSnackbar(String(error), { variant: 'error', autoHideDuration: 6000 }),
                                );
                            }}
                          >
                            Image with workflow (PNG)
                          </ModiffMenuAction>
                        )}
                      </ModiffMenuSurface>
                    </ModiffMenuRoot>
                    <GalleryIconButton
                      title="Restore workflow"
                      data-testid={`gallery-restore-${index}`}
                      onClick={() => handleRestore(output)}
                    >
                      <RotateCcw size={15} />
                    </GalleryIconButton>
                    <GalleryIconButton
                      title="Rerun this workflow"
                      data-testid={`gallery-rerun-${index}`}
                      onClick={() => {
                        void handleRerun(output);
                      }}
                    >
                      <Play size={15} />
                    </GalleryIconButton>
                    {!outputTextType(output) && (
                      <GalleryIconButton
                        title="Send to edit"
                        data-testid={`gallery-send-edit-${index}`}
                        onClick={() => {
                          sendOutputToReference(output);
                          setRightPanelTab('studio');
                          setGalleryLibraryOpen(false);
                        }}
                      >
                        <Pencil size={15} />
                      </GalleryIconButton>
                    )}
                    <GalleryIconButton
                      title="Copy metadata"
                      data-testid={`gallery-copy-metadata-${index}`}
                      onClick={() => void copyMetadata(output)}
                    >
                      <Copy size={15} />
                    </GalleryIconButton>
                    <GalleryIconButton
                      title="Delete record"
                      data-testid={`gallery-delete-${index}`}
                      onClick={() => deleteOutput(output.id)}
                    >
                      <Trash2 size={15} />
                    </GalleryIconButton>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

function ImportedAssetMedia({ asset }: { asset: StudioImportedAsset }) {
  if (asset.displayType === 'audio') {
    return (
      <div className="grid min-h-24 w-full place-items-center border border-modiff-border bg-modiff-surface p-3">
        <audio src={asset.url} controls className="w-full" />
      </div>
    );
  }
  if (asset.displayType === 'video') {
    return (
      <video
        src={asset.url}
        controls
        controlsList="nodownload noremoteplayback"
        className="block aspect-video w-full border border-modiff-border bg-modiff-media-backdrop object-contain"
      />
    );
  }
  return <ImageFrame src={asset.url} alt={asset.name} aspectRatio="1 / 1" maxHeight={320} bordered={false} />;
}

function ImportedAssetGrid({
  assets,
  onDelete,
  onDownload,
  onUse,
}: {
  assets: StudioImportedAsset[];
  onDelete: (id: string) => void;
  onDownload: (asset: StudioImportedAsset) => void;
  onUse: (asset: StudioImportedAsset) => void;
}) {
  if (assets.length === 0) {
    return (
      <div className="rounded-modiff-compact border border-modiff-border bg-modiff-surface p-3 text-xs text-modiff-subtle-text">
        No imported media yet.
      </div>
    );
  }

  return (
    <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3" data-testid="gallery-imported-grid">
      {assets.map((asset, index) => (
        <article
          key={asset.id}
          className="overflow-hidden border border-modiff-border bg-modiff-surface"
          data-testid={`gallery-imported-${index}`}
        >
          <ImportedAssetMedia asset={asset} />
          <div className="flex items-center justify-between gap-2 p-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-modiff-text">{asset.name}</p>
              <p className="flex min-w-0 items-center gap-1 text-xs text-modiff-subtle-text">
                <span>{asset.displayType}</span>
                <GalleryPill
                  active={asset.storage === 'backend'}
                  data-testid={`gallery-imported-storage-${index}`}
                  title={
                    asset.storage === 'backend'
                      ? (asset.backendPath ?? 'Stored through backend')
                      : 'Stored in this browser'
                  }
                >
                  {asset.storage === 'backend' ? 'Backend' : 'Local'}
                </GalleryPill>
              </p>
            </div>
            <div className="flex shrink-0 gap-1">
              <GalleryIconButton
                title="Use as input"
                data-testid={`gallery-imported-use-${index}`}
                onClick={() => onUse(asset)}
              >
                <Pencil size={15} />
              </GalleryIconButton>
              <GalleryIconButton
                title="Download asset"
                data-testid={`gallery-imported-download-${index}`}
                onClick={() => onDownload(asset)}
              >
                <Download size={15} />
              </GalleryIconButton>
              <GalleryIconButton
                title="Remove imported asset"
                data-testid={`gallery-imported-delete-${index}`}
                onClick={() => onDelete(asset.id)}
              >
                <Trash2 size={15} />
              </GalleryIconButton>
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}

function GalleryPill({
  active,
  children,
  error = false,
  icon,
  onClick,
  ...props
}: {
  'data-testid'?: string;
  active?: boolean;
  children: ReactNode;
  error?: boolean;
  icon?: ReactNode;
  onClick?: () => void;
  title?: string;
}) {
  const className = 'inline-flex items-center gap-1 rounded-modiff-compact px-2 text-xs font-semibold';
  if (!onClick) {
    return (
      <ModiffBadge
        className={cx(className, 'min-h-6')}
        tone={error ? 'error' : active ? 'success' : 'default'}
        {...props}
      >
        {icon}
        {children}
      </ModiffBadge>
    );
  }
  return (
    <ModiffChip
      active={active}
      tone={error ? 'error' : 'default'}
      className={cx(className, 'min-h-7')}
      onClick={onClick}
      {...props}
    >
      {icon}
      {children}
    </ModiffChip>
  );
}

function GalleryIconButton({
  children,
  className,
  title,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { title: string }) {
  return (
    <ModiffIconButton
      label={title}
      size="compact"
      className={cx('text-modiff-subtle-text hover:bg-modiff-surface-hover hover:text-hf-yellow', className)}
      {...props}
    >
      {children}
    </ModiffIconButton>
  );
}

function GalleryMeta({ output, modelLabel }: { output: StudioOutput; modelLabel: string }) {
  return (
    <>
      <p className="text-xs text-modiff-subtle-text">{outputSubtitle(output, modelLabel)}</p>
      <p className="break-all text-xs text-modiff-subtle-text">
        {new Date(output.createdAt).toLocaleString()} | Run {output.runId || 'untracked'} | Task{' '}
        {output.taskId || 'untracked'}
      </p>
      {output.backendImagePath && (
        <p className="break-all text-xs text-modiff-subtle-text">Stored: {output.backendImagePath}</p>
      )}
      {output.backendMediaPath && (
        <p className="break-all text-xs text-modiff-subtle-text">Stored: {output.backendMediaPath}</p>
      )}
      {output.mediaItems && output.mediaItems.length > 1 && (
        <p className="break-all text-xs text-modiff-subtle-text">
          Media items: {output.mediaItems.length} | Hash: {output.mediaCollectionHash || output.mediaHash || 'pending'}
        </p>
      )}
      {output.variationGroupId && (
        <p className="break-all text-xs text-hf-orange">
          Sweep: {output.variationLabel || 'Variant'} | {output.variationGroupId}
        </p>
      )}
      {(output.sourceOutputId || output.referenceImages.length > 0) && (
        <p className="break-all text-xs text-modiff-subtle-text">
          Source: {output.sourceOutputId || output.referenceImages.join(', ')}
        </p>
      )}
    </>
  );
}

function GalleryInspect({ output, modelLabel }: { output: StudioOutput; modelLabel: string }) {
  const mediaDetails = outputTextType(output)
    ? { displayType: outputTextType(output) }
    : isVideoOutput(output)
      ? {
          requestedSize: `${output.formSnapshot.width}x${output.formSnapshot.height}`,
          requestedNumFrames: output.formSnapshot.numFrames,
          requestedFps: output.formSnapshot.fps,
          resolvedSize: output.resolvedExecutionInputs
            ? `${outputInputDisplay(output, 'width')}x${outputInputDisplay(output, 'height')}`
            : undefined,
          encodedVideo: encodedVideoMetadata(output),
        }
      : {
          // Image-edit routes can derive geometry from references without width/height
          // call arguments. Keep actual asset geometry separate from input evidence.
          size: outputMediaSizeLabel(output) ?? 'Not captured',
          resolvedInputDimensions: {
            width: outputInputDisplay(output, 'width'),
            height: outputInputDisplay(output, 'height'),
          },
        };
  return (
    <article data-testid="gallery-inspect-view" className="border border-modiff-border bg-modiff-surface">
      <GalleryMedia output={output} maxHeight={460} />
      <div className="p-2">
        <h2 className="text-sm font-bold text-modiff-text">{outputSubtitle(output, modelLabel)}</h2>
        <p className="break-all text-xs text-modiff-subtle-text">
          {new Date(output.createdAt).toLocaleString()} | Run {output.runId || 'untracked'} | Task{' '}
          {output.taskId || 'untracked'}
        </p>
        <p className="break-all text-xs text-modiff-subtle-text">
          Repo: {output.repo} | Node: {output.nodeId}:{output.fieldKey}
        </p>
        <p className="mt-2 text-sm text-modiff-text">{output.prompt || 'No prompt recorded'}</p>
        <p className="mt-2 text-xs text-modiff-subtle-text" data-testid="resolved-inputs-status">
          {output.resolvedExecutionInputs
            ? 'Resolved node inputs captured by the backend. Connected values take precedence over saved field fallbacks. These are call arguments, not inferred library defaults.'
            : 'Legacy form/graph settings only: resolved node inputs were not captured for this output.'}
        </p>
        <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-modiff-compact border border-modiff-border bg-modiff-bg p-2 font-mono text-xs text-modiff-subtle-text">
          {JSON.stringify(
            {
              seed: outputInputDisplay(output, 'seed'),
              ...mediaDetails,
              steps: outputInputDisplay(output, 'steps'),
              guidanceScale: outputInputDisplay(output, 'guidanceScale'),
              resolvedExecutionInputs: output.resolvedExecutionInputs,
              templateLockHash: output.templateLockHash,
              promptSettingsHash: output.promptSettingsHash,
              exactTemplateCompatible: output.exactTemplateCompatible,
              mediaHash: output.mediaHash,
              mediaCollectionHash: output.mediaCollectionHash,
              mediaItems: output.mediaItems,
              variationGroupId: output.variationGroupId,
              variationLabel: output.variationLabel,
              provenance: output.provenance,
              sourceOutputId: output.sourceOutputId,
              referenceImages: output.referenceImages,
              sourceVideo: output.formSnapshot.sourceVideo,
              maskVideo: output.formSnapshot.maskVideo,
              controlVideo: output.formSnapshot.controlVideo,
              sourceAudio: output.formSnapshot.sourceAudio,
              referenceAudio: output.formSnapshot.referenceAudio,
              audioDuration: output.formSnapshot.audioDuration,
              numFrames: outputInputDisplay(output, 'numFrames'),
              fps: outputInputDisplay(output, 'fps'),
              backendImagePath: output.backendImagePath,
              backendMediaPath: output.backendMediaPath,
            },
            null,
            2,
          )}
        </pre>
      </div>
    </article>
  );
}

function GallerySettingsDiff({
  left,
  right,
  modelLabelFor,
}: {
  left: StudioOutput;
  right: StudioOutput;
  modelLabelFor: (output: StudioOutput) => string;
}) {
  const rows = [
    ['Prompt', left.prompt || 'No prompt', right.prompt || 'No prompt'],
    ['Seed', String(outputInputDisplay(left, 'seed')), String(outputInputDisplay(right, 'seed'))],
    ['Model', modelLabelFor(left), modelLabelFor(right)],
    ['Steps', String(outputInputDisplay(left, 'steps')), String(outputInputDisplay(right, 'steps'))],
    ['Guidance', String(outputInputDisplay(left, 'guidanceScale')), String(outputInputDisplay(right, 'guidanceScale'))],
    [
      'Size',
      `${outputInputDisplay(left, 'width')}x${outputInputDisplay(left, 'height')}`,
      `${outputInputDisplay(right, 'width')}x${outputInputDisplay(right, 'height')}`,
    ],
    ['Template', left.templateLabel || 'Manual', right.templateLabel || 'Manual'],
    [
      'Source',
      left.sourceOutputId || left.referenceImages.join(', ') || 'None',
      right.sourceOutputId || right.referenceImages.join(', ') || 'None',
    ],
  ];

  return (
    <article className="border border-modiff-border bg-modiff-surface p-2">
      <h3 className="mb-2 text-sm font-bold text-modiff-text">Settings diff</h3>
      <div className="grid gap-1">
        {rows.map(([label, leftValue, rightValue]) => {
          const changed = leftValue !== rightValue;
          return (
            <div
              key={label}
              className="grid gap-1 border border-modiff-border bg-modiff-bg p-2 text-xs sm:grid-cols-[90px_1fr_1fr]"
            >
              <span className={changed ? 'font-semibold text-hf-orange' : 'font-semibold text-modiff-subtle-text'}>
                {label}
              </span>
              <span className="min-w-0 break-words text-modiff-subtle-text">{leftValue}</span>
              <span className="min-w-0 break-words text-modiff-subtle-text">{rightValue}</span>
            </div>
          );
        })}
      </div>
    </article>
  );
}

function GalleryCompareCard({ output, modelLabel }: { output: StudioOutput; modelLabel: string }) {
  return (
    <article className="border border-modiff-border bg-modiff-surface">
      <GalleryMedia output={output} aspectRatio="1 / 1" />
      <div className="p-2">
        <p className="text-xs text-modiff-subtle-text">{outputSubtitle(output, modelLabel)}</p>
        {output.variationGroupId && (
          <p className="text-xs text-hf-orange">
            {output.variationLabel || 'Sweep variant'} | {output.variationGroupId}
          </p>
        )}
        <p className="max-h-16 overflow-hidden text-sm text-modiff-text">{output.prompt}</p>
      </div>
    </article>
  );
}

function LineageButton({
  output,
  modelLabel,
  onClick,
}: {
  output: StudioOutput;
  modelLabel: string;
  onClick: () => void;
}) {
  return (
    <ModiffButton
      tone="ghost"
      align="left"
      size="compact"
      className="h-auto border border-transparent px-2 py-1 text-xs text-modiff-subtle-text hover:border-modiff-border"
      onClick={onClick}
    >
      {output.variationGroupId ? 'Sweep' : output.parentId ? 'Branch' : 'Root'} | {output.variationLabel || modelLabel}{' '}
      | {new Date(output.createdAt).toLocaleString()} | {output.prompt || output.id}
    </ModiffButton>
  );
}
