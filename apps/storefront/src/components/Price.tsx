import { formatINR } from '@sappbite/contracts';

export interface PriceProps {
  paise: number;
  className?: string;
}

export function Price({ paise, className = '' }: PriceProps) {
  return <span className={`price-value ${className}`.trim()}>{formatINR(paise)}</span>;
}
