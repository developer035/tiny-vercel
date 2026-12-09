const fs = require('fs');
const path = require('path');
const env = require('../../config/env');
const AppError = require('../../shared/errors/app-error');

let octokitModulePromise = null;
let cachedAppConfigKey = null;
let cachedAppInstance = null;
let cachedInstallUrl = '';

function getOctokitModule() {
    if (!octokitModulePromise) {
        octokitModulePromise = import('octokit');
    }
    return octokitModulePromise;
}

/**
 * Resolves the GitHub App PEM private key from inline env string or file path.
 */
function resolvePrivateKey() {
    const inlineKey = env.github.privateKey || process.env.GITHUB_APP_PRIVATE_KEY || '';
    if (inlineKey) {
        const normalized = inlineKey.trim().replace(/\\n/g, '\n');
        if (normalized.includes('BEGIN') && normalized.includes('PRIVATE KEY')) {
            return normalized;
        }
    }

    const keyPath = env.github.privateKeyPath || process.env.GITHUB_APP_PRIVATE_KEY_PATH || '';
    if (!keyPath) return '';

    const candidates = [path.resolve(keyPath), path.resolve(env.rootDir, keyPath)];
    const found = candidates.find((candidate) => fs.existsSync(candidate));
    if (!found) return '';

    try {
        return fs.readFileSync(found, 'utf-8');
    } catch {
        return '';
    }
}

/**
 * Checks whether minimum GitHub App credentials (App ID + private key) are configured.
 */
function isGithubConfigured() {
    const appId = env.github.appId || process.env.GITHUB_APP_ID || '';
    return Boolean(appId && resolvePrivateKey());
}

/**
 * Normalizes a GitHub App name or URL into a clean lowercase URL slug.
 */
function normalizeAppSlug(raw) {
    if (!raw || typeof raw !== 'string') return '';
    const trimmed = raw
        .trim()
        .replace(/^https?:\/\/github\.com\/apps\//i, '')
        .replace(/\/+$/, '');
    return trimmed
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-+|-+$/g, '');
}

/**
 * Resolves the authoritative GitHub App installation URL via Octokit `GET /app` (cached),
 * falling back to normalized `GITHUB_APP_SLUG` if GitHub metadata is unavailable.
 */
async function resolveAppInstallUrl() {
    if (cachedInstallUrl) {
        return cachedInstallUrl;
    }

    if (isGithubConfigured()) {
        try {
            const app = await getGithubApp();
            const url = await app.getInstallationUrl();
            if (url) {
                cachedInstallUrl = url;
                return cachedInstallUrl;
            }
        } catch {
            // Fall through to normalized GITHUB_APP_SLUG
        }
    }

    const normalizedSlug = normalizeAppSlug(env.github.appSlug || process.env.GITHUB_APP_SLUG || '');
    if (!normalizedSlug) return '';
    return `https://github.com/apps/${encodeURIComponent(normalizedSlug)}/installations/new`;
}

/**
 * Builds the GitHub OAuth authorization URL when clientId is configured.
 */
function getOAuthAuthorizeUrl(redirectUri) {
    const clientId = (env.github.clientId || process.env.GITHUB_APP_CLIENT_ID || '').trim();
    if (!clientId) return '';
    const params = new URLSearchParams({
        client_id: clientId,
        ...(redirectUri ? { redirect_uri: redirectUri } : {}),
    });
    return `https://github.com/login/oauth/authorize?${params.toString()}`;
}

/**
 * Lazily constructs and caches the singleton Octokit `App` instance.
 */
