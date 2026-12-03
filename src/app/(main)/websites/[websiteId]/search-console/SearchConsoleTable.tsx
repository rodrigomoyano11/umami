import { DataColumn, DataTable, Row, Text } from '@umami/react-zen';
import { useTranslations } from 'next-intl';
import { Empty } from '@/components/common/Empty';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import { TypeIcon } from '@/components/common/TypeIcon';
import {
  type SearchConsoleDimension,
  type SearchConsoleRow,
  useFormat,
  useMessages,
  useSearchConsoleQuery,
} from '@/components/hooks';
import { useReducedMotion } from '@/components/hooks/useReducedMotion';
import { AnimatedNumber } from '@/components/metrics/AnimatedNumber';
import { toAlpha2 } from '@/lib/country-codes';

export interface SearchConsoleTableProps {
  websiteId: string;
  startDate: Date;
  endDate: Date;
  dimension: Exclude<SearchConsoleDimension, 'date'>;
  limit?: number;
  includePreliminary?: boolean;
}

export function SearchConsoleTable({
  websiteId,
  startDate,
  endDate,
  dimension,
  limit = 20,
  includePreliminary,
}: SearchConsoleTableProps) {
  const t = useTranslations('searchConsole');
  const animate = !useReducedMotion();
  const { data, isLoading, error } = useSearchConsoleQuery({
    websiteId,
    startDate,
    endDate,
    dimension,
    limit,
    includePreliminary,
  });

  return (
    <LoadingPanel data={data} isLoading={isLoading} error={error} minHeight="300px" keepLayout>
      {data?.rows?.length === 0 && <Empty />}
      {data?.rows?.length > 0 && (
        <DataTable data={data.rows}>
          {/* The header and each row are separate grids, so every column needs a size that does not
              depend on its contents, or the columns drift out of line. */}
          <DataColumn id="key" label={t(dimension)} width="minmax(120px, 1fr)">
            {(row: SearchConsoleRow) => <DimensionLabel dimension={dimension} value={row.key} />}
          </DataColumn>
          <DataColumn id="clicks" label={t('clicks')} align="end" width="90px">
            {(row: SearchConsoleRow) => <AnimatedNumber value={row.clicks} animate={animate} />}
          </DataColumn>
          <DataColumn id="impressions" label={t('impressions')} align="end" width="110px">
            {(row: SearchConsoleRow) => (
              <AnimatedNumber value={row.impressions} animate={animate} />
            )}
          </DataColumn>
          <DataColumn id="ctr" label={t('ctr')} align="end" width="80px">
            {(row: SearchConsoleRow) => (
              <AnimatedNumber
                value={row.ctr}
                animate={animate}
                formatValue={value => `${(value * 100).toFixed(1)}%`}
              />
            )}
          </DataColumn>
          <DataColumn id="position" label={t('position')} align="end" width="90px">
            {(row: SearchConsoleRow) => (
              <AnimatedNumber
                value={row.position}
                animate={animate}
                formatValue={value => value.toFixed(1)}
              />
            )}
          </DataColumn>
        </DataTable>
      )}
    </LoadingPanel>
  );
}

function DimensionLabel({
  dimension,
  value,
}: {
  dimension: SearchConsoleTableProps['dimension'];
  value: string;
}) {
  const { formatValue } = useFormat();
  const { t, labels } = useMessages();

  switch (dimension) {
    case 'page': {
      // Google reports full URLs; the path is what distinguishes pages within one website.
      let url: URL | undefined;
      try {
        url = new URL(value);
      } catch {}
      const isWebUrl = url?.protocol === 'https:' || url?.protocol === 'http:';

      // The anchor is inline, so truncation needs a block that is bounded by the cell's width.
      return (
        <Row overflow="hidden" minWidth="0" width="100%">
          <Text truncate title={value} style={{ maxWidth: '100%' }}>
            {isWebUrl ? (
              <a href={url.href} target="_blank" rel="noopener noreferrer">
                {url.pathname}
                {url.search}
              </a>
            ) : (
              value
            )}
          </Text>
        </Row>
      );
    }
    case 'country': {
      // Google reports ISO alpha-3 codes ("usa"); Umami's names and flags use alpha-2.
      const code = toAlpha2(value);

      return (
        <TypeIcon type="country" value={code || 'unknown'}>
          <Text truncate>{code ? formatValue(code, 'country') : t(labels.unknown)}</Text>
        </TypeIcon>
      );
    }
    case 'device': {
      const device = value.toLowerCase();

      return (
        <TypeIcon type="device" value={device}>
          <Text truncate>{formatValue(device, 'device')}</Text>
        </TypeIcon>
      );
    }
    default:
      return (
        <Row overflow="hidden" minWidth="0" width="100%">
          <Text truncate title={value} style={{ maxWidth: '100%' }}>
            {value}
          </Text>
        </Row>
      );
  }
}
