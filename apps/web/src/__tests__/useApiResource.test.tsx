import { describe, it, expect, vi } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { useApiResource } from '../useApiResource';
import { ApiError } from '../api';

describe('useApiResource', () => {
  it('loads data and clears loading', async () => {
    const fetcher = vi.fn().mockResolvedValue({ items: [1, 2] });
    const { result } = renderHook(() => useApiResource(fetcher, []));

    expect(result.current.loading).toBe(true);
    expect(result.current.data).toBeNull();

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.data).toEqual({ items: [1, 2] });
    expect(result.current.error).toBeNull();
  });

  it('formats errors through describeApiError', async () => {
    const fetcher = vi.fn().mockRejectedValue(new ApiError(404, 'Not found', 'AGENT_NOT_FOUND'));
    const { result } = renderHook(() =>
      useApiResource(fetcher, [], { errorFallback: 'Fallback error' }),
    );

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBe('This agent does not exist.');
    expect(result.current.data).toBeNull();
  });

  it('supports reload() to refetch', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce('first')
      .mockResolvedValueOnce('second');
    const { result } = renderHook(() => useApiResource(fetcher, []));

    await waitFor(() => expect(result.current.data).toBe('first'));

    act(() => {
      result.current.reload();
    });

    await waitFor(() => expect(result.current.data).toBe('second'));
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('skips fetching when enabled is false', async () => {
    const fetcher = vi.fn().mockResolvedValue('ok');
    const { result } = renderHook(() => useApiResource(fetcher, [], { enabled: false }));

    expect(result.current.loading).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('ignores stale responses after dependency change', async () => {
    let resolveFirst!: (val: string) => void;
    const firstPromise = new Promise<string>((r) => { resolveFirst = r; });
    const fetcher = vi.fn((id: string) =>
      id === '1' ? firstPromise : Promise.resolve('second'),
    );

    const { result, rerender } = renderHook(
      ({ id }) => useApiResource(() => fetcher(id), [id]),
      { initialProps: { id: '1' } },
    );

    rerender({ id: '2' });
    await waitFor(() => expect(result.current.data).toBe('second'));

    await act(async () => {
      resolveFirst('stale-first');
    });
    expect(result.current.data).toBe('second');
  });
});
