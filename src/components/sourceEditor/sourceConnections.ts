import { restorationEnabled } from './sourceDestinations';
import type { FlowStore } from '../../stores/useFlowStore';
import { blockV2ConnectionScopeIsAllowed } from '../../studio/nodeConnectorResolution';
import { connectionTypesAreCompatible } from '../../theme/connectionTypeCompatibility';
import { nodeConnectionSemanticsAreCompatible } from '../../workflow/nodeConnectionMatching';
import { isSourceFileField } from './sourceField';
import type { RequestedOutput } from './types';

const derivedOutputs: Record<string, RequestedOutput> = {
  edit_mask: 'mask',
  structure_guide: 'guide',
  mask_video: 'mask',
  guide_video: 'guide',
  first_frame: 'first',
  last_frame: 'last',
};
const emptyRoles: Record<string, string> = {
  mask: 'edit_mask',
  restoration_mask: 'edit_mask',
  mask_image: 'edit_mask',
  edit_mask: 'edit_mask',
  control_image: 'structure_guide',
  structure_guide: 'structure_guide',
  mask_video: 'mask_video',
  guide_video: 'guide_video',
  control_video: 'guide_video',
};

export function editorSources(
  state: Pick<FlowStore, 'nodes' | 'edges'>,
  destination: string,
  input: string,
  wired: FlowStore['edges'][number] | null | undefined = state.edges.find(
    (edge) => edge.target === destination && edge.targetHandle === input,
  ),
) {
  const handle = wired ? wired.sourceHandle : emptyRoles[input];
  if (!handle || !Object.prototype.hasOwnProperty.call(derivedOutputs, handle)) return [];
  const target = state.nodes.find((node) => node.id === destination);
  if (
    !target ||
    (input === 'restoration_mask' &&
      (!restorationEnabled(target) || target.data.params[input]?.hidden || target.data.params[input]?.disabled))
  )
    return [];
  // For a missing mask or guide, follow the actual picture wire on this
  // destination. An unrelated source elsewhere on the canvas is ambiguous.
  const owners = new Set(
    wired
      ? [wired.source]
      : state.edges
          .filter(
            (edge) =>
              edge.target === destination &&
              ['image', 'video', 'source_image', 'source_video', 'original_image', 'original_video'].includes(
                edge.targetHandle ?? '',
              ) &&
              ['image', 'video'].includes(edge.sourceHandle ?? ''),
          )
          .map((edge) => edge.source),
  );
  return state.nodes.flatMap((node) => {
    if (!owners.has(node.id)) return [];
    const field = node.data.params?.file;
    const output = node.data.params?.[handle];
    const receiving = target.data.params?.[input];
    if (
      !field ||
      field.disabled ||
      field.isConnected ||
      !isSourceFileField(node.data.module, node.data.action, 'file', field.fieldOptions?.sourceEditor)
    )
      return [];
    if (
      !wired &&
      (!output ||
        !receiving ||
        output.display !== 'output' ||
        !connectionTypesAreCompatible(output.type, receiving.type) ||
        !nodeConnectionSemanticsAreCompatible(node.data, handle, target.data, input) ||
        !blockV2ConnectionScopeIsAllowed(state.nodes, node.id, destination))
    )
      return [];
    const original = field.value;
    const files = (Array.isArray(original) ? original : [original]).filter(
      (v): v is string => typeof v === 'string' && v.length > 0,
    );
    return [
      {
        owner: node.id,
        label: node.data.label,
        handle,
        output: derivedOutputs[handle]!,
        original,
        files,
        wired: !!wired,
      },
    ];
  });
}
