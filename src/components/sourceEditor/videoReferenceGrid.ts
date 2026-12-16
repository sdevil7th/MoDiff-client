import type { FlowStore } from '../../stores/useFlowStore';

/** Only explain a resolved receiver with local frame controls and an advertised temporal grid. */
export function videoReferenceGrid(state: Pick<FlowStore, 'nodes' | 'edges'>, owner?: string, destination?: string) {
  const targets = new Set(
    state.edges
      .filter(
        (edge) =>
          edge.source === owner &&
          ((edge.sourceHandle === 'reference_frames' && edge.targetHandle === 'reference_images') ||
            (edge.sourceHandle === 'reference_times' && edge.targetHandle === 'reference_times')),
      )
      .map((edge) => edge.target),
  );
  const id = destination ?? (targets.size === 1 ? [...targets][0] : undefined);
  const node = state.nodes.find((n) => n.id === id);
  const params = node?.data.params,
    field = params?.reference_times;
  const grid = field?.fieldOptions?.temporalGrid;
  if (!params || !field || field.hidden || !grid || typeof grid !== 'object') return;
  const { stride, frameRateField, frameCountField } = grid as Record<string, unknown>;
  if (
    typeof stride !== 'number' ||
    !Number.isSafeInteger(stride) ||
    stride <= 0 ||
    typeof frameRateField !== 'string' ||
    typeof frameCountField !== 'string'
  )
    return;
  const rate = params[frameRateField],
    count = params[frameCountField];
  if (!rate || !count || rate.isConnected || count.isConnected) return;
  const fps = rate.value ?? rate.default,
    frames = count.value ?? count.default;
  if (
    typeof fps !== 'number' ||
    !Number.isFinite(fps) ||
    fps <= 0 ||
    typeof frames !== 'number' ||
    !Number.isSafeInteger(frames) ||
    frames <= 0
  )
    return;
  return { fps, frames, stride, label: node!.data.label };
}
