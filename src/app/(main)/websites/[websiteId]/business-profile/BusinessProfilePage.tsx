'use client';

import {
  Button,
  Column,
  DataColumn,
  DataTable,
  Heading,
  Icon,
  Row,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Text,
} from '@umami/react-zen';
import { format } from 'date-fns';
import { useFormatter, useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import Link from '@/components/common/Link';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import { Panel } from '@/components/common/Panel';
import { useApi, useLocale, useNavigation, useTimezone } from '@/components/hooks';
import { ArrowRight, ChevronDown } from '@/components/icons';
import { DateFilter } from '@/components/input/DateFilter';
import { ChangeLabel } from '@/components/metrics/ChangeLabel';
import { MetricCard } from '@/components/metrics/MetricCard';
import { MetricsBar } from '@/components/metrics/MetricsBar';
import type {
  BusinessProfileReport,
  BusinessProfileReportList,
} from '@/lib/business-profile/schema';
import { getCompareDate, getDateRangeValue, parseDateRange } from '@/lib/date';
import styles from './BusinessProfilePage.module.css';

const DEFAULT_LIVE_PERIOD = '30day';
const LIVE_REFRESH_INTERVAL = 5 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const ACTIONS = ['websiteClicks', 'callClicks', 'directions'] as const;

type ReportPeriod = Pick<BusinessProfileReport, 'startDate' | 'endDate'>;

function previousPeriod(period: ReportPeriod): ReportPeriod | undefined {
  // UTC anchors preserve the number of calendar days across daylight-saving transitions.
  const { startDate, endDate } = getCompareDate(
    'prev',
    new Date(period.startDate),
    new Date(Date.parse(period.endDate) + DAY_MS - 1),
  );

  if (startDate && endDate) {
    return {
      startDate: startDate.toISOString().slice(0, 10),
      endDate: endDate.toISOString().slice(0, 10),
    };
  }
}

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
      {profile.isError && !profile.data ? (
        <Panel>
          <Heading size="2xl">{t('title')}</Heading>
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
              <Heading size="2xl">{t('title')}</Heading>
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
      <Row alignItems="center" justifyContent="space-between" gap="3" wrap="wrap">
        <Heading size="2xl">{t('title')}</Heading>
        <DateFilter
          className={styles.livePeriod}
          buttonProps={{ 'aria-label': t('period') }}
          value={period.value}
          showAllTime={false}
          onChange={date => router.push(updateParams({ date, offset: undefined, unit: undefined }))}
        />
      </Row>
      <div className={styles.liveStatus} role="status">
        {live.isError && (
          <Panel>
            <Text>{report ? t('liveRefreshFailed') : t('liveUnavailable')}</Text>
            <div>
              <Button onPress={() => void live.refetch()}>{t('retry')}</Button>
            </div>
          </Panel>
        )}
      </div>
      <LoadingPanel isLoading={live.isLoading} minHeight="150px">
        {report ? (
          <ProfileReport
            websiteId={websiteId}
            report={report}
            selectedPeriod={{ startDate, endDate }}
          />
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
  selectedPeriod,
}: {
  websiteId: string;
  report: BusinessProfileReport;
  selectedPeriod?: ReportPeriod;
}) {
  const t = useTranslations('businessProfile');
  const intl = useFormatter();
  const { timezone } = useTimezone();
  const { renderUrl } = useNavigation();
  const { get, useQuery } = useApi();
  const live = !!selectedPeriod;
  const empty = live && Object.values(report.metrics).every(value => value === null);
  const prior =
    live && ACTIONS.some(metric => report.metrics[metric] !== null)
      ? previousPeriod(report)
      : undefined;
  const comparison = useQuery<BusinessProfileReportList>({
    queryKey: ['business-profile', websiteId, prior?.startDate, prior?.endDate],
    queryFn: () => get(`/websites/${websiteId}/business-profile`, prior),
    enabled: !!prior,
    retry: false,
    staleTime: LIVE_REFRESH_INTERVAL,
  });
  const priorReport = comparison.data?.liveReport;
  const priorMetrics =
    priorReport && priorReport.endDate === prior?.endDate ? priorReport.metrics : undefined;

  const formatPeriod = ({ startDate, endDate }: ReportPeriod) =>
    intl.dateTimeRange(new Date(startDate), new Date(endDate), {
      dateStyle: 'medium',
      timeZone: 'UTC',
    });
  const queriedAt = intl.dateTime(new Date(report.importedAt), {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: timezone,
  });
  const hasComparison = ACTIONS.some(
    metric => report.metrics[metric] !== null && priorMetrics?.[metric] != null,
  );
  const displayPeriod = selectedPeriod ?? report;
  const date = getDateRangeValue(
    new Date(`${displayPeriod.startDate}T00:00:00`),
    new Date(`${displayPeriod.endDate}T23:59:59.999`),
  );
  const linkedPeriod = {
    date,
    offset: undefined,
    unit: undefined,
    search: undefined,
    page: undefined,
  };

  return (
    <>
      {!live && <Heading size="lg">{report.businessName}</Heading>}
      <Row gap="3" wrap="wrap" alignItems="center">
        <Text color="muted" size="sm">
          {live
            ? t('liveSource', { period: formatPeriod(displayPeriod), queriedAt })
            : t('savedSource', { queriedAt })}
        </Text>
        {live && !empty && (
          <Text color="muted" size="sm">
            {t.rich('liveAvailableThrough', {
              time: chunks => <time dateTime={report.endDate}>{chunks}</time>,
              date: intl.dateTime(new Date(report.endDate), {
                dateStyle: 'medium',
                timeZone: 'UTC',
              }),
            })}
          </Text>
        )}
      </Row>
      {empty ? (
        <Panel>
          <Text>{t('liveEmpty')}</Text>
        </Panel>
      ) : (
        <>
          <Column gap="2" className={styles.actions}>
            <Row gap="3" wrap="wrap" justifyContent="space-between" alignItems="center">
              <Heading as="h3" size="lg">
                {t('actions')}
              </Heading>
              {prior && (
                <Text color="muted" size="sm">
                  {hasComparison
                    ? t('comparisonPeriod', { period: formatPeriod(prior) })
                    : comparison.isLoading
                      ? t('comparisonLoading')
                      : t('comparisonUnavailable')}
                </Text>
              )}
            </Row>
            <div className={styles.metricLayout}>
              <MetricsBar columns="var(--profile-action-columns)">
                {ACTIONS.map(metric => {
                  const current = report.metrics[metric];
                  const previous = priorMetrics?.[metric];
                  const delta =
                    current === null || previous == null ? undefined : current - previous;
                  return (
                    <MetricCard
                      key={metric}
                      label={t(metric)}
                      value={current}
                      unavailableLabel={t('notAvailable')}
                      formatValue={value => intl.number(Math.round(value))}
                      wrapLabel
                      footer={
                        delta !== undefined && (
                          <Row alignItems="center" gap="2" wrap="wrap">
                            <ChangeLabel value={delta} size="xs">
                              {intl.number(delta, { signDisplay: 'exceptZero' })}
                            </ChangeLabel>
                            <Text color="muted" size="sm">
                              {t('previousValue', { count: previous })}
                            </Text>
                          </Row>
                        )
                      }
                    />
                  );
                })}
              </MetricsBar>
            </div>
          </Column>
          <ProfileVisibility metrics={report.metrics} />
        </>
      )}
      <Row gap="4" wrap="wrap">
        <Link
          href={renderUrl(`/websites/${websiteId}/search-console`, linkedPeriod)}
          className={styles.action}
        >
          {t('openSearches')}
          <Icon size="sm">
            <ArrowRight aria-hidden="true" />
          </Icon>
        </Link>
        <Link
          href={renderUrl(`/websites/${websiteId}/goals`, linkedPeriod)}
          className={styles.action}
        >
          {t('openGoals')}
          <Icon size="sm">
            <ArrowRight aria-hidden="true" />
          </Icon>
        </Link>
      </Row>
    </>
  );
}

type VisibilityRow = {
  id: string;
  label: string;
  mobile: number | null;
  desktop: number | null;
};

function ProfileVisibility({ metrics }: Pick<BusinessProfileReport, 'metrics'>) {
  const t = useTranslations('businessProfile');
  const intl = useFormatter();
  const rows: VisibilityRow[] = [
    {
      id: 'search',
      label: t('googleSearch'),
      mobile: metrics.searchMobile,
      desktop: metrics.searchDesktop,
    },
    {
      id: 'maps',
      label: t('googleMaps'),
      mobile: metrics.mapsMobile,
      desktop: metrics.mapsDesktop,
    },
  ];
  const formatCount = (value: number | null) =>
    value === null ? t('notAvailable') : intl.number(value);

  return (
    <Panel>
      <Tabs>
        <Heading as="h3" size="lg">
          {t('visibility')}
        </Heading>
        <TabList aria-label={t('visibility')}>
          <Tab id="total">{t('totalViews')}</Tab>
          <Tab id="device">{t('viewsByDevice')}</Tab>
        </TabList>
        <TabPanel id="total">
          <DataTable data={rows} aria-label={t('totalViews')}>
            <DataColumn id="label" label={t('surface')} width="minmax(0, 1fr)" />
            <DataColumn id="total" label={t('totalViews')} align="end" width="minmax(0, 1fr)">
              {({ mobile, desktop }: VisibilityRow) =>
                formatCount(mobile === null || desktop === null ? null : mobile + desktop)
              }
            </DataColumn>
          </DataTable>
        </TabPanel>
        <TabPanel id="device">
          <DataTable data={rows} aria-label={t('viewsByDevice')}>
            <DataColumn id="label" label={t('surface')} width="minmax(0, 1.5fr)" />
            <DataColumn id="mobile" label={t('mobile')} align="end" width="minmax(0, 1fr)">
              {({ mobile }: VisibilityRow) => formatCount(mobile)}
            </DataColumn>
            <DataColumn id="desktop" label={t('desktop')} align="end" width="minmax(0, 1fr)">
              {({ desktop }: VisibilityRow) => formatCount(desktop)}
            </DataColumn>
          </DataTable>
        </TabPanel>
      </Tabs>
    </Panel>
  );
}
