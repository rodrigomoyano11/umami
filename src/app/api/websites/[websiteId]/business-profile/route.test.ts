import Papa from 'papaparse';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  listBusinessProfileReports,
  saveBusinessProfileReport,
} from '@/lib/business-profile/reports';
import { parseRequest } from '@/lib/request';
import { canUpdateWebsite, canViewAuthenticatedWebsite } from '@/permissions';
import { findWebsite } from '@/queries/prisma/website';
import { GET, POST } from './route';

vi.mock('@/lib/business-profile/reports', () => ({
  listBusinessProfileReports: vi.fn(),
  saveBusinessProfileReport: vi.fn(),
}));
vi.mock('@/lib/request', () => ({ parseRequest: vi.fn() }));
vi.mock('@/permissions', () => ({
  canUpdateWebsite: vi.fn(),
  canViewAuthenticatedWebsite: vi.fn(),
}));
vi.mock('@/queries/prisma/website', () => ({ findWebsite: vi.fn() }));

const websiteId = '84b359ff-1960-4e15-a2da-837c01ebe412';
const context = { params: Promise.resolve({ websiteId }) };
const url = `https://localhost.test/api/websites/${websiteId}/business-profile`;
const auth = { authType: 'session' };
const period = { startDate: '2026-01-01', endDate: '2026-01-31' };

const csv = Papa.unparse([
  [
    'Store code',
    'Business name',
    'Address',
    'Labels',
    'Google Search - Mobile',
    'Google Search - Desktop',
    'Google Maps - Mobile',
    'Google Maps - Desktop',
    'Calls',
    'Directions',
    'Website clicks',
  ],
  ['', 'Example Cabins', '10 Example Street', '', '10', '2', '12', '2', '6', '***', '0'],
]);

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('CLOUD_MODE', '');
  vi.stubEnv('GOOGLE_SEARCH_CONSOLE_WEBSITE_ID', websiteId);
  vi.mocked(parseRequest).mockResolvedValue({ auth, body: { csv, ...period } });
  vi.mocked(canViewAuthenticatedWebsite).mockResolvedValue(true);
  vi.mocked(canUpdateWebsite).mockResolvedValue(true);
  vi.mocked(findWebsite).mockResolvedValue({
    id: websiteId,
    name: 'Example',
    domain: 'example.test',
  } as Awaited<ReturnType<typeof findWebsite>>);
  vi.mocked(listBusinessProfileReports).mockResolvedValue([]);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('GET', () => {
  it('allows a viewer to read the private report list without import permission', async () => {
    vi.mocked(canUpdateWebsite).mockResolvedValue(false);
    const response = await GET(new Request(url), context);

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(await response.json()).toEqual({ reports: [], canImport: false });
    expect(listBusinessProfileReports).toHaveBeenCalledWith(websiteId);
  });

  it.each(['share', 'api-key'])('rejects %s authorization', async authType => {
    vi.mocked(parseRequest).mockResolvedValue({ auth: { authType } });
    const response = await GET(new Request(url), context);

    expect(response.status).toBe(401);
    expect(listBusinessProfileReports).not.toHaveBeenCalled();
  });

  it('does not expose reports for a different configured site', async () => {
    vi.stubEnv('GOOGLE_SEARCH_CONSOLE_WEBSITE_ID', 'another-site');
    const response = await GET(new Request(url), context);

    expect(response.status).toBe(404);
    expect(listBusinessProfileReports).not.toHaveBeenCalled();
  });
});

describe('POST', () => {
  const request = () => new Request(url, { method: 'POST' });

  it('requires website update access', async () => {
    vi.mocked(canUpdateWebsite).mockResolvedValue(false);
    const response = await POST(request(), context);

    expect(response.status).toBe(401);
    expect(saveBusinessProfileReport).not.toHaveBeenCalled();
  });

  it('saves only the normalized metrics and the period for the configured site', async () => {
    vi.mocked(saveBusinessProfileReport).mockImplementation(async (_site, report) => ({
      id: '35df7d8f-1389-46a5-acbb-ab7c4b2e8af8',
      importedAt: '2026-02-01T12:00:00.000Z',
      ...report,
    }));

    const response = await POST(request(), context);
    const contents = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin');
    expect(contents).toMatchObject({
      businessName: 'Example Cabins',
      ...period,
      metrics: { searchMobile: 10, directions: null, websiteClicks: 0 },
    });
    const [, saved] = vi.mocked(saveBusinessProfileReport).mock.calls[0];
    expect(Object.keys(saved).sort()).toEqual(['businessName', 'endDate', 'metrics', 'startDate']);
  });

  it.each([
    ['a malformed file', 'some text', 'invalid_csv'],
    [
      'a different business',
      csv.replace('Example Cabins', 'Unrelated business'),
      'profile_mismatch',
    ],
  ])('rejects %s before saving', async (_name, upload, code) => {
    vi.mocked(parseRequest).mockResolvedValue({ auth, body: { csv: upload, ...period } });
    const response = await POST(request(), context);

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: { code } });
    expect(saveBusinessProfileReport).not.toHaveBeenCalled();
  });

  it('rejects an oversized HTTP body before parsing', async () => {
    const response = await POST(
      new Request(url, { method: 'POST', headers: { 'content-length': '200000' } }),
      context,
    );

    expect(response.status).toBe(413);
    expect(parseRequest).not.toHaveBeenCalled();
  });
});
