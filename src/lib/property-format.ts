import { DATA_TYPE } from './constants';
import { getDisplayValue, type StoredDataValue } from './data';

const amounts = new Set(['estimate_amount', 'previous_amount', 'new_amount']);
const decimal = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 4 });
const seconds = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 });

// Keep database decimals as strings until Intl formats them, including DECIMAL(19,4).
export function formatPropertyNumber(key: string, value: number | string): string {
  const raw = String(value);
  if (!/^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(raw) || !Number.isFinite(Number(raw))) return raw;
  const formatter = key === 'step_duration_seconds' ? seconds : decimal;
  const formatted = formatter.format(raw as `${number}`);
  return amounts.has(key) ? `$${formatted}` : formatted;
}

export function formatPropertyValue(key: string, value: string, type?: number): string {
  if (key === 'guest_count') {
    // Earlier submit_form events included the unit in the text.
    const legacy = /^(\d+) personas?$/.exec(value);
    if (legacy) return legacy[1];
    if (/^\d+\.0+$/.test(value)) return formatPropertyNumber(key, value);
  }
  return type === DATA_TYPE.number ? formatPropertyNumber(key, value) : value;
}

export function formatStoredProperty(row: StoredDataValue & { dataKey: string }) {
  const value =
    row.dataType === DATA_TYPE.number
      ? String(row.numberValue ?? row.stringValue ?? '')
      : getDisplayValue(row);
  return formatPropertyValue(row.dataKey, value, row.dataType);
}

// Pivot cells contain strings. Only format columns whose metadata confirms a numeric type.
export function propertyTypes(fields: { propertyName: string; dataType: number }[]) {
  const types = new Map<string, number | undefined>();
  for (const { propertyName, dataType } of fields) {
    const mixed = types.has(propertyName) && types.get(propertyName) !== dataType;
    types.set(propertyName, mixed ? undefined : dataType);
  }
  return types;
}
