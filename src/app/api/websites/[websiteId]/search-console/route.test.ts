import { generateKeyPairSync } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';
import { parseRequest } from '@/lib/request';
import { badRequest, unauthorized } from '@/lib/response';
import type { Auth } from '@/lib/types';
import { canViewAuthenticatedWebsite } from '@/permissions';
import { findWebsite } from '@/queries/prisma/website';

vi.mock('@/lib/request', () => ({ parseRequest: vi.fn() }));
vi.mock('@/permissions', () => ({ canViewAuthenticatedWebsite: vi.fn() }));
vi.mock('@/queries/prisma/website', () => ({ findWebsite: vi.fn() }));

const WEBSITE_ID = '1ea16dc1-75fa-4b5f-a036-1e823369a231';
const EMAIL = 'report@example.iam.gserviceaccount.com';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const QUERY_URL =
  'https://www.googleapis.com/webmasters/v3/sites/sc-domain%3Aaguasmornas.com/searchAnalytics/query';
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const serviceAccount = JSON.stringify({
  type: 'service_account',
  client_email: EMAIL,
  private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
  private_key_id: 'test-key',
  token_uri: 'https://example.invalid/unused',
});

const query = {
  startDate: '2026-11-01',
  endDate: '2026-11-30',
  dimension: 'date',
  limit: '1000',
};
const row = { clicks: 4, impressions: 20, ctr: 0.2, position: 2.5 };
const googleFetch = vi.fn<typeof fetch>();

let GET: typeof import('./route').GET;
let auth: Pick<Auth, 'authType' | 'shareToken'> | null;

function request(
  websiteId = WEBSITE_ID,
  overrides: Partial<typeof query> & { dataState?: string } = {},
) {
  const params = new URLSearchParams({ ...query, ...overrides });

  return GET(
    new Request(`https://analytics.example/api/websites/${websiteId}/search-console?${params}`),
    { params: Promise.resolve({ websiteId }) },
  );
}

function mockGoogleRows(payload: object = { rows: [{ keys: ['2026-11-09'], ...row }] }) {
  googleFetch
    .mockResolvedValueOnce(Response.json({ access_token: 'google-token', expires_in: 3600 }))
    .mockResolvedValueOnce(Response.json(payload));
}

