import * as React from 'react';
import { cn } from '../lib/cn';

export interface BrandMarkProps extends React.SVGProps<SVGSVGElement> {
  size?: number;
}

export function BrandMark({
  size = 32,
  className,
  ...props
}: BrandMarkProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      width={size}
      height={size}
      fill="none"
      aria-hidden="true"
      className={cn('shrink-0', className)}
      {...props}
    >
      <rect width="64" height="64" rx="14" fill="#121210" />
      <rect
        x="1.5"
        y="1.5"
        width="61"
        height="61"
        rx="12.5"
        stroke="#2C2B27"
        strokeWidth="1.5"
      />
      <rect x="14" y="34" width="7" height="16" rx="2" fill="#5C5952" />
      <rect x="25" y="26" width="7" height="24" rx="2" fill="#8C877D" />
      <rect x="36" y="14" width="7" height="36" rx="2" fill="#D63B1A" />
      <circle cx="49" cy="18" r="4" fill="#F5F4F0" />
    </svg>
  );
}
