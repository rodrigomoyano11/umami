import type { BusinessProfileReport as ReportRecord } from '@/generated/prisma/client';
import prisma from '@/lib/prisma';
import { type BusinessProfileReport, businessProfileMetricsSchema } from './schema';

function formatReport(record: ReportRecord): BusinessProfileReport {
  return {
    id: record.id,
    businessName: record.businessName,
    startDate: record.startDate.toISOString().slice(0, 10),
    endDate: record.endDate.toISOString().slice(0, 10),
    importedAt: record.importedAt.toISOString(),
    metrics: businessProfileMetricsSchema.parse(record.metrics),
  };
}

export async function listBusinessProfileReports(websiteId: string) {
  const rows = await prisma.client.businessProfileReport.findMany({
    where: { websiteId },
    orderBy: [{ endDate: 'desc' }, { startDate: 'desc' }],
  });
  return rows.map(formatReport);
}
