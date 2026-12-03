import { getCompareDate } from '@/lib/date';
import type { BusinessProfileReport } from './schema';

const DAY_MS = 24 * 60 * 60 * 1000;

export type BusinessProfilePeriod = Pick<BusinessProfileReport, 'startDate' | 'endDate'>;

export function getPreviousBusinessProfilePeriod(
  selected: BusinessProfilePeriod,
  dataThrough: string,
): BusinessProfilePeriod | undefined {
  // Preserve Overview's anchor at the start of the previous period. Google provides
  // calendar days, so clip at the UTC boundary after the last reported day.
  const { startDate, endDate } = getCompareDate(
    'prev',
    new Date(selected.startDate),
    new Date(Date.parse(selected.endDate) + DAY_MS - 1),
    new Date(Date.parse(dataThrough) + DAY_MS),
  );

  if (startDate && endDate && startDate <= endDate) {
    return {
      startDate: startDate.toISOString().slice(0, 10),
      endDate: endDate.toISOString().slice(0, 10),
    };
  }
}
