import { resolveCatalogFoodImageSrc } from '@sappbite/contracts';

export function resolveStorefrontFoodImageSrc(imageKey: string, apiBaseUrl: string): string {
  return resolveCatalogFoodImageSrc(imageKey, apiBaseUrl);
}
