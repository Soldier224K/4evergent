import { useCallback, useEffect, useRef, useState } from 'react';
import type { DependencyList, Dispatch, SetStateAction } from 'react';
import { describeApiError } from './apiErrors';

export interface UseApiResourceOptions<T> {
  /** Fallback message passed to describeApiError when an error has no usable message. */
  errorFallback?: string;
  /** When false, skips fetching and keeps loading false. Defaults to true. */
  enabled?: boolean;
  /** Called with the loaded data when a fetch completes without cancellation. */
  onSuccess?: (data: T) => void;
  /** Called with the formatted error message when a fetch fails without cancellation. */
  onError?: (message: string) => void;
}

export interface UseApiResourceResult<T> {
  data: T | null;
  setData: Dispatch<SetStateAction<T | null>>;
  loading: boolean;
  error: string | null;
  setError: Dispatch<SetStateAction<string | null>>;
  reload: () => void;
}

/**
 * Shared fetch -> loading -> error -> data state machine with cancellation
 * guarding, friendly error formatting via describeApiError, and reload().
 */
export function useApiResource<T>(
  fetcher: () => Promise<T>,
  deps: DependencyList,
  options: UseApiResourceOptions<T> = {},
): UseApiResourceResult<T> {
  const { errorFallback = 'Failed to load data', enabled = true, onSuccess, onError } = options;

  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState<boolean>(enabled);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const errorFallbackRef = useRef(errorFallback);
  errorFallbackRef.current = errorFallback;
  const onSuccessRef = useRef(onSuccess);
  onSuccessRef.current = onSuccess;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const reload = useCallback(() => {
    setReloadKey((k) => k + 1);
  }, []);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);

    Promise.resolve()
      .then(() => fetcherRef.current())
      .then((result) => {
        if (cancelled) return;
        setData(result);
        onSuccessRef.current?.(result);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        const message = describeApiError(e, errorFallbackRef.current);
        setError(message);
        onErrorRef.current?.(message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
    // Caller-supplied deps are spread in deliberately; the effect re-runs when they change.
  }, [...deps, enabled, reloadKey]);

  return { data, setData, loading, error, setError, reload };
}
