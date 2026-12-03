import {
  businessProfileQuerySchema,
  businessProfileReportListSchema,
} from '@/lib/business-profile/schema';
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
    path: '/api/websites/{websiteId}/business-profile',
    audience: 'internal',
    auth: 'bearer',
    operation: {
      operationId: 'getWebsiteBusinessProfileReports',
      summary: 'Read Google Business Profile performance',
      description:
        'Lists saved reports if dates are omitted, or reads performance from Google for an inclusive date range. Pass selectedEndDate to include comparable metrics for the preceding period. The reported end date can be earlier than requested when Google has not published recent days.',
      tags: ['Websites'],
      requestParams: { path: websiteIdPathSchema, query: businessProfileQuerySchema },
      responses: {
        '200': jsonResponse(businessProfileReportListSchema),
        '400': badRequestResponse,
        '401': unauthorizedResponse,
        '404': notFoundResponse,
        '503': serviceUnavailableResponse,
      },
    },
  }),
] as const;
