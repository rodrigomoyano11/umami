import { z } from 'zod';
import { createToken } from '@/lib/jwt';
import {
  type SearchConsoleQuery,
  type SearchConsoleResponse,
  searchConsoleHourSchema,
} from './schema';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const TOKEN_SCOPE = 'https://www.googleapis.com/auth/webmasters.readonly';
const QUERY_BASE_URL = 'https://www.googleapis.com/webmasters/v3/sites';
const TOKEN_EXPIRY_BUFFER_MS = 60_000;
const REQUEST_TIMEOUT_MS = 10_000;

const serviceAccountSchema = z.object({
  type: z.literal('service_account'),
  client_email: z.email(),
  private_key: z.string().min(1),
  private_key_id: z.string().min(1).optional(),
});

const tokenSchema = z.object({
  access_token: z.string().min(1),
  expires_in: z.number().positive(),
});

const googleResponseSchema = z.object({
  rows: z
    .array(
      z.object({
        keys: z.tuple([z.string()]),
        clicks: z.number(),
        impressions: z.number(),
        ctr: z.number(),
        position: z.number(),
      }),
    )
    .default([]),
  metadata: z
    .object({
      first_incomplete_date: z.iso.date().optional().catch(undefined),
      first_incomplete_hour: searchConsoleHourSchema.optional().catch(undefined),
    })
    .optional()
    .catch(undefined),
});

type AccessToken = { value: string; expiresAt: number };
let cachedToken: AccessToken | undefined;
let tokenRequest: Promise<AccessToken> | undefined;

export class SearchConsoleAuthenticationError extends Error {}

function createAssertion(serviceAccountJson: string) {
  try {
    const account = serviceAccountSchema.parse(JSON.parse(serviceAccountJson));

    return createToken({ scope: TOKEN_SCOPE }, account.private_key, {
      algorithm: 'RS256',
      issuer: account.client_email,
      ...(account.private_key_id ? { keyid: account.private_key_id } : {}),
      audience: TOKEN_URL,
      expiresIn: '5m',
    });
  } catch {
    throw new SearchConsoleAuthenticationError();
  }
}

async function requestToken(serviceAccountJson: string): Promise<AccessToken> {
  const assertion = createAssertion(serviceAccountJson);
  const requestedAt = Date.now();
  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if ([400, 401, 403].includes(response.status)) {
    throw new SearchConsoleAuthenticationError();
  }

  if (!response.ok) {
    throw new Error('Search Console token request failed.');
  }

  const token = tokenSchema.parse(await response.json());

  return { value: token.access_token, expiresAt: requestedAt + token.expires_in * 1000 };
}

async function getAccessToken(serviceAccountJson: string) {
  if (cachedToken && cachedToken.expiresAt - TOKEN_EXPIRY_BUFFER_MS > Date.now()) {
    return cachedToken.value;
  }

  tokenRequest ??= requestToken(serviceAccountJson)
    .then(token => {
      cachedToken = token;
      return token;
    })
    .finally(() => {
      tokenRequest = undefined;
    });

  return (await tokenRequest).value;
}

export async function querySearchConsole(
  property: string,
  serviceAccountJson: string,
  { startDate, endDate, dimension, limit, dataState }: SearchConsoleQuery,
): Promise<SearchConsoleResponse> {
  const token = await getAccessToken(serviceAccountJson);
  const response = await fetch(
    `${QUERY_BASE_URL}/${encodeURIComponent(property)}/searchAnalytics/query`,
    {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        startDate,
        endDate,
        dimensions: [dimension === 'hour' ? 'HOUR' : dimension],
        rowLimit: limit,
        dataState: dataState === 'hourly_all' ? 'HOURLY_ALL' : dataState,
      }),
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    },
  );

  if (response.status === 401 && cachedToken?.value === token) {
    cachedToken = undefined;
  }

  if ([401, 403, 404].includes(response.status)) {
    throw new SearchConsoleAuthenticationError();
  }

  if (!response.ok) {
    throw new Error('Search Console query failed.');
  }

  const { rows, metadata } = googleResponseSchema.parse(await response.json());
  const firstIncompleteDate =
    dataState === 'all' && dimension === 'date' ? metadata?.first_incomplete_date : undefined;
  const firstIncompleteHour =
    dataState === 'hourly_all' && dimension === 'hour'
      ? metadata?.first_incomplete_hour
      : undefined;
  const validRows =
    dimension === 'hour'
      ? rows.filter(({ keys: [key] }) => searchConsoleHourSchema.safeParse(key).success)
      : rows;

  return {
    dimension,
    rows: validRows.map(({ keys: [key], ...metrics }) => ({ key, ...metrics })),
    ...(firstIncompleteDate ? { firstIncompleteDate } : {}),
    ...(firstIncompleteHour ? { firstIncompleteHour } : {}),
  };
}
