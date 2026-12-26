export interface SappBiteMarkProps {
  size?: number;
  variant?: 'plain' | 'badge';
  className?: string;
}

export function SappBiteMark({ size = 30, variant = 'plain', className = '' }: SappBiteMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={`sappbite-logo-mark ${className}`.trim()}
    >
      {variant === 'badge' ? <rect width="64" height="64" rx="14" fill="#FCEFE0" /> : null}
      <path
        d="M13 33H51C51 43.4934 42.4934 52 32 52C21.5066 52 13 43.4934 13 33Z"
        fill="#FF6B00"
        stroke="#0B192C"
        strokeWidth="3.5"
        strokeLinejoin="round"
      />
      <path
        d="M18.5 35.5C20.2 42 25.5 46.5 32 46.5C38.5 46.5 43.8 42 45.5 35.5"
        stroke="#FFFFFF"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <path
        d="M22.5 21.5L29.5 28.5L44 14"
        stroke="#0B192C"
        strokeWidth="7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M22.5 21.5L29.5 28.5L44 14"
        stroke="#FF6B00"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
