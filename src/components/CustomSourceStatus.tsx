import { lazy, Suspense, useState, useEffect } from 'react';
import { useNodesStore } from '../stores/useNodeStore';
import { useFlowStore } from '../stores/useFlowStore';
import { sourceIssue } from '../studio/customWorkspace';
import { ModiffButton } from '../ui';

const Dialog = lazy(() => import('./CustomExtensionsDialog'));

export function useSourceDiscovery() {
  const references = useFlowStore((s) =>
    s.nodes
      .filter((n) => n.data.module?.startsWith('custom.'))
      .map((n) => n.data.module)
      .join('|'),
  );
  const checkModules = useNodesStore((s) => s.fetchCustomModules);
  useEffect(() => {
    if (!references) return;
    function check() {
      if (
        document.visibilityState !== 'hidden' &&
        useNodesStore.getState().discoveryRequests.customModules.status !== 'loading'
      )
        void checkModules();
    }
    check();
    const timer = setInterval(check, 15000);
    window.addEventListener('focus', check);
    window.addEventListener('online', check);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', check);
      window.removeEventListener('online', check);
    };
  }, [references, checkModules]);
}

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
    <div className="nodrag grid gap-2 border-l-2 border-hf-yellow bg-modiff-bg p-2 text-xs">
      <p role="status">
        {label} · {issue || 'Loaded'}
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
