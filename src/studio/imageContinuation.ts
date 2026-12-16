import type { StudioOutput } from './types';
import type { OperationGraph } from '../workflow/operationAuthoring';
import { unpackVisualOperationGroups } from '../workflow/visualOperationGroupProjection';
import { blockProjectionNodeIdV2 } from './blockRuntimeV2';
import { setBlockFieldValuesV1 } from './blockContainerEditingV1';
import { isRecord } from './outputContracts';

export type ImageVersion = { output: StudioOutput; index: number; file: string; width?: number; height?: number };

// Retained originals are immutable inputs. A preview URL can name a mutable cache slot,
// a thumbnail, or even a remote URL supplied by an imported document.
export function retainedImages(output: StudioOutput): ImageVersion[] {
  if (!['image', 'image_collection'].includes(output.displayType ?? '') || !/^[\w-]{1,80}$/u.test(output.id)) return [];
  const items = output.mediaItems?.length
    ? output.mediaItems
    : [
        {
          index: 0,
          backendPath: output.backendMediaPath ?? output.backendImagePath,
          displayType: 'image' as const,
          width: undefined,
          height: undefined,
        },
      ];
  return items.flatMap((item) => {
    const file = item.backendPath;
    if (
      !file ||
      (item.displayType && item.displayType !== 'image') ||
      !Number.isSafeInteger(item.index) ||
      item.index < 0
    )
      return [];
    const match = /^@data\/studio\/outputs\/([\w-]+)\.(?:png|webp|jpe?g|bmp|tiff?)$/iu.exec(file);
    if (
      !match ||
      (match[1] !== output.id + '_item_' + String(item.index).padStart(2, '0') &&
        !(match[1] === output.id && item.index === 0))
    )
      return [];
    return [{ output, index: item.index, file, width: item.width, height: item.height }];
  });
}

// Only follow actual input links into the recorded result. Snapshot nodes may be
// historical or imported. Never evaluate their definitions to display history.
function parentFiles(output: StudioOutput) {
  const api = output.apiGraphSnapshot;
  if (isRecord(api) && isRecord(api.nodes) && Object.prototype.hasOwnProperty.call(api.nodes, output.nodeId)) {
    const reachable = new Set([output.nodeId]);
    const paths: string[] = [];
    for (const id of reachable) {
      const node = api.nodes[id];
      if (!isRecord(node) || !isRecord(node.params)) continue;
      if (node.module === 'modules.Image' && node.action === 'Load' && isRecord(node.params.file)) {
        const value = node.params.file.value;
        const first = Array.isArray(value) ? value[0] : value;
        if (typeof first === 'string') paths.push(first);
      }
      for (const [key, input] of Object.entries(node.params))
        if (
          isRecord(input) &&
          typeof input.sourceId === 'string' &&
          Object.prototype.hasOwnProperty.call(api.nodes, input.sourceId) &&
          !/mask|control|adapter|reference/iu.test(key + ' ' + String(input.sourceKey))
        )
          reachable.add(input.sourceId);
    }
    return paths;
  }
  const snapshot = output.graphSnapshot;
  if (!snapshot) return [];
  const incoming = new Map<string, string[]>();
  for (const edge of snapshot.edges) {
    if (!isRecord(edge) || typeof edge.target !== 'string' || typeof edge.source !== 'string') continue;
    if (/mask|control|adapter|reference/iu.test(String(edge.targetHandle) + ' ' + String(edge.sourceHandle))) continue;
    const list = incoming.get(edge.target) ?? [];
    list.push(edge.source);
    incoming.set(edge.target, list);
  }
  const reachable = new Set([output.nodeId]);
  for (const id of reachable) for (const parent of incoming.get(id) ?? []) reachable.add(parent);
  return snapshot.nodes.flatMap((node) => {
    if (!isRecord(node) || typeof node.id !== 'string' || !reachable.has(node.id)) return [];
    const data = node.data;
    if (
      !isRecord(data) ||
      data.module !== 'modules.Image' ||
      data.action !== 'Load' ||
      !isRecord(data.params) ||
      !isRecord(data.params.file)
    )
      return [];
    const file = data.params.file.value;
    const first = Array.isArray(file) ? file[0] : file;
    return typeof first === 'string' ? [first] : [];
  });
}

