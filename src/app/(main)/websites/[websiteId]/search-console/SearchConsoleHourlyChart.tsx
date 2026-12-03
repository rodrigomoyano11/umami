import { Column, Row, StatusLight, Text, useTheme } from '@umami/react-zen';
import type { ChartData, ChartOptions } from 'chart.js';
import { useFormatter, useTranslations } from 'next-intl';
import { useCallback, useId, useMemo } from 'react';
import { Chart } from '@/components/charts/Chart';
import type { SearchConsoleData } from '@/components/hooks';
import { useReducedMotion } from '@/components/hooks/useReducedMotion';
import { getThemeColors } from '@/lib/colors';
import styles from './SearchConsoleHourlyChart.module.css';

const HOUR = 60 * 60 * 1000;

export function SearchConsoleHourlyChart({
  data,
  timezone,
}: {
  data: SearchConsoleData;
  timezone: string;
}) {
  const t = useTranslations('searchConsole');
  const intl = useFormatter();
  const { theme } = useTheme();
  const reducedMotion = useReducedMotion();
  const captionId = useId();
  const statusId = useId();
  const { colors } = useMemo(() => getThemeColors(theme), [theme]);
  const axisColor = theme === 'dark' ? '#a3a3a3' : '#525252';
  const cutoff = Date.parse(data.firstIncompleteHour ?? '');
  const hasHourStatus = Number.isFinite(cutoff);
  const hours = useMemo(
    () =>
      data.rows
        .map(({ key, clicks, impressions }) => {
          const time = Date.parse(key);
          return { time, clicks, impressions, provisional: time >= cutoff };
        })
        .filter(({ time }) => Number.isFinite(time))
        .sort((a, b) => a.time - b.time),
    [cutoff, data.rows],
  );
  const hasProvisionalHours = hours.some(({ provisional }) => provisional);
  const chartDescriptionId = !hasHourStatus
    ? statusId
    : hasProvisionalHours
      ? captionId
      : undefined;
  const plotHours = useMemo(
    () =>
      hours.flatMap((hour, index) => {
        const previous = hours[index - 1];

        if (previous && hour.time - previous.time > HOUR) {
          // A null point breaks the plotted line without creating a row in the data table.
          return [
            { time: previous.time + HOUR, clicks: null, impressions: null, provisional: false },
            hour,
          ];
        }

        return [hour];
      }),
    [hours],
  );
  const series = useMemo(
    () => [
      { key: 'clicks' as const, label: t('clicks'), color: axisColor },
      { key: 'impressions' as const, label: t('impressions'), color: colors.theme.primary },
    ],
    [axisColor, colors, t],
  );
  const chartData: ChartData<'line', { x: number; y: number | null }[]> = useMemo(
    () => ({
      datasets: series.map(({ key, label, color }) => ({
        label,
        data: plotHours.map(hour => ({ x: hour.time, y: hour[key] })),
        borderColor: color,
        backgroundColor: color,
        borderWidth: 2,
        pointRadius: plotHours.map(({ provisional }) => (provisional ? 4 : 3)),
        pointStyle: plotHours.map(({ provisional }) => (provisional ? 'rectRot' : 'circle')),
        pointHitRadius: 8,
        spanGaps: false,
        segment: {
          borderDash: ({ p1DataIndex }) =>
            plotHours[p1DataIndex]?.provisional ? [5, 4] : undefined,
        },
      })),
    }),
    [plotHours, series],
  );
  const formatHour = useCallback(
    (time: number) =>
      intl.dateTime(time, {
        timeZone: timezone,
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        timeZoneName: 'short',
      }),
    [intl, timezone],
  );
  const chartOptions: ChartOptions = useMemo(() => {
    const padding = hours.length === 1 ? HOUR : 0;

    return {
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            title: items => {
              const hour = plotHours[items[0]?.dataIndex];

              if (!hour) return '';

              const time = formatHour(hour.time);

              return hour.provisional ? `${time} · ${t('provisionalHour')}` : time;
            },
          },
        },
      },
      scales: {
        x: {
          type: 'linear',
          min: hours.length ? hours[0].time - padding : undefined,
          max: hours.length ? hours.at(-1).time + padding : undefined,
          offset: true,
          grid: { display: false },
          border: { color: colors.chart.line },
          ticks: {
            stepSize: HOUR,
            maxTicksLimit: 8,
            maxRotation: 0,
            color: axisColor,
            callback: time =>
              intl.dateTime(Number(time), {
                timeZone: timezone,
                hour: 'numeric',
                minute: '2-digit',
              }),
          },
        },
        y: {
          beginAtZero: true,
          grid: { color: colors.chart.line },
          border: { color: colors.chart.line },
          ticks: { precision: 0, color: axisColor },
        },
      },
    };
  }, [axisColor, colors, formatHour, hours, intl, plotHours, t, timezone]);

  return (
    <Column gap="4">
      <Column gap={hasHourStatus ? undefined : '2'}>
        <div id={statusId} role="status">
          {!hasHourStatus && <Text size="sm">{t('hourlyStatusNotReportedNotice')}</Text>}
        </div>
        <Chart
          role="img"
          aria-label={t('hourlyChartLabel')}
          aria-describedby={chartDescriptionId}
          type="line"
          chartData={chartData}
          chartOptions={chartOptions}
          animationDuration={reducedMotion ? 0 : undefined}
          showLegend={false}
          className={styles.plot}
        />
      </Column>
      <Row gap="4" wrap="wrap" justifyContent="center" alignItems="center">
        {series.map(({ key, label, color }) => (
          <StatusLight key={key} color={color}>
            <Text size="sm">{label}</Text>
          </StatusLight>
        ))}
        {hasProvisionalHours && (
          <Text id={captionId} size="sm" color="muted">
            {t('provisionalChartLegend')}
          </Text>
        )}
      </Row>
      <details className={styles.details}>
        <summary>{t('hourlyTable')}</summary>
        <table className={styles.table} aria-label={t('hourlyTable')}>
          <thead>
            <tr>
              <th scope="col">{t('hour')}</th>
              <th scope="col">{t('clicks')}</th>
              <th scope="col">{t('impressions')}</th>
              <th scope="col">{t('hourStatus')}</th>
            </tr>
          </thead>
          <tbody>
            {hours.map(({ time, clicks, impressions, provisional }) => (
              <tr key={time}>
                <th scope="row">
                  <time dateTime={new Date(time).toISOString()}>{formatHour(time)}</time>
                </th>
                <td>{intl.number(clicks)}</td>
                <td>{intl.number(impressions)}</td>
                <td>
                  {t(
                    hasHourStatus
                      ? provisional
                        ? 'provisionalHour'
                        : 'finalHour'
                      : 'hourStatusNotReported',
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </Column>
  );
}
