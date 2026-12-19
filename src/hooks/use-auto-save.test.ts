/** @vitest-environment happy-dom */

import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AUTOSAVE_RETRY_DELAYS_MS, nextAutosaveRetryDelayMs, useAutoSave } from './use-auto-save';

afterEach(() => {
  vi.useRealTimers();
});

describe('nextAutosaveRetryDelayMs', () => {
  it('steps through 2s / 5s / 15s then caps at 60s', () => {
    expect(AUTOSAVE_RETRY_DELAYS_MS).toEqual([2_000, 5_000, 15_000, 60_000]);
    expect(nextAutosaveRetryDelayMs(0)).toBe(2_000);
    expect(nextAutosaveRetryDelayMs(1)).toBe(5_000);
    expect(nextAutosaveRetryDelayMs(2)).toBe(15_000);
    expect(nextAutosaveRetryDelayMs(3)).toBe(60_000);
    expect(nextAutosaveRetryDelayMs(99)).toBe(60_000);
  });
});

describe('useAutoSave unmount flush', () => {
  it('unmount after an edit saves once', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const { rerender, unmount } = renderHook(
      ({ data }) => useAutoSave({ data, onSave, delay: 2000 }),
      { initialProps: { data: { n: 1 } } },
    );
    rerender({ data: { n: 2 } });
    unmount();
    await act(async () => {
      await Promise.resolve();
    });
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith({ n: 2 }, { unload: true });
  });

  it('does not save on unmount after the debounced save has finished', async () => {
    vi.useFakeTimers();
    const onSave = vi.fn().mockResolvedValue(undefined);
    const { rerender, unmount } = renderHook(
      ({ data }) => useAutoSave({ data, onSave, delay: 2000 }),
      { initialProps: { data: { n: 1 } } },
    );
    rerender({ data: { n: 2 } });
    await act(async () => {
      vi.advanceTimersByTime(2000);
      await Promise.resolve();
    });
    expect(onSave).toHaveBeenCalledTimes(1);
    unmount();
    await act(async () => {
      await Promise.resolve();
    });
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('does not save on unmount when enabled is false', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const { rerender, unmount } = renderHook(
      ({ data, enabled }) => useAutoSave({ data, onSave, delay: 2000, enabled }),
      { initialProps: { data: { n: 1 }, enabled: true } },
    );
    rerender({ data: { n: 2 }, enabled: false });
    unmount();
    await act(async () => {
      await Promise.resolve();
    });
    expect(onSave).not.toHaveBeenCalled();
  });

  it('does not retry after a failed unmount flush', async () => {
    vi.useFakeTimers();
    const onSave = vi.fn().mockRejectedValue(new Error('offline'));
    const { rerender, unmount } = renderHook(
      ({ data }) => useAutoSave({ data, onSave, delay: 2000 }),
      { initialProps: { data: { n: 1 } } },
    );
    rerender({ data: { n: 2 } });
    unmount();
    await act(async () => {
      await Promise.resolve();
    });
    expect(onSave).toHaveBeenCalledTimes(1);
    await act(async () => {
      vi.advanceTimersByTime(60_000);
      await Promise.resolve();
    });
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('unmount during an in-flight save resaves the latest document after that save settles', async () => {
    vi.useFakeTimers();
    let release: () => void = () => {};
    const first = new Promise<void>((resolve) => {
      release = resolve;
    });
    const onSave = vi
      .fn()
      .mockImplementationOnce(() => first)
      .mockResolvedValue(undefined);
    const { rerender, unmount } = renderHook(
      ({ data }) => useAutoSave({ data, onSave, delay: 2000 }),
      { initialProps: { data: { n: 1 } } },
    );
    rerender({ data: { n: 2 } });
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    expect(onSave).toHaveBeenCalledTimes(1);
    rerender({ data: { n: 3 } });
    unmount();
    expect(onSave).toHaveBeenCalledTimes(2);
    expect(onSave).toHaveBeenLastCalledWith({ n: 3 }, { unload: true });
    await act(async () => {
      release();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(onSave).toHaveBeenCalledTimes(2);
  });
});
