import { z } from 'zod';

export const businessProfileQuerySchema = z
  .object({
    startDate: z.iso.date().optional(),
    endDate: z.iso.date().optional(),
  })
  .refine(
    ({ startDate, endDate }) =>
      (startDate === undefined && endDate === undefined) ||
      (startDate !== undefined && endDate !== undefined && startDate <= endDate),
    { message: 'Provide both dates in order, or omit both dates.' },
  );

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
  liveConfigured: z.boolean(),
  liveReport: businessProfileReportSchema.optional(),
});

export type BusinessProfileMetrics = z.infer<typeof businessProfileMetricsSchema>;
export type BusinessProfileReport = z.infer<typeof businessProfileReportSchema>;
export type BusinessProfileReportList = z.infer<typeof businessProfileReportListSchema>;
