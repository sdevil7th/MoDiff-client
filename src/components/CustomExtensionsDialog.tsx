import { useRef, useState } from 'react';
import { Boxes } from 'lucide-react';
import { ModiffDialog } from '../ui';
import CustomExtensionsPanel, { type WorkspaceProps } from './CustomExtensionsPanel';

export default function CustomExtensionsDialog({ onClose, ...props }: WorkspaceProps & { onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const guard = useRef(() => true);
  function dismiss() {
    if (guard.current()) onClose();
  }
  return (
    <ModiffDialog
      open
      onClose={dismiss}
      dismissible={!busy}
      title={
        <span className="flex items-center gap-2">
          <Boxes size={19} className="text-hf-yellow" />
          Custom nodes
        </span>
      }
      panelClassName="max-w-[1120px]"
      bodyClassName="!p-0"
      testId="custom-extensions-dialog"
    >
      <CustomExtensionsPanel {...props} onClose={onClose} closeGuard={guard} reportBusy={setBusy} />
    </ModiffDialog>
  );
}
