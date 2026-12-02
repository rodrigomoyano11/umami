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

export async function saveBusinessProfileReport(
  websiteId: string,
  report: Pick<BusinessProfileReport, 'businessName' | 'metrics' | 'startDate' | 'endDate'>,
) {
  const period = {
    websiteId,
    startDate: new Date(report.startDate),
    endDate: new Date(report.endDate),
  };
  const contents = { businessName: report.businessName, metrics: report.metrics };
  const record = await prisma.client.businessProfileReport.upsert({
    where: { websiteId_startDate_endDate: period },
    create: { ...period, ...contents },
    update: { ...contents, importedAt: new Date() },
  });

  return formatReport(record);
}
