import { lazy, Suspense, useState } from 'react';
import { useNodesStore } from '../stores/useNodeStore';
import { sourceIssue } from '../studio/customReadiness';
import { ModiffButton } from '../ui';

const Dialog = lazy(() => import('./CustomExtensionsDialog'));

export default function CustomSourceStatus({
  moduleKey,
  action,
  label,
}: {
  moduleKey: string;
  action: string;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const issue = useNodesStore((s) => sourceIssue(moduleKey, action, s));
  const found = useNodesStore((s) => s.customModules.some((x) => x.moduleKey === moduleKey));
  if (!issue && !open) return null;
  return (
    <div className="nodrag grid min-w-0 grid-cols-1 gap-2 [contain:inline-size] border-l-2 border-hf-yellow bg-modiff-bg p-2 text-xs">
      <p role="status" aria-label={label} className="[overflow-wrap:anywhere]">
        {issue || 'Loaded'}
      </p>
      <ModiffButton onClick={() => setOpen(true)}>{found ? 'Review and load' : 'Locate source'}</ModiffButton>
      {open && (
        <Suspense fallback={null}>
          <Dialog
            initialView={found ? 'manage' : 'import'}
            recoverAction={action}
            initialName={moduleKey.slice(7)}
            onClose={() => setOpen(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
