'use client';

import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../lib/cn';

export const buttonVariants = cva(
  'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl text-xs font-semibold transition-[transform,background-color,border-color,color,opacity] duration-150 ease-[var(--cl-ease-out)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cl-accent/40 disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        primary:
          'bg-cl-accent text-white hover:bg-cl-accent-hover',
        secondary:
          'bg-cl-surface-subtle text-cl-ink border border-cl-border hover:border-cl-border-strong',
        outline:
          'border border-cl-border bg-cl-surface text-cl-ink-secondary hover:border-cl-border-strong hover:text-cl-ink',
        ghost:
          'text-cl-ink-secondary hover:bg-cl-surface-subtle hover:text-cl-ink',
        soft:
          'bg-cl-accent-soft text-cl-accent-ink hover:opacity-90',
        warm:
          'bg-cl-warm text-white hover:opacity-95',
        danger:
          'bg-cl-danger text-white hover:opacity-95',
      },
      size: {
        sm: 'h-8 px-3 text-xs',
        md: 'h-9 px-3.5 text-xs',
        lg: 'h-11 px-5 text-sm',
        icon: 'h-9 w-9 p-0',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'md',
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, type = 'button', ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  ),
);
Button.displayName = 'Button';
