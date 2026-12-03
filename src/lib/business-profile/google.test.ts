import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getBusinessProfileSettings,
  readBusinessProfileComparison,
  readBusinessProfileMetrics,
} from './google';

const tokenUrl = 'https://oauth2.googleapis.com/token';
const performanceUrl =
  'https://businessprofileperformance.googleapis.com/v1/locations/123456:fetchMultiDailyMetricsTimeSeries';
const env = {
  GOOGLE_BUSINESS_PROFILE_LOCATION: 'locations/123456',
  GOOGLE_BUSINESS_PROFILE_OAUTH_CLIENT_ID: 'oauth-client',
  GOOGLE_BUSINESS_PROFILE_OAUTH_CLIENT_SECRET: 'oauth-secret',
  GOOGLE_BUSINESS_PROFILE_OAUTH_REFRESH_TOKEN: 'refresh-token',
};
const dates = { startDate: '2026-11-29', endDate: '2026-12-03' };
const fetchMock = vi.fn<typeof fetch>();
let testCase = 0;

function datedPoint(month: number, day: number, value?: number | string) {
  return { date: { year: 2026, month, day }, ...(value === undefined ? {} : { value }) };
}

function series(dailyMetric: string, ...datedValues: ReturnType<typeof datedPoint>[]) {
  return { dailyMetric, timeSeries: { datedValues } };
}

function performance(...dailyMetricTimeSeries: ReturnType<typeof series>[]) {
  return Response.json({ multiDailyMetricTimeSeries: [{ dailyMetricTimeSeries }] });
}

function testSettings() {
  const settings = getBusinessProfileSettings();
  if (!settings) throw new Error('Missing test credentials');
  return settings;
}

