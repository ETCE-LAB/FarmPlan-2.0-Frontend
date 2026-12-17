import { useEffect, useState } from 'react';
import type { ApiFailure, ApiResult } from '@farm/lib/api/client';

export interface ApiData<T> {
  data: T | null;
  error: ApiFailure | null;
  loading: boolean;
  retry: () => void;
}

/** Loads one resource on mount and on `retry()`; the request is cancelled on unmount. */
export function useApiData<T>(load: (signal: AbortSignal) => Promise<ApiResult<T>>): ApiData<T> {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ attempt: number; result: ApiResult<T> } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal).then((result) => {
      if (!controller.signal.aborted) setState({ attempt, result });
    });
    return () => controller.abort();
    // Callers pass module-level API functions, so in practice only `retry()` reloads.
  }, [load, attempt]);

  const current = state?.attempt === attempt ? state.result : null;
  return {
    data: current?.ok ? current.data : null,
    error: current && !current.ok ? current : null,
    loading: current === null,
    retry: () => setAttempt((n) => n + 1),
  };
}
