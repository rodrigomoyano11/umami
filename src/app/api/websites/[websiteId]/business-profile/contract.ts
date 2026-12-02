import {
  businessProfileImportSchema,
  businessProfileReportListSchema,
  businessProfileReportSchema,
} from '@/lib/business-profile/schema';
import { defineOperation } from '@/openapi/operation';
import {
  badRequestResponse,
  jsonResponse,
  notFoundResponse,
  payloadTooLargeResponse,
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
      summary: 'List imported Google Business Profile reports',
      tags: ['Websites'],
      requestParams: { path: websiteIdPathSchema },
      responses: {
        '200': jsonResponse(businessProfileReportListSchema),
        '400': badRequestResponse,
        '401': unauthorizedResponse,
        '404': notFoundResponse,
      },
    },
  }),
  defineOperation({
    method: 'post',
    path: '/api/websites/{websiteId}/business-profile',
    audience: 'internal',
    auth: 'bearer',
    operation: {
      operationId: 'importWebsiteBusinessProfileReport',
      summary: 'Import a Google Business Profile Performance CSV',
      description: 'Upserts one business profile report for the selected inclusive date range.',
      tags: ['Websites'],
      requestParams: { path: websiteIdPathSchema },
      requestBody: {
        required: true,
        content: { 'application/json': { schema: businessProfileImportSchema } },
      },
      responses: {
        '200': jsonResponse(businessProfileReportSchema),
        '400': badRequestResponse,
        '401': unauthorizedResponse,
        '404': notFoundResponse,
        '413': payloadTooLargeResponse,
      },
    },
  }),
] as const;
