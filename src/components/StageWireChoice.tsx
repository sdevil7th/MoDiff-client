import { useState } from 'react';
import type { StageWireRequest } from '../workflow/useStageWireRouting';
import { ModiffButton, ModiffDialog, ModiffSelect } from '../ui';

export default function StageWireChoice({ request, onClose }: { request: StageWireRequest; onClose: () => void }) {
  const [index, setIndex] = useState('0');
  const mode = request.choices[Number(index)];
  return (
    <ModiffDialog open title={request.stage + ' action'} onClose={onClose}>
      <div className="grid gap-3">
        <p>
          {request.previous
            ? 'Replace ' + request.previous + ' and its source connection?'
            : 'This output can be used in more than one way. Choose how to use it.'}
        </p>
        {request.choices.length > 1 ? (
          <ModiffSelect
            aria-label="Use connected media as"
            value={index}
            onValueChange={setIndex}
            options={request.choices.map((m, i) => ({ value: String(i), label: m.label }))}
          />
        ) : (
          <p>{mode?.label}</p>
        )}
        <div className="flex justify-end gap-2">
          <ModiffButton onClick={onClose}>Cancel</ModiffButton>
          <ModiffButton tone="primary" disabled={!mode} onClick={() => mode && request.apply(mode)}>
            Connect
          </ModiffButton>
        </div>
      </div>
    </ModiffDialog>
  );
}
