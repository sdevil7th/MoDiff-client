import { useMemo } from 'react';
import { ModiffDisclosure } from '../ui';
import { useShallow } from 'zustand/react/shallow';
import { useFlowStore, type CustomNodeType } from '../stores/useFlowStore';
import { useNodesStore, type NodeParams } from '../stores/useNodeStore';
import { blockCrossingSurfaceV2 } from '../studio/blockCrossingConnectionsV2';
import { nodeConnectorParams } from '../studio/nodeConnectorResolution';
import { visualNodeTitle, visualStageForNode } from '../studio/visualNodeCatalog';
import { componentPortRole, type ComponentRole } from '../theme/componentPortRole';
import { imagePreviewDecoderVisibility } from '../workflow/imagePreviewControls';
import { builtinPortPurpose } from '../workflow/nodePortHelp';
import { stageActionHelp } from '../workflow/stageActionHelp';
import { boundStageField, nodeFieldDisplayLabel, nodeHelpDescription } from '../workflow/nodePresentation';
import { builtinUtilityOperationPresentation } from '../workflow/builtinUtilityOperationPresentation';
import { conditionalInputRequired } from '../workflow/conditionalInputRequirements';
import { unresolvedSignalControls } from '../workflow/signalControlPresentation';
import { visualOperationStageKind } from '../workflow/visualOperationGroupProjection';
import { encodingVisibleConnectors, isFocusedStageNode } from '../workflow/encodingNodePresentation';

const stagePurpose = {
  setup: 'Choose the checkpoint, execution device and memory settings used by downstream stages.',
  inputs:
    'Prepare the prompt and connected media for generation. The outputs carry the conditioning used by the selected model.',
  guidance: 'Adjust how strongly the model follows its conditioning during generation.',
  generate:
    'Sample the result using the connected model and prepared inputs. The output feeds the next processing or delivery stage.',
  decode: 'Convert sampled latents into media using the connected decoder.',
  mask: 'Prepare the mask that selects the area to change.',
  imageInput: 'Load the source image used by later stages.',
  videoInput: 'Load and prepare source footage for the selected video workflow.',
  references: 'Collect the reference images used to guide generation.',
  composite: 'Combine the generated result with the source using the mask and placement settings.',
  assemble: 'Join the completed shots in timeline order.',
  assembleExport: 'Join the completed shots and write the finished video.',
  output: 'Prepare the result for preview or delivery using the active output operations.',
};
export type HelpStage = keyof typeof stagePurpose;
const rolePurpose: Record<ComponentRole, string> = {
  denoiser: 'Predicts how to update the latents at each sampling step.',
  vae: 'Converts between media and the compact latent representation used during generation.',
  scheduler: 'Sets the noise schedule used during denoising.',
  text_encoders: 'Convert the prompt into embeddings the model can use.',
  image_encoder: 'Turns a reference image into model conditioning.',
  controlnet_component: 'Guides generation with structure from a control input.',
  pipeline_components: 'Supplies the model components together to compatible downstream stages.',
};
const setupPortDescriptions: Record<string, string> = {
  custom_lora: 'Apply the connected adapter weights to the selected model.',
  quant_config: 'Choose how the model weights are represented when loading.',
};

