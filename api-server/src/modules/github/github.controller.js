const AppError = require('../../shared/errors/app-error');
const githubService = require('./github.service');
const {
    repoIdParamsSchema,
    treeQuerySchema,
    packageJsonQuerySchema,
    buildSettingsQuerySchema,
    installationCallbackSchema,
} = require('./github.validation');

function parseOrThrow(schema, payload) {
    const result = schema.safeParse(payload);
    if (!result.success) {
        const message = result.error.issues?.[0]?.message || 'Invalid request parameters';
        throw new AppError(400, message);
    }
    return result.data;
}

/**
 * GET /api/github/installations - Returns user installation summary, auth mode, and App URLs.
 */
async function getInstallations(req, res) {
    const summary = await githubService.getUserInstallationSummary(req.userId, {
        redirectUri: req.query.redirectUri ? String(req.query.redirectUri) : undefined,
    });
    return res.json({
        status: 'success',
        data: summary,
    });
}

/**
 * POST /api/github/installations/callback - Verifies installation ownership and syncs repos.
 */
async function handleInstallationCallback(req, res) {
    const { installationId, code } = parseOrThrow(installationCallbackSchema, req.body || {});
    const data = await githubService.linkInstallationForUser(req.userId, {
        installationId,
        code,
        redirectUri: req.body?.redirectUri ? String(req.body.redirectUri) : undefined,
    });
    return res.json({
        status: 'success',
        data,
    });
}

/**
 * GET /api/github/repositories - Returns DB-synced repositories owned by the authenticated user.
 */
async function listRepositories(req, res) {
    const data = await githubService.listUserRepositories(req.userId, {
        redirectUri: req.query.redirectUri ? String(req.query.redirectUri) : undefined,
    });
    return res.json({
        status: 'success',
        data,
    });
}

/**
 * POST /api/github/repositories/refresh - Re-syncs DB repositories from GitHub App installations.
 */
async function refreshRepositories(req, res) {
    const data = await githubService.refreshUserRepositories(req.userId, {
        redirectUri: req.body?.redirectUri ? String(req.body.redirectUri) : undefined,
    });
    return res.json({
        status: 'success',
        data,
    });
}

/**
 * GET /api/github/repositories/:repoId/branches - Lists branches for an authorized repository.
 */
async function listBranches(req, res) {
    const { repoId } = parseOrThrow(repoIdParamsSchema, req.params);
    const data = await githubService.listBranches(req.userId, repoId);
    return res.json({
        status: 'success',
        data,
    });
}

/**
 * GET /api/github/repositories/:repoId/tree - Returns directory tree entries for a branch.
 */
async function getRepositoryTree(req, res) {
    const { repoId } = parseOrThrow(repoIdParamsSchema, req.params);
    const query = parseOrThrow(treeQuerySchema, req.query);
    const data = await githubService.getRepositoryTree(req.userId, repoId, query);
    return res.json({
        status: 'success',
        data,
    });
}

/**
 * GET /api/github/repositories/:repoId/package-json - Detects package.json locations in the repo.
 */
async function detectPackageJson(req, res) {
    const { repoId } = parseOrThrow(repoIdParamsSchema, req.params);
    const query = parseOrThrow(packageJsonQuerySchema, req.query);
    const data = await githubService.detectPackageJsonLocations(req.userId, repoId, query);
    return res.json({
        status: 'success',
        data,
    });
}

/**
 * GET /api/github/repositories/:repoId/build-settings - Auto-detects framework and build defaults.
 */
async function detectBuildSettings(req, res) {
    const { repoId } = parseOrThrow(repoIdParamsSchema, req.params);
    const query = parseOrThrow(buildSettingsQuerySchema, req.query);
    const data = await githubService.detectBuildSettings(req.userId, repoId, query);
    return res.json({
        status: 'success',
        data,
    });
}

module.exports = {
    getInstallations,
    handleInstallationCallback,
    listRepositories,
    refreshRepositories,
    listBranches,
    getRepositoryTree,
    detectPackageJson,
    detectBuildSettings,
};
