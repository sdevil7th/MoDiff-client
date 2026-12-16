import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';

export type SnackbarKey = string | number;
export type SnackbarVariant = 'default' | 'error' | 'success' | 'warning' | 'info';

export type NotificationAction = {
  type: 'open_task_run';
  taskId: string;
  clientRunId?: string | null;
  workflowTabId?: string | null;
  nodeId?: string | null;
  outcome: 'completed' | 'failed';
};

export type SnackbarOptions = {
  key?: SnackbarKey;
  variant?: SnackbarVariant;
  autoHideDuration?: number | null;
  persist?: boolean;
  action?: NotificationAction;
};

export type ToastItem = {
  id: string;
  message: ReactNode;
  variant: SnackbarVariant;
  autoHideDuration: number | null;
  persist: boolean;
  action?: NotificationAction;
};

export type SnackbarApi = {
  enqueueSnackbar: typeof enqueueSnackbar;
  closeSnackbar: typeof closeSnackbar;
};

const DEFAULT_AUTO_HIDE_DURATION = 5000;
const MAX_TOASTS = 10;

let toastCounter = 0;
let toastItems: ToastItem[] = [];
const toastListeners = new Set<(items: ToastItem[]) => void>();

function publishToasts() {
  const nextItems = [...toastItems];
  toastListeners.forEach((listener) => listener(nextItems));
}

function sameNotificationAction(left?: NotificationAction, right?: NotificationAction) {
  if (!left || !right) return left === right;
  return (
    left.type === right.type &&
    left.taskId === right.taskId &&
    left.clientRunId === right.clientRunId &&
    left.outcome === right.outcome
  );
}

export function getToastItems() {
  return [...toastItems];
}

export function isRunCompletion(item: ToastItem) {
  return item.action?.outcome === 'completed' && item.variant !== 'error' && item.variant !== 'warning';
}

export const RunCompletionContext = createContext<ToastItem | undefined>(undefined);

export function closeRunCompletions() {
  toastItems = toastItems.filter((item) => !isRunCompletion(item));
  publishToasts();
}

export function subscribeToasts(listener: (items: ToastItem[]) => void) {
  toastListeners.add(listener);
  listener(getToastItems());
  return () => {
    toastListeners.delete(listener);
  };
}

export function enqueueSnackbar(message: ReactNode, options: SnackbarOptions = {}) {
  const variant = options.variant ?? 'default';
  const id = String(options.key ?? `modiff-snackbar-${Date.now()}-${(toastCounter += 1)}`);
  const persist = options.persist ?? false;
  const autoHideDuration = persist ? null : (options.autoHideDuration ?? DEFAULT_AUTO_HIDE_DURATION);
  const isDuplicate = toastItems.some(
    (item) =>
      item.id !== id &&
      item.message === message &&
      item.variant === variant &&
      sameNotificationAction(item.action, options.action),
  );

  if (isDuplicate) return id;

  const next = { id, message, variant, autoHideDuration, persist, action: options.action };
  // Inline completions and floating messages have independent limits. A burst
  // of successful runs must never push a pending failure off the screen.
  const retained = toastItems.filter((item) => item.id !== id);
  const group = retained.filter((item) => isRunCompletion(item) === isRunCompletion(next));
  const oldest = group.length >= MAX_TOASTS ? group[0] : undefined;
  toastItems = [...retained.filter((item) => item !== oldest), next];
  publishToasts();
  return id;
}

export function closeSnackbar(key?: SnackbarKey) {
  toastItems = key === undefined ? [] : toastItems.filter((item) => item.id !== String(key));
  publishToasts();
}

export const SnackbarContext = createContext<SnackbarApi>({
  enqueueSnackbar,
  closeSnackbar,
});

export function useSnackbar() {
  return useContext(SnackbarContext);
}
