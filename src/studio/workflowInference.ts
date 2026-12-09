import type { Edge, Viewport } from '@xyflow/react';
import type { CustomNodeType } from '../stores/useFlowStore';
import { useNodesStore } from '../stores/useNodeStore';
import { unpackVisualOperationGroups } from '../workflow/visualOperationGroupProjection';
import { DEFAULT_STUDIO_FORM, STUDIO_MODEL_PROFILES } from './modelProfiles';
import type { StudioFormState, StudioGraphBinding, StudioGraphRole, WorkflowTabSnapshot } from './types';
import {
  fixedImageWorkflowForm,
  inferStudioFormFromWorkflow,
  isModelLoader,
  isNodeLike,
  nodeKey,
  paramValue,
  stringValue,
  type NodeLike,
} from './workflowFormInspection';
export { fixedImageSnapshotForm, fixedImageWorkflowForm, inferStudioFormFromWorkflow } from './workflowFormInspection';

type GraphLike = {
  nodes?: unknown[];
  edges?: Edge[];
  viewport?: Viewport;
};

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

type ManagedWorkflowAdoption = {
  nodes: CustomNodeType[];
  binding: StudioGraphBinding;
};

type CanonicalNodeSpec = {
  module: string;
  action: string;
  role: StudioGraphRole;
};

type CanonicalEdgeSpec = {
  sourceRole: StudioGraphRole;
  sourceHandle: string;
  targetRole: StudioGraphRole;
  targetHandle: string;
};

const MODULAR_TEXT_TO_IMAGE_NODES: CanonicalNodeSpec[] = [
  { module: 'modules.ModularDiffusers', action: 'ModelsLoader', role: 'models' },
  { module: 'modules.ModularDiffusers', action: 'EncodePrompt', role: 'prompt' },
  { module: 'modules.ModularDiffusers', action: 'Denoise', role: 'denoise' },
  { module: 'modules.ModularDiffusers', action: 'DecodeLatents', role: 'decode' },
  { module: 'modules.Image', action: 'Preview', role: 'preview' },
];

const MODULAR_TEXT_TO_IMAGE_EDGES: CanonicalEdgeSpec[] = [
  { sourceRole: 'models', sourceHandle: 'text_encoders', targetRole: 'prompt', targetHandle: 'text_encoders' },
  { sourceRole: 'models', sourceHandle: 'unet_out', targetRole: 'denoise', targetHandle: 'unet' },
  { sourceRole: 'models', sourceHandle: 'vae_out', targetRole: 'decode', targetHandle: 'vae' },
  { sourceRole: 'models', sourceHandle: 'scheduler', targetRole: 'denoise', targetHandle: 'scheduler' },
  { sourceRole: 'prompt', sourceHandle: 'embeddings', targetRole: 'denoise', targetHandle: 'embeddings' },
  { sourceRole: 'denoise', sourceHandle: 'latents', targetRole: 'decode', targetHandle: 'latents' },
  { sourceRole: 'decode', sourceHandle: 'images', targetRole: 'preview', targetHandle: 'image' },
];

function isGraphContainer(node: NodeLike) {
  return (
    node.type === 'group' ||
    node.type === 'loop' ||
    node.data?.type === 'group' ||
    node.data?.type === 'loop' ||
    node.data?.category === 'group'
  );
}

function bindingForManagedNodes(
  nodes: CustomNodeType[],
  edges: Edge[],
  form: StudioFormState,
  roleNodeIds: Partial<Record<StudioGraphRole, string>>,
): StudioGraphBinding {
  const managedNodeIds = nodes.map((node) => node.id);
  const managedNodeSet = new Set(managedNodeIds);
  return {
    mode: form.mode,
    modelType: form.modelType,
    nodes: roleNodeIds,
    managedNodeIds,
    managedEdgeIds: edges
      .filter((edge) => managedNodeSet.has(edge.source) && managedNodeSet.has(edge.target))
      .map((edge) => edge.id),
    fingerprint: `${form.mode}:${form.modelType}:${form.resourceMode}:${form.quantizationMode}`,
    // Inferred bindings must be deterministic so normalizing the same backend
    // record cannot create a new content signature and trigger a save loop.
    createdAt: 0,
    updatedAt: 0,
  };
}

