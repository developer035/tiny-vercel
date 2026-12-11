/**
 * Normalizes a GitHub repository URL to lowercase canonical form (`https://github.com/owner/repo`),
 * or returns null when the URL does not identify a valid GitHub repository.
 */
function normalizeGithubUrl(rawUrl) {
    try {
        const parsed = new URL(String(rawUrl).trim());
        const host = parsed.hostname.toLowerCase();
        if (host !== 'github.com' && host !== 'www.github.com') {
            return null;
        }
        const segments = parsed.pathname.split('/').filter(Boolean);
        if (segments.length < 2) {
            return null;
        }
        const owner = segments[0].toLowerCase();
        const repo = segments[1].replace(/\.git$/i, '').toLowerCase();
        if (!owner || !repo) {
            return null;
        }
        return `https://github.com/${owner}/${repo}`;
    } catch {
        return null;
    }
}

/**
 * Normalizes a user-supplied subdomain string into lowercase hyphen-separated characters.
 */
function normalizeSubDomain(raw) {
    if (!raw || typeof raw !== 'string') return '';
    return raw
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 63)
        .replace(/-+$/g, '');
}

/**
 * Normalizes a wildcard or base proxy domain (strips protocol, leading "*." or ".", and trailing slashes).
 */
function normalizeBaseDomain(raw) {
    if (!raw || typeof raw !== 'string') return '';
    return raw
        .trim()
        .toLowerCase()
        .replace(/^https?:\/\//i, '')
        .replace(/^\*?\./, '')
        .replace(/\/+$/, '');
}

/**
 * Builds the public deployment URL for a project's subdomain using configured proxy settings.
 */
function buildProxyUrl(subDomain, { protocol = 'https', baseDomain = 'tvdeploy.rohantewari.dev' } = {}) {
    if (!subDomain) return '';
    const cleanProtocol = String(protocol || 'https').trim().replace(/:\/?\/?$/, '') || 'https';
    const cleanDomain = normalizeBaseDomain(baseDomain) || 'tvdeploy.rohantewari.dev';
    return `${cleanProtocol}://${subDomain}.${cleanDomain}`;
}

module.exports = {
    normalizeGithubUrl,
    normalizeSubDomain,
    normalizeBaseDomain,
    buildProxyUrl,
};
