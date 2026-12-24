import { useState } from 'react';
import { API_BASE_URL } from '../lib/env';
import { resolveStorefrontFoodImageSrc } from '../lib/food-assets';

export interface FoodImageProps {
  imageKey: string;
  alt: string;
  className?: string;
  width?: number;
  height?: number;
}

export function FoodImage({
  imageKey,
  alt,
  className = '',
  width = 400,
  height = 300,
}: FoodImageProps) {
  const src = resolveStorefrontFoodImageSrc(imageKey, API_BASE_URL);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const hasError = !src || failedSrc === src;

  return (
    <div className={`food-image-frame ${className}`.trim()}>
      {hasError ? (
        <div className="food-image-fallback" role="img" aria-label={alt}>
          <svg
            width="40"
            height="40"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            aria-hidden="true"
          >
            <path d="M4 11h16a1 1 0 0 1 1 1v1a7 7 0 0 1-7 7h-4a7 7 0 0 1-7-7v-1a1 1 0 0 1 1-1Z" />
            <path d="M8 7c0-1.5 1-2.5 1-4M12 7c0-1.5 1-2.5 1-4M16 7c0-1.5 1-2.5 1-4" />
          </svg>
          <span>Image unavailable</span>
        </div>
      ) : (
        <img
          src={src}
          alt={alt}
          width={width}
          height={height}
          loading="lazy"
          decoding="async"
          className="food-image-el"
          onError={() => setFailedSrc(src)}
        />
      )}
    </div>
  );
}
