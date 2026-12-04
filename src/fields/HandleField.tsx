// Derived from cubiq/Mellon-client and modified by the MoDiff project.

import { Position, useUpdateNodeInternals } from '@xyflow/react';
import { useShallow } from 'zustand/react/shallow';
import { FieldProps } from '../components/NodeContent';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import fieldAction, { consumeAutomaticSignalFieldActionSuppression, relaySignal } from '../utils/fieldAction';
import { dataTypeClass, normalizeDataType } from '../utils/dataTypeCategory';
import { FieldFrame } from '../ui';
import { useGraphFixStore } from '../stores/useGraphFixStore';
import { cx } from '../utils/classNames';
import {
  portColor,
  connectionTypeGradient,
  connectionTypes,
  edgeAppearance,
  handleComponentRole,
} from '../theme/connectionTypes';
import { componentStyles } from '../theme/componentPortRole';
import { useFlowStore } from '../stores/useFlowStore';
import { GraphTypedHandle } from '../ui/GraphTypedHandle';
import { GraphControlButton } from '../ui/GraphControls';
import { isSourceFileField } from '../components/sourceEditor/sourceField';

const ConnectedSourceEditor = lazy(() => import('../components/sourceEditor/ConnectedSourceEditor'));

export default function HandleField(props: FieldProps) {
  const type = props.fieldType === 'output' ? 'source' : 'target';
  const position = props.handlePosition ?? (props.fieldType === 'output' ? Position.Right : Position.Left);
  const textAlignClassName = props.fieldType === 'output' ? 'text-right' : 'text-left';
  const isCompact = Boolean(props.compactHandle);
  const wrapLabel =
    props.fieldOptions?.wrapConnectionLabel === true ||
    (props.fieldType === 'output' && props.fieldKey.startsWith('iteration_previous__'));
  const updateNodeInternals = useUpdateNodeInternals();
  const propsRef = useRef(props);
  propsRef.current = props;
  const { fieldKey, isConnected, nodeId, onChange, onSignal, signal } = props;
  const suppressInitialFieldAction = props.fieldOptions?.suppressInitialFieldAction === true;
  const suppressAutomaticSignalAction = props.fieldOptions?.suppressAutomaticSignalAction === true;
  const { node, incoming, source } = useFlowStore(
    useShallow((state) => {
      const node = state.nodes.find((item) => item.id === nodeId);
      const incoming =
        type === 'target'
          ? state.edges.find((edge) => edge.target === nodeId && edge.targetHandle === fieldKey)
          : undefined;
      const source = incoming ? state.nodes.find((item) => item.id === incoming.source) : undefined;
      return { node, incoming, source };
    }),
  );
  const connected = incoming ? edgeAppearance(incoming, source, node) : undefined;
  const [editSource, setEditSource] = useState(false);
  const canEditSource =
    source &&
    !props.disabled &&
    !source.data.params?.file?.disabled &&
    isSourceFileField(
      source.data.module,
      source.data.action,
      'file',
      source.data.params?.file?.fieldOptions?.sourceEditor,
    ) &&
    ['edit_mask', 'structure_guide', 'mask_video', 'guide_video', 'first_frame', 'last_frame'].includes(
      incoming?.sourceHandle ?? '',
    );
  const visualType = connected?.type ?? props.connectionType ?? props.dataType;
  const componentRole = connected?.role ?? handleComponentRole(node, fieldKey);
  const handleColor = portColor(visualType, componentRole);
  const roleLabel = componentRole && componentStyles[componentRole].label;
  const handleGradient = connectionTypeGradient(visualType);
  const typeLabel = connectionTypes(visualType).join(' or ') || 'untyped';
  const directionLabel = type === 'source' ? 'Output' : 'Input';
  const endpointDescription = props.fieldOptions?.connectionDescription;
  const labelTitle = [
    props.label,
    props.description,
    typeof endpointDescription === 'string' ? endpointDescription : undefined,
  ]
    .filter(Boolean)
    .join(' · ');
  const graphFixHighlighted = useGraphFixStore((state) =>
    Boolean(
      (state.dialogOpen &&
        state.issueTargets.some((target) => target.nodeId === nodeId && target.handle === fieldKey)) ||
      state.previewCandidate?.operations.some(
        (operation) =>
          operation.kind === 'connect' &&
          ((operation.source.nodeId === nodeId && operation.source.handle === fieldKey) ||
            (operation.target.nodeId === nodeId && operation.target.handle === fieldKey)),
      ),
    ),
  );

  useEffect(() => {
    if (onChange && !suppressInitialFieldAction) {
      fieldAction(propsRef.current, (isConnected || false).toString());
      updateNodeInternals(nodeId);
    }
  }, [isConnected, nodeId, onChange, suppressInitialFieldAction, updateNodeInternals]);

  useEffect(() => {
    if (onSignal && signal?.value !== undefined) {
      if (
        !suppressInitialFieldAction &&
        !suppressAutomaticSignalAction &&
        !consumeAutomaticSignalFieldActionSuppression(nodeId, fieldKey, signal)
      ) {
        fieldAction(propsRef.current, signal?.value, 'onSignal');
      }
      updateNodeInternals(nodeId);
    }

    relaySignal(nodeId, fieldKey, signal);
  }, [
    fieldKey,
    nodeId,
    onSignal,
    signal,
    suppressInitialFieldAction,
    suppressAutomaticSignalAction,
    updateNodeInternals,
  ]);

  return (
    <FieldFrame
      dataKey={props.fieldKey}
      disabled={props.disabled}
      hidden={props.hidden && !props.isConnected}
      layoutStyle={props.style}
      className={cx(
        isCompact ? 'relative h-5' : 'relative',
        graphFixHighlighted && 'bg-hf-yellow/10 ring-1 ring-inset ring-hf-yellow/70',
      )}
    >
      <GraphTypedHandle
        id={props.fieldKey}
        type={type}
        position={position}
        aria-label={`${directionLabel} ${props.label}, ${roleLabel ?? typeLabel}`}
        data-component-role={componentRole}
        title={`${labelTitle} · ${roleLabel ?? typeLabel}`}
        data-connection-type={typeLabel}
        data-testid={`node-handle-${nodeId}-${props.fieldKey}`}
        connectionColor={handleColor}
        connectionGradient={handleGradient}
        className={cx(
          `${normalizeDataType(visualType)}-handle`,
          dataTypeClass(visualType),
          graphFixHighlighted && 'ring-2 ring-hf-yellow ring-offset-2 ring-offset-modiff-bg',
        )}
      />
      {isCompact ? (
        <span className="sr-only">{props.label}</span>
      ) : (
        <div
          className={cx(
            'text-modiff-control mx-0.5 px-2 text-modiff-subtle-text',
            wrapLabel ? 'break-words' : 'truncate',
            textAlignClassName,
          )}
          title={labelTitle}
        >
          {canEditSource ? (
            <GraphControlButton
              className="nodrag max-w-full truncate text-left underline decoration-dotted underline-offset-2"
              aria-label={'Edit connected source for ' + props.label}
              title={'Edit connected source for ' + props.label}
              onClick={(e) => {
                e.stopPropagation();
                setEditSource(true);
              }}
            >
              {props.label}
            </GraphControlButton>
          ) : (
            props.label
          )}
        </div>
      )}
      {editSource && (
        <Suspense fallback={null}>
          <ConnectedSourceEditor destination={nodeId} input={fieldKey} close={() => setEditSource(false)} />
        </Suspense>
      )}
    </FieldFrame>
  );
}
