import { z } from 'zod';

const dimension = z.enum(['date', 'query', 'page', 'country', 'device']);

export const searchConsoleQuerySchema = z
  .object({
    startDate: z.iso.date(),
    endDate: z.iso.date(),
    dimension,
    limit: z.coerce.number().int().min(1).max(1000).default(10),
  })
  .refine(({ startDate, endDate }) => startDate <= endDate, {
    path: ['endDate'],
    message: 'The end date must be on or after the start date.',
  });

export const searchConsoleResponseSchema = z.object({
  dimension,
  rows: z.array(
    z.object({
      key: z.string(),
      clicks: z.number(),
      impressions: z.number(),
      ctr: z.number(),
      position: z.number(),
    }),
  ),
});

export type SearchConsoleQuery = z.infer<typeof searchConsoleQuerySchema>;
export type SearchConsoleResponse = z.infer<typeof searchConsoleResponseSchema>;
