'use client';

import NumberFlow, { type Format } from '@number-flow/react';
import { cn } from '../lib/cn';

export interface AnimatedNumberProps {
  value: number;
  prefix?: string;
  suffix?: string;
  format?: Format;
  className?: string;
  willChange?: boolean;
}

export function AnimatedNumber({
  value,
  prefix,
  suffix,
  format,
  className,
  willChange = false,
}: AnimatedNumberProps) {
  return (
    <NumberFlow
      value={value}
      prefix={prefix}
      suffix={suffix}
      format={format}
      willChange={willChange}
      respectMotionPreference
      className={cn('tabular-nums', className)}
    />
  );
}