function token(access_token = 'oauth-access-token') {
  return Response.json({ access_token, expires_in: 3600 });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal('fetch', fetchMock);
  for (const [key, value] of Object.entries(env)) {
    vi.stubEnv(key, value);
  }
  vi.stubEnv('GOOGLE_BUSINESS_PROFILE_OAUTH_REFRESH_TOKEN', `refresh-token-${++testCase}`);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('Google Business Profile credentials', () => {
  it.each([
    ['GOOGLE_BUSINESS_PROFILE_LOCATION', 'locations/abc/../../other-location'],
    ['GOOGLE_BUSINESS_PROFILE_OAUTH_CLIENT_ID', ''],
    ['GOOGLE_BUSINESS_PROFILE_OAUTH_CLIENT_SECRET', ''],
    ['GOOGLE_BUSINESS_PROFILE_OAUTH_REFRESH_TOKEN', ''],
  ])('rejects an invalid or missing %s', (key, value) => {
    vi.stubEnv(key, value);

    expect(getBusinessProfileSettings()).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('Business Profile comparison', () => {
  it('starts both periods together and only sums the matching published days', async () => {
    let finishCurrent: (result: Response) => void;
    const current = new Promise<Response>(resolve => {
      finishCurrent = resolve;
    });
    fetchMock
      .mockResolvedValueOnce(token())
      .mockReturnValueOnce(current)
      .mockResolvedValueOnce(
        performance(
          series(
            'WEBSITE_CLICKS',
            datedPoint(11, 22, 2),
            datedPoint(11, 23),
            datedPoint(11, 24, 1),
            datedPoint(11, 26, 99),
          ),
          series('CALL_CLICKS', datedPoint(11, 22, 1), datedPoint(11, 24, 1)),
        ),
      );
    const result = readBusinessProfileComparison(testSettings(), dates, '2026-12-05');

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    const previousQuery = new URL(String(fetchMock.mock.calls[2][0])).searchParams;
    expect(previousQuery.get('dailyRange.start_date.day')).toBe('22');
    expect(previousQuery.get('dailyRange.end_date.day')).toBe('26');

    finishCurrent(
      performance(
        series('WEBSITE_CLICKS', datedPoint(11, 29, 4), datedPoint(11, 30), datedPoint(12, 1, 2)),
      ),
    );
    expect(await result).toMatchObject({
      endDate: '2026-12-01',
      metrics: { websiteClicks: 6 },
      comparisonMetrics: { websiteClicks: 3, callClicks: null },
    });
  });

  it('returns current metrics when Google rejects the comparison query', async () => {
    fetchMock
      .mockResolvedValueOnce(token())
      .mockResolvedValueOnce(performance(series('WEBSITE_CLICKS', datedPoint(11, 29, 4))))
      .mockResolvedValueOnce(new Response(null, { status: 503 }));

    const data = await readBusinessProfileComparison(testSettings(), dates, '2026-12-05');

    expect(data).toMatchObject({ metrics: { websiteClicks: 4 } });
    expect(data).not.toHaveProperty('comparisonMetrics');
  });
});

describe('readBusinessProfileMetrics', () => {
  it('limits outbound requests to an OAuth refresh and a fixed performance GET', async () => {
    fetchMock.mockResolvedValueOnce(token()).mockResolvedValueOnce(performance());
    await readBusinessProfileMetrics(testSettings(), dates);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [refreshUrl, refreshOptions] = fetchMock.mock.calls[0];
    expect(refreshUrl).toBe(tokenUrl);
    expect(refreshOptions).toMatchObject({ method: 'POST', redirect: 'error', cache: 'no-store' });
    expect(Object.fromEntries(refreshOptions?.body as URLSearchParams)).toEqual({
      client_id: env.GOOGLE_BUSINESS_PROFILE_OAUTH_CLIENT_ID,
      client_secret: env.GOOGLE_BUSINESS_PROFILE_OAUTH_CLIENT_SECRET,
      refresh_token: process.env.GOOGLE_BUSINESS_PROFILE_OAUTH_REFRESH_TOKEN,
      grant_type: 'refresh_token',
    });

    const [requestUrl, requestOptions] = fetchMock.mock.calls[1];
    const url = new URL(String(requestUrl));
    expect(`${url.origin}${url.pathname}`).toBe(performanceUrl);
    expect(requestOptions).toMatchObject({
      method: 'GET',
      headers: { authorization: 'Bearer oauth-access-token' },
      redirect: 'error',
      cache: 'no-store',
    });
    expect(requestOptions?.body).toBeUndefined();
    expect(url.searchParams.getAll('dailyMetrics')).toEqual([
      'BUSINESS_IMPRESSIONS_MOBILE_SEARCH',
      'BUSINESS_IMPRESSIONS_DESKTOP_SEARCH',
      'BUSINESS_IMPRESSIONS_MOBILE_MAPS',
      'BUSINESS_IMPRESSIONS_DESKTOP_MAPS',
      'CALL_CLICKS',
      'BUSINESS_DIRECTION_REQUESTS',
      'WEBSITE_CLICKS',
    ]);
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      'dailyRange.start_date.year': '2026',
      'dailyRange.start_date.month': '11',
      'dailyRange.start_date.day': '29',
      'dailyRange.end_date.year': '2026',
      'dailyRange.end_date.month': '12',
      'dailyRange.end_date.day': '3',
    });
  });

  it('ends at the last published day and leaves metrics with missing days unavailable', async () => {
    fetchMock
      .mockResolvedValueOnce(token())
      .mockResolvedValueOnce(
        performance(
          series(
            'BUSINESS_IMPRESSIONS_MOBILE_SEARCH',
            datedPoint(11, 28, 100),
            datedPoint(11, 29, '12'),
            datedPoint(11, 30),
            datedPoint(12, 1, 3),
          ),
          series('CALL_CLICKS', datedPoint(11, 29, 5), datedPoint(12, 1, 5)),
          series('WEBSITE_CLICKS', datedPoint(11, 29), datedPoint(11, 30), datedPoint(12, 1)),
          series('BUSINESS_DIRECTION_REQUESTS'),
        ),
      );

    const report = await readBusinessProfileMetrics(testSettings(), dates);

    expect(report).toMatchObject({
      endDate: '2026-12-01',
      metrics: {
        searchMobile: 15,
        searchDesktop: null,
        callClicks: null,
        websiteClicks: 0,
        directions: null,
      },
    });
  });

  it('leaves the date range unchanged and metrics unknown if Google returns no dates', async () => {
    fetchMock.mockResolvedValueOnce(token()).mockResolvedValueOnce(Response.json({}));

    const report = await readBusinessProfileMetrics(testSettings(), dates);

    expect(report.endDate).toBe(dates.endDate);
    expect(Object.values(report.metrics).every(value => value === null)).toBe(true);
  });

  it('uses the cached access token across concurrent live reads and still fetches each report', async () => {
    fetchMock
      .mockResolvedValueOnce(token())
      .mockResolvedValueOnce(performance())
      .mockResolvedValueOnce(performance());
    const settings = testSettings();

    await Promise.all([
      readBusinessProfileMetrics(settings, dates),
      readBusinessProfileMetrics(settings, dates),
    ]);

    const calls = fetchMock.mock.calls;
    expect(calls).toHaveLength(3);
    expect(calls.filter(([, request]) => request?.method === 'POST')).toHaveLength(1);
    expect(calls.filter(([, request]) => request?.method === 'GET')).toHaveLength(2);
  });

  it('rejects duplicate dated values instead of inflating totals', async () => {
    fetchMock
      .mockResolvedValueOnce(token())
      .mockResolvedValueOnce(
        performance(series('CALL_CLICKS', datedPoint(11, 29, '1'), datedPoint(11, 29, '1'))),
      );

    await expect(readBusinessProfileMetrics(testSettings(), dates)).rejects.toThrow(
      /duplicate daily metrics/,
    );
  });
});
