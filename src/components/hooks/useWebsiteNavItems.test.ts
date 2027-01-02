import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { DATE_RANGE_CONFIG } from '@/lib/constants';
import { removeUserConfig, setUserConfig } from '@/store/user-config';
import { useWebsiteNavItems } from './useWebsiteNavItems';

const { websiteId, navigation } = vi.hoisted(() => ({
  websiteId: '10000000-0000-4000-8000-000000000001',
  navigation: { pathname: '', search: '' },
}));

vi.mock('next/navigation', () => ({
  usePathname: () => navigation.pathname,
  useRouter: () => ({}),
  useSearchParams: () => new URLSearchParams(navigation.search),
}));

vi.mock('./useConfig', () => ({
  useConfig: () => ({ searchConsoleWebsiteId: websiteId }),
}));

vi.mock('./useLocale', () => ({
  useLocale: () => ({ locale: 'en-US' }),
}));

vi.mock('./useMessages', () => ({
  useMessages: () => ({ t: (key: string) => key, labels: {} }),
}));

function getReportLink(from: string, to: string, search: string) {
  navigation.pathname = `/websites/${websiteId}/${from}`;
  navigation.search = search;
  const { result } = renderHook(() => useWebsiteNavItems(websiteId));
  const item = result.current.items.flatMap(section => section.items).find(item => item.id === to);

  return new URL(item.path, 'https://analytics.example.com');
}

afterEach(() => removeUserConfig(DATE_RANGE_CONFIG));

describe('Navigation between Google reports', () => {
  test.each([
    ['search-console', 'business-profile'],
    ['business-profile', 'search-console'],
  ])('carries the selected week from %s to %s', (from, to) => {
    const url = getReportLink(from, to, 'date=0week&offset=-2');

    expect(url.searchParams.get('date')).toBe('0week');
    expect(url.searchParams.get('offset')).toBe('-2');
  });

  test('uses the period shown by Searches when its URL has no date', () => {
    setUserConfig(DATE_RANGE_CONFIG, '7day');
    const url = getReportLink('search-console', 'business-profile', 'offset=-1');

    expect(url.searchParams.get('date')).toBe('7day');
    expect(url.searchParams.get('offset')).toBe('-1');
  });

  test.each(['range:1793674800000:1796353199999', 'range:1793674800000:1796353199999:all'])(
    'passes the exact range %s',
    date => {
      const url = getReportLink(
        'search-console',
        'business-profile',
        new URLSearchParams({ date }).toString(),
      );

      expect(url.searchParams.get('date')).toBe(date);
    },
  );
});
