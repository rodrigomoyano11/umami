import { createHash } from 'node:crypto';
import { z } from 'zod';
import { type CalendarPeriod, getPreviousCalendarPeriod } from '@/lib/calendar-period';
import { type BusinessProfileMetrics, businessProfileMetricsSchema } from './schema';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const PERFORMANCE_URL = 'https://businessprofileperformance.googleapis.com/v1';
const REQUEST_TIMEOUT_MS = 10_000;
const TOKEN_EXPIRY_BUFFER_MS = 60_000;

const dailyMetricKeys = new Map<string, keyof BusinessProfileMetrics>([
  ['BUSINESS_IMPRESSIONS_MOBILE_SEARCH', 'searchMobile'],
  ['BUSINESS_IMPRESSIONS_DESKTOP_SEARCH', 'searchDesktop'],
  ['BUSINESS_IMPRESSIONS_MOBILE_MAPS', 'mapsMobile'],
  ['BUSINESS_IMPRESSIONS_DESKTOP_MAPS', 'mapsDesktop'],
  ['CALL_CLICKS', 'callClicks'],
  ['BUSINESS_DIRECTION_REQUESTS', 'directions'],
  ['WEBSITE_CLICKS', 'websiteClicks'],
]);

const countSchema = z.number().int().nonnegative();
const dateSchema = z
  .object({
    year: z.number().int().min(1).max(9999),
    month: z.number().int().min(1).max(12),
    day: z.number().int().min(1).max(31),
  })
  .transform(
    ({ year, month, day }) =>
      `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
  )
  .pipe(z.iso.date());

const timedValueSchema = z.object({
  date: dateSchema,
  value: z
    .union([countSchema, z.string().regex(/^\d+$/).transform(Number).pipe(countSchema)])
    .default(0),
});

const responseSchema = z.object({
  multiDailyMetricTimeSeries: z
    .array(
      z.object({
        dailyMetricTimeSeries: z
          .array(
            z.object({
              dailyMetric: z.string(),
              timeSeries: z
                .object({ datedValues: z.array(timedValueSchema).default([]) })
                .optional(),
            }),
          )
          .default([]),
      }),
    )
    .default([]),
});

const tokenSchema = z.object({
  access_token: z.string().min(1),
  expires_in: z.number().positive(),
});

type Settings = { location: string; clientId: string; clientSecret: string; refreshToken: string };
type DailyMetrics = Map<keyof BusinessProfileMetrics, Map<string, number>>;
type AccessToken = { value: string; expiresAt: number };
type TokenCache = { key: string; token?: AccessToken; pending?: Promise<AccessToken> };
let cache: TokenCache | undefined;

export function getBusinessProfileSettings(): Settings | undefined {
  const location = process.env.GOOGLE_BUSINESS_PROFILE_LOCATION?.trim();
  const clientId = process.env.GOOGLE_BUSINESS_PROFILE_OAUTH_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_BUSINESS_PROFILE_OAUTH_CLIENT_SECRET?.trim();
  const refreshToken = process.env.GOOGLE_BUSINESS_PROFILE_OAUTH_REFRESH_TOKEN?.trim();

  if (
    !location ||
    !/^locations\/\d+$/.test(location) ||
    !clientId ||
    !clientSecret ||
    !refreshToken
  ) {
    return undefined;
  }

  return { location, clientId, clientSecret, refreshToken };
}

async function requestToken({
  clientId,
  clientSecret,
  refreshToken,
}: Settings): Promise<AccessToken> {
  const requestedAt = Date.now();
  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error('Google Business Profile OAuth refresh failed.');
  }

  const { access_token, expires_in } = tokenSchema.parse(await response.json());
  return { value: access_token, expiresAt: requestedAt + expires_in * 1000 };
}

async function getAccessToken(settings: Settings) {
  const key = createHash('sha256')
    .update(JSON.stringify([settings.clientId, settings.clientSecret, settings.refreshToken]))
    .digest('hex');
  const entry: TokenCache = cache?.key === key ? cache : { key };
  cache = entry;

  if (entry.token && entry.token.expiresAt - TOKEN_EXPIRY_BUFFER_MS > Date.now()) {
    return entry.token.value;
  }

  entry.pending ??= requestToken(settings)
    .then(token => {
      entry.token = token;
      return token;
    })
    .finally(() => {
      entry.pending = undefined;
    });
  return (await entry.pending).value;
}

function performanceUrl(location: string, { startDate, endDate }: CalendarPeriod) {
  const url = new URL(`${PERFORMANCE_URL}/${location}:fetchMultiDailyMetricsTimeSeries`);
  for (const metric of dailyMetricKeys.keys()) {
    url.searchParams.append('dailyMetrics', metric);
  }
  const [startYear, startMonth, startDay] = startDate.split('-').map(Number);
  const [endYear, endMonth, endDay] = endDate.split('-').map(Number);
  url.searchParams.set('dailyRange.start_date.year', String(startYear));
  url.searchParams.set('dailyRange.start_date.month', String(startMonth));
  url.searchParams.set('dailyRange.start_date.day', String(startDay));
  url.searchParams.set('dailyRange.end_date.year', String(endYear));
  url.searchParams.set('dailyRange.end_date.month', String(endMonth));
  url.searchParams.set('dailyRange.end_date.day', String(endDay));
  return url;
}

async function readDailyMetrics(settings: Settings, dates: CalendarPeriod): Promise<DailyMetrics> {
  const accessToken = await getAccessToken(settings);
  const response = await fetch(performanceUrl(settings.location, dates), {
    method: 'GET',
    headers: { authorization: `Bearer ${accessToken}` },
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (response.status === 401 && cache?.token?.value === accessToken) {
    cache.token = undefined;
  }
  if (!response.ok) {
    throw new Error('Google Business Profile performance request failed.');
  }

  const { multiDailyMetricTimeSeries } = responseSchema.parse(await response.json());
  const availableDays: DailyMetrics = new Map();

  for (const { dailyMetricTimeSeries } of multiDailyMetricTimeSeries) {
    for (const { dailyMetric, timeSeries } of dailyMetricTimeSeries) {
      const key = dailyMetricKeys.get(dailyMetric);
      if (!key) {
        continue;
      }
      const series = availableDays.get(key) ?? new Map<string, number>();
      availableDays.set(key, series);

      for (const { date, value } of timeSeries?.datedValues ?? []) {
        if (date < dates.startDate || date > dates.endDate) {
          continue;
        }
        if (series.has(date)) {
          throw new Error('Google Business Profile returned duplicate daily metrics.');
        }
        series.set(date, value);
      }
    }
  }

  return availableDays;
}

function summarizeDailyMetrics(availableDays: DailyMetrics, dates: CalendarPeriod) {
  // Compute coverage within the requested slice, including any dates explicitly reported as zero.
  let lastAvailableDate: string | undefined;
  for (const days of availableDays.values()) {
    for (const date of days.keys()) {
      if (
        date >= dates.startDate &&
        date <= dates.endDate &&
        (!lastAvailableDate || date > lastAvailableDate)
      ) {
        lastAvailableDate = date;
      }
    }
  }
  const endDate = lastAvailableDate ?? dates.endDate;
  const expectedDays = (Date.parse(endDate) - Date.parse(dates.startDate)) / 86_400_000 + 1;
  const metrics: BusinessProfileMetrics = {
    searchMobile: null,
    searchDesktop: null,
    mapsMobile: null,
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

  for (const [key, days] of availableDays) {
    // An omitted value in a dated row is zero. An absent day within the period is unknown.
    let count = 0;
    let total = 0;
    for (const [date, value] of days) {
      if (date >= dates.startDate && date <= endDate) {
        count++;
        total += value;
      }
    }
    if (count === expectedDays) {
      metrics[key] = total;
    }
  }

  return { metrics: businessProfileMetricsSchema.parse(metrics), endDate };
}

export async function readBusinessProfileMetrics(settings: Settings, dates: CalendarPeriod) {
  return summarizeDailyMetrics(await readDailyMetrics(settings, dates), dates);
}

export async function readBusinessProfileComparison(
  settings: Settings,
  dates: CalendarPeriod,
  selectedEndDate: string,
) {
  const selected = { startDate: dates.startDate, endDate: selectedEndDate };
  const previous = getPreviousCalendarPeriod(selected, dates.endDate);
  const [current, previousDays] = await Promise.all([
    readBusinessProfileMetrics(settings, dates),
    previous && readDailyMetrics(settings, previous).catch(() => undefined),
  ]);
  const comparable = previousDays && getPreviousCalendarPeriod(selected, current.endDate);
  const prior = comparable && summarizeDailyMetrics(previousDays, comparable);

  return {
    ...current,
    ...(prior && prior.endDate === comparable.endDate ? { comparisonMetrics: prior.metrics } : {}),
  };
}
