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

function renderReport() {
  const client = new QueryClient({
    defaultOptions: { queries: { refetchOnWindowFocus: false } },
  });

  return renderHook(
    () =>
      useSearchConsoleQuery({
        websiteId: WEBSITE_ID,
        startDate: new Date(2026, 10, 1),
        endDate: new Date(2026, 11, 1),
        dimension: 'date',
      }),
    {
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
    expect(initial).toEqual(INITIAL);

    await advance(INTERVAL);
    expect(get).toHaveBeenCalledTimes(2);
    expect(result.current.data).toBe(initial);

    await advance(INTERVAL);
    expect(get).toHaveBeenCalledTimes(3);
    expect(result.current.data).toEqual(UPDATED);

    unmount();
    await advance(INTERVAL);
    expect(get).toHaveBeenCalledTimes(3);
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

  test('keeps the last results through a transient refresh failure', async () => {
    get
      .mockResolvedValueOnce(INITIAL)
      .mockRejectedValueOnce(Object.assign(new Error('Temporary failure'), { status: 503 }))
      .mockResolvedValueOnce(UPDATED);
    const { result } = renderReport();
    await advance();

    await advance(INTERVAL);
    expect(get).toHaveBeenCalledTimes(2);
    expect(result.current).toMatchObject({ data: INITIAL, error: null, isLoading: false });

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
