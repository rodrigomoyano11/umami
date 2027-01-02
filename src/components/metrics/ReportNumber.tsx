import { formatLongNumber } from '@/lib/format';

export function ReportNumber({
  value,
  formatValue = formatLongNumber,
}: {
  value: number;
  formatValue?: (value: number) => string;
}) {
  return (
    <span title={String(value)} style={{ fontVariantNumeric: 'tabular-nums' }}>
      {formatValue(value)}
    </span>
  );
}
