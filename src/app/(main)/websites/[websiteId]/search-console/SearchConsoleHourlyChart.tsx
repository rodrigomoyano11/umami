import { Column, Row, StatusLight, Text } from '@umami/react-zen';
import { useFormatter, useTranslations } from 'next-intl';
import { useCallback, useId, useMemo } from 'react';
import type { SearchConsoleData } from '@/components/hooks';
import { useThemeColors } from '@/components/hooks';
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
  const { theme, colors } = useThemeColors();
  const captionId = useId();
  const statusId = useId();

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
  const max = Math.max(1, ...hours.flatMap(hour => [hour.clicks, hour.impressions]));
  const first = hours[0]?.time ?? 0;
  const duration = (hours.at(-1)?.time ?? first) - first;
  const x = (time: number) => (duration ? 55 + (660 * (time - first)) / duration : 385);
  const y = (value: number) => 220 - (200 * value) / max;
  return (
    <Column gap="4">
      <Column gap={hasHourStatus ? undefined : '2'}>
        <div id={statusId} role="status">
          {!hasHourStatus && <Text size="sm">{t('hourlyStatusNotReportedNotice')}</Text>}
        </div>
        <svg
          viewBox="0 0 740 260"
          width="100%"
          className={styles.plot}
          role="img"
          aria-label={t('hourlyChartLabel')}
          aria-describedby={chartDescriptionId}
        >
          {[0, Math.round(max / 2), max]
            .filter((v, i, a) => a.indexOf(v) === i)
            .map(v => (
              <g key={v}>
                <line x1={55} x2={715} y1={y(v)} y2={y(v)} stroke="currentColor" opacity={0.15} />
                <text x={47} y={y(v) + 5} fill="currentColor" textAnchor="end">
                  {intl.number(v)}
                </text>
              </g>
            ))}
          {hours
            .filter((_, i) => i % 4 === 0)
            .map(hour => (
              <text
                key={hour.time}
                x={x(hour.time)}
                y={249}
                fill="currentColor"
                textAnchor="middle"
              >
                {intl.dateTime(hour.time, {
                  timeZone: timezone,
                  hour: 'numeric',
                  minute: '2-digit',
                })}
              </text>
            ))}
          {series.map(({ key, label, color }) => (
            <g key={key} fill={color}>
              {plotHours.map((hour, i) => {
                const previous = plotHours[i - 1];
                if (hour[key] == null) return null;
                const px = x(hour.time),
                  py = y(hour[key]);
                return (
                  <g key={hour.time}>
                    {previous?.[key] != null && (
                      <line
                        x1={x(previous.time)}
                        y1={y(previous[key])}
                        x2={px}
                        y2={py}
                        stroke={color}
                        strokeWidth={2}
                        strokeDasharray={hour.provisional ? '5 4' : undefined}
                      />
                    )}
                    <title>
                      {formatHour(hour.time)} · {label} {intl.number(hour[key])}
                    </title>
                    {hour.provisional ? (
                      <rect
                        x={px - 4}
                        y={py - 4}
                        width={8}
                        height={8}
                        transform={`rotate(45 ${px} ${py})`}
                      />
                    ) : (
                      <circle cx={px} cy={py} r={3} />
                    )}
                  </g>
                );
              })}
            </g>
          ))}
        </svg>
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
