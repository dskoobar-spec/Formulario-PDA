/**
 * Resolves public asset URLs safely across both root hosting ("/")
 * and subpath static deployments such as GitHub Pages ("/Iss-Tarifas/").
 */
export function resolvePublicAssetUrl(url: string | null | undefined, fallback = ''): string {
  const raw = (url || fallback || '').trim();
  if (!raw) return '';
  if (
    raw.startsWith('data:') ||
    raw.startsWith('blob:') ||
    raw.startsWith('http://') ||
    raw.startsWith('https://') ||
    raw.startsWith('/api/')
  ) {
    return raw;
  }

  const base = (import.meta.env?.BASE_URL || './').replace(/\/?$/, '/');
  if (raw.startsWith('/')) {
    return `${base}${raw.slice(1)}`;
  }
  return raw;
}
