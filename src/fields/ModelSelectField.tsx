// Derived from cubiq/Mellon-client and modified by the MoDiff project.

import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useFlowStore } from '../stores/useFlowStore';
import { operationAuthoring } from '../workflow/operationAuthoringHint';
import { operationOwnsModel } from '../workflow/operationContracts';
import { useShallow } from 'zustand/react/shallow';

import { FieldProps } from '../components/NodeContent';

import AutocompleteField from './AutocompleteField';

import { Download, Library, LoaderCircle, RefreshCw } from 'lucide-react';
import { useNodesStore } from '../stores/useNodeStore';
import { useSettingsStore } from '../stores/useSettingsStore';
import { useWebsocketStore } from '../stores/useWebsocketStore';
import { isHfDownloadActive } from '../studio/modelInstall';
import {
  compatibleInstalledHubModels,
  compatibleInstalledLocalModels,
  parseModelSelectionFilters,
} from '../studio/modelSelection';
import { FieldFrame, ModiffButton, ModiffDialog, ModiffSearchInput } from '../ui';
import { GraphIconButton } from '../ui/GraphControls';
import { enqueueSnackbar } from '../ui/snackbar';
import fieldAction, { fieldActionSource } from '../utils/fieldAction';
import { deepEqual } from '../utils/deepEqual';
import { useInitialFieldAction } from '../utils/useInitialFieldAction';
import { installModelField, modelFieldIsInstalled } from '../utils/modelFieldInstall';

type ModelSource = 'hub' | 'local';
type ModelFieldValue = { source: ModelSource; value: unknown };

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function asModelSource(value: unknown): ModelSource | null {
  return value === 'hub' || value === 'local' ? value : null;
}

function asModelSources(value: unknown): ModelSource[] {
  if (Array.isArray(value)) {
    const sources = value.map(asModelSource).filter((item): item is ModelSource => item !== null);
    return sources.length > 0 ? sources : ['hub', 'local'];
  }
  const source = asModelSource(value);
  return source ? [source] : ['hub', 'local'];
}

function asModelFieldValue(value: unknown, fallbackSource: ModelSource): ModelFieldValue {
  if (typeof value === 'string') return { source: fallbackSource, value };
  if (isRecord(value)) {
    return {
      source: asModelSource(value.source) ?? fallbackSource,
      value: value.value ?? '',
    };
  }
  return { source: fallbackSource, value: '' };
}

const OperationModelField = lazy(() => import('../components/OperationModelField'));

export default function ModelSelectField(props: FieldProps) {
  const root = useFlowStore((state) => state.nodes.find((n) => n.id === props.nodeId));
  if (
    root &&
    (root.data.blockInstanceV2 ||
      root.data.userBlockSnapshot ||
      operationOwnsModel(operationAuthoring(root)?.operation))
  )
    return (
      <Suspense
        fallback={
          <span data-node-layout-pending role="status">
            Loading model choices…
          </span>
        }
      >
        <OperationModelField
          root={root}
          field={props}
          value={String(asModelFieldValue(props.value, 'hub').value ?? '')}
          fallback={<RawModelSelectField {...props} />}
        />
      </Suspense>
    );
  return <RawModelSelectField {...props} />;
}

