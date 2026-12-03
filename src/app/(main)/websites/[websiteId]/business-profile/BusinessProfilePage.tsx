'use client';

import { Button, Column, Heading, Icon, Row, Text } from '@umami/react-zen';
import { format } from 'date-fns';
import { useFormatter, useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import Link from '@/components/common/Link';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import { Panel } from '@/components/common/Panel';
import { useApi, useLocale, useNavigation, useTimezone } from '@/components/hooks';
import { ArrowRight, ChevronDown } from '@/components/icons';
import { DateFilter } from '@/components/input/DateFilter';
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

function ReportMetrics({
  values,
  secondary = false,
}: {
  values: { label: string; value: string; change?: string }[];
  secondary?: boolean;
}) {
  return (
    <dl className={secondary ? styles.visibilityMetrics : styles.actionMetrics}>
      {values.map(({ label, value, change }) => (
        <div key={label} className={styles.metric}>
          <dt>{label}</dt>
          <dd>
            {value}
            {change && <span className={styles.change}>{change}</span>}
          </dd>
        </div>
      ))}
    </dl>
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
  const captionId = useId();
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

  const { searchMobile, searchDesktop, mapsMobile, mapsDesktop } = report.metrics;
  const searchViews =
    searchMobile === null || searchDesktop === null ? null : searchMobile + searchDesktop;
  const mapsViews = mapsMobile === null || mapsDesktop === null ? null : mapsMobile + mapsDesktop;
  const formatCount = (count: number | null) =>
    count === null ? t('notAvailable') : intl.number(count);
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
  const actions = ACTIONS.map(metric => {
    const current = report.metrics[metric];
    const previous = priorMetrics?.[metric];
    return {
      label: t(metric),
      value: formatCount(current),
      change:
        current === null || previous == null
          ? undefined
          : intl.number(current - previous, { signDisplay: 'exceptZero' }),
    };
  });
  const hasComparison = actions.some(action => action.change !== undefined);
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
      <Panel
        title={report.businessName}
        description={
          live
            ? t('liveSource', { period: formatPeriod(displayPeriod), queriedAt })
            : t('savedSource', { queriedAt })
        }
      >
        {empty ? (
          <Text>{t('liveEmpty')}</Text>
        ) : (
          <Column gap="4">
            {live && (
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
            <Column gap="2">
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
              <ReportMetrics values={actions} />
            </Column>
            <Column gap="2">
              <Heading as="h3" size="lg">
                {t('visibility')}
              </Heading>
              <ReportMetrics
                secondary
                values={[
                  { label: t('searchViews'), value: formatCount(searchViews) },
                  { label: t('mapsViews'), value: formatCount(mapsViews) },
                ]}
              />
              <details>
                <summary id={captionId} className={styles.deviceSummary}>
                  {t('viewsByDevice')}
                </summary>
                <div
                  className={styles.tableRegion}
                  role="region"
                  tabIndex={0}
                  aria-labelledby={captionId}
                >
                  <table className={styles.table} aria-labelledby={captionId}>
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
              </details>
            </Column>
          </Column>
        )}
      </Panel>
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
