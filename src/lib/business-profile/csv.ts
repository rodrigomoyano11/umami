import Papa from 'papaparse';
import { businessProfileMetricsSchema } from './schema';

const identityHeadings = ['Store code', 'Business name', 'Address', 'Labels'];
const requiredMetrics = [
  'Google Search - Mobile',
  'Google Search - Desktop',
  'Google Maps - Mobile',
  'Google Maps - Desktop',
  'Calls',
  'Directions',
  'Website clicks',
];
const metricHeadings = {
  searchMobile: 'Google Search - Mobile',
  searchDesktop: 'Google Search - Desktop',
  mapsMobile: 'Google Maps - Mobile',
  mapsDesktop: 'Google Maps - Desktop',
  callClicks: 'Calls',
  messages: 'Messages',
  bookings: 'Bookings',
  directions: 'Directions',
  websiteClicks: 'Website clicks',
  foodOrders: 'Food orders',
  foodMenuClicks: 'Food menu clicks',
  hotelBookings: 'Hotel bookings',
};

function parseCount(value: string) {
  if (!value || value === '***') {
    return null;
  }

  return /^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(value) ? Number(value.replaceAll(',', '')) : NaN;
}

export function parseBusinessProfileCsv(csv: string) {
  const { data, errors } = Papa.parse(csv.replace(/^\uFEFF/, ''), {
    delimiter: ',',
    skipEmptyLines: 'greedy',
  }) as { data: string[][]; errors: unknown[] };
  const [header, ...rows] = data;

  if (errors.length || !header || rows.length < 1 || rows.length > 2) {
    return null;
  }

  const columns = new Map(header.map((heading, index) => [heading.trim(), index]));
  if (
    columns.size !== header.length ||
    ![...identityHeadings, ...requiredMetrics].every(heading => columns.has(heading)) ||
    rows.some(row => row.length !== header.length)
  ) {
    return null;
  }

  const value = (row: string[], heading: string) => row[columns.get(heading)]?.trim() ?? '';
  if (rows.length === 2) {
    const [descriptions] = rows;
    const hasGoogleDescriptions =
      identityHeadings.every(heading => !value(descriptions, heading)) &&
      requiredMetrics.every(heading => value(descriptions, heading).startsWith('Number of '));

    if (!hasGoogleDescriptions) {
      return null;
    }
  }

  const businessData = rows.at(-1);
  const businessName = value(businessData, 'Business name');
  const address = value(businessData, 'Address');
  const metrics = businessProfileMetricsSchema.safeParse(
    Object.fromEntries(
      Object.entries(metricHeadings).map(([key, heading]) => [
        key,
        parseCount(value(businessData, heading)),
      ]),
    ),
  );

  if (!businessName || businessName.length > 200 || !address || !metrics.success) {
    return null;
  }

  return { businessName, address, metrics: metrics.data };
}

function normalize(value: string) {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function normalizeName(value: string) {
  return normalize(value)
    .replace(/\b(cabanas|cabins)\b/g, '')
    .replaceAll(' ', '');
}

export function matchesWebsiteProfile(
  profile: { businessName: string; address: string },
  website: { name: string; domain: string | null },
) {
  const name = normalizeName(profile.businessName);
  const domain = website.domain
    ?.trim()
    .toLowerCase()
    .replace(/^www\./, '');

  if (!name || (name !== normalizeName(website.name) && name !== domain?.split('.')[0])) {
    return false;
  }

  if (domain === 'aguasmornas.com') {
    const address = normalize(profile.address);
    return /\b25 de mayo 386\b/.test(address) && /\bmina clavero\b/.test(address);
  }

  return true;
}
