import { matchesWebsiteProfile, parseBusinessProfileCsv } from '@/lib/business-profile/csv';
import {
  listBusinessProfileReports,
  saveBusinessProfileReport,
} from '@/lib/business-profile/reports';
import {
  type BusinessProfileImport,
  businessProfileImportSchema,
  MAX_BUSINESS_PROFILE_CSV_BYTES,
} from '@/lib/business-profile/schema';
import { parseRequest } from '@/lib/request';
import { badRequest, notFound, payloadTooLarge, unauthorized } from '@/lib/response';
import type { Auth } from '@/lib/types';
import { canUpdateWebsite, canViewAuthenticatedWebsite } from '@/permissions';
import { findWebsite } from '@/queries/prisma/website';
import { websiteIdPathSchema } from '../../response-schema';

const headers = {
  'Cache-Control': 'private, no-store',
  'Cross-Origin-Resource-Policy': 'same-origin',
};

export const runtime = 'nodejs';

type RouteContext = { params: Promise<{ websiteId: string }> };

function privateResponse(response: Response) {
  for (const [name, value] of Object.entries(headers)) {
    response.headers.set(name, value);
  }
  return response;
}

async function accessWebsite(
  request: Request,
  websiteId: string,
  schema?: typeof businessProfileImportSchema,
) {
  if (!websiteIdPathSchema.safeParse({ websiteId }).success) {
    return privateResponse(badRequest());
  }

  const { auth, body, error } = await parseRequest(request, schema);

  if (error) {
    return privateResponse(error());
  }

  if (auth.authType !== 'session' || !(await canViewAuthenticatedWebsite(auth, websiteId))) {
    return privateResponse(unauthorized());
  }

  if (
    process.env.CLOUD_MODE ||
    process.env.GOOGLE_SEARCH_CONSOLE_WEBSITE_ID?.trim() !== websiteId
  ) {
    return privateResponse(notFound());
  }

  const website = await findWebsite({ where: { id: websiteId, deletedAt: null } });
  if (!website) {
    return privateResponse(notFound());
  }

  return { auth: auth as Auth, body: body as BusinessProfileImport, website };
}

export async function GET(request: Request, { params }: RouteContext) {
  const { websiteId } = await params;
  const access = await accessWebsite(request, websiteId);
  if (access instanceof Response) {
    return access;
  }

  const [reports, canImport] = await Promise.all([
    listBusinessProfileReports(websiteId),
    canUpdateWebsite(access.auth, websiteId),
  ]);

  return Response.json({ reports, canImport }, { headers });
}

export async function POST(request: Request, { params }: RouteContext) {
  const { websiteId } = await params;
  const maxRequestBytes = MAX_BUSINESS_PROFILE_CSV_BYTES * 2 + 1024;
  if (Number(request.headers.get('content-length')) > maxRequestBytes) {
    return privateResponse(payloadTooLarge({ code: 'report_too_large' }));
  }

  const access = await accessWebsite(request, websiteId, businessProfileImportSchema);
  if (access instanceof Response) {
    return access;
  }
  if (!(await canUpdateWebsite(access.auth, websiteId))) {
    return privateResponse(unauthorized());
  }

  const { csv, startDate, endDate } = access.body;
  if (Buffer.byteLength(csv, 'utf8') > MAX_BUSINESS_PROFILE_CSV_BYTES) {
    return privateResponse(payloadTooLarge({ code: 'report_too_large' }));
  }

  const profile = parseBusinessProfileCsv(csv);
  if (!profile) {
    return privateResponse(badRequest({ code: 'invalid_csv' }));
  }
  if (!matchesWebsiteProfile(profile, access.website)) {
    return privateResponse(badRequest({ code: 'profile_mismatch' }));
  }

  const report = await saveBusinessProfileReport(websiteId, {
    businessName: profile.businessName,
    metrics: profile.metrics,
    startDate,
    endDate,
  });

  return Response.json(report, { headers });
}
