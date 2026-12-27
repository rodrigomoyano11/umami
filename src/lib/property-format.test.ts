import { describe, expect, test } from 'vitest';
import { DATA_TYPE } from './constants';
import {
  formatPropertyNumber,
  formatPropertyValue,
  formatStoredProperty,
  propertyTypes,
} from './property-format';

describe('property display', () => {
  test.each([
    ['guest_count', '1', '1'],
    ['guest_count', '5.0000', '5'],
    ['booking_lead_days', '14.0000', '14'],
    ['stay_nights', '9.0000', '9'],
    ['guest_count', '2.5000', '2,5'],
    ['step_duration_seconds', '3.5100', '3,51'],
    ['step_duration_seconds', '0.1299', '0,13'],
    ['estimate_amount', '800000.0000', '$800.000'],
    ['previous_amount', '12345.6700', '$12.345,67'],
    ['new_amount', '0.0000', '$0'],
    ['future_metric', '-12.3400', '-12,34'],
    ['future_metric', '999999999999999.1234', '999.999.999.999.999,1234'],
    ['future_metric', '0.0001', '0,0001'],
    ['estimate_amount', '', ''],
    ['estimate_amount', 'unknown', 'unknown'],
  ])('%s %s', (key, value, expected) => {
    expect(formatPropertyValue(key, value, DATA_TYPE.number)).toBe(expected);
    expect(
      formatStoredProperty({ dataKey: key, numberValue: value, dataType: DATA_TYPE.number }),
    ).toBe(expected);
  });
  test('retains non-numeric values and normalizes only legacy guest labels', () => {
    expect(formatPropertyValue('guest_count', '5.0000')).toBe('5');
    expect(formatPropertyValue('guest_count', '1 persona', 1)).toBe('1');
    expect(formatPropertyValue('guest_count', '5 personas', 1)).toBe('5');
    expect(formatPropertyValue('guest_count', '5 personas más', 1)).toBe('5 personas más');
    for (const v of ['2027-01-10', 'false', '001.0000', '[1,2]']) {
      expect(formatPropertyValue('other', v, 1)).toBe(v);
    }
  });
  test('keeps unknown or mixed metadata unformatted and preserves the source', () => {
    const fields = [2, 1, 2].map(dataType => ({ propertyName: 'id', dataType }));
    const types = propertyTypes([...fields, { propertyName: 'avg', dataType: 2 }]);
    expect(formatPropertyValue('id', '012.0000', types.get('id'))).toBe('012.0000');
    expect(formatPropertyValue('id', '012.0000', types.get('missing'))).toBe('012.0000');
    expect(types.get('avg')).toBe(2);
    const row = Object.freeze({ dataKey: 'stay_nights', stringValue: '9.0000', dataType: 2 });
    expect(formatStoredProperty(row)).toBe('9');
    expect(row.stringValue).toBe('9.0000');
    expect(formatPropertyNumber('stay_nights', 2.25)).toBe('2,25');
  });
});
