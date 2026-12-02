import { searchConsoleQuerySchema, searchConsoleResponseSchema } from '@/lib/search-console/schema';
import { defineOperation } from '@/openapi/operation';
import {
  badRequestResponse,
  jsonResponse,
  notFoundResponse,
  serviceUnavailableResponse,
  unauthorizedResponse,
} from '@/openapi/schemas';
import { websiteIdPathSchema } from '../../response-schema';

export const operations = [
  defineOperation({
    method: 'get',
    path: '/api/websites/{websiteId}/search-console',
    audience: 'internal',
    auth: 'bearer',
    operation: {
      operationId: 'getWebsiteSearchConsole',
      summary: 'Get Google Search Console metrics',
      description:
        "Returns finalized metrics by default. Single-day preliminary or hourly queries may include Google's first incomplete date or hour.",
      tags: ['Websites'],
      requestParams: {
        path: websiteIdPathSchema,
        query: searchConsoleQuerySchema,
      },
      responses: {
        '200': jsonResponse(searchConsoleResponseSchema),
        '400': badRequestResponse,
        '401': unauthorizedResponse,
        '404': notFoundResponse,
        '503': serviceUnavailableResponse,
      },
    },
  }),
] as const;
