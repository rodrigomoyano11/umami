import { expect, test, vi } from 'vitest';
import { render, screen } from '@/test/render';
import { EventDataPivotTable } from './EventDataPivotTable';

const eventName = 'whatsapp_contact_requested';
const propertyKeys = [
  'guest_count',
  'booking_lead_days',
  'stay_nights',
  'step_duration_seconds',
  'estimate_amount',
  'code',
];
const propertyValues = Object.freeze(['1', '14.0000', '9.0000', '3.5100', '800000.0000', '0001']);
let mobile = false;

vi.mock('@/components/hooks', async importOriginal => ({
  ...(await importOriginal<typeof import('@/components/hooks')>()),
  useMobile: () => ({ isMobile: mobile }),
  useNavigation: () => ({ updateParams: () => '/' }),
  useEventDataPropertiesQuery: () => ({
    data: propertyKeys.map(propertyName => ({
      eventName,
      propertyName,
      dataType: propertyName === 'code' ? 1 : 2,
    })),
  }),
  useEventDataPivotQuery: () => ({
    data: {
      count: 1,
      pageSize: 25,
      data: [
        {
          eventId: 'example',
          sessionId: 'session',
          urlPath: '/booking/',
          createdAt: '2026-12-27T18:33:07Z',
          propertyKeys,
          propertyValues,
        },
      ],
    },
  }),
}));
vi.mock('@/components/common/Avatar', () => ({ Avatar: () => null }));
vi.mock('@/components/common/DateDistance', () => ({ DateDistance: () => null }));

test.each([true, false])(
  'renders typed event values without changing raw data (mobile=%s)',
  isMobile => {
    mobile = isMobile;
    render(<EventDataPivotTable websiteId="website" eventName={eventName} />);
    for (const text of ['1', '14', '9', '3,51', '$800.000', '0001']) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
  },
);
