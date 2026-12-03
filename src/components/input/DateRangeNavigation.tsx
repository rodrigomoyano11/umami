import { Button, Icon, Row } from '@umami/react-zen';
import { useMessages } from '@/components/hooks';
import { ChevronRight } from '@/components/icons';

export function DateRangeNavigation({
  onIncrement,
  disableForward,
}: {
  onIncrement: (increment: -1 | 1) => void;
  disableForward: boolean;
}) {
  const { t, labels } = useMessages();

  return (
    <Row gap="1">
      <Button
        aria-label={t(labels.previousPeriod)}
        onPress={() => onIncrement(-1)}
        variant="outline"
      >
        <Icon rotate={180} aria-hidden="true">
          <ChevronRight />
        </Icon>
      </Button>
      <Button
        aria-label={t(labels.nextPeriod)}
        onPress={() => onIncrement(1)}
        variant="outline"
        isDisabled={disableForward}
      >
        <Icon aria-hidden="true">
          <ChevronRight />
        </Icon>
      </Button>
    </Row>
  );
}
