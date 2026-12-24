import { isSafeImageKey, resolveFoodImageUrl } from '@sappbite/contracts';

const LOCAL_CATEGORY_ASSET_MAP: ReadonlyArray<readonly [string, string]> = [
  ['salad-', '/assets/foods/salad.svg'],
  ['rolls-', '/assets/foods/rolls.svg'],
  ['dessert-', '/assets/foods/dessert.svg'],
  ['pasta-', '/assets/foods/pasta.svg'],
  ['noodles-', '/assets/foods/noodles.svg'],
  ['sandwich-', '/assets/foods/sandwich.svg'],
  ['cake-', '/assets/foods/cake.svg'],
  ['pureveg-', '/assets/foods/pureveg.svg'],
];

const EXTENSION_PATTERN = /\.[a-z0-9]{2,5}$/i;

export function resolveStorefrontFoodImageSrc(imageKey: string, apiBaseUrl: string): string {
  if (!isSafeImageKey(imageKey)) {
    return '';
  }

  // Uploaded images always carry an extension (e.g. food-<uuid>.webp)
  if (EXTENSION_PATTERN.test(imageKey)) {
    return resolveFoodImageUrl(imageKey, apiBaseUrl);
  }

  // Seeded catalog items map to local optimized food photography/illustrations
  for (const [prefix, assetPath] of LOCAL_CATEGORY_ASSET_MAP) {
    if (imageKey.startsWith(prefix)) {
      return assetPath;
    }
  }

  return resolveFoodImageUrl(imageKey, apiBaseUrl);
}
