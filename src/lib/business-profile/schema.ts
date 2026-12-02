import { z } from 'zod';

export const MAX_BUSINESS_PROFILE_CSV_BYTES = 64 * 1024;

export const businessProfileImportSchema = z
  .object({
    csv: z.string().min(1).max(MAX_BUSINESS_PROFILE_CSV_BYTES),
    startDate: z.iso.date(),
    endDate: z.iso.date(),
  })
  .refine(({ startDate, endDate }) => startDate <= endDate, {
    path: ['endDate'],
    message: 'The end date must be on or after the start date.',
  });

const metricSchema = z.number().int().nonnegative().nullable();

export const businessProfileMetricsSchema = z.object({
  searchMobile: metricSchema,
  searchDesktop: metricSchema,
  mapsMobile: metricSchema,
  mapsDesktop: metricSchema,
  callClicks: metricSchema,
  messages: metricSchema,
  bookings: metricSchema,
  directions: metricSchema,
  websiteClicks: metricSchema,
  foodOrders: metricSchema,
  foodMenuClicks: metricSchema,
  hotelBookings: metricSchema,
});

export const businessProfileReportSchema = z.object({
  id: z.uuid(),
  businessName: z.string(),
  startDate: z.iso.date(),
  endDate: z.iso.date(),
  importedAt: z.iso.datetime(),
  metrics: businessProfileMetricsSchema,
});

export const businessProfileReportListSchema = z.object({
  reports: z.array(businessProfileReportSchema),
  canImport: z.boolean(),
});

export type BusinessProfileImport = z.infer<typeof businessProfileImportSchema>;
export type BusinessProfileReport = z.infer<typeof businessProfileReportSchema>;
export type BusinessProfileReportList = z.infer<typeof businessProfileReportListSchema>;