function adoptRoleMarkedWorkflow(
  nodes: CustomNodeType[],
  edges: Edge[],
  form: StudioFormState,
): ManagedWorkflowAdoption | null {
  const executableNodes = nodes.filter((node) => !isGraphContainer(node));
  const roleNodes = executableNodes.filter((node) => typeof node.data.studioRole === 'string');
  if (roleNodes.length === 0) return null;
  if (executableNodes.some((node) => node.data.studioOwned !== true && typeof node.data.studioRole !== 'string')) {
    return null;
  }

  const roleNodeIds: Partial<Record<StudioGraphRole, string>> = {};
  for (const node of roleNodes) {
    const role = node.data.studioRole as StudioGraphRole;
    if (roleNodeIds[role]) return null;
    roleNodeIds[role] = node.id;
  }

  const managedNodeSet = new Set(executableNodes.map((node) => node.id));
  if (edges.some((edge) => !managedNodeSet.has(edge.source) || !managedNodeSet.has(edge.target))) return null;

  const adoptedNodes = nodes.map((node) =>
    managedNodeSet.has(node.id) ? { ...node, data: { ...node.data, studioOwned: true } } : node,
  );
  return {
    nodes: adoptedNodes,
    binding: bindingForManagedNodes(executableNodes, edges, form, roleNodeIds),
  };
}

function canonicalEdgeKey(
  source: string,
  sourceHandle: string | null | undefined,
  target: string,
  targetHandle: string | null | undefined,
) {
  return `${source}:${sourceHandle ?? ''}->${target}:${targetHandle ?? ''}`;
}

function adoptCanonicalModularTextToImageWorkflow(
  nodes: CustomNodeType[],
  edges: Edge[],
  form: StudioFormState,
): ManagedWorkflowAdoption | null {
  if (form.mode !== 'text_to_image' || nodes.length !== MODULAR_TEXT_TO_IMAGE_NODES.length) return null;
  if (edges.length !== MODULAR_TEXT_TO_IMAGE_EDGES.length) return null;

  const roleNodeIds: Partial<Record<StudioGraphRole, string>> = {};
  for (const spec of MODULAR_TEXT_TO_IMAGE_NODES) {
    const matches = nodes.filter((node) => node.data.module === spec.module && node.data.action === spec.action);
    const matchedNodeId = matches[0]?.id;
    if (matches.length !== 1 || !matchedNodeId) return null;
    roleNodeIds[spec.role] = matchedNodeId;
  }
  if (new Set(Object.values(roleNodeIds)).size !== nodes.length) return null;

  const expectedEdges = new Set(
    MODULAR_TEXT_TO_IMAGE_EDGES.map((spec) =>
      canonicalEdgeKey(
        roleNodeIds[spec.sourceRole] ?? '',
        spec.sourceHandle,
        roleNodeIds[spec.targetRole] ?? '',
        spec.targetHandle,
      ),
    ),
  );
  const actualEdges = edges.map((edge) =>
    canonicalEdgeKey(edge.source, edge.sourceHandle, edge.target, edge.targetHandle),
  );
  if (new Set(actualEdges).size !== actualEdges.length) return null;
  if (actualEdges.some((edge) => !expectedEdges.has(edge))) return null;

  const roleByNodeId = new Map(Object.entries(roleNodeIds).map(([role, nodeId]) => [nodeId, role as StudioGraphRole]));
  const adoptedNodes = nodes.map((node) => ({
    ...node,
    data: {
      ...node.data,
      studioRole: roleByNodeId.get(node.id),
      studioOwned: true,
    },
  }));
  return {
    nodes: adoptedNodes,
    binding: bindingForManagedNodes(adoptedNodes, edges, form, roleNodeIds),
  };
}

/**
 * Recover MoDiff's managed Studio contract only when provenance or topology is
 * unambiguous. Role-marked generated workflows are authoritative. For older
 * graph-library files without roles, the complete five-node/seven-edge modular
 * pipeline must match exactly; arbitrary and partially similar imports remain
 * custom graphs.
 */
export function adoptManagedWorkflowGraph(
  nodesInput: unknown[],
  edgesInput: Edge[],
  form: StudioFormState,
): ManagedWorkflowAdoption | null {
  const nodes = nodesInput.filter(isNodeLike) as CustomNodeType[];
  // Explicit operation authoring is already a workflow-owned graph. Its shape
  // may resemble a legacy template, but saving must not adopt its controls,
  // reset its memory policy, or grant Studio authority over later model edits.
  if (nodes.some((node) => node.data.operationAuthoring || node.data.blockInstanceV2)) return null;
  if (nodes.length !== nodesInput.length || nodes.some((node) => typeof node.id !== 'string' || !node.id)) {
    return null;
  }
  if (edgesInput.some((edge) => typeof edge.id !== 'string' || !edge.id)) return null;
  return (
    adoptRoleMarkedWorkflow(nodes, edgesInput, form) ??
    adoptCanonicalModularTextToImageWorkflow(nodes, edgesInput, form)
  );
}

