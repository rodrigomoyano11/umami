import { describe, expect, test } from 'vitest';
import { getPreviousCalendarPeriod } from './calendar-period';

describe('Previous calendar period', () => {
  const selected = { startDate: '2026-11-03', endDate: '2026-12-03' };

  test('compares a complete range with the immediately preceding days', () => {
    expect(getPreviousCalendarPeriod(selected, '2026-12-03')).toEqual({
      startDate: '2026-10-03',
      endDate: '2026-11-02',
    });
  });

  test('keeps the same previous start when Google is missing the latest days', () => {
    expect(getPreviousCalendarPeriod(selected, '2026-12-01')).toEqual({
      startDate: '2026-10-03',
      endDate: '2026-10-31',
    });
  });

  test('compares the same weekdays when the latest finalized search data is midweek', () => {
    expect(
      getPreviousCalendarPeriod({ startDate: '2026-11-29', endDate: '2026-12-05' }, '2026-12-01'),
    ).toEqual({ startDate: '2026-11-22', endDate: '2026-11-24' });
  });

  test('uses the full selected month as the anchor for a month in progress', () => {
    expect(
      getPreviousCalendarPeriod({ startDate: '2026-12-01', endDate: '2026-12-31' }, '2026-12-03'),
    ).toEqual({ startDate: '2026-10-31', endDate: '2026-11-02' });
  });

  test('does not produce a comparison without a day in the selected range', () => {
    expect(getPreviousCalendarPeriod(selected, '2026-11-02')).toBeUndefined();
  });
});
