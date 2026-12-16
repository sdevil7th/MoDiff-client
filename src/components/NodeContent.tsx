import { hasInlineScalarControl } from '../studio/inlineScalarControl';
// Derived from cubiq/Mellon-client and modified by the MoDiff project.

import { Fragment, lazy, memo, ReactNode, Suspense, useEffect, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { AlertTriangle, Pin, RotateCcw } from 'lucide-react';
import type { Position } from '@xyflow/react';
import { useSettingsStore } from '../stores/useSettingsStore';
import {
  autoFieldOverrideKey,
  captureWorkflowOperationContext,
  useStudioStore,
  type WorkflowOperationContext,
} from '../stores/useStudioStore';
import { formPatchForAutoCandidate, selectedAutoCandidate } from '../studio/autoResource';
import { NodeParams, type NodeParamOptions, type NodeParamSignal, useNodesStore } from '../stores/useNodeStore';
import { useFlowStore } from '../stores/useFlowStore';
import {
  adapterConsumesOffloadMode,
  EXECUTION_RECIPE_NODE,
  nodeControlGate,
  orderedActiveNodeControls,
  savedStockControlOrder,
  nodeControlSwitches,
  visibleGatedNodeControls,
} from '../workflow/gatedNodeControls';
import { classifyManagedControl } from '../studio/managedControlPolicy';
import { effectiveRecipeTiling, workflowRecipeTilingPolicy } from '../workflow/recipeTilingPresentation';
import {
  blockRuntimeOptionPresentation,
  registeredRuntimeOptionPresentation,
  runtimeOptionValues,
} from '../studio/runtimeOptions';
import { sanitizeModiffFieldStyle, type ModiffFieldStyle } from '../theme';
import type { ImageArtifact } from '../utils/imageArtifacts';
import { GraphControlButton } from '../ui/GraphControls';
import { ModiffButton, ModiffDisclosure, ModiffTooltip } from '../ui';
import { cx } from '../utils/classNames';
import { EncodeImageSummary } from './EncodeImageSummary';
import { blockControlConnectionNotesV2 } from '../studio/blockControlConnectionsV2';
import { FieldFrame } from '../ui/FieldFrame';
import { PreviewEmptyState } from '../ui/PreviewFrame';
import { operationOwnsModel } from '../workflow/operationContracts';
import { imagePreviewDecoderVisibility } from '../workflow/imagePreviewControls';
import { boundStageField, nodeFieldDisplayLabel, nodeHelpDescription } from '../workflow/nodePresentation';
import { fileBackedMediaPreviewUrl } from '../studio/outputUtils';
import { unresolvedSignalControls } from '../workflow/signalControlPresentation';
import {
  builtinUtilityOperationPresentation,
  builtinUtilityOptionPresentation,
} from '../workflow/builtinUtilityOperationPresentation';

import HandleField from '../fields/HandleField';
import InputField from '../fields/InputField';
import SelectField from '../fields/SelectField';
import RandomField from '../fields/RandomField';
import ToggleField from '../fields/ToggleField';
import AutocompleteField from '../fields/AutocompleteField';
import TextareaField from '../fields/TextareaField';
import RadioField from '../fields/RadioField';
import NumberField from '../fields/NumberField';
import RangeField from '../fields/RangeField';
import ModelSelectField from '../fields/ModelSelectField';
import LayerConfigField from '../fields/LayerConfigField';
import SelectDialogField from '../fields/SelectDialogField';

import UIButtonField from '../fields/UIButtonField';
import UILabelFieldField from '../fields/UILabelField';
import UIGroupField from '../fields/UIGroupField';
const FileBrowserField = lazy(() => import('../fields/FileBrowserField'));
const CANVAS_MEDIA_PREVIEWS = {
  ui_image: { label: 'image', Field: lazy(() => import('../fields/UIImageField')) },
  ui_imagecompare: { label: 'image comparison', Field: lazy(() => import('../fields/UIImagecompareField')) },
  ui_video: { label: 'video', Field: lazy(() => import('../fields/UIVideoField')) },
  ui_audio: { label: 'audio', Field: lazy(() => import('../fields/UIAudioField')) },
  ui_text: { label: 'text', Field: lazy(() => import('../fields/UITextField')) },
};
const SplineField = lazy(() => import('../fields/SplineField'));
const LayoutConditioningField = lazy(() => import('../fields/LayoutConditioningField'));
const PromptEnhancementControls = lazy(() => import('./PromptEnhancementControls'));

export type FieldProps = {
  nodeId: string;
  /** Owning canvas when this field contract was rendered. */
  workflowContext?: WorkflowOperationContext;
  /** DOM identity for an alternate view; graph actions always use nodeId. */
  inputId?: string;
  /** The bound stage supplies captions. Graph edits still use the displayed node and alias. */
  boundIdentity?: string;
  fieldKey: string;
  label: string;
  description?: string;
  display: string;
  disabled: boolean;
  hidden: boolean;
  style: ModiffFieldStyle;
  value: unknown;
  default: unknown;
  options: NodeParamOptions;
  optionsSource?: Record<string, unknown>;
  dataType: string;
  connectionType?: string | string[];
  fieldType: string;
  updateStore: (param: string, value: unknown, key?: keyof NodeParams) => void;
  /** Declared actions can target fields omitted from an alternate control view. */
  updateFieldActionStore?: FieldProps['updateStore'];
  module: string;
  action: string;
  isConnected?: boolean;
  onChange?: unknown;
  min?: number;
  max?: number;
  step?: number;
  fieldOptions?: Record<string, unknown>;
  artifacts?: ImageArtifact[];
  executionStatus?: string;
  progressMessage?: string;
  uiStateMessage?: string;
  onSignal?: unknown;
  signal?: NodeParamSignal;
  children?: ReactNode;
  compactHandle?: boolean;
  handlePosition?: Position;
  /** When the same source is already playable in a sibling canvas preview. */
  sourcePreview?: 'audio' | 'video';
};

type NodeContentProps = {
  nodeId: string;
  controlIdPrefix?: string;
  params: Record<string, NodeParams>;
  updateStore: (param: string, value: unknown, key?: keyof NodeParams) => void;
  updateFieldActionStore?: (origin: string, param: string, value: unknown, key?: keyof NodeParams) => void;
  module: string;
  action: string;
  mode?: 'all' | 'controls' | 'connectors';
  compactConnectors?: boolean;
  hidePreviews?: boolean;
  executionStatus?: string;
  progressMessage?: string;
  uiStateMessage?: string;
};

const NodeContent = memo(function NodeContent({
  nodeId,
  controlIdPrefix,
  params,
  updateStore,
  updateFieldActionStore,
  module,
  action,
  mode = 'all',
  compactConnectors = false,
  hidePreviews = false,
  executionStatus,
  progressMessage,
  uiStateMessage,
}: NodeContentProps) {
  // A Studio-only rerender during navigation must not reassign an old canvas
  // contract to the incoming workflow. A new immutable schema gets a new owner.
  const renderedContract = useMemo(() => ({ params, context: captureWorkflowOperationContext() }), [params]);
  // Load the same prose as the Help panel only when rendering a node with
  // ports. Labels, types and authored descriptions work without the extra file.
  const [portHelp, setPortHelp] = useState<typeof import('../workflow/nodePortHelp')>();
  const hasPorts =
    mode !== 'controls' &&
    Object.values(params).some((field) => field.isInput || field.display === 'input' || field.display === 'output');
  useEffect(() => {
    if (hasPorts && !portHelp) void import('../workflow/nodePortHelp').then(setPortHelp).catch(() => undefined);
  }, [hasPorts, portHelp]);
  const autoResourcePlan = useStudioStore((state) => state.autoResourcePlan);
  const studioForm = useStudioStore((state) => state.form);
  const autoFieldOverrides = useStudioStore((state) => state.autoFieldOverrides);
  const resetAutoFieldOverride = useStudioStore((state) => state.resetAutoFieldOverride);
  const studioResourceMode = studioForm.resourceMode;
  const studioGraphBinding = useStudioStore((state) => state.graphBinding);
  const graphNode = useFlowStore((state) => state.nodes.find((node) => node.id === nodeId));
  const blockOwner = useFlowStore((state) =>
    state.nodes.find((node) => node.id === graphNode?.data.blockProjectionOwnerId),
  );
  const nodesRegistry = useNodesStore((state) => state.nodesRegistry);
  const connectionNotes = useFlowStore(
    useShallow((state) =>
      blockControlConnectionNotesV2(
        state.nodes.find((node) => node.id === nodeId),
        params,
        state.nodes,
        state.edges,
      ),
    ),
  );
  const studioRole = graphNode?.data.studioRole;
  const setRightPanelOpen = useSettingsStore((state) => state.setRightPanelOpen);
  const setRightPanelTab = useSettingsStore((state) => state.setRightPanelTab);
  const selectedCandidate = selectedAutoCandidate(autoResourcePlan, studioForm);
  const resolved = selectedCandidate?.artifactResolution?.resolved;
  const isModelNode =
    /load|pipeline|model/i.test(`${module}.${action}`) &&
    Object.keys(params).some((key) => /model|repo|checkpoint|pipeline/i.test(key));
  const controlledStudioNode = Boolean(
    studioGraphBinding && (studioGraphBinding.managedNodeIds?.includes(nodeId) || graphNode?.data.studioOwned === true),
  );
  const showResolution = Boolean(
    controlledStudioNode &&
    isModelNode &&
    selectedCandidate &&
    (selectedCandidate.artifactResolution?.substituted ||
      (resolved?.format && resolved.format !== 'native') ||
      (selectedCandidate.quantizationMode && selectedCandidate.quantizationMode !== 'none')),
  );
  const resolvedRepo = resolved?.repo || selectedCandidate?.resolvedArtifact || selectedCandidate?.artifact || '';
  const resolutionFormat =
    resolved?.format || selectedCandidate?.artifactFormat || selectedCandidate?.quantizationMode || 'native';
  const resolutionNotice = showResolution ? (
    <GraphControlButton
      type="button"
      className="text-modiff-label mb-2 flex min-h-7 w-full items-center gap-1.5 rounded-modiff-compact border border-hf-yellow/50 bg-hf-yellow/10 px-2 py-1.5 text-left text-hf-yellow hover:bg-hf-yellow/15"
      title="Open model compatibility details"
      data-testid={`node-resolution-warning-${nodeId}`}
      onClick={() => {
        setRightPanelOpen(true);
        setRightPanelTab('compatibility');
      }}
    >
      <AlertTriangle size={13} className="shrink-0" />
      <span className="min-w-0 flex-1 truncate">
        {resolvedRepo} · {resolutionFormat}
      </span>
    </GraphControlButton>
  ) : null;
  // Workflow Auto plans resources without hiding manually authored controls.
  const autoModeActive = studioResourceMode === 'auto' && controlledStudioNode;
  const autoFormPatch = formPatchForAutoCandidate(selectedCandidate, studioForm);
  const identity = `${module}.${action}`;
  const loaderMedia =
    identity === 'modules.Audio.Load' ? 'audio' : identity === 'modules.Video.Load' ? 'video' : undefined;
  const sharedFilePreview =
    loaderMedia &&
    !hidePreviews &&
    !params.preview?.hidden &&
    params.preview?.display === 'ui_' + loaderMedia &&
    !params.preview.isInput &&
    (!params.preview.dataSource || params.preview.dataSource === 'filename')
      ? loaderMedia
      : undefined;
  const utilityOperation = builtinUtilityOperationPresentation(identity, graphNode?.data.params ?? params);
  const signalControls = useFlowStore(
    useShallow((state) => unresolvedSignalControls(nodeId, nodesRegistry[identity]?.params, state)),
  );
  const decoderVisibility = useFlowStore(
    useShallow((state) => imagePreviewDecoderVisibility(graphNode, state.nodes, state.edges)),
  );
  const gate = nodeControlGate(identity);
  const connectedGate = useFlowStore((state) =>
    Boolean(gate && state.edges.some((e) => e.target === nodeId && e.targetHandle === gate)),
  );
  const fullParams = graphNode?.data.params ?? params;
  const tilingCapabilities = useNodesStore((state) =>
    identity === EXECUTION_RECIPE_NODE ? state.studioModelCapabilities : undefined,
  );
  const tilingPolicy = useFlowStore((state) =>
    tilingCapabilities && graphNode && params.vae_tiling
      ? workflowRecipeTilingPolicy(graphNode, state.nodes, state.edges, tilingCapabilities)
      : undefined,
  );
  const modeRequiredByAdapter = useNodesStore(
    (state) => gate === 'auto_offload' && adapterConsumesOffloadMode(fullParams, state),
  );
  const switches = nodeControlSwitches(identity);
  const suppliedFields = useFlowStore(
    useShallow((state) =>
      switches ? state.edges.filter((edge) => edge.target === nodeId).map((edge) => edge.targetHandle) : [],
    ),
  );
  const orderedParams =
    mode === 'controls' ? savedStockControlOrder(graphNode?.data, params, nodesRegistry[identity]?.params) : params;
  const activeParams = switches
    ? visibleGatedNodeControls(
        switches,
        identity === EXECUTION_RECIPE_NODE
          ? effectiveRecipeTiling(orderedParams, 'vae_tiling', tilingPolicy)
          : orderedParams,
        fullParams,
        (key) => suppliedFields.includes(key),
      )
    : orderedParams;
  const activeControls = orderedActiveNodeControls(
    identity,
    activeParams,
    fullParams,
    connectedGate,
    modeRequiredByAdapter,
  );
  const fallbackWires = useFlowStore(
    useShallow((state) =>
      identity.startsWith('custom.')
        ? state.edges.filter(
            (edge) =>
              edge.target === nodeId &&
              Object.values(fullParams).some((field) => field.fallbackFor === edge.targetHandle),
          )
        : [],
    ),
  );
  const sourceNames = useFlowStore(
    useShallow((s) =>
      fallbackWires.map((edge) => s.nodes.find((n) => n.id === edge.source)?.data.label ?? 'Connected input'),
    ),
  );
  const fields = activeControls.flatMap(([key, data]: [string, NodeParams]) => {
    if (mode === 'controls' && data.fallbackFor && fallbackWires.some((edge) => edge.targetHandle === data.fallbackFor))
      return [];
    if (decoderVisibility.get(key) === false && !data.isConnected) return [];
    const declaredLabel = data.label ?? key.charAt(0).toUpperCase() + key.slice(1);
    const rawAttention =
      key === 'attention_backend' &&
      (identity === EXECUTION_RECIPE_NODE || identity === 'modules.ModularDiffusers.ModelsLoader') &&
      (declaredLabel === 'Attention Backend' || declaredLabel === 'Attention backend');
    const bound = boundStageField(data, graphNode?.data.blockInstanceV2 ?? blockOwner?.data.blockInstanceV2);
    const label =
      utilityOperation?.continuation && key === 'reference' && declaredLabel === 'Reference Audio'
        ? 'Continuation Audio'
        : nodeFieldDisplayLabel(bound?.identity ?? identity, bound?.key ?? key, declaredLabel);
    const display = data.isInput ? 'input' : data.display || '';
    const dataType = (
      Array.isArray(data.type) && data.type.length > 0 ? data.type[0] : data.type || 'string'
    ) as string;
    const connectionType = data.type || 'string';
    const options = builtinUtilityOptionPresentation(
      identity,
      key,
      blockRuntimeOptionPresentation(data.options || [], key, data, graphNode, blockOwner, nodesRegistry) ??
        registeredRuntimeOptionPresentation(data.options || [], key, nodesRegistry[identity]?.params),
    );
    const fieldType = getFieldType(display, dataType, options);
    // A managed model choice already resolves the repository, implementation
    // route and pipeline class atomically. Keep model_type in the persisted
    // execution contract, but do not offer it as a second, conflicting choice.
    // Raw implementation nodes have no operation owner and retain the field for
    // low-level/custom contract authoring.
    const derivedPipelineType =
      key === 'model_type' && operationOwnsModel(graphNode?.data.operationAuthoring?.operation);
    const inactiveUtilityField = utilityOperation?.inactive.has(key);
    const hidden = Boolean(
      (data.hidden && decoderVisibility.get(key) !== true) ||
      derivedPipelineType ||
      signalControls.has(key) ||
      inactiveUtilityField,
    );
    const configuredValue = data.value ?? data.default;
    const selectedFile = params.file?.value ?? params.file?.default;
    let fileBackedLoaderPreview: string | string[] | undefined;
    if ((fieldType === 'ui_audio' || fieldType === 'ui_video') && /(?:^|\.)Load$/i.test(action)) {
      const kind = fieldType === 'ui_audio' ? 'audio' : 'video';
      if (typeof selectedFile === 'string') fileBackedLoaderPreview = fileBackedMediaPreviewUrl(selectedFile, kind);
      else if (Array.isArray(selectedFile)) {
        fileBackedLoaderPreview = selectedFile
          .filter((value): value is string => typeof value === 'string')
          .map((value) => fileBackedMediaPreviewUrl(value, kind));
      }
    }
    // Older runs stored `/cache/<node>/filename/...` for file-backed previews.
    // That endpoint contains the filename as text, not the media bytes. Loader
    // nodes can render their selected file directly before or after execution.
    const value = fileBackedLoaderPreview ?? configuredValue;
    const isConnected = display === 'input' || display === 'output' ? data.isConnected || false : undefined;
    const classification = classifyManagedControl(studioRole, key, data);
    const autoManaged = autoModeActive && classification.surface === 'advanced';
    const autoOverride = autoFieldOverrides[autoFieldOverrideKey(nodeId, key)];
    const autoValue = controlledStudioNode
      ? classification.formKey && autoFormPatch[classification.formKey] !== undefined
        ? autoFormPatch[classification.formKey]
        : autoValueForField(key, data.default, selectedCandidate, studioForm)
      : data.default;

    const props: FieldProps = {
      nodeId,
      boundIdentity: bound?.identity,
      workflowContext: renderedContract.context,
      inputId: controlIdPrefix ? `${controlIdPrefix}:${nodeId}:${key}` : undefined,
      value,
      label,
      description:
        nodeHelpDescription(bound?.identity ?? identity, bound?.key ?? key, data.description) ||
        ((display === 'input' || display === 'output') && !data.fieldOptions?.connectionDescription
          ? portHelp?.builtinPortPurpose(bound?.identity ?? identity, bound?.key ?? key, data.type, display)
          : undefined),
      display,
      isConnected,
      dataType,
      connectionType,
      fieldType,
      hidden,
      sourcePreview: key === 'file' && fieldType === 'filebrowser' ? sharedFilePreview : undefined,
      updateStore,
      updateFieldActionStore: updateFieldActionStore
        ? (param: string, nextValue: unknown, property?: keyof NodeParams) =>
            updateFieldActionStore(key, param, nextValue, property)
        : undefined,
      module,
      action,
      onChange: data.onChange,
      fieldKey: key,
      default: data.default,
      options,
      style: sanitizeModiffFieldStyle(data.style, `${nodeId}.${key}`),
      disabled: Boolean(data.disabled || (!hasInlineScalarControl(data) && connectionNotes[key])),
      min: data.min,
      max: data.max,
      step: data.step,
      fieldOptions: {
        ...data.fieldOptions,
        ...(rawAttention
          ? {
              attentionControl: true,
              attentionDevice:
                fullParams.device?.isConnected || fullParams.device?.signal || fullParams.device?.dataSource
                  ? undefined
                  : (fullParams.device?.value ?? fullParams.device?.default),
            }
          : {}),
        ...(label !== declaredLabel ? { wrapConnectionLabel: true } : {}),
        ...(inactiveUtilityField && isConnected ? { connectionDescription: 'Unused by this operation' } : {}),
        ...(connectionNotes[key] ? { connectedControlNote: connectionNotes[key] } : {}),
      },
      artifacts: data.artifacts,
      executionStatus,
      progressMessage,
      uiStateMessage,
      optionsSource: data.optionsSource || {},
      signal: data.signal,
      onSignal: data.onSignal,
    };

    const field = {
      key,
      props,
      autoManaged,
      autoOverride: Boolean(autoOverride),
      resetAutoOverride: () => {
        updateStore(key, autoValue, 'value');
        resetAutoFieldOverride(nodeId, key);
      },
      surface:
        !controlledStudioNode &&
        identity.startsWith('modules.DiffusersImage.') &&
        ['LoadPipeline', 'Generate', 'Edit', 'Inpaint'].includes(action) &&
        ['revision', 'pipeline_class', 'mode', 'output_type'].includes(key)
          ? ('advanced' as const)
          : (controlledStudioNode || data.fieldOptions?.controlTier === 'advanced') && !isPreviewFieldType(fieldType)
            ? classification.surface
            : ('main' as const),
    };
    if (!hasInlineScalarControl(data)) return [field];
    const inlineDisplay = data.display || '';
    const inline = {
      ...field,
      key: `${key}:control`,
      props: {
        ...props,
        display: inlineDisplay,
        fieldType: getFieldType(inlineDisplay, dataType, options),
        disabled: props.disabled || Boolean(data.isConnected || connectionNotes[key]),
        fieldOptions: {
          ...props.fieldOptions,
          suppressInitialFieldAction: true,
          ...(data.isConnected || connectionNotes[key]
            ? {
                connectedControlNote:
                  connectionNotes[key] || 'Supplied by a connected input; disconnect to edit the stored value.',
              }
            : {}),
        },
      },
    };
    return [field, inline];
  });
  const connectors = fields.filter(({ props }) => props.fieldType === 'input' || props.fieldType === 'output');
  const controls = fields.filter(
    ({ props }) =>
      props.fieldType !== 'input' &&
      props.fieldType !== 'output' &&
      (!hidePreviews || !isPreviewFieldType(props.fieldType)),
  );

  if (mode === 'connectors') {
    if (connectors.length === 0) return null;
    const inputs = connectors.filter(({ props }) => props.fieldType === 'input');
    const outputs = connectors.filter(({ props }) => props.fieldType === 'output');

    return (
      <div
        aria-label="Node connectors"
        className={cx(
          'nodrag relative z-10 grid w-full shrink-0 grid-cols-2 overflow-visible border-t border-modiff-border-subtle bg-modiff-bg text-modiff-subtle-text',
          compactConnectors ? 'min-h-7 py-1' : 'min-h-9 py-1.5',
        )}
        data-connector-layout="bottom-tray"
        data-testid={`node-connector-tray-${nodeId}`}
        role="group"
      >
        <div className="grid min-w-0 grid-cols-1 content-start gap-1 pr-2">
          {inputs.map(({ key, props }) => (
            <FieldMemo key={key} {...props} compactHandle={compactConnectors} />
          ))}
        </div>
        <div className="grid min-w-0 grid-cols-1 content-start gap-1 border-l border-modiff-border-subtle pl-2">
          {outputs.map(({ key, props }) => (
            <FieldMemo key={key} {...props} compactHandle={compactConnectors} />
          ))}
        </div>
      </div>
    );
  }

  const renderFields = mode === 'controls' ? controls : [...controls, ...connectors];
  const signalNotes = new Set(
    renderFields.flatMap(({ props }) => {
      const note = signalControls.get(props.fieldKey);
      return note ? [note] : [];
    }),
  );
  // Keep field ownership stable across presentations. Moving a control between
  // parents remounts its initialization hook and can repeat backend actions.
  const mainFields = renderFields.filter(({ surface }) => surface === 'main');
  const advancedFields = renderFields.filter(({ surface }) => surface === 'advanced');

  const orderedMainFields = orderedFieldElements(mainFields);
  const orderedAdvancedFields = orderedFieldElements(advancedFields);
  const orderedInternalFields = orderedFieldElements(renderFields.filter(({ surface }) => surface === 'hidden'));
  const collapseAdvanced = true;
  const encodeImageSummary =
    /ModularDiffusers/.test(module) && action === 'ImageEncode' ? (
      <EncodeImageSummary
        nodeId={nodeId}
        params={params}
        executionStatus={executionStatus}
        progressMessage={progressMessage}
      />
    ) : null;

  return (
    <>
      {graphNode?.data.operationAuthoring?.ancillaryParent &&
      !graphNode.data.blockInstanceV2 &&
      !graphNode.data.blockProjectionOwnerId ? (
        <Suspense fallback={<span hidden data-node-layout-pending />}>
          <PromptEnhancementControls ownerId={graphNode.id} />
        </Suspense>
      ) : null}
      {encodeImageSummary}
      {resolutionNotice}
      {fallbackWires.map((edge, index) => (
        <div key={edge.id} className="flex items-center justify-between gap-2 text-xs">
          <span className="min-w-0 break-words">
            {fullParams[edge.targetHandle ?? '']?.label ?? edge.targetHandle} from {sourceNames[index]}
          </span>
          <ModiffButton size="compact" onClick={() => useFlowStore.getState().removeEdges(edge.id)}>
            Disconnect
          </ModiffButton>
        </div>
      ))}
      {[...signalNotes].map((note) => (
        <p className="px-2 py-1 text-xs text-modiff-subtle-text" key={note} role="note">
          {note}
        </p>
      ))}
      {orderedMainFields}
      {orderedInternalFields.length > 0 && (
        <div className={collapseAdvanced ? 'hidden' : 'contents'}>{orderedInternalFields}</div>
      )}
      {orderedAdvancedFields.length > 0 ? (
        <ModiffDisclosure
          label="Advanced"
          data-testid={collapseAdvanced ? `node-advanced-controls-${nodeId}` : undefined}
          collapsible={collapseAdvanced}
          unmount={false}
          className={
            collapseAdvanced ? 'rounded-modiff-compact border border-modiff-border-subtle bg-modiff-bg/40' : 'contents'
          }
          buttonClassName="min-h-7 text-xs"
          panelClassName={
            collapseAdvanced ? 'grid min-w-0 grid-cols-1 gap-2 border-t border-modiff-border-subtle p-2' : 'contents'
          }
        >
          {orderedAdvancedFields}
        </ModiffDisclosure>
      ) : null}
    </>
  );
});

export default NodeContent;

const customFieldCache: Record<string, React.LazyExoticComponent<React.ComponentType<FieldProps>>> = {};

const getCustomField = (fieldName: string, module: string) => {
  const cacheKey = `${module}.${fieldName}`;

  if (!customFieldCache[cacheKey]) {
    customFieldCache[cacheKey] = lazy(() => import(`@custom-fields/${fieldName}.tsx`));
  }
  return customFieldCache[cacheKey];
};

const GroupMemo = memo((props: FieldProps) => {
  return <UIGroupField props={props}>{props.children}</UIGroupField>;
});

type ClassifiedField = {
  autoManaged: boolean;
  autoOverride: boolean;
  key: string;
  props: FieldProps;
  resetAutoOverride: () => void;
  surface: 'main' | 'advanced' | 'hidden';
};

const AUTO_MANAGED_MESSAGE =
  'Auto manages this setting until you edit it. Your edit stays pinned to this workflow while Auto manages the other settings.';
const AUTO_OVERRIDE_MESSAGE = 'Pinned override for this workflow. Auto remains active for other settings.';

function autoValueForField(
  fieldKey: string,
  defaultValue: unknown,
  candidate: ReturnType<typeof selectedAutoCandidate>,
  form: ReturnType<typeof useStudioStore.getState>['form'],
) {
  if (!candidate) return defaultValue;
  if (/^(model|model_id|repo_id)$/.test(fieldKey)) {
    return candidate.resolvedArtifact ?? candidate.artifact ?? candidate.modelRepo ?? defaultValue;
  }
  if (fieldKey === 'pipeline_class') return candidate.pipelineClass ?? defaultValue;
  if (fieldKey === 'dtype') return candidate.dtype ?? form.dtype;
  if (fieldKey === 'device') return form.device;
  if (fieldKey === 'offload_mode') return candidate.offloadMode ?? form.offloadMode;
  if (fieldKey === 'auto_offload') return (candidate.offloadMode ?? form.offloadMode) !== 'none';
  if (fieldKey === 'quantization_mode' || fieldKey === 'backend') {
    return candidate.quantizationMode ?? form.quantizationMode;
  }
  if (fieldKey === 'quantized_components' || fieldKey === 'components') {
    return candidate.quantizedComponents ?? defaultValue;
  }
  return defaultValue;
}

function fieldElement(field: ClassifiedField) {
  const content = <FieldMemo {...field.props} />;
  const connectionNote = field.props.fieldOptions?.connectedControlNote;
  if (typeof connectionNote === 'string')
    return (
      <div
        key={field.key}
        role="group"
        aria-label={`${field.props.label} uses a connected value`}
        data-connected-control={field.key}
      >
        {content}
        <p role="note" className="px-2 pb-2 text-xs text-modiff-subtle-text">
          {connectionNote}
        </p>
      </div>
    );
  if (!field.autoManaged) return <Fragment key={field.key}>{content}</Fragment>;
  return (
    <ModiffTooltip<HTMLDivElement>
      key={field.key}
      content={field.autoOverride ? AUTO_OVERRIDE_MESSAGE : AUTO_MANAGED_MESSAGE}
    >
      {(tooltipProps) => (
        <div
          {...tooltipProps}
          role="group"
          aria-label={field.autoOverride ? AUTO_OVERRIDE_MESSAGE : AUTO_MANAGED_MESSAGE}
          className="relative"
          data-auto-managed-control={field.key}
          data-auto-override={field.autoOverride || undefined}
        >
          {content}
          {field.autoOverride ? (
            <div className="mt-1 flex items-center justify-end gap-0.5 border-t border-modiff-border-subtle pt-1">
              <span
                aria-label="Pinned Auto override"
                className="grid size-7 place-items-center text-hf-yellow"
                title={AUTO_OVERRIDE_MESSAGE}
              >
                <Pin size={13} aria-hidden="true" />
              </span>
              <GraphControlButton
                type="button"
                aria-label={`Reset ${field.props.label} to Auto`}
                title={`Reset ${field.props.label} to Auto`}
                className="grid size-7 place-items-center rounded-modiff-compact text-modiff-subtle-text hover:bg-modiff-surface-hover hover:text-modiff-text"
                onClick={field.resetAutoOverride}
              >
                <RotateCcw size={13} aria-hidden="true" />
              </GraphControlButton>
            </div>
          ) : null}
        </div>
      )}
    </ModiffTooltip>
  );
}

function orderedFieldElements(fields: ClassifiedField[]) {
  const groupFields: Record<string, { field: ClassifiedField; children: ClassifiedField[] }> = {};
  const groupedFieldKeys = new Set<string>();

  fields.forEach((field) => {
    if (field.props.fieldType !== 'ui_group' || !Array.isArray(field.props.options)) return;
    groupFields[field.key] = { field, children: [] };
    runtimeOptionValues(field.props.options, { includeDisabled: true }).forEach((optionKey) => {
      const child = fields.find((candidate) => candidate.key === optionKey);
      if (child && !groupedFieldKeys.has(optionKey)) {
        groupFields[field.key]?.children.push(child);
        groupedFieldKeys.add(optionKey);
      }
    });
  });

  return fields
    .filter(({ key }) => !groupedFieldKeys.has(key))
    .map((field) => {
      const group = groupFields[field.key];
      if (!group) return fieldElement(field);
      return (
        <GroupMemo key={field.key} {...field.props}>
          {group.children.map(fieldElement)}
        </GroupMemo>
      );
    });
}

const FieldMemo = memo((props: FieldProps) => {
  if (props.display.startsWith('custom')) {
    const fieldName = props.display.split('.');
    const CustomField = getCustomField(fieldName[fieldName.length - 1] ?? props.display, props.module);
    return (
      <Suspense fallback={<div data-node-layout-pending>Loading custom field...</div>}>
        {CustomField ? <CustomField {...props} /> : <div>Custom field not found</div>}
      </Suspense>
    );
  }

  switch (props.fieldType) {
    case 'input':
    case 'output':
      return <HandleField {...props} />;
    case 'number':
    case 'slider':
      return <NumberField {...props} />;
    case 'filebrowser':
      return (
        <Suspense
          fallback={
            <div hidden={props.hidden} data-node-layout-pending>
              Loading file input…
            </div>
          }
        >
          <FileBrowserField {...props} />
        </Suspense>
      );
    case 'select':
      return <SelectField {...props} />;
    case 'random':
      return <RandomField {...props} />;
    case 'checkbox':
    case 'switch':
      return <ToggleField {...props} />;
    case 'autocomplete':
      return <AutocompleteField {...props} />;
    case 'textarea':
      return <TextareaField {...props} />;
    case 'radio':
      return <RadioField {...props} />;
    case 'range':
      return <RangeField {...props} />;
    case 'spline':
      return (
        <Suspense
          fallback={
            <FieldFrame
              dataKey={props.fieldKey}
              hidden={props.hidden}
              disabled={props.disabled}
              layoutStyle={props.style}
            >
              <div
                data-node-layout-pending
                role="status"
                className="nodrag nowheel grid min-h-32 place-items-center text-xs text-modiff-subtle-text"
              >
                Loading curve editor…
              </div>
            </FieldFrame>
          }
        >
          <SplineField {...props} />
        </Suspense>
      );
    case 'modelselect':
      return <ModelSelectField {...props} />;
    case 'layerconfig':
      return <LayerConfigField {...props} />;
    case 'layout':
      return (
        <Suspense
          fallback={
            <div data-node-layout-pending role="status">
              Loading layout editor...
            </div>
          }
        >
          <LayoutConditioningField {...props} />
        </Suspense>
      );
    case 'selectdialog':
      return <SelectDialogField {...props} />;
    case 'ui_text':
    case 'ui_image':
    case 'ui_imagecompare':
    case 'ui_video':
    case 'ui_audio': {
      const { label, Field } = CANVAS_MEDIA_PREVIEWS[props.fieldType];
      return (
        <Suspense
          fallback={
            <FieldFrame
              dataKey={props.fieldKey}
              hidden={props.hidden}
              disabled={props.disabled}
              layoutStyle={props.style}
            >
              <div data-node-layout-pending role="status">
                <PreviewEmptyState
                  kind={props.fieldType === 'ui_audio' ? 'audio' : props.fieldType === 'ui_text' ? 'text' : 'visual'}
                  compact={props.fieldOptions?.compactPreview === true}
                  message={'Loading ' + label + ' preview…'}
                />
              </div>
            </FieldFrame>
          }
        >
          <Field {...props} />
        </Suspense>
      );
    }
    case 'ui_button':
      return <UIButtonField {...props} />;
    case 'ui_label':
      return <UILabelFieldField {...props} />;
    case 'ui_group':
      // this should never happen, handled in GroupMemo
      return null;
    case 'default':
    case 'string':
    default:
      return <InputField {...props} />;
  }
});

function getFieldType(display: string, dataType: string, options: unknown) {
  dataType = dataType.toLowerCase();

  if (display === 'input' || display === 'output') {
    return display;
  }

  if (dataType.startsWith('bool')) {
    return display === 'checkbox' || display === 'icontoggle' ? display : 'switch';
  }

  if (display.startsWith('ui_')) {
    return display;
  }

  if (dataType === 'text' || display.startsWith('text')) {
    return 'textarea';
  }

  if (display) {
    return display;
  }

  // Backend schemas commonly serialize "no options" as [] or {}. Treating any
  // object as a select turned numeric fields such as Export Video FPS into a
  // disabled "16 (unavailable)" dropdown. Only a real option set is a select.
  if (runtimeOptionValues(options, { includeDisabled: true }).length > 0) {
    return 'select';
  }

  if (dataType.startsWith('int') || dataType === 'float' || dataType === 'number') {
    return display === 'slider' ? 'slider' : 'number';
  }

  return 'text';
}

function isPreviewFieldType(fieldType: string) {
  return ['ui_image', 'ui_video', 'ui_audio', 'ui_text', 'ui_imagecompare'].includes(fieldType);
}
