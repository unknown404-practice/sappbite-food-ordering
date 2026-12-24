import type { ReactNode } from 'react';

export type BadgeVariant = 'default' | 'accent' | 'success' | 'danger' | 'warning';

export interface BadgeProps {
  variant?: BadgeVariant;
  className?: string;
  children: ReactNode;
}

export function Badge({ variant = 'default', className = '', children }: BadgeProps) {
  const variantClass = variant === 'default' ? '' : `badge-${variant}`;
  return <span className={`badge ${variantClass} ${className}`.trim()}>{children}</span>;
}
