import { createContext, useCallback, useContext, useEffect, useRef } from 'react';

export const SourceImportContext = createContext<(key: symbol, blocked: boolean) => void>(() => {});

/** Keep the current recipe usable only after a file is selected or the user dismisses a failed import. */
export function useSourceImport() {
  const mark = useContext(SourceImportContext);
  const key = useRef(Symbol('source import'));
  const current = useRef<AbortController | null>(null);
  const clear = useCallback(() => {
    current.current?.abort();
    current.current = null;
    mark(key.current, false);
  }, [mark]);
  useEffect(() => clear, [clear]);
  return {
    begin() {
      current.current?.abort();
      current.current = new AbortController();
      mark(key.current, true);
      return current.current;
    },
    finish(request: AbortController) {
      if (request !== current.current) return;
      current.current = null;
      mark(key.current, false);
    },
    clear,
  };
}