beforeEach(async () => {
  vi.resetModules();
  GET = (await import('./route')).GET;
  auth = { authType: 'session' };
  vi.stubEnv('GOOGLE_SEARCH_CONSOLE_WEBSITE_ID', WEBSITE_ID);
  vi.stubEnv('GOOGLE_SEARCH_CONSOLE_PROPERTY', 'sc-domain:aguasmornas.com');
  vi.stubEnv('GOOGLE_SEARCH_CONSOLE_SERVICE_ACCOUNT', serviceAccount);
  vi.mocked(parseRequest).mockImplementation(async (request, schema: z.ZodType) => {
    const parsed = schema.safeParse(Object.fromEntries(new URL(request.url).searchParams));

    return parsed.success
      ? { auth, query: parsed.data, error: auth ? undefined : unauthorized }
      : { error: badRequest };
  });
  vi.mocked(findWebsite).mockResolvedValue({ id: WEBSITE_ID } as Awaited<
    ReturnType<typeof findWebsite>
  >);
  vi.mocked(canViewAuthenticatedWebsite).mockResolvedValue(true);
  googleFetch.mockReset();
  vi.stubGlobal('fetch', googleFetch);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('Search Console API', () => {
  it('returns finalized data for the configured property with a read-only OAuth scope', async () => {
    mockGoogleRows({
      rows: [{ keys: ['2026-11-09'], ...row }],
      metadata: { first_incomplete_date: '2026-11-30' },
    });

    const response = await request();
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(response.headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin');
    await expect(response.json()).resolves.toEqual({
      dimension: 'date',
      rows: [{ key: '2026-11-09', ...row }],
    });

    expect(googleFetch).toHaveBeenNthCalledWith(
      1,
      TOKEN_URL,
      expect.objectContaining({ method: 'POST', redirect: 'error' }),
    );
    const form = googleFetch.mock.calls[0][1].body as URLSearchParams;
    expect(form.get('grant_type')).toBe('urn:ietf:params:oauth:grant-type:jwt-bearer');
    expect(jwt.verify(form.get('assertion'), publicKey, { algorithms: ['RS256'] })).toMatchObject({
      aud: TOKEN_URL,
      iss: EMAIL,
      scope: 'https://www.googleapis.com/auth/webmasters.readonly',
    });
    expect(googleFetch).toHaveBeenNthCalledWith(
      2,
      QUERY_URL,
      expect.objectContaining({
        headers: expect.objectContaining({ authorization: 'Bearer google-token' }),
        body: JSON.stringify({
          startDate: query.startDate,
          endDate: query.endDate,
          dimensions: ['date'],
          rowLimit: 1000,
          dataState: 'final',
        }),
      }),
    );
  });

  it.each([
    ['date', '2026-11-30'],
    ['query', 'aguas mornas'],
    ['page', 'https://aguasmornas.com/'],
    ['country', 'arg'],
    ['device', 'MOBILE'],
  ])('queries preliminary data for a single day by %s', async (dimension, key) => {
    const date = '2026-11-30';
    mockGoogleRows({
      rows: [{ keys: [key], ...row }],
      metadata: { first_incomplete_date: date, first_incomplete_hour: `${date}T05:00:00-08:00` },
    });

    const response = await request(WEBSITE_ID, { startDate: date, dimension, dataState: 'all' });
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      dimension,
      rows: [{ key, ...row }],
      ...(dimension === 'date' ? { firstIncompleteDate: date } : {}),
    });
    expect(googleFetch).toHaveBeenNthCalledWith(
      2,
      QUERY_URL,
      expect.objectContaining({
        body: JSON.stringify({
          startDate: date,
          endDate: date,
          dimensions: [dimension],
          rowLimit: 1000,
          dataState: 'all',
        }),
      }),
    );
  });

  it.each([undefined, null, { first_incomplete_date: '2026-11-31' }])(
    'omits unusable preliminary metadata %s without dropping rows',
    async metadata => {
      const date = '2026-11-30';
      mockGoogleRows({ rows: [{ keys: [date], ...row }], metadata });

      await expect(
        (await request(WEBSITE_ID, { startDate: date, dataState: 'all' })).json(),
      ).resolves.toEqual({
        dimension: 'date',
        rows: [{ key: date, ...row }],
      });
    },
  );

  it('returns the preliminary date even when the unrelated hourly metadata is invalid', async () => {
    const date = '2026-11-30';
    mockGoogleRows({
      rows: [{ keys: [date], ...row }],
      metadata: { first_incomplete_date: date, first_incomplete_hour: `${date}T05:00:00` },
    });

    const response = await request(WEBSITE_ID, { startDate: date, dataState: 'all' });
    await expect(response.json()).resolves.toEqual({
      dimension: 'date',
      rows: [{ key: date, ...row }],
      firstIncompleteDate: date,
    });
  });

  it('preserves the original offset of hourly rows and the first incomplete hour', async () => {
    const date = '2026-11-01';
    const firstHour = `${date}T01:00:00-07:00`;
    const repeatedHour = `${date}T01:00:00-08:00`;
    mockGoogleRows({
      rows: [
        { keys: [firstHour], ...row },
        { keys: [repeatedHour], ...row },
        { keys: [date], ...row },
        { keys: [`${date}T02:00:00`], ...row },
      ],
      metadata: { first_incomplete_hour: repeatedHour, first_incomplete_date: 'invalid' },
    });

    const response = await request(WEBSITE_ID, {
      startDate: date,
      endDate: date,
      dimension: 'hour',
      dataState: 'hourly_all',
    });
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      dimension: 'hour',
      rows: [
        { key: firstHour, ...row },
        { key: repeatedHour, ...row },
      ],
      firstIncompleteHour: repeatedHour,
    });
    expect(googleFetch).toHaveBeenNthCalledWith(
      2,
      QUERY_URL,
      expect.objectContaining({
        body: JSON.stringify({
          startDate: date,
          endDate: date,
          dimensions: ['HOUR'],
          rowLimit: 1000,
          dataState: 'HOURLY_ALL',
        }),
      }),
    );
  });

  it.each([undefined, null, { first_incomplete_hour: '2026-11-30T05:00:00' }])(
    'omits unusable hourly metadata %s without dropping rows',
    async metadata => {
      const date = query.endDate;
      const hour = `${date}T05:00:00-08:00`;
      mockGoogleRows({ rows: [{ keys: [hour], ...row }], metadata });

      const response = await request(WEBSITE_ID, {
        startDate: date,
        dimension: 'hour',
        dataState: 'hourly_all',
      });
      await expect(response.json()).resolves.toEqual({
        dimension: 'hour',
        rows: [{ key: hour, ...row }],
      });
    },
  );

  it('returns empty hourly results when Google has no rows', async () => {
    mockGoogleRows({});

    const response = await request(WEBSITE_ID, {
      startDate: query.endDate,
      dimension: 'hour',
      dataState: 'hourly_all',
    });
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ dimension: 'hour', rows: [] });
  });

  it('reuses a token and refreshes shortly before expiry', async () => {
    const now = Date.now();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now);
    mockGoogleRows();
    await request();

    clock.mockReturnValue(now + 30 * 60_000);
    googleFetch.mockResolvedValueOnce(Response.json({}));
    await expect((await request()).json()).resolves.toEqual({ dimension: 'date', rows: [] });
    expect(googleFetch).toHaveBeenCalledTimes(3);

    clock.mockReturnValue(now + 59 * 60_000);
    mockGoogleRows();
    expect((await request()).status).toBe(200);
    expect(googleFetch).toHaveBeenNthCalledWith(4, TOKEN_URL, expect.anything());
  });

  it('signs the token assertion when the credential omits its optional key ID', async () => {
    const account = JSON.parse(serviceAccount);
    delete account.private_key_id;
    vi.stubEnv('GOOGLE_SEARCH_CONSOLE_SERVICE_ACCOUNT', JSON.stringify(account));
    mockGoogleRows();

    expect((await request()).status).toBe(200);
  });

  it.each([null, 'share', 'api-key'] as const)(
    'rejects %s access without calling Google',
    async authType => {
      auth = authType ? { authType, shareToken: { websiteId: WEBSITE_ID } } : null;

      expect((await request()).status).toBe(401);
      expect(googleFetch).not.toHaveBeenCalled();
    },
  );

  it('checks Umami website permissions and does not query for a different website', async () => {
    vi.mocked(canViewAuthenticatedWebsite).mockResolvedValueOnce(false);
    expect((await request()).status).toBe(401);
    expect(canViewAuthenticatedWebsite).toHaveBeenLastCalledWith(auth, WEBSITE_ID);
    expect((await request('3d77ea00-7f02-4eaf-a9e9-6f76393c498f')).status).toBe(404);
    expect(googleFetch).not.toHaveBeenCalled();
  });

  it.each([
    { startDate: '2026-11-31' },
    { endDate: '2026-10-31' },
    { limit: '1001' },
    { dimension: 'unrecognized' },
    { startDate: query.endDate, dataState: 'hourly_all' },
    { startDate: query.endDate, dimension: 'hour' },
    { startDate: query.endDate, dimension: 'hour', dataState: 'all' },
    { dimension: 'hour', dataState: 'hourly_all' },
    { dataState: 'all' },
  ])('rejects invalid query %o', async overrides => {
    expect((await request(WEBSITE_ID, overrides)).status).toBe(400);
    expect(googleFetch).not.toHaveBeenCalled();
  });

  it('reports missing and malformed credentials without contacting Google', async () => {
    vi.stubEnv('GOOGLE_SEARCH_CONSOLE_SERVICE_ACCOUNT', '');
    await expect((await request()).json()).resolves.toMatchObject({
      error: { code: 'not_connected', status: 503 },
    });
    vi.stubEnv('GOOGLE_SEARCH_CONSOLE_SERVICE_ACCOUNT', 'invalid-credentials');
    await expect((await request()).json()).resolves.toMatchObject({
      error: { code: 'authentication', status: 503 },
    });
    expect(googleFetch).not.toHaveBeenCalled();
  });

  it.each([
    [403, 'authentication'],
    [429, 'service-unavailable'],
    [500, 'service-unavailable'],
  ])('returns a safe status when Google returns %s', async (status: number, code: string) => {
    googleFetch
      .mockResolvedValueOnce(Response.json({ access_token: 'google-token', expires_in: 3600 }))
      .mockResolvedValueOnce(Response.json({ error: 'upstream-detail' }, { status }));

    const response = await request();
    expect(response.status).toBe(503);
    const body = await response.text();
    expect(body).not.toContain('upstream-detail');
    expect(JSON.parse(body)).toMatchObject({ error: { code } });
  });
});
