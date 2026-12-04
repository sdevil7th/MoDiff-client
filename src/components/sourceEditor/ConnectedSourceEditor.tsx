import { useState } from 'react';
import { useFlowStore } from '../../stores/useFlowStore';
import { ModiffDialog, StudioButton } from '../../ui';
import SourceEditor from './SourceEditor';

/** Resolve the actual wire again on Apply. A new binding must never receive an edit meant for an old source. */
export default function ConnectedSourceEditor({
  destination,
  input,
  close,
}: {
  destination: string;
  input: string;
  close: () => void;
}) {
  const getBinding = () => {
    const { edges, nodes } = useFlowStore.getState();
    const edge = edges.find((e) => e.target === destination && e.targetHandle === input);
    const node = nodes.find((n) => n.id === edge?.source);
    const field = node?.data.params.file;
    const original = field?.value;
    const files = (Array.isArray(original) ? original : [original]).filter(
      (v): v is string => typeof v === 'string' && v.startsWith('@data/source-edits/'),
    );
    return {
      owner: node?.id,
      handle: edge?.sourceHandle,
      original,
      files,
      disabled: field?.disabled || field?.isConnected,
    };
  };
  const [binding] = useState(getBinding);
  const [file, setFile] = useState(binding.files.length === 1 ? binding.files[0] : undefined);
  if (!file)
    return (
      <ModiffDialog open title="Choose the connected source" onClose={close}>
        {binding.files.length ? (
          binding.files.map((path) => (
            <StudioButton key={path} onClick={() => setFile(path)}>
              {path}
            </StudioButton>
          ))
        ) : (
          <p>Open the source card and relink its editable file.</p>
        )}
      </ModiffDialog>
    );
  return (
    <SourceEditor
      file={file}
      kind={file.endsWith('/clip.mp4') ? 'video' : 'image'}
      initialImageTool={binding.handle === 'structure_guide' ? 'guide' : 'region'}
      onClose={close}
      onApply={(next) => {
        const current = getBinding();
        if (
          !binding.owner ||
          current.disabled ||
          binding.owner !== current.owner ||
          binding.handle !== current.handle ||
          JSON.stringify(binding.original) !== JSON.stringify(current.original)
        )
          throw new Error('The source or its wire changed. Reopen the editor from the current connection.');
        const value = Array.isArray(binding.original) ? binding.original.map((v) => (v === file ? next : v)) : next;
        useFlowStore.getState().setParamWithHistory(binding.owner, 'file', value);
      }}
    />
  );
}
