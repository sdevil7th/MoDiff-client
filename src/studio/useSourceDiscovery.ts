import { useEffect } from 'react';
import { useNodesStore } from '../stores/useNodeStore';
import { useFlowStore } from '../stores/useFlowStore';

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
