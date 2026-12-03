import type { Edge } from '@xyflow/react';
import { useNodesStore, type NodeParams } from '../stores/useNodeStore';
import { useMemo, type ComponentProps } from 'react';
import type { CustomNodeType } from '../stores/useFlowStore';
import { blockOperationGraphV2, blockViewModelV2 } from '../studio/blockRuntimeV2';
import type { BlockControlV2 } from '../studio/blockSchemaV2';
import { operationOwnsModel } from '../workflow/operationContracts';
import { visualOperationGroup } from '../workflow/visualOperationGroupProjection';
import { ModiffDisclosure } from '../ui';
import { BlockOwnerChoices } from './OperationOwnerControls';
import NodeContent from './NodeContent';
import ModelSetupAdapterControls from './ModelSetupAdapterControls';
import { isModelSetupAdapter } from '../workflow/modelSetupAdapters';
import { modelSetupControlGroupLabel, modelSetupControlPresentation } from '../workflow/modelSetupControlPresentation';
import { visibleStageMediaOptions } from '../workflow/gatedNodeControls';

export type StageInspectorControls = Pick<
  ComponentProps<typeof NodeContent>,
  'controlIdPrefix' | 'params' | 'updateFieldActionStore'
>;

/** The same exposed fields, model planner and preview authority as Block V2,
 * presented within the ordinary node shell. No second state or executor. */
export default function StageNodeControls({
  node,
  edges,
  updateStore,
  inspector,
}: {
  node: CustomNodeType;
  edges: readonly Edge[];
  inspector?: StageInspectorControls;
  updateStore: (param: string, value: unknown, key?: keyof NodeParams) => void;
}) {
  const instance = node.data.blockInstanceV2!;
  const setup = visualOperationGroup(node) === 'setup';
  const workflowModelDescriptors = useNodesStore((state) => state.workflowModelDescriptors);
  const studioModelCapabilities = useNodesStore((state) => state.studioModelCapabilities);
  const registry = useNodesStore((state) => state.nodesRegistry);
  const catalog = useNodesStore((state) => state.visualNodeCatalog);
  const inspectorParams = inspector?.params;
  const { view, groups } = useMemo(() => {
    const view = blockViewModelV2(instance);
    const graph = blockOperationGraphV2(instance);
    const presentation = setup
      ? modelSetupControlPresentation(instance, graph, view.controlParams, edges, {
          workflowModelDescriptors,
          studioModelCapabilities,
        })
      : undefined;
    const controlParams =
      inspectorParams ?? presentation?.params ?? visibleStageMediaOptions(instance, view.controlParams, edges);
    const owners = new Set(
      graph.nodes
        .filter((n) => operationOwnsModel(n.data.operationAuthoring?.operation))
        .map((n) => n.data.blockProjectionNodeId),
    );
    const adapters = new Set(graph.nodes.filter(isModelSetupAdapter).map((node) => node.data.blockProjectionNodeId));
    const byId = new Map(instance.effectiveInterface.controls.map((control) => [control.controlId, control]));
    const controls = Object.keys(controlParams)
      .map((id) => byId.get(id)!)
      .filter(
        (control) =>
          control &&
          !(
            setup &&
            owners.has(control.binding.nodeId) &&
            ['repo_id', 'model_id', 'model_type'].includes(control.binding.fieldId)
          ) &&
          !(setup && adapters.has(control.binding.nodeId)),
      );
    const section = (control: BlockControlV2) =>
      presentation?.placementIds.has(control.controlId) ? null : (control.group ?? 'Settings');
    const groups = [...new Set(controls.map(section))].map((group) => {
      const groupControls = controls.filter((control) => section(control) === group);
      const caption =
        group === null
          ? 'Runtime settings'
          : setup
            ? modelSetupControlGroupLabel(group, groupControls, graph, catalog, registry)
            : group;
      return {
        key: group === null ? 'placement' : `section:${group}`,
        label:
          group !== null && presentation?.placementIds.size && caption === 'Runtime settings'
            ? 'Loader options'
            : caption,
        params: Object.fromEntries(
          groupControls.map((control) => [control.controlId, controlParams[control.controlId]!]),
        ),
      };
    });
    return { view, groups };
  }, [instance, setup, edges, workflowModelDescriptors, studioModelCapabilities, inspectorParams, catalog, registry]);
  return (
    <div className="nodrag nowheel grid min-w-0 grid-cols-1 gap-2">
      {setup ? <BlockOwnerChoices node={node} /> : null}
      {groups.map((group) => (
        <ModiffDisclosure
          key={group.key}
          label={group.label}
          defaultOpen
          unmount={false}
          panelClassName="grid min-w-0 grid-cols-1 gap-2 px-1 pt-2"
        >
          <NodeContent
            nodeId={node.id}
            params={group.params}
            controlIdPrefix={inspector?.controlIdPrefix}
            updateFieldActionStore={inspector?.updateFieldActionStore}
            updateStore={updateStore}
            module={node.data.module}
            action={node.data.action}
            mode="controls"
          />
        </ModiffDisclosure>
      ))}
      {setup ? <ModelSetupAdapterControls node={node} updateStore={updateStore} inspector={inspector} /> : null}
      {!inspector &&
        view.previewViews.map((preview) => (
          <div key={preview.previewId} data-testid={`stage-preview-${node.id}`}>
            <NodeContent
              nodeId={node.id}
              params={preview.params}
              updateStore={() => undefined}
              module="MoDiff"
              action="StagePreview"
              mode="controls"
              executionStatus={preview.status}
            />
          </div>
        ))}
    </div>
  );
}