async function getGithubApp() {
    const appId = (env.github.appId || process.env.GITHUB_APP_ID || '').trim();
    const privateKey = resolvePrivateKey();
    const clientId = (env.github.clientId || process.env.GITHUB_APP_CLIENT_ID || '').trim();
    const clientSecret = (env.github.clientSecret || process.env.GITHUB_APP_CLIENT_SECRET || '').trim();

    if (!appId || !privateKey) {
        throw new AppError(
            503,
            'GitHub App is not configured on this server (GITHUB_APP_ID or private key missing)'
        );
    }

    const configKey = `${appId}:${clientId}:${privateKey.slice(0, 40)}:${privateKey.length}`;
    if (cachedAppInstance && cachedAppConfigKey === configKey) {
        return cachedAppInstance;
    }

    const { App } = await getOctokitModule();
    cachedAppInstance = new App({
        appId,
        privateKey,
        ...(clientId && clientSecret ? { oauth: { clientId, clientSecret } } : {}),
        log: {
            debug: () => {},
            info: () => {},
            warn: (...args) => console.warn('[Octokit]', ...args),
            error: (...args) => console.error('[Octokit]', ...args),
        },
    });
    cachedAppConfigKey = configKey;
    return cachedAppInstance;
}

/**
 * Translates Octokit HTTP/rate-limit errors into structured AppError responses.
 */
function mapOctokitError(err, fallbackMessage = 'GitHub API request failed') {
    if (err instanceof AppError) {
        throw err;
    }

    const status = err?.status || err?.response?.status;
    const headers = err?.response?.headers || {};
    const rateRemaining = headers['x-ratelimit-remaining'];
    const rateReset = headers['x-ratelimit-reset'];

    if ((status === 403 || status === 429) && rateRemaining === '0') {
        const resetTime = rateReset
            ? new Date(Number(rateReset) * 1000).toLocaleTimeString('en-US', { hour12: false })
            : 'shortly';
        throw new AppError(429, `GitHub API rate limit exceeded. Try again after ${resetTime}.`);
    }

    if (status === 401) {
        throw new AppError(403, 'GitHub authorization is invalid or expired. Please re-authorize GitHub.');
    }

    if (status === 404) {
        throw new AppError(404, fallbackMessage);
    }

    if (status === 403) {
        throw new AppError(403, fallbackMessage || 'GitHub App lacks permission to access this resource.');
    }

    throw new AppError(502, err?.message ? `GitHub API error: ${err.message}` : fallbackMessage);
}

/**
 * Exchanges a GitHub App OAuth `code` for an authenticated user Octokit and lists accessible installations.
 */
async function listInstallationsForOAuthCode(code) {
    const app = await getGithubApp();
    if (!app.oauth) {
        throw new AppError(
            503,
            'GitHub OAuth is not configured on this server (GITHUB_APP_CLIENT_ID / GITHUB_APP_CLIENT_SECRET missing)'
        );
    }

    try {
        const userOctokit = await app.oauth.getUserOctokit({ code });
        const installations = await userOctokit.paginate('GET /user/installations', { per_page: 100 });
        return installations.map((inst) => ({
            installationId: String(inst.id),
            accountId: inst.account ? String(inst.account.id) : null,
            accountLogin: inst.account?.login || null,
        }));
    } catch (err) {
        return mapOctokitError(err, 'Failed to verify GitHub OAuth code');
    }
}

/**
 * Lists GitHub App installations accessible to an existing user OAuth token (e.g. from Clerk GitHub login).
 */
async function listInstallationsForUserToken(userOAuthToken) {
    const { Octokit } = await getOctokitModule();
    const userOctokit = new Octokit({ auth: userOAuthToken });
    try {
        const installations = await userOctokit.paginate('GET /user/installations', { per_page: 100 });
        return installations.map((inst) => ({
            installationId: String(inst.id),
            accountId: inst.account ? String(inst.account.id) : null,
            accountLogin: inst.account?.login || null,
        }));
    } catch (err) {
        return mapOctokitError(err, 'Failed to list GitHub installations for user');
    }
}

/**
 * Fetches installation metadata using App JWT credentials.
 */
async function getInstallationById(installationId) {
    const app = await getGithubApp();
    try {
        const { data } = await app.octokit.rest.apps.getInstallation({
            installation_id: Number(installationId),
        });
        return {
            installationId: String(data.id),
            accountId: data.account ? String(data.account.id) : null,
            accountLogin: data.account?.login || null,
            suspendedAt: data.suspended_at || null,
        };
    } catch (err) {
        return mapOctokitError(err, `GitHub App installation ${installationId} was not found`);
    }
}

