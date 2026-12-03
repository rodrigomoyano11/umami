import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { httpGet } from '@/lib/fetch';
import type { SearchConsoleResponse } from '@/lib/search-console/schema';
import { useApi } from '../useApi';
import { useConfig } from '../useConfig';

export type SearchConsoleData = SearchConsoleResponse;
export type SearchConsoleDimension = SearchConsoleData['dimension'];
export type SearchConsoleRow = SearchConsoleData['rows'][number];

export interface SearchConsoleError extends Error {
  status?: number;
  code?: string;
}

const REFRESH_INTERVAL = 5 * 60 * 1000;

function canRefresh(error: SearchConsoleError | null) {
  if (error?.code === 'not_connected' || error?.code === 'authentication') {
    return false;
  }

  const status = error?.status;

  return status === undefined || status === 408 || status === 429 || status >= 500;
}

// Search Console is a Cloud integration: the data is read live from Google by the Cloud app,
// which serves the dashboard on the same origin and authenticates the request with its session.
function getQueryUrl() {
  const base =
    process.env.cloudUrl || (typeof window !== 'undefined' ? window.location.origin : '');

  return `${base.replace(/\/+$/, '')}/api/integrations/google-search-console/query`;
}

export function useSearchConsoleQuery(
  {
    websiteId,
    startDate,
    endDate,
    dimension,
    limit = 10,
    includePreliminary = false,
  }: {
    websiteId: string;
    startDate: Date;
    endDate: Date;
    dimension: SearchConsoleDimension;
    limit?: number;
    includePreliminary?: boolean;
  },
  options?: { enabled?: boolean },
) {
  const { get } = useApi();
  const config = useConfig();
  const cloudMode = config?.cloudMode;
  const autoRefresh = !cloudMode && config?.searchConsoleWebsiteId === websiteId;
  const preliminary = autoRefresh && includePreliminary;
  const dataState = preliminary ? (dimension === 'hour' ? 'hourly_all' : 'all') : 'final';
  // Use the selected calendar days. Search Console counts those days in Pacific time.
  const start = format(startDate, 'yyyy-MM-dd');
  const end = format(endDate, 'yyyy-MM-dd');
  const queryKey = [
    'search-console',
    { websiteId, start, end, dimension, limit, dataState },
  ] as const;

  const query = useQuery<SearchConsoleData, SearchConsoleError, SearchConsoleData, typeof queryKey>(
    {
      queryKey,
      queryFn: async () => {
        const query = { startDate: start, endDate: end, dimension, limit };

        if (!cloudMode) {
          return get(
            `/websites/${websiteId}/search-console`,
            dataState === 'final' ? query : { ...query, dataState },
          );
        }

        const res = await httpGet(getQueryUrl(), { websiteId, ...query });

        if (!res.ok) {
          const { message, code, status } = res.data?.error || {};

          throw Object.assign(new Error(message), { code, status: status ?? res.status });
        }

        return res.data;
      },
      enabled: !!websiteId && (dimension !== 'hour' || preliminary) && (options?.enabled ?? true),
      // Never display another date or data state while loading today's preliminary results.
      placeholderData: (data, previousQuery) =>
        dataState === 'final' && previousQuery?.queryKey[1].dataState === 'final'
          ? data
          : undefined,
      retry: false,
      staleTime: REFRESH_INTERVAL,
      refetchInterval: ({ state }) =>
        autoRefresh && canRefresh(state.error) ? REFRESH_INTERVAL : false,
      refetchIntervalInBackground: false,
      refetchOnWindowFocus: ({ state }) => autoRefresh && canRefresh(state.error),
      refetchOnReconnect: ({ state }) => !autoRefresh || canRefresh(state.error),
    },
  );

  return {
    data: query.data,
    isLoading: query.isLoading,
    isPlaceholderData: query.isPlaceholderData,
    lastCheckedAt: query.isPlaceholderData ? undefined : query.dataUpdatedAt || undefined,
    isRefreshing: autoRefresh && query.isRefetching,
    // Keep the last successful results through a temporary outage during a refresh.
    error: autoRefresh && query.isRefetchError && canRefresh(query.error) ? null : query.error,
  };
}