function RawModelSelectField(props: FieldProps) {
  const fieldScope = useFlowStore(
    useShallow((state) => {
      const owner = state.nodes.find((node) => node.id === props.nodeId);
      const blockOwner = owner?.data.blockProjectionOwnerId
        ? state.nodes.find((node) => node.id === owner.data.blockProjectionOwnerId)
        : undefined;
      return { owner, blockOwner, edges: state.edges };
    }),
  );
  const fieldGraph = {
    nodes: [fieldScope.owner, fieldScope.blockOwner].filter((node) => node !== undefined),
    edges: fieldScope.edges,
  };
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState('');
  const [pickerError, setPickerError] = useState<string | null>(null);
  const actionTimerRef = useRef(0);
  const latestActionPropsRef = useRef(props);
  latestActionPropsRef.current = props;
  const activeSources = asModelSources(props.fieldOptions?.sources);
  const fallbackSource = activeSources[0] ?? 'hub';
  const propsValue =
    typeof props.value === 'string' && activeSources.length === 1
      ? { source: fallbackSource, value: props.value }
      : asModelFieldValue(props.value, fallbackSource);
  const sourceType = activeSources.length === 1 ? fallbackSource : propsValue.source;
  const fieldValue = propsValue.value ?? '';
  const currentModelId = typeof fieldValue === 'string' ? fieldValue.trim() : '';
  const { fetchHfCache, fetchLocalModels, hfCache, hfDownloadProgress, installHfModel, isLoading, localModels } =
    useNodesStore(
      useShallow((state) => ({
        fetchHfCache: state.fetchHfCache,
        fetchLocalModels: state.fetchLocalModels,
        hfCache: state.hfCache,
        hfDownloadProgress: state.hfDownloadProgress,
        installHfModel: state.installHfModel,
        isLoading: state.isLoading,
        localModels: state.localModels,
      })),
    );
  const sid = useWebsocketStore((state) => state.sid);
  const setModelManagerOpener = useSettingsStore((state) => state.setModelManagerOpener);
  const filters = parseModelSelectionFilters(props.fieldOptions?.filter);
  const hubFilter = filters.hub;
  const localFilter = filters.local;
  const hubOptions = useMemo(
    () =>
      compatibleInstalledHubModels({
        classNameFilter: hubFilter.className,
        filterValid: hubFilter.valid,
        idFilter: hubFilter.id,
        items: hfCache,
      }),
    [hfCache, hubFilter.className, hubFilter.id, hubFilter.valid],
  );
  const localModelOptions = useMemo(
    () =>
      compatibleInstalledLocalModels({
        classNameFilter: localFilter.className,
        filterValid: localFilter.valid,
        idFilter: localFilter.id,
        items: localModels,
      }),
    [localFilter.className, localFilter.id, localFilter.valid, localModels],
  );
  const currentInstalled = currentModelId
    ? sourceType === 'local'
      ? localModels.some((item) => item === currentModelId)
      : modelFieldIsInstalled(props, currentModelId, hfCache, fieldGraph)
    : false;
  const currentOptions = sourceType === 'hub' ? hubOptions : localModelOptions;
  const pickerOptions = currentOptions.filter((id) => id.toLowerCase().includes(pickerQuery.trim().toLowerCase()));
  const installProgress = currentModelId ? hfDownloadProgress[currentModelId] : undefined;
  const installActive = isHfDownloadActive(installProgress);

  const scheduleFieldAction = (value: ModelFieldValue) => {
    clearTimeout(actionTimerRef.current);
    const scheduledAction = props.onChange;
    actionTimerRef.current = window.setTimeout(() => {
      const source = fieldActionSource(props);
      if (source?.param && deepEqual(source.param.onChange, scheduledAction)) {
        void fieldAction(latestActionPropsRef.current, value);
      }
    }, 250);
  };

  const handleSourceTypeChange = (source: ModelSource) => {
    const nextValue = { ...propsValue, value: '', source };
    props.updateStore(props.fieldKey, nextValue);
    scheduleFieldAction(nextValue);
  };

  const handleFieldChange = (key: string, value: unknown) => {
    const nextValue = isRecord(value) ? value.value : (value ?? null);
    const nextModelValue = { ...propsValue, value: nextValue };
    props.updateStore(key, nextModelValue);
    scheduleFieldAction(nextModelValue);
  };

  useInitialFieldAction(props);
  useEffect(() => () => clearTimeout(actionTimerRef.current), []);

  const handleRefresh = async () => {
    props.updateStore(props.fieldKey, true, 'disabled');
    try {
      await fetchHfCache(true);
      await fetchLocalModels(true);
    } finally {
      props.updateStore(props.fieldKey, false, 'disabled');
    }
  };

  const handleInstall = async () => {
    if (!currentModelId || sourceType !== 'hub' || installActive) return;
    try {
      await installModelField(props, currentModelId, sid, installHfModel);
      enqueueSnackbar(`${currentModelId} installed`, { variant: 'success', autoHideDuration: 2200 });
    } catch (error) {
      enqueueSnackbar(error instanceof Error ? error.message : `Could not install ${currentModelId}`, {
        variant: 'error',
      });
    }
  };

  const handleOpenModels = () => {
    setPickerError(null);
    setPickerQuery('');
    setPickerOpen(true);
  };

  return (
    <FieldFrame dataKey={props.fieldKey} hidden={props.hidden} layoutStyle={props.style} className="modiff-field">
      <div className="nodrag inline-flex overflow-hidden rounded-modiff-compact border border-modiff-border">
        {activeSources.includes('hub') && (
          <SourceButton
            active={sourceType === 'hub'}
            disabled={props.disabled || isLoading}
            onClick={() => handleSourceTypeChange('hub')}
            title="Hugging Face Hub"
          >
            HF&nbsp;Hub
          </SourceButton>
        )}
        {activeSources.includes('local') && (
          <SourceButton
            active={sourceType === 'local'}
            disabled={props.disabled || isLoading}
            onClick={() => handleSourceTypeChange('local')}
            title="Local Models"
          >
            Local
          </SourceButton>
        )}
      </div>
      <div className="flex w-full items-center justify-between gap-1">
        <div className="z-[1] min-w-0 flex-1">
          <AutocompleteField
            {...props}
            onChange={undefined}
            value={fieldValue}
            disabled={props.disabled || isLoading}
            fieldOptions={{ ...props.fieldOptions, emptyMessage: 'No compatible installed models' }}
            options={sourceType === 'hub' ? hubOptions : localModelOptions}
            updateStore={handleFieldChange}
          />
        </div>
        <GraphIconButton
          type="button"
          onClick={handleRefresh}
          className="shrink-0 hover:text-hf-yellow"
          disabled={props.disabled || isLoading}
          label="Refresh models"
        >
          {isLoading ? <LoaderCircle size={16} className="animate-spin" /> : <RefreshCw size={16} />}
        </GraphIconButton>
        {sourceType === 'hub' && currentModelId && !currentInstalled ? (
          <GraphIconButton
            type="button"
            onClick={handleInstall}
            disabled={props.disabled || isLoading || installActive}
            label={`Install ${currentModelId}`}
          >
            {installActive ? <LoaderCircle size={16} className="animate-spin" /> : <Download size={16} />}
          </GraphIconButton>
        ) : null}
        <GraphIconButton
          type="button"
          onClick={handleOpenModels}
          disabled={props.disabled || isLoading}
          label={`Browse models for ${props.label}`}
        >
          <Library size={16} />
        </GraphIconButton>
      </div>
      {pickerOpen ? (
        <ModiffDialog open title={`Choose model for ${props.label}`} onClose={() => setPickerOpen(false)}>
          <div className="space-y-3">
            <ModiffSearchInput
              aria-label="Search installed models"
              placeholder="Search by repository ID"
              value={pickerQuery}
              onChange={(e) => setPickerQuery(e.target.value)}
              onClear={() => setPickerQuery('')}
            />
            {pickerError ? <p role="alert">{pickerError}</p> : null}
            <div className="max-h-80 space-y-2 overflow-y-auto overscroll-contain">
              {pickerOptions.map((id) => (
                <ModiffButton
                  key={id}
                  className="h-auto w-full"
                  align="left"
                  onClick={() => {
                    if (!fieldActionSource(props)) {
                      setPickerError('This node or workflow changed. Reopen its model picker.');
                      return;
                    }
                    handleFieldChange(props.fieldKey, id);
                    setPickerOpen(false);
                  }}
                >
                  <span className="min-w-0 flex-1 break-all">{id}</span>
                  <span className="ml-auto shrink-0 text-xs text-modiff-subtle-text">Downloaded</span>
                </ModiffButton>
              ))}
            </div>
            {!pickerOptions.length ? (
              <p role="status">
                {currentOptions.length
                  ? 'No compatible installed models match this search.'
                  : 'No installed models match this input. For a component loader, select its model type first. Check the model files in Models if a compatible model is missing.'}
              </p>
            ) : null}
            <ModiffButton
              onClick={async () => {
                await handleRefresh();
              }}
            >
              Refresh models
            </ModiffButton>
            <ModiffButton
              onClick={() => {
                setPickerOpen(false);
                setModelManagerOpener({ nodeId: null, fieldKey: null });
              }}
            >
              Manage model files
            </ModiffButton>
          </div>
        </ModiffDialog>
      ) : null}
    </FieldFrame>
  );
}

function SourceButton({
  active,
  children,
  disabled,
  onClick,
  title,
}: {
  active: boolean;
  children: React.ReactNode;
  disabled?: boolean;
  onClick: () => void;
  title: string;
}) {
  return (
    <ModiffButton
      type="button"
      size="compact"
      tone={active ? 'primary' : 'ghost'}
      className="nodrag nowheel px-2"
      disabled={disabled}
      onClick={onClick}
      title={title}
    >
      {children}
    </ModiffButton>
  );
}
