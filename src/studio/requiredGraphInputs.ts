import { blockProjectionNodeIdV2 } from './blockRuntimeV2';
import { executableFlowNodes } from '../stores/flowGraphExport';
import type { Edge } from '@xyflow/react';
import type { CustomNodeType } from '../stores/useFlowStore';
import type { NodeData } from '../stores/useNodeStore';
import { nodeDisplayLabel } from '../workflow/nodePresentation';
import type { RunReadinessIssue } from './types';
import { runtimeProgressTarget } from './userBlocks';
import { connectionTypesAreCompatible } from '../theme/connectionTypes';
import { operationInputIsSuppliedByBundle } from '../workflow/componentBundleInputs';
import type { OperationContract } from '../workflow/operationContracts';
import { processImageInputRequirements } from '../workflow/processImageInputRequirements';
import { conditionalInputRequired } from '../workflow/conditionalInputRequirements';
import { selectedBlockInputRequirements } from '../workflow/selectedBlockInputRequirements';

/** Inspect current declarations on the same lowered graph used by Run. */
export function inspectRequiredGraphInputs(
  visible: CustomNodeType[],
  graph: { nodes: CustomNodeType[]; edges: Edge[] },
  registry: Record<string, NodeData>,
  operations: readonly OperationContract[] = [],
): RunReadinessIssue[] {
  const enabled = new Map(executableFlowNodes(graph.nodes).map((node) => [node.id, node]));
  const issues: RunReadinessIssue[] = [];
  const owners = new Map(
    visible.flatMap(
      (root) =>
        root.data.blockInstanceV2?.effectiveGraph.nodes.map(
          (node) => [blockProjectionNodeIdV2(root.id, node.nodeId), root.id] as const,
        ) ?? [],
    ),
  );
  for (const node of enabled.values()) {
    const definition = registry[`${node.data.module}.${node.data.action}`];
    const declared = definition?.params;
    const requirements = processImageInputRequirements(node, registry, operations, graph.edges);
    const blockRequirements = selectedBlockInputRequirements(node, registry, operations, graph.edges);
    for (const field of new Set([...Object.keys(declared ?? {}), ...Object.keys(node.data.params)])) {
      const saved = node.data.params[field] ?? declared![field]!;
      const param = declared?.[field] ?? saved;
      // Like ordinary required sockets, an unannotated literal file editor is
      // mandatory on a normally validated node. Keep raw/immutable definitions
      // intact and respect explicit optionality and dynamic skip validation.
      // The task starter can deliberately clear an otherwise optional picker.
      // An installed registry default must not satisfy that explicit requirement.
      // Adapters use the same widget but need their own field-specific action.
      // Only override an optional registry declaration for an explicit draft
      // selection, not a missing field inherited from an older schema.
      const baseModel =
        param.display === 'modelselect' && ['repo_id', 'model_id', 'model', 'vae_model'].includes(field);
      const modelRequired = baseModel && saved.required === true && saved.value !== undefined;
      const required =
        modelRequired ||
        (requirements?.[field]?.required ??
          blockRequirements?.get(field) ??
          conditionalInputRequired(node, param, registry, graph.edges) ??
          (param.display === 'filebrowser' &&
            (saved.required ?? !(definition?.skipParamsCheck ?? node.data.skipParamsCheck))));
      if (
        !required ||
        param.disabled ||
        param.display === 'output' ||
        !(
          param.isInput ||
          param.display === 'input' ||
          param.display === 'modelselect' ||
          param.display === 'filebrowser'
        )
      )
        continue;
      const selected = saved.value ?? saved.default ?? param.default;
      const value =
        param.display === 'modelselect' && selected && typeof selected === 'object' && !Array.isArray(selected)
          ? 'value' in selected
            ? selected.value
            : undefined
          : selected;
      let present: unknown = value;
      if (param.display === 'filebrowser') {
        present =
          typeof value === 'string'
            ? value.trim()
            : Array.isArray(value) && value.length > 0 && value.every((item) => typeof item === 'string' && item.trim())
              ? value
              : undefined;
      } else if (param.display === 'modelselect' && typeof value === 'string') {
        present = value.trim();
      }
      if (present !== undefined && present !== null && present !== '' && (!Array.isArray(present) || present.length))
        continue;
      const supplied = graph.edges.some((edge) => {
        if (edge.target !== node.id || edge.targetHandle !== field) return false;
        const source = enabled.get(edge.source)?.data.params[edge.sourceHandle ?? ''];
        return source?.display === 'output' && connectionTypesAreCompatible(source.type, saved.type);
      });
      if (supplied) continue;
      if (operationInputIsSuppliedByBundle(node, field, graph)) continue;
      const target = visible.some((item) => item.id === node.id && !item.hidden)
        ? node.id
        : (owners.get(node.id) ?? runtimeProgressTarget(visible, node.id) ?? node.id);
      issues.push({
        id: `required-input:${node.id}:${field}`,
        code: baseModel ? 'required_model_missing' : 'required_graph_input_missing',
        missingInput: [node.id, field],
        category: 'graph',
        severity: 'error',
        blocking: true,
        action: 'inspect_node',
        nodeId: target,
        ...(target === node.id ? { fieldId: field } : {}),
        message: baseModel
          ? 'Choose a model before running.'
          : `${nodeDisplayLabel(node.data)} needs ${saved.label || field} before running.`,
        details: baseModel
          ? 'Open the model picker on this stage or connect a compatible model source.'
          : param.display === 'filebrowser'
            ? `Select the required media file in ${saved.label || field}. Expand the Block if the Load node is inside it.`
            : `Connect an enabled compatible source to ${field}, or provide its declared value. Expand the Block to inspect the affected node.`,
      });
    }
  }
  return issues;
}
