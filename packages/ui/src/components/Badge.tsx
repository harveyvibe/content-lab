import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../lib/cn.js';

export const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-semibold transition-colors',
  {
    variants: {
      variant: {
        default:
          'border-cl-border bg-cl-surface-subtle text-cl-ink-secondary',
        accent:
          'border-cl-accent/25 bg-cl-accent-soft text-cl-accent-ink',
        warm:
          'border-cl-warm/25 bg-cl-warm-soft text-cl-warm',
        success:
          'border-cl-success/25 bg-cl-success-soft text-cl-success',
        warning:
          'border-cl-warning/25 bg-cl-warning-soft text-cl-warning',
        danger:
          'border-cl-danger/25 bg-cl-danger-soft text-cl-danger',
        outline:
          'border-cl-border-strong bg-transparent text-cl-ink-secondary',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}
