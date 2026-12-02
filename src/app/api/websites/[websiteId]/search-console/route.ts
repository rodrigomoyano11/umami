import { parseRequest } from '@/lib/request';
import { badRequest, notFound, serviceUnavailable, unauthorized } from '@/lib/response';
import { querySearchConsole, SearchConsoleAuthenticationError } from '@/lib/search-console/query';
import { searchConsoleQuerySchema } from '@/lib/search-console/schema';
import { canViewAuthenticatedWebsite } from '@/permissions';
import { findWebsite } from '@/queries/prisma/website';
import { websiteIdPathSchema } from '../../response-schema';

const headers = {
  'Cache-Control': 'private, no-store',
  'Cross-Origin-Resource-Policy': 'same-origin',
};

export const runtime = 'nodejs';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ websiteId: string }> },
) {
  const { websiteId } = await params;

  if (!websiteIdPathSchema.safeParse({ websiteId }).success) {
    return badRequest();
  }

  const { auth, query, error } = await parseRequest(request, searchConsoleQuerySchema);

  if (error) {
    return error();
  }

  if (auth.authType !== 'session' || !(await canViewAuthenticatedWebsite(auth, websiteId))) {
    return unauthorized();
  }

  const configuredWebsiteId = process.env.GOOGLE_SEARCH_CONSOLE_WEBSITE_ID?.trim();

  if (configuredWebsiteId && configuredWebsiteId !== websiteId) {
    return notFound();
  }

  const property = process.env.GOOGLE_SEARCH_CONSOLE_PROPERTY?.trim();
  const serviceAccount = process.env.GOOGLE_SEARCH_CONSOLE_SERVICE_ACCOUNT?.trim();

  if (!configuredWebsiteId || !property || !serviceAccount) {
    return serviceUnavailable({
      code: 'not_connected',
      message: 'Search Console is not connected.',
    });
  }

  const website = await findWebsite({ where: { id: websiteId, deletedAt: null } });

  if (!website) {
    return notFound();
  }

  try {
    const result = await querySearchConsole(property, serviceAccount, query);

    return Response.json(result, { headers });
  } catch (error) {
    if (error instanceof SearchConsoleAuthenticationError) {
      return serviceUnavailable({
        code: 'authentication',
        message: 'Search Console access could not be authorized.',
      });
    }

    return serviceUnavailable();
  }
}