/**
 * Looks up an installation for a specific GitHub username (personal account installs).
 */
async function findInstallationByUsername(username) {
    if (!username) return null;
    const app = await getGithubApp();
    try {
        const { data } = await app.octokit.rest.apps.getUserInstallation({ username });
        return {
            installationId: String(data.id),
            accountId: data.account ? String(data.account.id) : null,
            accountLogin: data.account?.login || null,
        };
    } catch (err) {
        if (err?.status === 404) return null;
        return mapOctokitError(err, `Could not check GitHub App installation for @${username}`);
    }
}

/**
 * Resolves a scoped installation Octokit instance without exposing raw tokens.
 */
async function getInstallationOctokit(installationId) {
    const app = await getGithubApp();
    try {
        return await app.getInstallationOctokit(Number(installationId));
    } catch (err) {
        return mapOctokitError(err, 'GitHub App installation access is invalid or revoked');
    }
}

/**
 * Lists all repositories currently accessible to a GitHub App installation.
 */
async function listInstallationRepositories(installationId) {
    const instOctokit = await getInstallationOctokit(installationId);
    try {
        const repos = await instOctokit.paginate(
            instOctokit.rest.apps.listReposAccessibleToInstallation,
            { per_page: 100 }
        );
        return repos.map((repo) => ({
            repoId: String(repo.id),
            fullName: repo.full_name,
            defaultBranch: repo.default_branch || 'main',
            isPrivate: Boolean(repo.private),
            pushedAt: repo.pushed_at ? new Date(repo.pushed_at) : null,
        }));
    } catch (err) {
        return mapOctokitError(err, 'Failed to fetch repositories from GitHub App installation');
    }
}

/**
 * Fetches repository metadata (including live `default_branch` and `private` visibility).
 */
async function getRepositoryMeta(installationId, owner, repo) {
    const instOctokit = await getInstallationOctokit(installationId);
    try {
        const { data } = await instOctokit.rest.repos.get({ owner, repo });
        return {
            repoId: String(data.id),
            fullName: data.full_name,
            defaultBranch: data.default_branch || 'main',
            isPrivate: Boolean(data.private),
            pushedAt: data.pushed_at || null,
        };
    } catch (err) {
        return mapOctokitError(err, `Repository ${owner}/${repo} is unavailable via GitHub App`);
    }
}

/**
 * Lists all branches in a repository sorted with the default branch metadata ready.
 */
async function listRepositoryBranches(installationId, owner, repo) {
    const instOctokit = await getInstallationOctokit(installationId);
    try {
        const branches = await instOctokit.paginate(instOctokit.rest.repos.listBranches, {
            owner,
            repo,
            per_page: 100,
        });
        return branches.map((b) => ({
            name: b.name,
            commitSha: b.commit?.sha || '',
            protected: Boolean(b.protected),
        }));
    } catch (err) {
        if (err?.status === 409 || /empty/i.test(err?.message || '')) {
            return [];
        }
        return mapOctokitError(err, `Failed to list branches for ${owner}/${repo}`);
    }
}

/**
 * Fetches commit and tree SHA details for a specific branch.
 */
async function getBranchDetails(installationId, owner, repo, branch) {
    const instOctokit = await getInstallationOctokit(installationId);
    try {
        const { data } = await instOctokit.rest.repos.getBranch({
            owner,
            repo,
            branch,
        });
        return {
            name: data.name,
            commitSha: data.commit?.sha || '',
            treeSha: data.commit?.commit?.tree?.sha || data.commit?.sha || '',
        };
    } catch (err) {
        if (err?.status === 409 || /empty/i.test(err?.message || '')) {
            return null;
        }
        return mapOctokitError(err, `Branch '${branch}' was not found in ${owner}/${repo}`);
    }
}

/**
 * Fetches a Git Tree (recursive or single-level) by tree SHA.
 */
