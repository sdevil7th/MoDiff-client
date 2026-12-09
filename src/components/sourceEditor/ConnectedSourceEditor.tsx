import { useState } from 'react';
import { useFlowStore } from '../../stores/useFlowStore';
import { ModiffDialog, StudioButton } from '../../ui';
import SourceEditor from './SourceEditor';
import { editorSources } from './sourceConnections';

export default function ConnectedSourceEditor({
  destination,
  input,
  close,
}: {
  destination: string;
  input: string;
  close: () => void;
}) {
  const [choices] = useState(() => editorSources(useFlowStore.getState(), destination, input));
  const [binding, choose] = useState(choices.length === 1 ? choices[0] : undefined);
  const [selectedFile, selectFile] = useState<string>();
  const [scope, setScope] = useState<'one' | 'all'>();
  function connections(owner?: string) {
    return useFlowStore.getState().edges.filter((edge) => edge.source === owner);
  }
  const [initialWires] = useState(() => new Map(choices.map((choice) => [choice.owner, connections(choice.owner)])));
  const wires = initialWires.get(binding?.owner ?? '') ?? [];
  const usedBy = new Set(wires.map((edge) => edge.target));
  const owner = useFlowStore.getState().nodes.find((n) => n.id === binding?.owner);
  const independent =
    owner &&
    !owner.parentId &&
    !owner.data.blockProjectionOwnerId &&
    !useFlowStore.getState().edges.some((edge) => edge.target === owner.id);
  const file = selectedFile ?? (binding?.files.length === 1 ? binding.files[0] : undefined);
  if (!binding || !file || (usedBy.size > 1 && !scope))
    return (
      <ModiffDialog open title="Choose the source to edit" onClose={close}>
        {!binding ? (
          choices.map((entry) => (
            <StudioButton key={entry.owner} onClick={() => choose(entry)}>
              {entry.label} · {entry.files[0]?.split('/').pop()}
            </StudioButton>
          ))
        ) : !file ? (
          binding.files.map((path) => (
            <StudioButton key={path} onClick={() => selectFile(path)}>
              {path}
            </StudioButton>
          ))
        ) : (
          <>
            <p>This source feeds {usedBy.size} cards. Which connections should use this edit?</p>
            {independent && <StudioButton onClick={() => setScope('one')}>Only this card</StudioButton>}
            <StudioButton onClick={() => setScope('all')}>All connected cards</StudioButton>
          </>
        )}
        {(!choices.length || (binding && !binding.files.length)) && (
          <p>Choose an image or clip on the source card first.</p>
        )}
      </ModiffDialog>
    );
  return (
    <SourceEditor
      file={file}
      kind={['mask_video', 'guide_video', 'first_frame', 'last_frame'].includes(binding.handle) ? 'video' : 'image'}
      requestedOutput={binding.output}
      receivingLabel={
        'Apply to ' +
        (useFlowStore.getState().nodes.find((node) => node.id === destination)?.data.label ?? 'connected card') +
        ' · ' +
        input
      }
      onClose={close}
      onApply={(next, revision) => {
        const state = useFlowStore.getState();
        const current = editorSources(state, destination, input).find((entry) => entry.owner === binding.owner);
        const edges = connections(binding.owner);
        if (
          !current ||
          current.handle !== binding.handle ||
          current.wired !== binding.wired ||
          JSON.stringify(current.original) !== JSON.stringify(binding.original) ||
          wires.length !== edges.length ||
          wires.some(
            (wire) =>
              !edges.some(
                (e) =>
                  e.id === wire.id &&
                  e.target === wire.target &&
                  e.sourceHandle === wire.sourceHandle &&
                  e.targetHandle === wire.targetHandle,
              ),
          )
        ) {
          throw new Error('The source or its connections changed. Reopen the editor from the current card.');
        }
        if (!revision?.outputs?.[binding.output])
          throw new Error('Create the requested mask, guide or frame before applying this edit.');
        const value = Array.isArray(binding.original) ? binding.original.map((v) => (v === file ? next : v)) : next;
        state.withHistory('Apply source and connections', () => {
          try {
            let edited = binding.owner;
            if (scope === 'one') {
              if (!independent || state.edges.some((edge) => edge.target === edited))
                throw new Error('This source now has a connected input. Reopen the editor.');
              const copy = state.duplicateNode(edited);
              if (!copy || !owner) throw new Error('Could not copy the source for this card.');
              edited = copy;
              const width = owner.measured?.width ?? owner.width ?? 360;
              const below = state.nodes.filter(
                (node) =>
                  !node.parentId &&
                  node.position.x < owner.position.x + width &&
                  node.position.x + (node.measured?.width ?? node.width ?? 360) > owner.position.x,
              );
              const y =
                Math.max(...below.map((node) => node.position.y + (node.measured?.height ?? node.height ?? 400))) + 48;
              state.onNodesChange([{ type: 'position', id: copy, position: { x: owner.position.x, y } }]);
              for (const wire of wires.filter((e) => e.target === destination)) {
                state.onReconnect(wire, {
                  source: copy,
                  sourceHandle: wire.sourceHandle ?? null,
                  target: destination,
                  targetHandle: wire.targetHandle ?? null,
                });
              }
            }
            if (!binding.wired) {
              state.onConnect({
                source: edited,
                sourceHandle: binding.handle,
                target: destination,
                targetHandle: input,
              });
              if (
                !useFlowStore
                  .getState()
                  .edges.some(
                    (edge) =>
                      edge.source === edited &&
                      edge.sourceHandle === binding.handle &&
                      edge.target === destination &&
                      edge.targetHandle === input,
                  )
              )
                throw new Error('The destination cannot accept this source output.');
            }
            state.setParamWithHistory(edited, 'file', value);
          } catch (error) {
            useFlowStore.setState({ nodes: state.nodes, edges: state.edges });
            throw error;
          }
        });
      }}
    />
  );
}
