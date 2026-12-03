import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, renderHook } from '@testing-library/react';
import type { PropsWithChildren } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { type SearchConsoleData, useSearchConsoleQuery } from './useSearchConsoleQuery';

const { get, httpGet, useConfig } = vi.hoisted(() => ({
  get: vi.fn(),
  httpGet: vi.fn(),
  useConfig: vi.fn(),
}));

vi.mock('../useApi', () => ({ useApi: () => ({ get }) }));
vi.mock('../useConfig', () => ({ useConfig }));
vi.mock('@/lib/fetch', () => ({ httpGet }));

const WEBSITE_ID = '1ea16dc1-75fa-4b5f-a036-1e823369a231';
const INTERVAL = 5 * 60 * 1000;
const INITIAL: SearchConsoleData = {
  dimension: 'date',
  rows: [{ key: '2026-11-28', clicks: 1, impressions: 20, ctr: 0.05, position: 5 }],
};
const UPDATED: SearchConsoleData = {
  dimension: 'date',
  rows: [...INITIAL.rows, { key: '2026-11-29', clicks: 3, impressions: 30, ctr: 0.1, position: 4 }],
};

const DEFAULT_RANGE = {
  startDate: new Date(2026, 10, 1),
  endDate: new Date(2026, 11, 1),
  includePreliminary: false,
};

function renderReport(initialProps = DEFAULT_RANGE) {
  const client = new QueryClient({
    defaultOptions: { queries: { refetchOnWindowFocus: false } },
  });

  return renderHook(
    range =>
      useSearchConsoleQuery({
        websiteId: WEBSITE_ID,
        ...range,
        dimension: 'date',
      }),
    {
      initialProps,
      wrapper: ({ children }: PropsWithChildren) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
}

async function advance(ms = 1) {
  await act(() => vi.advanceTimersByTimeAsync(ms));
}

beforeEach(() => {
  vi.useFakeTimers();
  get.mockReset().mockResolvedValue(INITIAL);
  httpGet.mockReset().mockResolvedValue({ ok: true, data: INITIAL });
  useConfig.mockReturnValue({ cloudMode: false, searchConsoleWebsiteId: WEBSITE_ID });
  focusManager.setFocused(true);
});

afterEach(() => {
  cleanup();
  focusManager.setFocused(undefined);
  vi.useRealTimers();
});

describe('Search Console report refresh', () => {
  test('polls for changed rows while mounted and keeps identical results stable', async () => {
    get
      .mockResolvedValueOnce(INITIAL)
      .mockResolvedValueOnce(structuredClone(INITIAL))
      .mockResolvedValueOnce(UPDATED);
    const { result, unmount } = renderReport();
    await advance();
    const initial = result.current.data;
    const initialCheck = result.current.lastCheckedAt ?? 0;
    expect(initial).toEqual(INITIAL);
    expect(initialCheck).toBeGreaterThan(0);

    await advance(INTERVAL);
    expect(get).toHaveBeenCalledTimes(2);
    expect(result.current.data).toBe(initial);
    expect(result.current.lastCheckedAt).toBeGreaterThan(initialCheck);

    await advance(INTERVAL);
    expect(get).toHaveBeenCalledTimes(3);
    expect(result.current.data).toEqual(UPDATED);

    unmount();
    await advance(INTERVAL);
    expect(get).toHaveBeenCalledTimes(3);
  });

  test('does not show another range’s check time while loading new dates', async () => {
    const { result, rerender } = renderReport();
    await advance();
    expect(result.current.lastCheckedAt).toBeDefined();

    rerender({ ...DEFAULT_RANGE, endDate: new Date(2026, 10, 28) });
    expect(result.current.isPlaceholderData).toBe(true);
    expect(result.current.lastCheckedAt).toBeUndefined();

    await advance();
    expect(result.current.isPlaceholderData).toBe(false);
    expect(result.current.lastCheckedAt).toBeDefined();
  });

  test('pauses polling in a hidden tab and checks stale data on return', async () => {
    get.mockResolvedValueOnce(INITIAL).mockResolvedValueOnce(UPDATED);
    const { result } = renderReport();
    await advance();

    await act(() => focusManager.setFocused(false));
    await advance(INTERVAL);
    expect(get).toHaveBeenCalledTimes(1);

    await act(() => focusManager.setFocused(true));
    await advance();
    expect(get).toHaveBeenCalledTimes(2);
    expect(result.current.data).toEqual(UPDATED);
  });

  test('keeps today’s provisional results separate from finalized results', async () => {
    const day = new Date(2026, 10, 28);
    const finalizedRange = { startDate: day, endDate: day, includePreliminary: false };
    const { result, rerender } = renderReport(finalizedRange);
    await advance();
    expect(result.current.data).toEqual(INITIAL);

    let finish!: (value: SearchConsoleData) => void;
    get.mockReturnValueOnce(
      new Promise<SearchConsoleData>(resolve => {
        finish = resolve;
      }),
    );
    rerender({ ...finalizedRange, includePreliminary: true });
    expect(result.current.data).toBeUndefined();
    expect(get).toHaveBeenLastCalledWith(
      `/websites/${WEBSITE_ID}/search-console`,
      expect.objectContaining({ startDate: '2026-11-28', endDate: '2026-11-28', dataState: 'all' }),
    );

    const provisional = { ...INITIAL, firstIncompleteDate: '2026-11-28' };
    finish(provisional);
    await advance();
    expect(result.current.data).toEqual(provisional);

    const historicalRange = {
      startDate: new Date(2026, 10, 10),
      endDate: new Date(2026, 10, 20),
      includePreliminary: false,
    };
    rerender(historicalRange);
    expect(result.current.data).toBeUndefined();
    expect(get.mock.lastCall?.[1]).not.toHaveProperty('dataState');
    await advance();
    expect(result.current.data).toEqual(INITIAL);

    rerender(finalizedRange);
    expect(result.current.data).toEqual(INITIAL);
  });

  test('keeps the last results through a transient refresh failure', async () => {
    get
      .mockResolvedValueOnce(INITIAL)
      .mockRejectedValueOnce(Object.assign(new Error('Temporary failure'), { status: 503 }))
      .mockResolvedValueOnce(UPDATED);
    const { result } = renderReport();
    await advance();
    const initialCheck = result.current.lastCheckedAt;
    expect(initialCheck).toBeDefined();

    await advance(INTERVAL);
    expect(get).toHaveBeenCalledTimes(2);
    expect(result.current).toMatchObject({
      data: INITIAL,
      error: null,
      isLoading: false,
      lastCheckedAt: initialCheck,
    });

    await advance(INTERVAL);
    expect(result.current.data).toEqual(UPDATED);
  });

  test('surfaces a rejected credential and stops automatic requests', async () => {
    const error = Object.assign(new Error('Authentication changed'), {
      status: 503,
      code: 'authentication',
    });
    get.mockResolvedValueOnce(INITIAL).mockRejectedValueOnce(error);
    const { result } = renderReport();
    await advance();

    await advance(INTERVAL);
    expect(result.current.error).toBe(error);

    await advance(INTERVAL);
    expect(get).toHaveBeenCalledTimes(2);
  });

  test.each([
    { cloudMode: true, searchConsoleWebsiteId: WEBSITE_ID },
    { cloudMode: false, searchConsoleWebsiteId: 'another-website' },
  ])('does not start polling outside the configured self-hosted report (%o)', async config => {
    useConfig.mockReturnValue(config);
    const request = config.cloudMode ? httpGet : get;
    renderReport();
    await advance();
    await advance(INTERVAL);

    expect(request).toHaveBeenCalledTimes(1);
  });
});
