const normalizeOrigin = (raw = '') => String(raw).trim().replace(/\/+$/, '');
const normalizeProtocol = (raw = '') => String(raw).trim().replace(/:\/?\/?$/, '') || 'https';
const normalizeDomain = (raw = '') =>
  String(raw)
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//i, '')
    .replace(/^\*?\./, '')
    .replace(/\/+$/, '');

const apiBaseUrl = normalizeOrigin(import.meta.env.VITE_API_BASE_URL || 'http://localhost:9000');
const wsUrl = normalizeOrigin(
  import.meta.env.VITE_WS_URL || import.meta.env.VITE_API_BASE_URL || 'http://localhost:9000'
);

export const CONFIG = {
  API_BASE_URL: apiBaseUrl,
  WS_URL: wsUrl,
  PROXY_PROTOCOL: normalizeProtocol(import.meta.env.VITE_PROXY_PROTOCOL || 'https'),
  PROXY_BASE_DOMAIN: normalizeDomain(import.meta.env.VITE_PROXY_BASE_DOMAIN || 'tvdeploy.rohantewari.dev'),
  CLERK_PUBLISHABLE_KEY: import.meta.env.VITE_CLERK_PUBLISHABLE_KEY || '',
};

/**
 * Generates the full hostname for a deployed site (e.g. 'quick-fox.tvdeploy.rohantewari.dev').
 */
export function getAppHost(subDomain) {
  if (!subDomain) return '';
  return `${subDomain}.${CONFIG.PROXY_BASE_DOMAIN}`;
}

/**
 * Generates the full website URL hosted through the R2 Reverse Proxy.
 * Example: 'quick-fox' -> 'https://quick-fox.tvdeploy.rohantewari.dev'
 */
export function getAppUrl(subDomain) {
  const host = getAppHost(subDomain);
  if (!host) return '';
  return `${CONFIG.PROXY_PROTOCOL}://${host}`;
}
