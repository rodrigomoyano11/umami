import { z } from 'zod';

const dimension = z.enum(['date', 'hour', 'query', 'page', 'country', 'device']);
export const searchConsoleHourSchema = z.iso.datetime({ offset: true });

export const searchConsoleQuerySchema = z
  .object({
    startDate: z.iso.date(),
    endDate: z.iso.date(),
    dimension,
    limit: z.coerce.number().int().min(1).max(1000).default(10),
    dataState: z.enum(['final', 'all', 'hourly_all']).default('final').meta({
      description:
        'Use all for preliminary data or hourly_all with the hour dimension, each for a single calendar day.',
    }),
  })
  .refine(({ startDate, endDate }) => startDate <= endDate, {
    path: ['endDate'],
    message: 'The end date must be on or after the start date.',
  })
  .refine(({ startDate, endDate, dataState }) => dataState === 'final' || startDate === endDate, {
    path: ['dataState'],
    message: 'Preliminary data is available only for a single day.',
  })
  .refine(({ dimension, dataState }) => (dimension === 'hour') === (dataState === 'hourly_all'), {
    path: ['dataState'],
    message: 'The hour dimension and hourly_all data state must be used together.',
  });

export const searchConsoleResponseSchema = z.object({
  dimension,
  rows: z.array(
    z.object({
      key: z.string().meta({
        description: 'Dimension value. An hour is an ISO-8601 date-time with its original offset.',
      }),
      clicks: z.number(),
      impressions: z.number(),
      ctr: z.number(),
      position: z.number(),
    }),
  ),
  firstIncompleteDate: z.iso.date().optional().meta({
    description:
      'First incomplete date in Pacific time when Google returns preliminary daily data.',
  }),
  firstIncompleteHour: searchConsoleHourSchema.optional().meta({
    description: 'First incomplete hour with its original offset when Google returns hourly data.',
  }),
});

export type SearchConsoleQuery = z.infer<typeof searchConsoleQuerySchema>;
export type SearchConsoleResponse = z.infer<typeof searchConsoleResponseSchema>;