async function getGitTree(installationId, owner, repo, treeSha, { recursive = true } = {}) {
    const instOctokit = await getInstallationOctokit(installationId);
    try {
        const { data } = await instOctokit.rest.git.getTree({
            owner,
            repo,
            tree_sha: treeSha,
            ...(recursive ? { recursive: '1' } : {}),
        });
        return {
            sha: data.sha,
            truncated: Boolean(data.truncated),
            tree: Array.isArray(data.tree) ? data.tree : [],
        };
    } catch (err) {
        if (err?.status === 409 || /empty/i.test(err?.message || '')) {
            return { sha: treeSha, truncated: false, tree: [] };
        }
        return mapOctokitError(err, `Failed to read repository tree for ${owner}/${repo}`);
    }
}

/**
 * Fetches directory entries using GitHub's Contents API (used as a fallback when Git Trees is truncated).
 */
async function getContentsDirectory(installationId, owner, repo, dirPath, ref) {
    const instOctokit = await getInstallationOctokit(installationId);
    try {
        const cleanPath = String(dirPath || '').replace(/^\/+|\/+$/g, '');
        const { data } = await instOctokit.rest.repos.getContent({
            owner,
            repo,
            path: cleanPath,
            ...(ref ? { ref } : {}),
        });
        if (!Array.isArray(data)) {
            return [];
        }
        return data.map((item) => ({
            path: item.path,
            name: item.name,
            type: item.type === 'dir' ? 'tree' : 'blob',
            sha: item.sha,
            size: item.size || 0,
        }));
    } catch (err) {
        if (err?.status === 404 || err?.status === 409) {
            return [];
        }
        return mapOctokitError(err, `Failed to list directory '${dirPath}' in ${owner}/${repo}`);
    }
}

/**
 * Fetches and decodes a single UTF-8 file from GitHub Contents API, or returns null when absent.
 */
async function getFileContent(installationId, owner, repo, filePath, ref) {
    const instOctokit = await getInstallationOctokit(installationId);
    const cleanPath = String(filePath || '').replace(/^\/+|\/+$/g, '');
    if (!cleanPath) return null;

    try {
        const { data } = await instOctokit.rest.repos.getContent({
            owner,
            repo,
            path: cleanPath,
            ...(ref ? { ref } : {}),
        });
        if (Array.isArray(data) || data?.type !== 'file' || !data?.content) {
            return null;
        }
        return Buffer.from(data.content, data.encoding || 'base64').toString('utf-8');
    } catch (err) {
        if (err?.status === 404 || err?.status === 409) {
            return null;
        }
        return mapOctokitError(err, `Failed to read file '${cleanPath}' in ${owner}/${repo}`);
    }
}

/**
 * Mints a short-lived GitHub App installation access token scoped to one repository when provided.
 */
async function createInstallationAccessToken(installationId, repoId = null) {
    const app = await getGithubApp();
    try {
        const { data } = await app.octokit.rest.apps.createInstallationAccessToken({
            installation_id: Number(installationId),
            ...(repoId ? { repository_ids: [Number(repoId)] } : {}),
        });
        return {
            token: data.token,
            expiresAt: data.expires_at,
        };
    } catch (err) {
        return mapOctokitError(err, 'Failed to create GitHub App repository clone token');
    }
}

/**
 * Resets cached Octokit singleton instances (primarily for isolated test runs).
 */
function resetGithubClientCache() {
    cachedAppConfigKey = null;
    cachedAppInstance = null;
    cachedInstallUrl = '';
}

module.exports = {
    resolvePrivateKey,
    isGithubConfigured,
    resolveAppInstallUrl,
    getOAuthAuthorizeUrl,
    listInstallationsForOAuthCode,
    listInstallationsForUserToken,
    getInstallationById,
    findInstallationByUsername,
    listInstallationRepositories,
    getRepositoryMeta,
    listRepositoryBranches,
    getBranchDetails,
    getGitTree,
    getContentsDirectory,
    getFileContent,
    createInstallationAccessToken,
    resetGithubClientCache,
};
