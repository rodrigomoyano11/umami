import {
  getBusinessProfileSettings,
  readBusinessProfileComparison,
  readBusinessProfileMetrics,
} from '@/lib/business-profile/google';
import { listBusinessProfileReports } from '@/lib/business-profile/reports';
import { businessProfileQuerySchema } from '@/lib/business-profile/schema';
import { parseRequest } from '@/lib/request';
import { badRequest, notFound, serviceUnavailable, unauthorized } from '@/lib/response';
import { canViewAuthenticatedWebsite } from '@/permissions';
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

export async function GET(request: Request, { params }: RouteContext) {
  const { websiteId } = await params;
  if (!websiteIdPathSchema.safeParse({ websiteId }).success) {
    return privateResponse(badRequest());
  }

  const { auth, query, error } = await parseRequest(request, businessProfileQuerySchema);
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

  const { startDate, endDate, selectedEndDate } = query;
  const settings = getBusinessProfileSettings();
  if (!startDate || !endDate) {
    const reports = await listBusinessProfileReports(websiteId);
    return Response.json({ reports, liveConfigured: Boolean(settings) }, { headers });
  }

  if (!settings) {
    return privateResponse(serviceUnavailable({ code: 'live_not_configured' }));
  }

  try {
    const dates = { startDate, endDate };
    const result = selectedEndDate
      ? await readBusinessProfileComparison(settings, dates, selectedEndDate)
      : await readBusinessProfileMetrics(settings, dates);
    return Response.json(
      {
        reports: [],
        liveConfigured: true,
        ...('comparisonMetrics' in result ? { comparisonMetrics: result.comparisonMetrics } : {}),
        liveReport: {
          id: websiteId,
          businessName: website.name,
          startDate,
          endDate: result.endDate,
          importedAt: new Date().toISOString(),
          metrics: result.metrics,
        },
      },
      { headers },
    );
  } catch {
    return privateResponse(serviceUnavailable({ code: 'live_unavailable' }));
  }
}
