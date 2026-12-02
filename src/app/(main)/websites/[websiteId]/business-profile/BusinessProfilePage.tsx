'use client';

import { Button, Column, Heading, Icon, Row, Text } from '@umami/react-zen';
import { format } from 'date-fns';
import { useFormatter, useTranslations } from 'next-intl';
import Papa from 'papaparse';
import { useId, useState } from 'react';
import Link from '@/components/common/Link';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import { Panel } from '@/components/common/Panel';
import {
  useApi,
  useLocale,
  useNavigation,
  useSearchConsoleQuery,
  useTimezone,
} from '@/components/hooks';
import { ArrowUpRight, ChevronDown, Download } from '@/components/icons';
import { DateFilter } from '@/components/input/DateFilter';
import type {
  BusinessProfileReport,
  BusinessProfileReportList,
} from '@/lib/business-profile/schema';
import { getDateRangeValue, parseDateRange } from '@/lib/date';
import styles from './BusinessProfilePage.module.css';

const DEFAULT_LIVE_PERIOD = '30day';
const LIVE_REFRESH_INTERVAL = 5 * 60 * 1000;

export function BusinessProfilePage({ websiteId }: { websiteId: string }) {
  const t = useTranslations('businessProfile');
  const { get, useQuery } = useApi();
  const profile = useQuery<BusinessProfileReportList>({
    queryKey: ['business-profile', websiteId],
    queryFn: () => get(`/websites/${websiteId}/business-profile`),
    retry: false,
  });
  const reports = profile.data?.reports ?? [];

  return (
    <Column gap="4">
      <Heading size="2xl">{t('title')}</Heading>
      {profile.isError && !profile.data ? (
        <Panel>
          <Text role="status">{t('loadFailed')}</Text>
          <div>
            <Button onPress={() => void profile.refetch()}>{t('retry')}</Button>
          </div>
        </Panel>
      ) : (
        <LoadingPanel data={profile.data} isLoading={profile.isLoading} minHeight="150px">
          {profile.data?.liveConfigured ? (
            <LiveBusinessProfile websiteId={websiteId} reports={reports} />
          ) : (
            <Column gap="4">
              <Panel>
                <Text role="status">{t('liveNotConfigured')}</Text>
              </Panel>
              <SavedBusinessProfile websiteId={websiteId} reports={reports} />
            </Column>
          )}
        </LoadingPanel>
      )}
    </Column>
  );
}

function LiveBusinessProfile({
  websiteId,
  reports,
}: {
  websiteId: string;
  reports: BusinessProfileReport[];
}) {
  const t = useTranslations('businessProfile');
  const intl = useFormatter();
  const { locale } = useLocale();
  const { timezone } = useTimezone();
  const { get, useQuery } = useApi();
  const { router, updateParams, query } = useNavigation();
  const selectedPeriod =
    query.date && !query.date.endsWith(':all') ? query.date : DEFAULT_LIVE_PERIOD;
  const parsedPeriod = parseDateRange(selectedPeriod, undefined, locale, timezone);
  const today = parseDateRange('0day', undefined, locale, timezone).endDate;
  const period =
    parsedPeriod &&
    parsedPeriod.startDate <= parsedPeriod.endDate &&
    parsedPeriod.startDate <= today
      ? parsedPeriod
      : parseDateRange(DEFAULT_LIVE_PERIOD, undefined, locale, timezone);
  const startDate = format(period.startDate, 'yyyy-MM-dd');
  const endDate = format(period.endDate > today ? today : period.endDate, 'yyyy-MM-dd');
  const live = useQuery<BusinessProfileReportList>({
    queryKey: ['business-profile', websiteId, startDate, endDate],
    queryFn: () => get(`/websites/${websiteId}/business-profile`, { startDate, endDate }),
    retry: false,
    staleTime: LIVE_REFRESH_INTERVAL,
    refetchInterval: LIVE_REFRESH_INTERVAL,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
  });
  const report = live.data?.liveReport;

  return (
    <Column gap="4">
      <DateFilter
        className={styles.period}
        label={t('period')}
        value={period.value}
        showAllTime={false}
        onChange={date => router.push(updateParams({ date, offset: undefined, unit: undefined }))}
      />
      <div className={styles.liveStatus} role="status">
        {live.isError && (
          <Panel>
            <Text>{report ? t('liveRefreshFailed') : t('liveUnavailable')}</Text>
            <div>
              <Button onPress={() => void live.refetch()}>{t('retry')}</Button>
            </div>
          </Panel>
        )}
        {!live.isError && report && report.endDate < endDate && (
          <Text color="muted">
            {t('liveAvailableThrough', {
              date: intl.dateTime(new Date(`${report.endDate}T00:00:00Z`), {
                dateStyle: 'medium',
                timeZone: 'UTC',
              }),
            })}
          </Text>
        )}
      </div>
      <LoadingPanel isLoading={live.isLoading} minHeight="150px">
        {report ? (
          <ProfileReport websiteId={websiteId} report={report} live />
        ) : (
          <SavedBusinessProfile websiteId={websiteId} reports={reports} />
        )}
      </LoadingPanel>
    </Column>
  );
}

