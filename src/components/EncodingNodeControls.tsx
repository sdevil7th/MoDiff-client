import { lazy, Suspense, useMemo } from 'react';
import { useFlowStore } from '../stores/useFlowStore';
import type { NodeParams } from '../stores/useNodeStore';
import type { BlockInstanceV2 } from '../studio/blockSchemaV2';
import { blockOperationGraphV2, blockViewModelV2, blockProjectionNodeIdV2 } from '../studio/blockRuntimeV2';
import { ModiffDisclosure } from '../ui';
import { encodingControlParam } from '../workflow/encodingNodePresentation';
import { sharedOperationInput } from '../workflow/operationSharedInputs';
import { unpackVisualOperationGroups } from '../workflow/visualOperationGroupProjection';
import { EncodeImageSummary } from './EncodeImageSummary';
import { useNodesStore } from '../stores/useNodeStore';
import { optionalEncodingImageInput } from '../workflow/encodingOptionalInput';
import NodeContent from './NodeContent';
import GuidanceNodeControls from './GuidanceNodeControls';
import { ancillaryBindingsFromHint } from '../studio/ancillaryBindings';
const PromptEnhancementControls = lazy(() => import('./PromptEnhancementControls'));

/** One visual encoder; disclosures do not participate in execution or persistence. */
export default function EncodingNodeControls({
  instance,
  updateStore,
  controlIdPrefix,
}: {
  controlIdPrefix?: string;
  instance: BlockInstanceV2;
  updateStore: (param: string, value: unknown, key?: keyof NodeParams) => void;
}) {
  const nodes = useFlowStore((state) => state.nodes);
  const edges = useFlowStore((state) => state.edges);
  const operations = useNodesStore((state) => state.operationContracts);
  const support = useNodesStore((state) => state.pipelineSupport);
  const optionalImage = optionalEncodingImageInput(instance, operations, support);
  const view = useMemo(() => blockViewModelV2(instance), [instance]);
  const stages = useMemo(() => blockOperationGraphV2(instance).nodes, [instance]);
  const summaries = nodes.find((node) => node.id === instance.instanceId)?.data.uiState?.encodingSummaries;
  const seedLinks = useMemo(() => {
    try {
      const flat = unpackVisualOperationGroups({ nodes, edges }).graph;
      return new Map(
        stages.map((stage) => {
          const shared = sharedOperationInput(
            flat.nodes,
            flat.edges,
            `${instance.instanceId}/${stage.data.blockProjectionNodeId}`,
            'seed',
          );
          return [
            stage.data.blockProjectionNodeId,
            shared?.members
              .filter((member) => member.node.id !== `${instance.instanceId}/${stage.data.blockProjectionNodeId}`)
              .map((member) => member.node.data.label)
              .filter(Boolean) ?? [],
          ];
        }),
      );
    } catch {
      // Customized/nested interfaces keep their existing editing restrictions.
      return new Map<string | undefined, unknown[]>();
    }
  }, [edges, instance.instanceId, nodes, stages]);
  const guidanceIds = new Set(
    stages
      .filter((stage) =>
        ['guidance', 'guidance_layers'].includes(stage.data.operationAuthoring?.operation.nodeType ?? ''),
      )
      .map((stage) => stage.data.blockProjectionNodeId),
  );
  const enhancementOwners = stages.filter((stage) => stage.data.operationAuthoring?.ancillaryParent);
  const enhancementChildren = new Set(
    enhancementOwners.flatMap((stage) => {
      try {
        return (ancillaryBindingsFromHint(stage.data.operationAuthoring) ?? []).flatMap((binding) =>
          Object.values(binding.roleNodes),
        );
      } catch {
        return [];
      }
    }),
  );
  const encodingControls = instance.effectiveInterface.controls.filter(
    (control) =>
      !guidanceIds.has(control.binding.nodeId) &&
      !enhancementChildren.has(blockProjectionNodeIdV2(instance.instanceId, control.binding.nodeId)),
  );
  const groups = [...new Set(encodingControls.map((control) => control.group ?? 'Settings'))];
  const images = stages.filter((stage) =>
    ['vae_encoder', 'image_encoder'].includes(stage.data.operationAuthoring?.operation.nodeType ?? ''),
  );
  if ((images.length || optionalImage) && !groups.includes('Image')) groups.push('Image');

  function sourceFor(nodeId: string, field: string) {
    const boundary = instance.effectiveInterface.boundary.inputs.filter((port) =>
      [port.binding, ...(port.mirrorBindings ?? [])].some(
        (binding) => binding.nodeId === nodeId && binding.fieldOrPortId === field,
      ),
    );
    const edge = edges.find(
      (edge) => edge.target === instance.instanceId && boundary.some((port) => port.portId === edge.targetHandle),
    );
    if (edge) return nodes.find((node) => node.id === edge.source)?.data.label ?? 'Connected source';
    const internal = instance.effectiveGraph.edges.find(
      (edge) => edge.targetNodeId === nodeId && edge.targetPortId === field,
    );
    return internal
      ? String(
          instance.effectiveGraph.nodes.find((node) => node.nodeId === internal.sourceNodeId)?.data.label ??
            'Internal source',
        )
      : null;
  }

  return (
    <div
      className="nodrag nowheel grid min-w-0 grid-cols-1 gap-2"
      data-encoding-content
      data-testid={`${controlIdPrefix ? 'inspector-' : ''}encoding-controls-${instance.instanceId}`}
    >
      {enhancementOwners.map((owner) => (
        <Suspense key={owner.id} fallback={<span hidden data-node-layout-pending />}>
          <PromptEnhancementControls
            ownerId={owner.id}
            renderSettings={(declaration) => {
              const binding = owner.data.operationAuthoring?.ancillaryBindings?.find(
                (binding) => binding.contractId === declaration.id,
              );
              if (!binding) return null;
              return declaration.roles.map(([role]) => {
                const id = binding.roleNodes[role];
                const stage = stages.find((stage) => stage.id === id);
                if (!stage) return null;
                const excluded =
                  role === declaration.bindings.request.role
                    ? new Set([
                        declaration.bindings.request.promptField,
                        declaration.bindings.request.layoutField,
                        declaration.bindings.request.imagesField,
                      ])
                    : new Set<string>();
                const controls = instance.effectiveInterface.controls.filter(
                  (control) =>
                    blockProjectionNodeIdV2(instance.instanceId, control.binding.nodeId) === id &&
                    !excluded.has(control.binding.fieldId),
                );
                const params = Object.fromEntries(
                  controls
                    .map((control) => [control.controlId, view.controlParams[control.controlId]!])
                    .filter(([, param]) => param),
                );
                return (
                  <div key={role} className="grid min-w-0 gap-2">
                    <div className="text-modiff-metadata font-semibold text-modiff-subtle-text">{stage.data.label}</div>
                    <NodeContent
                      nodeId={instance.instanceId}
                      controlIdPrefix={`${controlIdPrefix ?? 'canvas'}-enhancement-${instance.instanceId}-${role}`}
                      params={params}
                      updateStore={updateStore}
                      module={view.source.provider ?? 'MoDiff'}
                      action="BlockV2"
                      mode="controls"
                      hidePreviews
                    />
                  </div>
                );
              });
            }}
          />
        </Suspense>
      ))}
      {groups.map((group) => {
        const controls = encodingControls.filter((control) => (control.group ?? 'Settings') === group);
        const promptSources = [
          ...new Set(
            controls
              .filter((control) => control.binding.fieldId === 'prompt')
              .map((control) => sourceFor(control.binding.nodeId, 'prompt_input'))
              .filter(Boolean),
          ),
        ];
        return (
          <ModiffDisclosure
            key={group}
            label={group}
            defaultOpen={group !== 'Image' || !optionalImage || images.length > 0 || controls.length > 0}
            unmount={false}
            panelClassName="grid min-w-0 grid-cols-1 gap-2 px-1 pt-2"
            aria-label={`${group} encoding controls`}
          >
            {group === 'Image' && optionalImage ? (
              <p className="text-xs text-modiff-subtle-text">Connect an image to guide the prompt.</p>
            ) : null}
            {promptSources.length ? (
              <p className="text-xs text-modiff-subtle-text">
                Using Prompt Input from {promptSources.join(', ')}. The local prompt is retained below as an inactive
                fallback.
              </p>
            ) : null}
            {group === 'Image'
              ? images.map((stage) => {
                  const source = sourceFor(stage.data.blockProjectionNodeId!, 'image');
                  const imageRequired = stage.data.operationAuthoring?.operation.ports.some(
                    (port) => port.direction === 'input' && port.name === 'image' && port.required,
                  );
                  const imageValue = stage.data.params.image?.value ?? stage.data.params.image?.default;
                  const needsImage =
                    imageRequired && !source && (imageValue === undefined || imageValue === null || imageValue === '');
                  return (
                    <div key={stage.id} className="grid gap-2">
                      {needsImage ? (
                        <p role="status" className="text-xs text-modiff-invalid">
                          Image input required — connect a separate Load Image node.
                        </p>
                      ) : source ? (
                        <p className="text-xs text-modiff-subtle-text">Image from {source}</p>
                      ) : null}
                      {stage.data.params.encode_summary || stage.data.params.encode_summary_data ? (
                        <EncodeImageSummary
                          nodeId={instance.instanceId}
                          params={
                            summaries?.[stage.id]?.graphHash === instance.effectiveGraph.graphHash
                              ? {
                                  ...stage.data.params,
                                  encode_summary: {
                                    ...stage.data.params.encode_summary,
                                    value: summaries[stage.id]!.value,
                                  },
                                }
                              : stage.data.params
                          }
                          executionStatus={stage.data.executionStatus}
                          progressMessage={stage.data.progressMessage}
                        />
                      ) : null}
                    </div>
                  );
                })
              : null}
            {controls.map((control) => {
              const param = view.controlParams[control.controlId];
              if (!param) return null;
              const links = seedLinks.get(control.binding.nodeId) ?? [];
              return (
                <div key={control.controlId}>
                  <NodeContent
                    nodeId={instance.instanceId}
                    controlIdPrefix={controlIdPrefix}
                    params={{
                      [control.controlId]: encodingControlParam(
                        control,
                        param,
                        Boolean(sourceFor(control.binding.nodeId, 'prompt_input')),
                      ),
                    }}
                    updateStore={updateStore}
                    module={view.source.provider ?? 'MoDiff'}
                    action="BlockV2"
                    mode="controls"
                  />
                  {control.binding.fieldId === 'seed' ? (
                    <p className="mb-2 text-xs text-modiff-subtle-text">
                      {images.some(
                        (stage) =>
                          stage.data.blockProjectionNodeId === control.binding.nodeId &&
                          stage.data.operationAuthoring?.operation.nodeType === 'vae_encoder',
                      )
                        ? 'Seed for image-latent sampling.'
                        : 'Seed declared by this encoding stage.'}
                      {links.length ? ` Shared with ${links.join(', ')}; editing updates the linked value.` : ''}
                    </p>
                  ) : null}
                </div>
              );
            })}
          </ModiffDisclosure>
        );
      })}
      {guidanceIds.size ? (
        <ModiffDisclosure
          label="Guidance"
          defaultOpen
          unmount={false}
          panelClassName="grid min-w-0 grid-cols-1 gap-2 px-1 pt-2"
        >
          <GuidanceNodeControls instance={instance} controlIdPrefix={controlIdPrefix} />
        </ModiffDisclosure>
      ) : null}
    </div>
  );
}
