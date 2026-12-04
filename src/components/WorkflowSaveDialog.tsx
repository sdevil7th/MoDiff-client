import { FileJson2, Folder } from 'lucide-react';
import { useState } from 'react';
import { workflowSavePicker } from '../studio/workflowFileSave';
import { ModiffButton, ModiffDialog, ModiffFieldShell, ModiffInput, ModiffRadioCardGroup } from '../ui';

export type WorkflowSaveDestination = 'library' | 'file';

type WorkflowSaveDialogProps = {
  initialDestination?: WorkflowSaveDestination;
  initialName: string;
  loading?: boolean;
  onClose: () => void;
  onSave: (name: string, destination: WorkflowSaveDestination) => void;
  open: boolean;
};

function destinationOptions(canChooseLocation: boolean) {
  return [
    {
      value: 'library',
      label: 'My workflows',
      description: 'Create a named workflow in MoDiff that stays available across sessions.',
      meta: 'Recommended',
    },
    {
      value: 'file',
      label: 'JSON file',
      description: canChooseLocation
        ? 'Choose a folder and filename on this device.'
        : 'Download a portable copy in this browser.',
    },
  ] as const;
}

export default function WorkflowSaveDialog({
  initialDestination = 'library',
  initialName,
  loading = false,
  onClose,
  onSave,
  open,
}: WorkflowSaveDialogProps) {
  const [editedName, setEditedName] = useState<string | null>(null);
  const name = editedName ?? initialName;
  const [destination, setDestination] = useState<WorkflowSaveDestination>(initialDestination);

  const trimmedName = name.trim();
  const canChooseLocation = typeof workflowSavePicker() === 'function';

  return (
    <ModiffDialog
      open={open}
      onClose={loading ? () => undefined : onClose}
      title="Save workflow as"
      description="Keep a reusable workflow in MoDiff or download a portable JSON copy."
      dismissible={!loading}
      testId="save-workflow-dialog"
      panelClassName="max-w-lg"
      footer={
        <>
          <ModiffButton disabled={loading} onClick={onClose}>
            Cancel
          </ModiffButton>
          <ModiffButton
            data-testid="confirm-save-workflow"
            disabled={!trimmedName}
            loading={loading}
            onClick={() => onSave(trimmedName, destination)}
            tone="primary"
            icon={destination === 'library' ? <Folder size={16} /> : <FileJson2 size={16} />}
          >
            {destination === 'library'
              ? 'Save to My workflows'
              : canChooseLocation
                ? 'Choose location'
                : 'Download JSON'}
          </ModiffButton>
        </>
      }
    >
      <div className="grid gap-4">
        <ModiffFieldShell
          label="Workflow name"
          description={
            destination === 'file'
              ? 'This name is used as the suggested JSON filename.'
              : 'You can rename it later from My workflows.'
          }
          required
        >
          <ModiffInput
            autoFocus
            aria-label="Workflow name"
            disabled={loading}
            data-testid="save-workflow-name"
            value={name}
            onChange={(event) => setEditedName(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing && trimmedName && !loading) {
                event.preventDefault();
                onSave(trimmedName, destination);
              }
            }}
          />
        </ModiffFieldShell>
        <ModiffFieldShell label="Save to">
          <ModiffRadioCardGroup
            aria-label="Workflow save destination"
            disabled={loading}
            value={destination}
            onValueChange={(value) => setDestination(value as WorkflowSaveDestination)}
            options={destinationOptions(canChooseLocation)}
          />
        </ModiffFieldShell>
        <p className="text-modiff-metadata leading-5 text-modiff-subtle-text">
          MoDiff keeps recovery snapshots automatically. Save creates a named workflow; saving a JSON copy is for
          portable backups and sharing.
        </p>
      </div>
    </ModiffDialog>
  );
}
