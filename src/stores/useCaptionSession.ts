import { create } from 'zustand';
import {
  checkCaption,
  retryCaption,
  startCaption,
  stopCaption,
  workerUnavailable,
  type CaptionJob,
  type CaptionRequest,
} from '../studio/pipelinePromptRun';

type Session = {
  request?: CaptionRequest;
  job?: CaptionJob;
  busy?: boolean;
  stopping?: boolean;
  progress?: string;
  proposal?: string;
  error?: string;
};

// Canvas, inspector and reopened controls share this in-memory preview. No pending
// tasks, execution authority or secondary graph are written to a workflow.
export const useCaptionSession = create<Map<string, Session>>(() => new Map());

export function updateCaptionSession(key: string, patch?: Session) {
  useCaptionSession.setState((s) => {
    const next = new Map(s);
    next.delete(key);
    if (patch) next.set(key, { ...s.get(key), ...patch });
    for (const [id, session] of next) {
      if (next.size <= 16) break;
      if (!session.busy && id !== key) next.delete(id);
    }
    return next;
  }, true);
}

export function captionError(e: unknown) {
  if (workerUnavailable(e)) return 'Worker connection interrupted. Check Queue before trying again.';
  return e instanceof Error ? e.message : 'Could not preview this prompt. Check Queue.';
}

export async function runSuggestion(key: string) {
  const session = useCaptionSession.getState().get(key);
  if (!session?.request || session.busy) return;
  const change = (patch: Session) => updateCaptionSession(key, patch);
  change({ error: '', busy: true, progress: 'Checking the queue…' });
  let retainJob = false;
  try {
    const request = session.proposal ? retryCaption(session.request) : session.request;
    const job = session.job ?? (await startCaption(request));
    change({ request, job, proposal: '', progress: 'Writing a suggestion…' });
    let disconnected = 0;
    for (;;) {
      await new Promise((resolve) => setTimeout(resolve, 1800));
      const result = await checkCaption(job).catch((e) => {
        if (!workerUnavailable(e)) throw e;
        disconnected ||= Date.now();
        if (Date.now() - disconnected > 90000) {
          retainJob = true;
          throw Error('Still waiting for the worker. Check status to reconnect without starting a new preview.');
        }
        return null;
      });
      if (!result) {
        change({
          progress: 'Waiting for the worker to reconnect. Your original prompt is safe.',
          stopping: true,
          error: '',
        });
        continue;
      }
      if (result.status === 'cancelled') {
        change({ request: result.request, error: 'Preview cancelled. The worker is ready. Your prompt is unchanged.' });
        break;
      }
      if (result.status === 'ready') {
        change({ proposal: result.caption, error: '' });
        break;
      }
      change({ progress: result.message, ...(disconnected ? { stopping: false } : {}) });
      disconnected = 0;
    }
  } catch (e) {
    change({ error: captionError(e) });
  } finally {
    change({ busy: false, ...(!retainJob ? { job: undefined } : {}), stopping: false });
  }
}

export async function stopSuggestion(key: string) {
  const session = useCaptionSession.getState().get(key);
  if (!session?.job || session.stopping) return;
  updateCaptionSession(key, { stopping: true, progress: 'Stopping this preview…', error: '' });
  try {
    await stopCaption(session.job);
  } catch (e) {
    if (useCaptionSession.getState().get(key)?.job === session.job)
      updateCaptionSession(key, { stopping: false, error: captionError(e) });
  }
}
