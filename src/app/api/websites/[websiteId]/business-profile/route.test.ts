import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getBusinessProfileSettings,
  readBusinessProfileComparison,
  readBusinessProfileMetrics,
} from '@/lib/business-profile/google';
import { listBusinessProfileReports } from '@/lib/business-profile/reports';
import {
  type BusinessProfileMetrics,
  businessProfileQuerySchema,
} from '@/lib/business-profile/schema';
import { parseRequest } from '@/lib/request';
import { badRequest } from '@/lib/response';
import { canViewAuthenticatedWebsite } from '@/permissions';
import { findWebsite } from '@/queries/prisma/website';
import { GET } from './route';

vi.mock('@/lib/business-profile/google', () => ({
  getBusinessProfileSettings: vi.fn(),
  readBusinessProfileComparison: vi.fn(),
  readBusinessProfileMetrics: vi.fn(),
}));
vi.mock('@/lib/business-profile/reports', () => ({ listBusinessProfileReports: vi.fn() }));
vi.mock('@/lib/request', () => ({ parseRequest: vi.fn() }));
vi.mock('@/permissions', () => ({ canViewAuthenticatedWebsite: vi.fn() }));
vi.mock('@/queries/prisma/website', () => ({ findWebsite: vi.fn() }));

const websiteId = '84b359ff-1960-4e15-a2da-837c01ebe412';
const context = { params: Promise.resolve({ websiteId }) };
const url = `https://localhost.test/api/websites/${websiteId}/business-profile`;
const auth = { authType: 'session' };
const period = { startDate: '2026-01-01', endDate: '2026-01-31' };
const liveRequest = () => new Request(`${url}?${new URLSearchParams(period)}`);
const settings = {
  location: 'locations/123456',
  clientId: 'client-id',
  clientSecret: 'client-secret',
  refreshToken: 'refresh-token',
};
const metrics: BusinessProfileMetrics = {
  searchMobile: 13,
  searchDesktop: null,
  mapsMobile: 0,
  mapsDesktop: null,
  callClicks: null,
  messages: null,
  bookings: null,
  directions: null,
  websiteClicks: null,
  foodOrders: null,
  foodMenuClicks: null,
  hotelBookings: null,
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('CLOUD_MODE', '');
  vi.stubEnv('GOOGLE_SEARCH_CONSOLE_WEBSITE_ID', websiteId);
  vi.mocked(parseRequest).mockImplementation(async (request, schema) => {
    const query = Object.fromEntries(new URL(request.url).searchParams);
    const result = schema.safeParse(query);
    return result.success ? { auth, query: result.data } : { error: () => badRequest() };
  });
  vi.mocked(canViewAuthenticatedWebsite).mockResolvedValue(true);
  vi.mocked(findWebsite).mockResolvedValue({
    id: websiteId,
    name: 'Example Cabins',
  } as Awaited<ReturnType<typeof findWebsite>>);
  vi.mocked(getBusinessProfileSettings).mockReturnValue(settings);
  vi.mocked(listBusinessProfileReports).mockResolvedValue([]);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('GET', () => {
  it('allows a viewer to read saved private reports without contacting Google', async () => {
    const saved = {
      id: websiteId,
      businessName: 'Example Cabins',
      ...period,
      importedAt: '2026-02-01T12:00:00.000Z',
      metrics,
    };
    vi.mocked(listBusinessProfileReports).mockResolvedValue([saved]);
    const response = await GET(new Request(url), context);

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(response.headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin');
    expect(await response.json()).toEqual({ reports: [saved], liveConfigured: true });
    expect(listBusinessProfileReports).toHaveBeenCalledWith(websiteId);
    expect(readBusinessProfileMetrics).not.toHaveBeenCalled();
  });

  it.each(['share', 'api-key'])(
    'rejects %s authorization before contacting Google',
    async authType => {
      vi.mocked(parseRequest).mockResolvedValue({ auth: { authType }, query: period });
      const response = await GET(liveRequest(), context);

      expect(response.status).toBe(401);
      expect(readBusinessProfileMetrics).not.toHaveBeenCalled();
    },
  );

  it('does not expose reports for a different configured site', async () => {
    vi.stubEnv('GOOGLE_SEARCH_CONSOLE_WEBSITE_ID', 'another-site');
    const response = await GET(liveRequest(), context);

    expect(response.status).toBe(404);
    expect(readBusinessProfileMetrics).not.toHaveBeenCalled();
  });

  it('does not contact Google for a deleted website', async () => {
    vi.mocked(findWebsite).mockResolvedValue(null);
    const response = await GET(liveRequest(), context);

    expect(response.status).toBe(404);
    expect(readBusinessProfileMetrics).not.toHaveBeenCalled();
  });

  it('validates the inclusive date range before contacting Google', async () => {
    const response = await GET(new Request(`${url}?startDate=2026-01-01`), context);

    expect(response.status).toBe(400);
    expect(parseRequest).toHaveBeenCalledWith(expect.any(Request), businessProfileQuerySchema);
    expect(readBusinessProfileMetrics).not.toHaveBeenCalled();
  });

  it('indicates missing credentials without consuming the saved fallback', async () => {
    vi.mocked(getBusinessProfileSettings).mockReturnValue(undefined);
    const availability = await GET(new Request(url), context);
    const response = await GET(liveRequest(), context);

    expect(await availability.json()).toEqual({ reports: [], liveConfigured: false });
    expect(response.status).toBe(503);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(await response.json()).toMatchObject({ error: { code: 'live_not_configured' } });
    expect(readBusinessProfileMetrics).not.toHaveBeenCalled();
  });

  it('returns live totals for the date range published by Google', async () => {
    vi.mocked(readBusinessProfileMetrics).mockResolvedValue({ endDate: '2026-01-29', metrics });
    const response = await GET(liveRequest(), context);

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(await response.json()).toEqual({
      reports: [],
      liveConfigured: true,
      liveReport: {
        id: websiteId,
        businessName: 'Example Cabins',
        startDate: period.startDate,
        endDate: '2026-01-29',
        importedAt: expect.any(String),
        metrics,
      },
    });
    expect(readBusinessProfileMetrics).toHaveBeenCalledWith(settings, period);
    expect(listBusinessProfileReports).not.toHaveBeenCalled();
  });

  it('includes the aligned comparison in the live response when requested', async () => {
    const selectedEndDate = '2026-02-04';
    const comparisonMetrics = { ...metrics, websiteClicks: 8 };
    vi.mocked(readBusinessProfileComparison).mockResolvedValue({
      endDate: '2026-01-29',
      metrics,
      comparisonMetrics,
    });

    const response = await GET(
      new Request(`${url}?${new URLSearchParams({ ...period, selectedEndDate })}`),
      context,
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ liveReport: { metrics }, comparisonMetrics });
    expect(readBusinessProfileComparison).toHaveBeenCalledWith(settings, period, selectedEndDate);
    expect(readBusinessProfileMetrics).not.toHaveBeenCalled();
  });

  it('sanitizes upstream failures', async () => {
    vi.mocked(readBusinessProfileMetrics).mockRejectedValue(new Error(settings.refreshToken));
    const response = await GET(liveRequest(), context);
    const content = await response.text();

    expect(response.status).toBe(503);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(JSON.parse(content)).toMatchObject({ error: { code: 'live_unavailable' } });
    expect(content).not.toContain(settings.refreshToken);
  });
});

describe('businessProfileQuerySchema', () => {
  it.each([{}, period, { startDate: '2026-01-01', endDate: '2026-01-01' }])('accepts %j', query =>
    expect(businessProfileQuerySchema.safeParse(query).success).toBe(true),
  );

  it.each([
    { startDate: '2026-01-01' },
    { endDate: '2026-01-01' },
    { startDate: '2026-01-02', endDate: '2026-01-01' },
    { startDate: '2026-02-31', endDate: '2026-03-01' },
    { selectedEndDate: '2026-01-01' },
    { ...period, selectedEndDate: '2026-01-20' },
  ])('rejects %j', query =>
    expect(businessProfileQuerySchema.safeParse(query).success).toBe(false),
  );
});
