import { useSpring, useTransform } from 'motion/react';
import { useEffect } from 'react';
import { AnimatedDiv } from '@/components/common/AnimatedDiv';
import { formatLongNumber } from '@/lib/format';

export function AnimatedNumber({
  value,
  animate,
  formatValue = formatLongNumber,
}: {
  value: number;
  animate: boolean;
  formatValue?: (value: number) => string;
}) {
  const spring = useSpring(0, { stiffness: 170, damping: 26 });
  const text = useTransform(spring, number => formatValue(number));

  useEffect(() => {
    if (animate) spring.set(value);
    else spring.jump(value);
  }, [animate, spring, value]);

  return (
    <AnimatedDiv title={String(value)} style={{ fontVariantNumeric: 'tabular-nums' }}>
      {animate ? text : formatValue(value)}
    </AnimatedDiv>
  );
}