/** Same-slot siblings and their exact predecessors, including a generation in another tab. */
export function editVersions(
  outputs: StudioOutput[],
  tab: string | null,
  nodeId: string,
  field: string,
  restoredId?: string,
) {
  if (!tab) return [];
  // Restore deliberately creates a new tab. Only an explicit Gallery origin
  // may recover the old slot. Repeated template node IDs alone are not proof.
  const restoredTab = restoredId
    ? outputs.find((o) => o.id === restoredId && o.nodeId === nodeId && o.fieldKey === field)?.workflowTabId
    : null;
  const byFile = new Map<string, ImageVersion>();
  const versions = new Map<string, ImageVersion>();
  for (const output of outputs)
    for (const item of retainedImages(output)) {
      byFile.set(item.file, item);
      if (
        (output.workflowTabId === tab ||
          output.id === restoredId ||
          (restoredTab && output.workflowTabId === restoredTab)) &&
        output.nodeId === nodeId &&
        output.fieldKey === field
      )
        versions.set(item.file, item);
    }
  const visited = new Set<string>();
  for (const { output } of versions.values()) {
    if (visited.has(output.id)) continue;
    visited.add(output.id);
    for (const path of parentFiles(output)) {
      const item = byFile.get(path);
      if (item) versions.set(path, item);
    }
  }
  return [...versions.values()].sort((a, b) => b.output.createdAt - a.output.createdAt || b.index - a.index);
}

export function replaceFirstImage(value: unknown, file: string) {
  return [file, ...(Array.isArray(value) ? value.slice(1) : [])];
}

export function imageEditTask(task: string) {
  return (
    [
      'edit_image',
      'image_to_image',
      'multi_image_reference_edit',
      'inpaint',
      'outpaint',
      'control_edit_image',
      'control_inpaint',
    ].includes(task) || /_(image2image|inpainting)$/u.test(task)
  );
}

// The visible card may wrap Encode Inputs. Inspect its actual leaf ports, then
// write to the owning instance, never a projected copy.
export function editSource(graph: OperationGraph, previewId?: string) {
  const { graph: flat, roots, members } = unpackVisualOperationGroups(graph);
  const owner = (id: string) => roots.find((root) => members.get(root.id)?.includes(id));
  const upstream = new Set(
    flat.nodes.flatMap((node) => {
      if (!previewId || node.id === previewId) return [node.id];
      const root = owner(node.id);
      return root && blockProjectionNodeIdV2(root.id, node.id.slice(root.id.length + 1)) === previewId ? [node.id] : [];
    }),
  );
  for (const id of upstream)
    for (const edge of flat.edges)
      if (
        id === edge.target &&
        !/mask|control|adapter|reference/iu.test(String(edge.targetHandle) + ' ' + String(edge.sourceHandle))
      )
        upstream.add(edge.source);
  const sources = flat.nodes.filter((node) => {
    if (
      !upstream.has(node.id) ||
      node.data.module !== 'modules.Image' ||
      node.data.action !== 'Load' ||
      node.data.blockProjectionOwnerId ||
      !node.data.params.file ||
      node.data.params.file.disabled ||
      flat.edges.some((e) => e.target === node.id && e.targetHandle === 'file')
    )
      return false;
    const uses = flat.edges.filter((edge) => edge.source === node.id);
    return (
      uses.length > 0 &&
      uses.every((edge) => {
        const consumer = flat.nodes.find((n) => n.id === edge.target)?.data;
        if (edge.sourceHandle !== 'image' || edge.targetHandle !== 'image' || !upstream.has(edge.target) || !consumer)
          return false;
        if (consumer.module === 'modules.ImageOperations' && consumer.action === 'ProcessImage') return true;
        const task = consumer.operationAuthoring?.operation.task;
        return task
          ? imageEditTask(task)
          : consumer.module === 'modules.DiffusersImage' &&
              ['Edit', 'Inpaint', 'ControlEdit', 'ControlInpaint', 'OutpaintCanvas'].includes(consumer.action);
      })
    );
  });
  const source = sources[0];
  if (!source || sources.length !== 1) return;
  const root = owner(source.id);
  return { id: source.id, rootId: root?.id, value: source.data.params.file!.value };
}

export function withEditSource(
  graph: OperationGraph,
  source: NonNullable<ReturnType<typeof editSource>>,
  file: string,
): OperationGraph {
  const value = replaceFirstImage(source.value, file);
  if (!value.every((item) => typeof item === 'string'))
    throw new Error('Check the additional source files before editing.');
  return {
    ...graph,
    nodes: graph.nodes.map((node) => {
      if (source.rootId && node.id === source.rootId) {
        const nodeId = source.id.slice(node.id.length + 1);
        const instance = setBlockFieldValuesV1(node.data.blockInstanceV2!, [{ nodeId, fieldId: 'file' }], value);
        return { ...node, data: { ...node.data, blockInstanceV2: instance } };
      }
      if (node.id !== source.id) return node;
      const params = node.data.params;
      return { ...node, data: { ...node.data, params: { ...params, file: { ...params.file!, value } } } };
    }),
  };
}
