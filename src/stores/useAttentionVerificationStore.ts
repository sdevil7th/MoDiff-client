import { create } from 'zustand';
import type { AttentionObservation } from '../studio/attentionEvidence';

type Arm = { clientRunId?: string };
type VerificationState = {
  armed: Record<string, Arm>;
  toggle: (tabId: string) => void;
  claim: (tabId: string, clientRunId: string) => boolean;
  finish: (clientRunId: string | undefined, observations?: AttentionObservation[]) => void;
};

/** Ephemeral diagnostic intent scoped to a workflow tab and the exact submitted run. */
export const useAttentionVerificationStore = create<VerificationState>((set, get) => ({
  armed: {},
  toggle: (tabId) =>
    set((state) => {
      const armed = { ...state.armed };
      if (armed[tabId]) delete armed[tabId];
      else armed[tabId] = {};
      return { armed };
    }),
  claim: (tabId, clientRunId) => {
    const arm = get().armed[tabId];
    if (!arm || arm.clientRunId) return false;
    set((state) => ({ armed: { ...state.armed, [tabId]: { clientRunId } } }));
    return true;
  },
  finish: (clientRunId, observations) => {
    if (!clientRunId) return;
    const tabId = Object.keys(get().armed).find((id) => get().armed[id]?.clientRunId === clientRunId);
    if (!tabId) return;
    set((state) => {
      const armed = { ...state.armed };
      if (observations?.some((row) => row.coverage === 'first_forward' && row.status !== 'cached')) delete armed[tabId];
      else armed[tabId] = {};
      return { armed };
    });
  },
}));
