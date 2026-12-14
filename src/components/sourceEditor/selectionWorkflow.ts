import { nanoid } from 'nanoid';
import type { NodeData } from '../../stores/useNodeStore';
import type { OperationGraph, OperationStarter } from '../../workflow/operationAuthoring';
import { createNodeFromRegistry } from '../../workflow/nodeFactory';
import { createWorkflowParts } from '../../workflow/workflowDraft';
import { groupNewOperationGraph } from '../../workflow/visualOperationGroups';
import { operationOwnsModel } from '../../workflow/operationContracts';
import type { WorkflowChoice } from '../../workflow/workflowChoices';
import type { Recipe } from './types';

export type Intent = 'auto' | 'guide' | 'protect' | 'remove';
export type EditInput = { file: string; outputs: Record<string, string>; selectionSize: [number, number] };
export type Direction = { prompt: string; negative: string; key: string; name: string };
export function directions(recipe: Recipe, regional: boolean, prompt: string): Direction[] {
  return regional
    ? recipe.regions
        .filter((r) => r.role === 'edit' && r.prompt?.trim())
        .map((r, i) => ({
          key: 'region' + i,
          prompt: r.prompt!.trim(),
          negative: r.negativePrompt?.trim() ?? '',
          name: r.name,
        }))
    : [{ key: 'mask', prompt: prompt.trim(), negative: '', name: 'Selection' }];
}

export function nativeMask(task: string) {
  return ['inpaint', 'inpainting', 'modular_inpainting'].includes(task);
}
export function routes(choices: WorkflowChoice[], intent: Intent, restoration = new Set<string>()) {
  const filtered = choices.filter(
    (c) =>
      c.repo &&
      c.profileId &&
      c.support.execution === 'adapter' &&
      (nativeMask(c.task) ||
        (intent !== 'remove' &&
          ['edit_image', 'image_to_image'].includes(c.task) &&
          (intent !== 'guide' || restoration.has(c.pipeline + '/' + c.task)))),
  );
  // Keep the selected checkpoint. Prefer a native mask within the same repository.
  return filtered
    .sort(
      (a, b) =>
        Number(!!b.cache?.runnable) - Number(!!a.cache?.runnable) ||
        Number(nativeMask(b.task)) - Number(nativeMask(a.task)) ||
        Number(a.task === 'image_to_image') - Number(b.task === 'image_to_image') ||
        a.label.localeCompare(b.label),
    )
    .filter((c, i, all) => all.findIndex((v) => v.repo === c.repo) === i);
}
export function parseInput(raw: unknown): EditInput {
  const fail = () => {
    throw new Error('The source did not return an editable image and mask.');
  };
  if (!raw || typeof raw !== 'object') return fail();
  const v = raw as Record<string, unknown>,
    size = v.selectionSize;
  if (
    typeof v.file !== 'string' ||
    !/^@data\/source-edits\/[a-f0-9]{32}\/image\.png$/u.test(v.file) ||
    !v.outputs ||
    typeof v.outputs !== 'object' ||
    Array.isArray(v.outputs) ||
    !Array.isArray(size) ||
    size.length !== 2 ||
    !size.every((n) => Number.isSafeInteger(n) && n > 0 && n <= 16384)
  )
    return fail();
  const outputs: Record<string, string> = {};
  for (const [key, path] of Object.entries(v.outputs)) {
    if (!/^(mask|region[0-7])$/u.test(key)) continue;
    if (path !== v.file.slice(0, -9) + key + '.png') return fail();
    outputs[key] = path;
  }
  return { file: v.file, outputs, selectionSize: [size[0], size[1]] };
}

