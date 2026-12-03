import { describe, expect, test } from 'vitest';
import { getPreviousBusinessProfilePeriod } from './period';

describe('Business Profile previous period', () => {
  const selected = { startDate: '2026-11-03', endDate: '2026-12-03' };

  test('compares a complete range with the immediately preceding days', () => {
    expect(getPreviousBusinessProfilePeriod(selected, '2026-12-03')).toEqual({
      startDate: '2026-10-03',
      endDate: '2026-11-02',
    });
  });

  test('keeps the same previous start when Google is missing the latest days', () => {
    expect(getPreviousBusinessProfilePeriod(selected, '2026-12-01')).toEqual({
      startDate: '2026-10-03',
      endDate: '2026-10-31',
    });
  });

  test('uses the full selected month as the anchor for a month in progress', () => {
    expect(
      getPreviousBusinessProfilePeriod(
        { startDate: '2026-12-01', endDate: '2026-12-31' },
        '2026-12-03',
      ),
    ).toEqual({ startDate: '2026-10-31', endDate: '2026-11-02' });
  });

  test('does not produce a comparison without a day in the selected range', () => {
    expect(getPreviousBusinessProfilePeriod(selected, '2026-11-02')).toBeUndefined();
  });
});
