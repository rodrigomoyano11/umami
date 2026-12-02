'use client';

import { useQueryClient } from '@tanstack/react-query';
import { Button, Column, Heading, Icon, Row, Text } from '@umami/react-zen';
import { useFormatter, useTranslations } from 'next-intl';
import Papa from 'papaparse';
import { useId, useState } from 'react';
import Link from '@/components/common/Link';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import { Panel } from '@/components/common/Panel';
import { useApi, useNavigation, useSearchConsoleQuery, useTimezone } from '@/components/hooks';
import { ArrowUpRight, ChevronDown, Download } from '@/components/icons';
import type {
  BusinessProfileReport,
  BusinessProfileReportList,
} from '@/lib/business-profile/schema';
import { getDateRangeValue } from '@/lib/date';
import { BusinessProfileImport } from './BusinessProfileImport';
import styles from './BusinessProfilePage.module.css';

export function BusinessProfilePage({ websiteId }: { websiteId: string }) {
  const t = useTranslations('businessProfile');
  const intl = useFormatter();
  const { get, useQuery } = useApi();
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState('');
  const id = useId();
  const queryKey = ['business-profile', websiteId] as const;
  const profile = useQuery<BusinessProfileReportList>({
    queryKey,
    queryFn: () => get(`/websites/${websiteId}/business-profile`),
    retry: false,
  });
  const reports = profile.data?.reports ?? [];
  const report = reports.find(report => report.id === selectedId) ?? reports[0];

  function handleImported(saved: BusinessProfileReport) {
    queryClient.setQueryData<BusinessProfileReportList>(queryKey, current => ({
      canImport: current?.canImport ?? false,
      reports: [saved, ...(current?.reports ?? []).filter(report => report.id !== saved.id)].sort(
        (a, b) => b.endDate.localeCompare(a.endDate) || b.startDate.localeCompare(a.startDate),
      ),
    }));
    setSelectedId(saved.id);
    void queryClient.invalidateQueries({ queryKey });
  }

  function formatPeriod(report: BusinessProfileReport) {
    return intl.dateTimeRange(
      new Date(`${report.startDate}T00:00:00Z`),
      new Date(`${report.endDate}T00:00:00Z`),
      { dateStyle: 'medium', timeZone: 'UTC' },
    );
  }

  return (
    <Column gap="4">
      <Heading size="2xl">{t('title')}</Heading>
      {profile.isError && !profile.data ? (
        <Panel>
          <Text role="alert">{t('loadFailed')}</Text>
          <div>
            <Button onPress={() => void profile.refetch()}>{t('retry')}</Button>
          </div>
        </Panel>
      ) : (
        <LoadingPanel data={profile.data} isLoading={profile.isLoading} minHeight="150px">
          {report ? (
            <Column gap="4">
              <label className={`${styles.field} ${styles.period}`} htmlFor={id}>
                <span>{t('period')}</span>
                <span className={styles.periodControl}>
                  <select
                    id={id}
                    className={`${styles.input} ${styles.periodSelect}`}
                    value={report.id}
                    onChange={event => setSelectedId(event.currentTarget.value)}
                  >
                    {reports.map(option => (
                      <option key={option.id} value={option.id}>
                        {formatPeriod(option)}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className={styles.periodIcon} size={16} aria-hidden="true" />
                </span>
              </label>
              <ProfilePerformance report={report} />
              <SearchConsoleSummary
                key={`${report.startDate}:${report.endDate}`}
                websiteId={websiteId}
                report={report}
              />
            </Column>
          ) : (
            <Panel>
              <Text>{t('noReports')}</Text>
            </Panel>
          )}
          {profile.data?.canImport && (
            <BusinessProfileImport websiteId={websiteId} onImported={handleImported} />
          )}
        </LoadingPanel>
      )}
    </Column>
  );
}

function ReportMetrics({ values }: { values: { label: string; value: string }[] }) {
  return (
    <dl className={styles.metrics}>
      {values.map(({ label, value }) => (
        <div key={label} className={styles.metric}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function ProfilePerformance({ report }: { report: BusinessProfileReport }) {
  const t = useTranslations('businessProfile');
  const intl = useFormatter();
  const { timezone } = useTimezone();
  const captionId = useId();
  const {
    searchMobile,
    searchDesktop,
    mapsMobile,
    mapsDesktop,
    callClicks,
    directions,
    websiteClicks,
  } = report.metrics;
  const searchViews =
    searchMobile === null || searchDesktop === null ? null : searchMobile + searchDesktop;
  const mapsViews = mapsMobile === null || mapsDesktop === null ? null : mapsMobile + mapsDesktop;
  const formatCount = (count: number | null) =>
    count === null ? t('notAvailable') : intl.number(count);

  return (
    <Panel
      title={report.businessName}
      description={t('csvSource', {
        importedAt: intl.dateTime(new Date(report.importedAt), {
          dateStyle: 'medium',
          timeStyle: 'short',
          timeZone: timezone,
        }),
      })}
    >
      <ReportMetrics
        values={[
          { label: t('searchViews'), value: formatCount(searchViews) },
          { label: t('mapsViews'), value: formatCount(mapsViews) },
          { label: t('websiteClicks'), value: formatCount(websiteClicks) },
          { label: t('callClicks'), value: formatCount(callClicks) },
          { label: t('directions'), value: formatCount(directions) },
        ]}
      />
      <div className={styles.tableRegion} role="region" tabIndex={0} aria-labelledby={captionId}>
        <table className={styles.table}>
          <caption id={captionId}>{t('viewsByDevice')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('surface')}</th>
              <th scope="col">{t('mobile')}</th>
              <th scope="col">{t('desktop')}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">{t('googleSearch')}</th>
              <td>{formatCount(searchMobile)}</td>
              <td>{formatCount(searchDesktop)}</td>
            </tr>
            <tr>
              <th scope="row">{t('googleMaps')}</th>
              <td>{formatCount(mapsMobile)}</td>
              <td>{formatCount(mapsDesktop)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

function SearchConsoleSummary({
  websiteId,
  report,
}: {
  websiteId: string;
  report: BusinessProfileReport;
}) {
  const t = useTranslations('businessProfile');
  const searches = useTranslations('searchConsole');
  const intl = useFormatter();
  const { renderUrl } = useNavigation();
  const startDate = new Date(`${report.startDate}T00:00:00`);
  const endDate = new Date(`${report.endDate}T23:59:59.999`);
  // Explicit ranges in Umami are encoded as local boundary timestamps.
  const searchesUrl = renderUrl(`/websites/${websiteId}/search-console`, {
    date: getDateRangeValue(startDate, endDate),
    offset: undefined,
    search: undefined,
    page: undefined,
  });
  const query = useSearchConsoleQuery({
    websiteId,
    startDate,
    endDate,
    dimension: 'date',
    limit: 1000,
  });
  const rows = query.data?.rows ?? [];
  let clicks = 0;
  let impressions = 0;
  let position = 0;

  for (const row of rows) {
    clicks += row.clicks;
    impressions += row.impressions;
    position += row.position * row.impressions;
  }

  const csv = rows.length
    ? Papa.unparse(
        [...rows]
          .sort((a, b) => a.key.localeCompare(b.key))
          .map(row => ({
            date: row.key,
            clicks: row.clicks,
            impressions: row.impressions,
            ctr: row.ctr,
            position: row.position,
          })),
        { escapeFormulae: true },
      )
    : undefined;

  return (
    <Panel title="Search Console" description={t('searchConsoleSource')}>
      <LoadingPanel isLoading={query.isLoading} minHeight="100px">
        {query.error ? (
          <Text role="alert">{t('searchConsoleFailed')}</Text>
        ) : rows.length ? (
          <ReportMetrics
            values={[
              { label: searches('clicks'), value: intl.number(clicks) },
              { label: searches('impressions'), value: intl.number(impressions) },
              {
                label: searches('ctr'),
                value: impressions
                  ? intl.number(clicks / impressions, {
                      style: 'percent',
                      minimumFractionDigits: 1,
                      maximumFractionDigits: 1,
                    })
                  : t('notAvailable'),
              },
              {
                label: searches('averagePosition'),
                value: impressions
                  ? intl.number(position / impressions, {
                      minimumFractionDigits: 1,
                      maximumFractionDigits: 1,
                    })
                  : t('notAvailable'),
              },
            ]}
          />
        ) : (
          <Text>{t('searchConsoleEmpty')}</Text>
        )}
      </LoadingPanel>
      <Row gap="4" wrap="wrap">
        <Link href={searchesUrl} className={styles.action}>
          {t('openSearches')}
          <Icon size="sm">
            <ArrowUpRight aria-hidden="true" />
          </Icon>
        </Link>
        {csv && (
          <a
            className={styles.action}
            href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`}
            download={`search-console-${report.startDate}-${report.endDate}.csv`}
          >
            <Icon size="sm">
              <Download aria-hidden="true" />
            </Icon>
            {t('downloadSearchConsole')}
          </a>
        )}
      </Row>
    </Panel>
  );
}
