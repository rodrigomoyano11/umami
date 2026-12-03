'use client';

import {
  Button,
  Column,
  DataColumn,
  DataTable,
  Heading,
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
import { LoadingPanel } from '@/components/common/LoadingPanel';
import { Panel } from '@/components/common/Panel';
import { useApi, useLocale, useNavigation, useTimezone } from '@/components/hooks';
import { ChevronDown } from '@/components/icons';
import { DateFilter } from '@/components/input/DateFilter';
import { DateRangeNavigation } from '@/components/input/DateRangeNavigation';
import { MetricCard } from '@/components/metrics/MetricCard';
import { MetricsBar } from '@/components/metrics/MetricsBar';
import type {
  BusinessProfileReport,
  BusinessProfileReportList,
} from '@/lib/business-profile/schema';
import { type CalendarPeriod, getPreviousCalendarPeriod } from '@/lib/calendar-period';
import { getDateRangeValue, getOffsetDateRange, parseDateRange } from '@/lib/date';
import styles from './BusinessProfilePage.module.css';

const DEFAULT_LIVE_PERIOD = '30day';
const LIVE_REFRESH_INTERVAL = 5 * 60 * 1000;
const LIVE_REPORT_OPTIONS = {
  retry: false,
  staleTime: LIVE_REFRESH_INTERVAL,
  refetchInterval: LIVE_REFRESH_INTERVAL,
  refetchIntervalInBackground: false,
  refetchOnWindowFocus: true,
} as const;
const ACTIONS = ['websiteClicks', 'callClicks', 'directions'] as const;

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
  const basePeriod =
    parsedPeriod &&
    parsedPeriod.startDate <= parsedPeriod.endDate &&
    parsedPeriod.startDate <= today
      ? parsedPeriod
      : parseDateRange(DEFAULT_LIVE_PERIOD, undefined, locale, timezone);
  const isCustomRange = basePeriod.value.startsWith('range:');
  const requestedOffset = Number(query.offset ?? 0);
  const shiftedPeriod =
    !isCustomRange && Number.isSafeInteger(requestedOffset) && requestedOffset < 0
      ? getOffsetDateRange(basePeriod, requestedOffset)
      : basePeriod;
  const period = shiftedPeriod.startDate <= shiftedPeriod.endDate ? shiftedPeriod : basePeriod;
  const offset = period.offset ?? 0;
  const startDate = format(period.startDate, 'yyyy-MM-dd');
  const selectedEndDate = format(period.endDate, 'yyyy-MM-dd');
  const endDate = period.endDate > today ? format(today, 'yyyy-MM-dd') : selectedEndDate;
  const live = useQuery<BusinessProfileReportList>({
    queryKey: ['business-profile', websiteId, startDate, endDate],
    queryFn: () => get(`/websites/${websiteId}/business-profile`, { startDate, endDate }),
    ...LIVE_REPORT_OPTIONS,
  });
  const report = live.data?.liveReport;
  const dataThrough =
    report &&
    report.endDate < endDate &&
    Object.values(report.metrics).some(value => value !== null)
      ? report.endDate
      : undefined;

  return (
    <Column gap="4">
      <Row justifyContent="flex-end">
        <Column gap="1" alignItems="end" maxWidth="100%">
          <Row gap wrap="wrap" justifyContent="flex-end">
            {!isCustomRange && (
              <DateRangeNavigation
                onIncrement={increment =>
                  router.push(
                    updateParams({
                      date: basePeriod.value,
                      offset: offset + increment || undefined,
                    }),
                  )
                }
                disableForward={offset === 0}
              />
            )}
            <DateFilter
              className={styles.livePeriod}
              buttonProps={{ 'aria-label': t('period') }}
              value={offset ? getDateRangeValue(period.startDate, period.endDate) : period.value}
              renderDate={offset !== 0}
              showAllTime={false}
              onChange={date =>
                router.push(updateParams({ date, offset: undefined, unit: undefined }))
              }
            />
          </Row>
          {dataThrough && (
            <Text color="muted" size="sm" role="status">
              {t.rich('liveAvailableThrough', {
                time: chunks => <time dateTime={dataThrough}>{chunks}</time>,
                date: intl.dateTime(new Date(dataThrough), {
                  dateStyle: 'medium',
                  timeZone: 'UTC',
                }),
              })}
            </Text>
          )}
        </Column>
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
            selectedPeriod={{ startDate, endDate: selectedEndDate }}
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
  selectedPeriod?: CalendarPeriod;
}) {
  const t = useTranslations('businessProfile');
  const intl = useFormatter();
  const { timezone } = useTimezone();
  const { get, useQuery } = useApi();
  const live = !!selectedPeriod;
  const empty = live && Object.values(report.metrics).every(value => value === null);
  const prior =
    selectedPeriod && ACTIONS.some(metric => report.metrics[metric] !== null)
      ? getPreviousCalendarPeriod(selectedPeriod, report.endDate)
      : undefined;
  const comparison = useQuery<BusinessProfileReportList>({
    queryKey: ['business-profile', websiteId, prior?.startDate, prior?.endDate],
    queryFn: () => get(`/websites/${websiteId}/business-profile`, prior),
    enabled: !!prior,
    ...LIVE_REPORT_OPTIONS,
  });
  const priorReport = comparison.data?.liveReport;
  const priorMetrics =
    prior && priorReport?.startDate === prior.startDate && priorReport.endDate === prior.endDate
      ? priorReport.metrics
      : undefined;

  const queriedAt = intl.dateTime(new Date(report.importedAt), {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: timezone,
  });

  return (
    <>
      {!live && (
        <Column gap="2">
          <Heading size="lg">{report.businessName}</Heading>
          <Text color="muted" size="sm">
            {t('savedSource', { queriedAt })}
          </Text>
        </Column>
      )}
      {empty ? (
        <Panel>
          <Text>{t('liveEmpty')}</Text>
        </Panel>
      ) : (
        <>
          <div className={styles.actions}>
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
                      change={delta}
                      showChange={delta !== undefined}
                    />
                  );
                })}
              </MetricsBar>
            </div>
          </div>
          <ProfileVisibility metrics={report.metrics} />
        </>
      )}
      {live && (
        <Row justifyContent="flex-end">
          <Text color="muted" size="sm">
            {t.rich('lastChecked', {
              time: chunks => <time dateTime={report.importedAt}>{chunks}</time>,
              dateTime: queriedAt,
            })}
          </Text>
        </Row>
      )}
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