export default function NodeHelpContent({
  node,
  displayedParams,
  kind,
}: {
  node: Pick<CustomNodeType, 'id' | 'data'>;
  displayedParams?: Record<string, NodeParams>;
  kind?: HelpStage;
}) {
  const registry = useNodesStore((s) => s.nodesRegistry);
  const catalog = useNodesStore((s) => s.visualNodeCatalog);
  const { nodes, edges } = useFlowStore(useShallow((s) => ({ nodes: s.nodes, edges: s.edges })));
  const crossingPorts = useMemo(
    () =>
      node.data.blockInstanceV2 || node.data.blockProjectionOwnerId
        ? blockCrossingSurfaceV2(nodes, edges).paramsByNodeId.get(node.id)
        : undefined,
    [nodes, edges, node],
  );
  const owner = node.data.blockProjectionOwnerId
    ? nodes.find((n) => n.id === node.data.blockProjectionOwnerId)?.data.blockInstanceV2
    : undefined;
  const instance = node.data.blockInstanceV2;
  const identity = node.data.module + '.' + node.data.action;
  const registered = registry[identity];
  const gated = useFlowStore(useShallow((s) => unresolvedSignalControls(node.id, registered?.params, s)));
  const group = kind ?? visualOperationStageKind(instance);
  const owned = visualStageForNode(catalog, node.data);
  const definition = instance?.definitionSnapshot;
  const setup =
    group === 'setup' || owned?.stage.id === 'model-setup' || identity === 'modules.ModularDiffusers.ModelsLoader';
  const params = displayedParams ?? nodeConnectorParams(node);
  const withConnections = Object.fromEntries(
    Object.entries({ ...params, ...crossingPorts }).map(([key, field]) => [
      key,
      {
        ...field,
        isConnected:
          field.isConnected ||
          edges.some(
            (e) => (e.source === node.id && e.sourceHandle === key) || (e.target === node.id && e.targetHandle === key),
          ),
      },
    ]),
  );
  const visible =
    instance && group && !displayedParams ? encodingVisibleConnectors(withConnections, instance) : withConnections;
  const inactive = builtinUtilityOperationPresentation(identity, node.data.params)?.inactive;
  const decoderVisibility = imagePreviewDecoderVisibility(node, nodes, edges);
  const nearby = new Map(nodes.map((n) => [n.id, n]));
  const ports = Object.entries(visible).flatMap(([key, field]) => {
    const direction = field.isInput ? 'input' : field.display;
    if (
      (direction !== 'input' && direction !== 'output') ||
      (!field.isConnected &&
        ((field.hidden && decoderVisibility.get(key) !== true) ||
          inactive?.has(key) ||
          gated.has(key) ||
          decoderVisibility.get(key) === false))
    )
      return [];
    const bound = boundStageField(field, instance ?? owner);
    const label = nodeFieldDisplayLabel(bound?.identity ?? identity, bound?.key ?? key, field.label || key).replace(
      /\s*\*$/,
      '',
    );
    const role = componentPortRole(field, key, node.data.params);
    const type = Array.isArray(field.type) ? field.type.join(' or ') : field.type;
    const savedPurpose =
      field.description?.trim() ||
      (typeof field.fieldOptions?.connectionDescription === 'string'
        ? field.fieldOptions.connectionDescription
        : undefined);
    let purpose = nodeHelpDescription(
      bound?.identity ?? identity,
      bound?.key ?? key,
      savedPurpose,
      (bound && registry[bound.identity]?.params[bound.key]?.description?.trim()) ||
        registered?.params[key]?.description?.trim(),
    );
    if (!purpose && role) {
      const override = setup && direction === 'input' && ['denoiser', 'vae', 'controlnet_component'].includes(role);
      purpose = (override ? 'Override the checkpoint component. ' : '') + rolePurpose[role];
    }
    if (!purpose && setup && type && Object.prototype.hasOwnProperty.call(setupPortDescriptions, type))
      purpose = setupPortDescriptions[type];
    purpose ||= builtinPortPurpose(bound?.identity ?? identity, bound?.key ?? key, field.type, direction);
    const neighbours = edges.flatMap((edge) => {
      if (direction === 'input' && edge.target === node.id && edge.targetHandle === key) {
        const upstream = nearby.get(edge.source);
        return upstream
          ? [visualNodeTitle(catalog, upstream.data, registry[upstream.data.module + '.' + upstream.data.action])]
          : [];
      }
      if (direction === 'output' && edge.source === node.id && edge.sourceHandle === key) {
        const downstream = nearby.get(edge.target);
        return downstream
          ? [visualNodeTitle(catalog, downstream.data, registry[downstream.data.module + '.' + downstream.data.action])]
          : [];
      }
      return [];
    });
    return [
      {
        key,
        label,
        direction,
        type,
        purpose,
        neighbours: [...new Set(neighbours)],
        required: direction === 'input' && conditionalInputRequired(node, field, registry, edges),
      },
    ];
  });
  const inputs = ports.filter((port) => port.direction === 'input'),
    outputs = ports.filter((port) => port.direction === 'output');
  const singleMember = instance?.effectiveGraph.nodes.length === 1 ? instance.effectiveGraph.nodes[0]?.data : undefined;
  const actionDescription = (id: string, saved?: string, operation?: unknown) => {
    const current = registry[id]?.description?.trim();
    return nodeHelpDescription(
      id,
      null,
      saved && saved !== current ? saved : undefined,
      stageActionHelp(id, operation) ?? current,
    );
  };
  const operation = node.data.params.operation;
  const description = [
    definition?.description,
    actionDescription(identity, node.data.description?.trim(), operation?.value ?? operation?.default),
    singleMember && actionDescription(singleMember.module + '.' + singleMember.action),
  ]
    .map((text) => text?.trim())
    .find((text) => text && text !== node.data.label);

  const summary = group ? stagePurpose[group] : owned?.stage.summary;
  const fallback = [
    inputs.length && 'Takes ' + inputs.map((p) => p.label).join(', '),
    outputs.length && (inputs.length ? 'produces ' : 'Produces ') + outputs.map((p) => p.label).join(', '),
  ]
    .filter(Boolean)
    .join(' and ');
  const actions = instance?.effectiveGraph.nodes
    .filter((member) => !member.containerInterface)
    .map((member) => String(member.data.label || member.nodeType));
  const settings = instance
    ? instance.effectiveInterface.controls.flatMap((c) => {
        if (decoderVisibility.get(c.controlId) === false) return [];
        const source = instance.effectiveGraph.nodes.find((n) => n.nodeId === c.binding.nodeId)?.data;
        const id = source ? source.module + '.' + source.action : '';
        const description = nodeHelpDescription(
          id,
          c.binding.fieldId,
          c.help,
          registry[id]?.params[c.binding.fieldId]?.description,
        );
        return description ? [[nodeFieldDisplayLabel(id, c.binding.fieldId, c.label), description]] : [];
      })
    : Object.entries(node.data.params).flatMap(([key, field]) => {
        const visible = decoderVisibility.get(key) ?? !field.hidden;
        if (
          !visible ||
          field.isInput ||
          field.display === 'output' ||
          field.display === 'input' ||
          inactive?.has(key) ||
          gated.has(key)
        )
          return [];
        const description = nodeHelpDescription(identity, key, field.description, registered?.params[key]?.description);
        return description ? [[nodeFieldDisplayLabel(identity, key, field.label || key), description]] : [];
      });
  return (
    <div className="grid gap-4 break-words text-sm text-modiff-text">
      <section>
        <h3 className="mb-1 font-semibold">What this stage does</h3>
        {description && <p className="whitespace-pre-wrap">{description}</p>}
        {summary && summary !== description && <p>{summary}</p>}
        {!summary && !description && (
          <p>{fallback ? fallback + '.' : 'This node exposes its configuration on the canvas.'}</p>
        )}
      </section>
      {(
        [
          ['Inputs', inputs],
          ['Outputs', outputs],
        ] as const
      ).map(([title, rows]) => {
        return (
          <section key={title}>
            <h3 className="mb-1 font-semibold">{title}</h3>
            {rows.length ? (
              <dl className="divide-y divide-modiff-border-subtle">
                {rows.map((p) => (
                  <div key={p.key} className="py-1.5">
                    <dt className="font-semibold">
                      {p.label}
                      {p.required ? ' · Required' : ''}
                    </dt>
                    <dd className="text-modiff-subtle-text">
                      {p.purpose ||
                        (p.direction === 'input' ? 'Accepts ' : 'Provides ') +
                          (p.type?.replace(/_/gu, ' ') || 'a value') +
                          '.'}
                    </dd>
                    {p.neighbours.length > 0 && (
                      <dd className="mt-0.5 text-modiff-subtle-text">
                        {p.direction === 'input' ? 'From ' : 'Feeds '}
                        {p.neighbours.join(', ')}
                      </dd>
                    )}
                  </div>
                ))}
              </dl>
            ) : (
              <p className="text-modiff-subtle-text">No {title.toLowerCase()} exposed in this view.</p>
            )}
          </section>
        );
      })}
      {settings.length > 0 && (
        <ModiffDisclosure label="Control descriptions">
          <dl>
            {settings.map(([name, text], i) => (
              <div key={i} className="mt-2">
                <dt className="font-semibold">{name}</dt>
                <dd className="whitespace-pre-wrap">{text}</dd>
              </div>
            ))}
          </dl>
        </ModiffDisclosure>
      )}
      {actions?.length ? (
        <ModiffDisclosure label="Included operations">
          <ul className="mt-1 list-inside list-disc">
            {actions.map((a, i) => (
              <li key={i}>{a}</li>
            ))}
          </ul>
          <p className="mt-2 text-modiff-subtle-text">
            {isFocusedStageNode(instance)
              ? 'Edit stages opens these operations on the canvas. Done editing returns to the stage.'
              : 'Expand Block on the canvas to edit the composition.'}
          </p>
        </ModiffDisclosure>
      ) : null}
    </div>
  );
}
