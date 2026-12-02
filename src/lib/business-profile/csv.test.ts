import Papa from 'papaparse';
import { describe, expect, it } from 'vitest';
import { matchesWebsiteProfile, parseBusinessProfileCsv } from './csv';
import { businessProfileImportSchema } from './schema';

const header = [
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
];
const descriptions = ['', '', '', '', ...Array.from({ length: 7 }, () => 'Number of actions')];
const business = [
  '',
  'Example Cabañas',
  'Calle de ejemplo, 123',
  '',
  '1,000',
  '0',
  '20',
  '***',
  '4',
  '',
  '9',
];

describe('parseBusinessProfileCsv', () => {
  it('imports the Google format with quoted fields and optional descriptions', () => {
    const parsed = parseBusinessProfileCsv(
      `\ufeff${Papa.unparse([header, descriptions, business])}`,
    );

    expect(parsed).toEqual({
      businessName: 'Example Cabañas',
      address: 'Calle de ejemplo, 123',
      metrics: {
        searchMobile: 1000,
        searchDesktop: 0,
        mapsMobile: 20,
        mapsDesktop: null,
        callClicks: 4,
        directions: null,
        websiteClicks: 9,
        messages: null,
        bookings: null,
        foodOrders: null,
        foodMenuClicks: null,
        hotelBookings: null,
      },
    });
  });

  it('keeps optional columns when present', () => {
    const parsed = parseBusinessProfileCsv(
      Papa.unparse([
        [...header, 'Bookings', 'Hotel bookings'],
        [...business, '2', '3'],
      ]),
    );

    expect(parsed?.metrics).toMatchObject({ bookings: 2, hotelBookings: 3 });
  });

  it.each([
    ['a second business row', [header, business, business]],
    [
      'duplicate headers',
      [
        [...header, 'Calls'],
        [...business, '1'],
      ],
    ],
    ['missing required columns', [header.slice(0, -1), business.slice(0, -1)]],
    ['an incorrect row length', [header, business.slice(0, -1)]],
    ['a missing business name', [header, business.map((value, i) => (i === 1 ? '' : value))]],
    ['a non-Google description row', [header, business.map(() => 'unexpected'), business]],
  ])('rejects %s', (_label, rows) => {
    expect(parseBusinessProfileCsv(Papa.unparse(rows))).toBeNull();
  });

  it.each(['-1', '1.3', '1e2', '5,7', '9007199254740992'])(
    'rejects the invalid count %s',
    invalid => {
      const invalidBusiness = [...business];
      invalidBusiness[header.indexOf('Calls')] = invalid;
      expect(parseBusinessProfileCsv(Papa.unparse([header, invalidBusiness]))).toBeNull();
    },
  );
});

describe('matchesWebsiteProfile', () => {
  it('requires the profile identity to match the website', () => {
    const profile = { businessName: business[1], address: business[2] };

    expect(matchesWebsiteProfile(profile, { name: 'Example', domain: 'example.test' })).toBe(true);
    expect(matchesWebsiteProfile(profile, { name: 'Another', domain: 'another.test' })).toBe(false);
  });

  it('verifies the public street and locality for the configured Aguas Mornas domain', () => {
    const website = { name: 'Aguas Mornas', domain: 'www.aguasmornas.com' };
    const businessName = 'Aguas Mornas Cabañas';

    expect(
      matchesWebsiteProfile(
        { businessName, address: 'C. 25 de Mayo 386, Mina Clavero, Córdoba' },
        website,
      ),
    ).toBe(true);
    expect(
      matchesWebsiteProfile({ businessName, address: '25 de Mayo 386, Another town' }, website),
    ).toBe(false);
  });
});

describe('businessProfileImportSchema', () => {
  it.each([
    ['2026-03-02', '2026-03-01'],
    ['2026-02-30', '2026-03-01'],
    ['03/01/2026', '2026-03-01'],
  ])('rejects invalid dates for %s through %s', (startDate, endDate) => {
    expect(businessProfileImportSchema.safeParse({ csv: 'csv', startDate, endDate }).success).toBe(
      false,
    );
  });
});
