'use client';
import {
  Button,
  Column,
  Heading,
  Loading,
  Row,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Text,
} from '@umami/react-zen';
import { format, parseISO } from 'date-fns';
import { formatInTimeZone } from 'date-fns-tz';
import { useFormatter, useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { Badge } from '@/components/common/Badge';
import { EmptyPlaceholder } from '@/components/common/EmptyPlaceholder';
import { GridRow } from '@/components/common/GridRow';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import { Panel } from '@/components/common/Panel';
import {
  type SearchConsoleError,
  type SearchConsoleRow,
  useConfig,
  useDateRange,
  useMessages,
  useSearchConsoleQuery,
  useSubscription,
  useTimezone,
  useWebsite,
} from '@/components/hooks';
import { Search } from '@/components/icons';
import { WebsiteDateFilter } from '@/components/input/WebsiteDateFilter';
import { MetricCard } from '@/components/metrics/MetricCard';
import { MetricsBar } from '@/components/metrics/MetricsBar';
import { getPreviousCalendarPeriod } from '@/lib/calendar-period';
import { formatLongNumber } from '@/lib/format';
import { SearchConsoleChart } from './SearchConsoleChart';
import { SearchConsoleHourlyChart } from './SearchConsoleHourlyChart';
import hourlyStyles from './SearchConsoleHourlyChart.module.css';
import { SearchConsoleTable } from './SearchConsoleTable';

const INTEGRATIONS_URL = `${process.env.cloudUrl || ''}/settings/integrations`;
const SEARCH_CONSOLE_TIMEZONE = 'America/Los_Angeles';

export function SearchConsolePage({ websiteId }: { websiteId: string }) {
  const website = useWebsite();
  const { hasFeature, cloudMode, isLoading } = useSubscription(website?.teamId);
  const isAllowed = !cloudMode || hasFeature('searchConsole');

  if (isLoading) {
    return <Loading placement="absolute" />;
  }

  if (!isAllowed) {
    return <UpgradePlaceholder />;
  }

  return <SearchConsoleReport websiteId={websiteId} />;
}

function UpgradePlaceholder() {
  const t = useTranslations('searchConsole');
  const { t: tm, labels, messages } = useMessages();

  return (
    <Panel>
      <EmptyPlaceholder
        icon={<Search />}
        title={tm(messages.upgradeRequired, { plan: 'Pro' })}
        description={t('description')}
      >
        <Button
          variant="primary"
          onPress={() => window.open(`${process.env.cloudUrl}/settings/billing`, '_blank')}
        >
          {tm(labels.upgrade)}
        </Button>
      </EmptyPlaceholder>
    </Panel>
  );
}

function SearchConsoleReport({ websiteId }: { websiteId: string }) {
  const t = useTranslations('searchConsole');
  const intl = useFormatter();
  const { t: tm, labels } = useMessages();
  const { timezone } = useTimezone();
  const config = useConfig();
  const {
    dateRange: { startDate: rangeStart, endDate: rangeEnd, unit, value },
    isAllTime,
    offset,
  } = useDateRange({ timezone });
  const includePreliminary =
    !config?.cloudMode &&
    config?.searchConsoleWebsiteId === websiteId &&
    value === '0day' &&
    Number(offset) === 0;
  const googleToday = formatInTimeZone(new Date(), SEARCH_CONSOLE_TIMEZONE, 'yyyy-MM-dd');

  // Google reports whole days, so the page works in calendar days. useDateRange returns new
  // Date objects on every render (and relative ranges move with the clock), so keying the
  // dates on the day keeps the chart from redrawing on unrelated re-renders. Observe the
  // refresh state so a relative range advances at midnight even if Google returns identical rows.
  const startDay = includePreliminary ? googleToday : format(rangeStart, 'yyyy-MM-dd');
  const endDay = includePreliminary ? googleToday : format(rangeEnd, 'yyyy-MM-dd');
  const startDate = useMemo(() => new Date(`${startDay}T00:00:00`), [startDay]);
  const endDate = useMemo(() => new Date(`${endDay}T23:59:59.999`), [endDay]);
  const range = { startDate, endDate, includePreliminary };

  // Daily totals come directly from Google, independently of hourly availability.
  const daily = useSearchConsoleQuery({
    websiteId,
    ...range,
    dimension: 'date',
    limit: 1000,
  });
  const hourly = useSearchConsoleQuery(
    { websiteId, ...range, dimension: 'hour', limit: 25 },
    { enabled: includePreliminary },
  );
  const loadingDaily = daily.isLoading || daily.isPlaceholderData;
  const todayData = includePreliminary && !daily.error ? daily.data : undefined;
  const hasHourlyRows = includePreliminary && !!hourly.data?.rows.length;
  const todayIsEmpty = todayData?.rows.length === 0 && !hourly.isLoading && !hasHourlyRows;
  const incompleteFrom = todayData?.firstIncompleteDate ?? startDay;
  const hasProvisionalData = todayData?.rows.some(({ key }) => key >= incompleteFrom);
  const todayStatus = todayIsEmpty
    ? t('todayNoData')
    : hasProvisionalData
      ? t('provisionalData')
      : null;
  const latestHour = hourly.data?.rows.reduce((latest, row) => {
    const hour = Date.parse(row.key);
    return (row.impressions > 0 || row.clicks > 0) && hour > latest ? hour : latest;
  }, -Infinity);
  const latestHourDate =
    hasHourlyRows && latestHour !== undefined && Number.isFinite(latestHour)
      ? new Date(latestHour)
      : undefined;
  const hourStatus = latestHourDate
    ? t.rich('latestGoogleDataHour', {
        time: chunks => <time dateTime={latestHourDate.toISOString()}>{chunks}</time>,
        dateTime: intl.dateTime(latestHourDate, {
          timeZone: timezone,
          month: 'short',
          day: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
          timeZoneName: 'short',
        }),
      })
    : null;

  const lastFinalDay =
    !includePreliminary && !daily.isPlaceholderData && !daily.error
      ? daily.data?.rows.reduce((last, row) => (row.key > last ? row.key : last), '')
      : undefined;
  const selectedPeriod = { startDate: startDay, endDate: endDay };
  const lastExpectedDay = endDay < googleToday ? endDay : googleToday;
  const previousPeriod =
    !isAllTime &&
    !includePreliminary &&
    config?.searchConsoleWebsiteId === websiteId &&
    !config.cloudMode
      ? getPreviousCalendarPeriod(selectedPeriod, lastExpectedDay)
      : undefined;
  const previous = useSearchConsoleQuery(
    {
      websiteId,
      startDate: previousPeriod ? parseISO(previousPeriod.startDate) : startDate,
      endDate: previousPeriod ? parseISO(previousPeriod.endDate) : endDate,
      dimension: 'date',
      limit: 1000,
    },
    { enabled: !!previousPeriod },
  );
  // Fetch the previous range alongside the current one, then compare the same number of days.
  const comparablePeriod =
    lastFinalDay && previousPeriod
      ? getPreviousCalendarPeriod(selectedPeriod, lastFinalDay)
      : undefined;
  const previousRows =
    comparablePeriod && !previous.error && !previous.isPlaceholderData
      ? previous.data?.rows.filter(
          ({ key }) => key >= comparablePeriod.startDate && key <= comparablePeriod.endDate,
        )
      : undefined;
  const loadingMetrics =
    loadingDaily || (!!comparablePeriod && (previous.isLoading || previous.isPlaceholderData));
  const dayStatus =
    lastFinalDay && lastFinalDay < lastExpectedDay
      ? t.rich('googleDataThrough', {
          time: chunks => <time dateTime={lastFinalDay}>{chunks}</time>,
          date: intl.dateTime(new Date(lastFinalDay), { dateStyle: 'medium', timeZone: 'UTC' }),
        })
      : null;

  const lastCheckedAt = Math.max(
    daily.lastCheckedAt ?? 0,
    (includePreliminary ? hourly.lastCheckedAt : undefined) ?? 0,
  );
  const lastChecked = lastCheckedAt ? new Date(lastCheckedAt) : undefined;

  const setupProblem = getSetupProblem(daily.error);
  // Cloud enforces the plan too; it wins if the dashboard's view of the plan is stale.
  const placeholder =
    daily.error?.code === 'subscription_required' ? (
      <UpgradePlaceholder />
    ) : (
      setupProblem && <SearchConsolePlaceholder problem={setupProblem} />
    );

  return (
    <Column gap>
      <Column gap={includePreliminary ? '2' : undefined}>
        <Row justifyContent="flex-end">
          <WebsiteDateFilter websiteId={websiteId} />
        </Row>
        {includePreliminary && (
          <Row
            role="status"
            alignItems="center"
            gap="2"
            wrap="wrap"
            className={hourlyStyles.status}
          >
            {hasProvisionalData ? (
              <Badge variant="gray" dot={false}>
                {todayStatus}
              </Badge>
            ) : (
              todayStatus
            )}
            {hourStatus && (
              <Text color="muted" size="sm">
                {hourStatus}
              </Text>
            )}
          </Row>
        )}
      </Column>
      {placeholder ||
        (!todayIsEmpty && (
          <>
            {(!includePreliminary || todayData?.rows.length !== 0) && (
              <LoadingPanel
                data={daily.data}
                isLoading={loadingMetrics}
                error={daily.error}
                keepLayout
              >
                <SearchConsoleMetrics
                  rows={loadingMetrics ? undefined : daily.data?.rows}
                  previousRows={previousRows?.length ? previousRows : undefined}
                  reserveComparisonSpace={!includePreliminary && !isAllTime && !config?.cloudMode}
                />
              </LoadingPanel>
            )}
            {includePreliminary ? (
              <Panel className={hourlyStyles.panel} aria-busy={hourly.isRefreshing || undefined}>
                <LoadingPanel isLoading={hourly.isLoading} minHeight="340px">
                  {hasHourlyRows ? (
                    <SearchConsoleHourlyChart data={hourly.data} timezone={timezone} />
                  ) : (
                    <Text color="muted">{t('googleHourlyDataUnavailable')}</Text>
                  )}
                </LoadingPanel>
              </Panel>
            ) : (
              <Panel minHeight="520px" aria-busy={daily.isRefreshing || undefined}>
                <LoadingPanel
                  data={daily.data}
                  isLoading={loadingDaily}
                  error={daily.error}
                  minHeight="400px"
                >
                  {daily.data && (
                    <SearchConsoleChart
                      rows={daily.data.rows}
                      minDate={startDate}
                      maxDate={endDate}
                      unit={unit}
                    />
                  )}
                </LoadingPanel>
              </Panel>
            )}
            <GridRow layout="two">
              <Panel>
                <Tabs>
                  <Heading as="h3" size="2xl">
                    {t('queryBreakdown')}
                  </Heading>
                  <TabList>
                    <Tab id="query">{t('queries')}</Tab>
                    <Tab id="page">{t('pages')}</Tab>
                  </TabList>
                  <TabPanel id="query">
                    <SearchConsoleTable websiteId={websiteId} {...range} dimension="query" />
                  </TabPanel>
                  <TabPanel id="page">
                    <SearchConsoleTable websiteId={websiteId} {...range} dimension="page" />
                  </TabPanel>
                </Tabs>
              </Panel>
              <Panel>
                <Tabs>
                  <Heading as="h3" size="2xl">
                    {tm(labels.audience)}
                  </Heading>
                  <TabList>
                    <Tab id="country">{t('countries')}</Tab>
                    <Tab id="device">{t('devices')}</Tab>
                  </TabList>
                  <TabPanel id="country">
                    <SearchConsoleTable websiteId={websiteId} {...range} dimension="country" />
                  </TabPanel>
                  <TabPanel id="device">
                    <SearchConsoleTable websiteId={websiteId} {...range} dimension="device" />
                  </TabPanel>
                </Tabs>
              </Panel>
            </GridRow>
          </>
        ))}
      {!placeholder && (dayStatus || lastChecked) && (
        <Row justifyContent="flex-end" gap="2" wrap="wrap">
          {dayStatus && (
            <Text color="muted" size="sm" role="status">
              {dayStatus}
            </Text>
          )}
          {lastChecked && (
            <Text color="muted" size="sm">
              {t.rich('lastChecked', {
                time: chunks => <time dateTime={lastChecked.toISOString()}>{chunks}</time>,
                dateTime: intl.dateTime(lastChecked, {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                  timeZone: timezone,
                }),
              })}
            </Text>
          )}
        </Row>
      )}
    </Column>
  );
}

function summarizeMetrics(rows: SearchConsoleRow[]) {
  const clicks = rows.reduce((sum, row) => sum + row.clicks, 0);
  const impressions = rows.reduce((sum, row) => sum + row.impressions, 0);
  // Google's average position is weighted by impressions.
  const position = impressions
    ? rows.reduce((sum, row) => sum + row.position * row.impressions, 0) / impressions
    : null;
  const ctr = impressions ? clicks / impressions : null;

  return { clicks, impressions, ctr, position };
}

function SearchConsoleMetrics({
  rows = [],
  previousRows,
  reserveComparisonSpace,
}: {
  rows?: SearchConsoleRow[];
  previousRows?: SearchConsoleRow[];
  reserveComparisonSpace: boolean;
}) {
  const t = useTranslations('searchConsole');
  const current = summarizeMetrics(rows);
  const previous = previousRows ? summarizeMetrics(previousRows) : undefined;
  const cards = [
    { key: 'clicks', label: t('clicks'), formatValue: formatLongNumber },
    { key: 'impressions', label: t('impressions'), formatValue: formatLongNumber },
    { key: 'ctr', label: t('ctr'), formatValue: (n: number) => `${(n * 100).toFixed(1)}%` },
    {
      key: 'position',
      label: t('averagePosition'),
      formatValue: (n: number) => (n ? n.toFixed(1) : '-'),
    },
  ] as const;

  return (
    <MetricsBar>
      {cards.map(({ key, label, formatValue }) => {
        const value = current[key];
        const baseline = previous?.[key];
        const change = value !== null && baseline != null ? value - baseline : undefined;

        return (
          <MetricCard
            key={key}
            value={value ?? 0}
            label={label}
            formatValue={formatValue}
            change={change}
            showChange={change !== undefined}
            reserveComparisonSpace={reserveComparisonSpace}
            reverseColors={key === 'position'}
          />
        );
      })}
    </MetricsBar>
  );
}

type SetupProblem = 'notConnected' | 'propertyNotSet' | 'reconnect';

/**
 * Setup problems need a configuration change. Other errors use the regular error display.
 */
function getSetupProblem(error?: SearchConsoleError | null): SetupProblem | null {
  switch (error?.code) {
    case 'not_connected':
      return 'notConnected';
    case 'property_not_set':
      return 'propertyNotSet';
    case 'authentication':
      return 'reconnect';
    default:
      return null;
  }
}

function SearchConsolePlaceholder({ problem }: { problem: SetupProblem }) {
  const t = useTranslations('searchConsole');
  const cloudMode = useConfig()?.cloudMode;

  return (
    <Panel>
      <EmptyPlaceholder
        icon={<Search />}
        title={t(problem)}
        description={t(cloudMode ? `${problem}Description` : 'selfHostedConnectionDescription')}
      >
        {cloudMode && (
          <Button variant="primary" onPress={() => window.open(INTEGRATIONS_URL, '_blank')}>
            {t('manageIntegrations')}
          </Button>
        )}
      </EmptyPlaceholder>
    </Panel>
  );
}