/** Repair a same-repository summary only when the ordinary graph carries a
 * uniquely identified direct execution specification and its connected task.
 * The projection is inspected and never saved back into the document. */
export function restoreReviewedDirectImageModelType(
  nodes: CustomNodeType[],
  edges: Edge[],
  form: StudioFormState,
): StudioFormState {
  const registry = useNodesStore.getState();
  if (!registry.studioModelCapabilitiesAuthoritative || registry.studioExecutionSpecInvalid) return form;
  const authoredRepo = STUDIO_MODEL_PROFILES[form.modelType]?.defaultRepo;
  if (!authoredRepo) return form;
  let graph;
  try {
    graph = unpackVisualOperationGroups({ nodes, edges }).graph;
  } catch {
    return form;
  }
  const loaders = graph.nodes.filter(isModelLoader);
  const loader = loaders[0];
  if (
    loaders.length !== 1 ||
    !loader ||
    nodeKey(loader) !== 'modules.DiffusersImage.LoadPipeline' ||
    loader.data.studioOwned !== true ||
    loader.data.studioRole !== 'diffusersImagePipeline' ||
    paramValue(loader, ['model_type']) !== undefined ||
    paramValue(loader, ['mode']) !== form.mode
  )
    return form;
  const selection = paramValue(loader, ['model_id']);
  if (
    typeof selection !== 'object' ||
    !selection ||
    !('source' in selection) ||
    selection.source !== 'hub' ||
    stringValue(selection) !== authoredRepo
  )
    return form;
  const pipeline = paramValue(loader, ['pipeline_class']);
  const specs = registry.studioModelCapabilities.flatMap((profile) => profile.studioExecutionSpecs ?? []);
  const routes = specs.filter(
    (spec) =>
      spec.mode === form.mode &&
      spec.executionPath === 'direct-diffusers-image' &&
      spec.loaderModule === loader.data.module &&
      spec.loaderAction === loader.data.action &&
      spec.pipelineClass === pipeline &&
      spec.defaultRepo === authoredRepo,
  );
  const route = routes[0];
  if (routes.length !== 1 || !route || route.modelType === form.modelType) return form;
  const consumers = graph.edges.filter(
    (edge) => edge.source === loader.id && edge.sourceHandle === 'pipeline' && edge.targetHandle === 'pipeline',
  );
  if (consumers.length !== 1) return form;
  const consumer = graph.nodes.find((node) => node.id === consumers[0]?.target);
  const consumerRole = consumer?.data.studioRole;
  if (
    !consumer ||
    !consumerRole ||
    consumer.data.studioOwned !== true ||
    !route.roles.some(([role, key]) => role === consumerRole && key === nodeKey(consumer)) ||
    !route.edges.some(
      ([sourceRole, sourcePort, targetRole, targetPort]) =>
        sourceRole === loader.data.studioRole &&
        sourcePort === 'pipeline' &&
        targetRole === consumerRole &&
        targetPort === 'pipeline',
    )
  )
    return form;
  const contract = paramValue(consumer, ['image_contract']);
  if (
    !contract ||
    typeof contract !== 'object' ||
    !('pipelineClass' in contract) ||
    contract.pipelineClass !== route.pipelineClass ||
    !('mode' in contract) ||
    contract.mode !== route.mode
  )
    return form;
  return { ...form, modelType: route.modelType };
}

export function workflowSnapshotFromGraph(
  graph: GraphLike,
  edgeType: string,
  fallback: StudioFormState = DEFAULT_STUDIO_FORM,
): WorkflowTabSnapshot {
  // Import retains each node's authored placement. The current form is only
  // context for summary inference, not permission to move every node's device.
  const portableGraph = cloneJson(graph);
  const nodes = cloneJson((Array.isArray(portableGraph.nodes) ? portableGraph.nodes : []) as CustomNodeType[]);
  const edges = cloneJson(Array.isArray(portableGraph.edges) ? portableGraph.edges : []).map((edge) => ({
    ...edge,
    type: edge.type ?? edgeType,
  }));
  const inferredForm = inferStudioFormFromWorkflow(nodes, fallback, edges);
  const form =
    fixedImageWorkflowForm(nodes, edges, inferredForm) ??
    restoreReviewedDirectImageModelType(nodes, edges, inferredForm);
  const adopted = adoptManagedWorkflowGraph(nodes, edges, form);
  return {
    nodes: adopted?.nodes ?? nodes,
    edges,
    viewport: cloneJson(portableGraph.viewport ?? { x: 0, y: 0, zoom: 1 }),
    studioForm: form,
    studioGraphBinding: adopted?.binding ?? null,
    selectedMode: form.mode,
    activeTemplateId: null,
    sourceOutputId: null,
  };
}