export function selectionGraph(
  starter: OperationStarter,
  registry: Record<string, NodeData>,
  input: EditInput,
  steps: Direction[],
  intent: Intent,
) {
  if (!steps.length || steps.length > 8) throw new Error('Give one to eight regions an instruction.');
  if (steps.length > 1 && intent === 'guide') throw new Error('Use strict edits for independent regions.');
  const result: OperationGraph = { nodes: [], edges: [] };
  const [width, height] = input.selectionSize;
  let original: string | undefined;
  let last: { source: string; sourceHandle: string } | undefined;
  for (const [i, step] of steps.entries()) {
    const mask = input.outputs[step.key];
    if (!mask) throw new Error('Missing selection for ' + step.name + '.');
    const { graph } = createWorkflowParts(starter, registry);
    const role = (node: OperationGraph['nodes'][number], action: string) =>
      node.data.module === 'modules.Image' && node.data.action === action;
    const readers = graph.nodes.filter((n) => role(n, 'Load'));
    const uses = (id: string, keys: string[]) =>
      graph.edges.some((e) => e.source === id && keys.includes(e.targetHandle ?? ''));
    const source = readers.find((n) => uses(n.id, ['image', 'images', 'input_image', 'reference_image']));
    let matte = readers.find((n) => uses(n.id, ['mask', 'mask_image', 'edit_mask']));
    const views = graph.nodes.filter((n) => role(n, 'Preview'));
    const preview = views[0];
    const output = graph.edges.find((e) => e.target === preview?.id && e.targetHandle === 'image');
    const owner = graph.nodes.find(
      (n) => n.data.operationAuthoring && operationOwnsModel(n.data.operationAuthoring.operation),
    );
    if (
      !source ||
      !owner ||
      !preview ||
      views.length !== 1 ||
      !output ||
      readers.length !== (matte ? 2 : 1) ||
      matte === source ||
      (nativeMask(starter.task) && !matte)
    )
      throw new Error('This editor needs extra inputs. Choose a single-image editor or open its workflow manually.');
    const generation = graph.nodes.filter((n) => n.data.operationAuthoring);
    const exposed = (key: string) =>
      generation.filter((n) => {
        const p = n.data.params[key];
        return (
          p &&
          !p.hidden &&
          !p.disabled &&
          p.display !== 'output' &&
          !graph.edges.some((e) => e.target === n.id && e.targetHandle === key)
        );
      });
    const setText = (key: string, value: string) => {
      if (!value) return;
      const fields = exposed(key);
      if (fields.length !== 1)
        throw new Error('This editor cannot bind the ' + key.replace('_', ' ') + '. Choose another model or clear it.');
      fields[0]!.data.params[key]!.value = value;
    };
    setText('prompt', step.prompt);
    setText('negative_prompt', step.negative);
    const x = preview.position.x;
    const add = (key: string, label: string, offset: number) => {
      const n = createNodeFromRegistry(key, registry, { x: x + offset, y: 120 });
      if (!n) throw new Error('Update the backend to use ' + label + '.');
      n.data.label = label;
      graph.nodes.push(n);
      return n;
    };
    const connect = (sourceId: string, sourceHandle: string, target: string, targetHandle: string) => {
      graph.edges.push({
        id: 'edge-' + nanoid(),
        type: 'default',
        source: sourceId,
        sourceHandle,
        target,
        targetHandle,
      });
    };
    const keep = exposed('restoration_mask')[0];
    if (!matte && intent === 'remove') throw new Error('Choose a model with inpainting for removal.');
    if (!matte && intent === 'guide' && !keep)
      throw new Error('This editor has no guidance mask. Choose Automatic for a masked composite.');
    source.data.params.file!.value = [input.file];
    // Use the live mask for a single edit. Prompted regions have individual
    // saved masks, separate from the source's combined edit_mask.
    let maskNode = source.id,
      maskHandle = 'edit_mask';
    if (step.key === 'mask') {
      const port = source.data.params.edit_mask;
      if (!port || port.display !== 'output') throw new Error('Update Media Input to use an edit mask.');
      port.hidden = false;
      if (matte) {
        for (const edge of graph.edges) {
          if (edge.source !== matte.id) continue;
          if (edge.sourceHandle !== 'image') throw new Error('Check the mask source outputs.');
          edge.source = source.id;
          edge.sourceHandle = maskHandle;
        }
        graph.nodes = graph.nodes.filter((n) => n !== matte);
      }
    } else {
      if (!matte) {
        matte = add('modules.Image.Load', step.name + ' mask', -450);
        matte.position.y = 950;
      }
      matte.data.params.file!.value = [mask];
      maskNode = matte.id;
      maskHandle = 'image';
    }
    if (keep && !nativeMask(starter.task)) {
      const fields = keep.data.params;
      if (fields.snapback) fields.snapback.value = true;
      if (fields.edit_size) fields.edit_size.value = 'Match first image';
      connect(maskNode, maskHandle, keep.id, 'restoration_mask');
    }
    if (!original) original = source.id;
    // Each pass needs its own editable model scope. Sharing the loader would make model switching ambiguous.
    if (last) {
      // Ordinary typed edges make the output of one masked pass the next input.
      for (const edge of graph.edges) {
        if (edge.source === source.id) {
          if (edge.sourceHandle !== 'image') throw new Error('Check the image source outputs.');
          Object.assign(edge, last);
        }
      }
      graph.nodes = graph.nodes.filter((n) => n !== source);
    }
    if (intent !== 'guide') {
      const fit = add('modules.Image.Resize', 'Fit edit to original', 0);
      fit.data.params.width!.value = width;
      fit.data.params.height!.value = height;
      fit.data.params.method!.value = 'stretch';
      const merge = add('modules.ImageOperations.MaskComposite', step.name + ' · keep outside pixels', 440);
      connect(last?.source ?? original, last?.sourceHandle ?? 'image', merge.id, 'background');
      connect(maskNode, maskHandle, merge.id, 'mask');
      connect(fit.id, 'output', merge.id, 'foreground');
      output.target = fit.id;
      last = { source: merge.id, sourceHandle: 'output' };
      if (i === steps.length - 1) {
        preview.position.x = x + 880;
        connect(merge.id, 'output', preview.id, 'image');
      } else graph.nodes = graph.nodes.filter((n) => n !== preview);
    }
    for (const n of graph.nodes) n.position.x += i * (x + 860);
    result.nodes.push(...graph.nodes);
    result.edges.push(...graph.edges);
  }
  return groupNewOperationGraph(result);
}