function SavedBusinessProfile({
  websiteId,
  reports,
}: {
  websiteId: string;
  reports: BusinessProfileReport[];
}) {
  const t = useTranslations('businessProfile');
  const intl = useFormatter();
  const id = useId();
  const [selectedId, setSelectedId] = useState('');
  const report = reports.find(option => option.id === selectedId) ?? reports[0];

  if (!report) {
    return (
      <Panel>
        <Text>{t('noReports')}</Text>
      </Panel>
    );
  }

  return (
    <Column gap="4">
      <label className={`${styles.field} ${styles.period}`} htmlFor={id}>
        <span>{t('savedPeriod')}</span>
        <span className={styles.periodControl}>
          <select
            id={id}
            className={`${styles.input} ${styles.periodSelect}`}
            value={report.id}
            onChange={event => setSelectedId(event.currentTarget.value)}
          >
            {reports.map(option => (
              <option key={option.id} value={option.id}>
                {intl.dateTimeRange(
                  new Date(`${option.startDate}T00:00:00Z`),
                  new Date(`${option.endDate}T00:00:00Z`),
                  { dateStyle: 'medium', timeZone: 'UTC' },
                )}
              </option>
            ))}
          </select>
          <ChevronDown className={styles.periodIcon} size={16} aria-hidden="true" />
        </span>
      </label>
      <ProfileReport websiteId={websiteId} report={report} />
    </Column>
  );
}

function ProfileReport({
  websiteId,
  report,
  live = false,
}: {
  websiteId: string;
  report: BusinessProfileReport;
  live?: boolean;
}) {
  return (
    <>
      <ProfilePerformance report={report} live={live} />
      <SearchConsoleSummary
        key={`${report.startDate}:${report.endDate}`}
        websiteId={websiteId}
        report={report}
      />
    </>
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

function ProfilePerformance({ report, live }: { report: BusinessProfileReport; live: boolean }) {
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
  const queriedAt = intl.dateTime(new Date(report.importedAt), {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: timezone,
  });
  const period = intl.dateTimeRange(
    new Date(`${report.startDate}T00:00:00Z`),
    new Date(`${report.endDate}T00:00:00Z`),
    { dateStyle: 'medium', timeZone: 'UTC' },
  );
  const description = live
    ? t('liveSource', { period, queriedAt })
    : t('savedSource', { queriedAt });

  if (live && Object.values(report.metrics).every(value => value === null)) {
    return (
      <Panel title={report.businessName} description={description}>
        <Text>{t('liveEmpty')}</Text>
      </Panel>
    );
  }

  return (
    <Panel title={report.businessName} description={description}>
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
