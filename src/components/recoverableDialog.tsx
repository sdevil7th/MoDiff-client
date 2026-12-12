import { Component, lazy, type ComponentType } from 'react';
import { ModiffButton, ModiffDialog } from '../ui';

// An interrupted module request must never unmount the workflow or its draft.
// A lazy type must survive Suspense discarding a first mount. A new type on
// every mount keeps conditional dialogs in their loading fallback forever.
export function recoverableDialog<Props extends object>(
  title: string,
  entry: string | null,
  load: () => Promise<{ default: ComponentType<Props> }>,
  close: (props: Props) => void,
) {
  // Browsers cache a rejected dynamic import for the lifetime of the document.
  // Only retry known, standalone dialog entries from this build. Keep the
  // version query and all shared dependencies identical. Never import a URL
  // from an error message, a workflow or the server.
  let attempt = 0;
  let current: ComponentType<Props> = lazy(load);
  const loadAgain = async () => {
    if (!entry) return load();
    const url = new URL(import.meta.url);
    url.pathname = import.meta.env.DEV
      ? '/src/components/' + entry + '.tsx'
      : '/assets/' + entry.split('/').pop() + '.js';
    url.hash = 'retry-' + ++attempt;
    const module = (await import(/* @vite-ignore */ url.href)) as Awaited<ReturnType<typeof load>>;
    if (!module.default) throw new Error('This dialog needs a fresh build.');
    return module;
  };
  return class DialogBoundary extends Component<Props> {
    state: { failed: boolean; retrying: boolean; Dialog: ComponentType<Props> } = {
      failed: false,
      retrying: false,
      Dialog: current,
    };

    // Keep the recovery dialog visible while loading. Hiding it under Suspense
    // would fire the focus manager's dismissal handler before the retry settles.
    retry = async () => {
      this.setState({ retrying: true });
      try {
        const { default: Dialog } = await loadAgain();
        current = Dialog;
        this.setState({ failed: false, retrying: false, Dialog });
      } catch {
        this.setState({ retrying: false });
      }
    };

    static getDerivedStateFromError() {
      return { failed: true };
    }

    render() {
      const { Dialog, failed } = this.state;
      if (!failed) return <Dialog {...this.props} />;
      const dismiss = () => close(this.props);
      return (
        <ModiffDialog
          open
          onClose={dismiss}
          title={`Could not open ${title}`}
          panelClassName="max-w-md"
          footer={
            <>
              <ModiffButton onClick={dismiss}>Close</ModiffButton>
              <ModiffButton tone="primary" disabled={this.state.retrying} onClick={() => void this.retry()}>
                {this.state.retrying ? 'Retrying…' : 'Retry'}
              </ModiffButton>
            </>
          }
        >
          <p role="alert">
            Your canvas is still open. Check the connection and retry. If the app was updated, close this message and
            save your work before reloading.
          </p>
        </ModiffDialog>
      );
    }
  };
}
