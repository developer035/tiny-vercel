const { clerkClient } = require('@clerk/express');
const env = require('../../config/env');
const AppError = require('../../shared/errors/app-error');
const githubClient = require('../../integrations/github/github.client');
const githubRepository = require('./github.repository');
const { sanitizeRepoPath } = require('./github.validation');

// Short-lived in-memory cache to share Git Trees results between /tree and /package-json endpoints
const TREE_CACHE_TTL_MS = 60 * 1000;
const MAX_TREE_CACHE_ENTRIES = 80;
const treeCache = new Map();

function getCachedTree(cacheKey) {
    const entry = treeCache.get(cacheKey);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
        treeCache.delete(cacheKey);
        return null;
    }
    return entry.value;
}

function setCachedTree(cacheKey, value) {
    if (treeCache.size >= MAX_TREE_CACHE_ENTRIES) {
        const oldest = treeCache.keys().next().value;
        treeCache.delete(oldest);
    }
    treeCache.set(cacheKey, {
        value,
        expiresAt: Date.now() + TREE_CACHE_TTL_MS,
    });
}

function splitFullName(fullName) {
    const parts = String(fullName || '').split('/');
    if (parts.length < 2 || !parts[0] || !parts[1]) {
        throw new AppError(500, `Malformed repository full name '${fullName}'`);
    }
    return { owner: parts[0], repo: parts[1] };
}

function formatRepoDto(row) {
    const [owner, ...rest] = String(row.fullName || '').split('/');
    const name = rest.join('/') || row.fullName;
    const importedProjects = (row.projects || []).map((project) => ({
        id: project.id,
        name: project.name,
        subDomain: project.subDomain,
        productionBranch: project.productionBranch || null,
    }));

    return {
        id: row.id,
        repoId: row.repoId,
        fullName: row.fullName,
        name,
        owner: owner || '',
        defaultBranchFallback: 'main',
        latestCommitSha: row.latestCommitSha || null,
        pushedAt: row.pushedAt || null,
        updatedAt: row.updatedAt,
        isDeployed: Boolean(row.isDeployed || importedProjects.length > 0),
        importedProjects,
        importedCount: importedProjects.length,
    };
}

/**
 * Resolves Clerk login context to determine whether the user signed in via GitHub (auto-auth)
 * or another provider such as Google (requiring explicit GitHub OAuth verification).
 */
async function resolveClerkGithubContext(userId) {
    const secretKey = env.clerk.secretKey || process.env.CLERK_SECRET_KEY;
    if (!secretKey || !userId) {
        return { authMode: 'github_oauth', githubAccount: null, oauthTokens: [] };
    }

    try {
        const user = await clerkClient.users.getUser(userId);
        const externalAccounts = Array.isArray(user?.externalAccounts) ? user.externalAccounts : [];
        const githubExt = externalAccounts.find(
            (account) => account.provider === 'oauth_github' || account.provider === 'github'
        );

        const isVerified =
            githubExt &&
            (!githubExt.verification || githubExt.verification.status === 'verified');

        if (!githubExt || !isVerified) {
            return { authMode: 'github_oauth', githubAccount: null, oauthTokens: [] };
        }

        const githubAccount = {
            externalId: String(githubExt.externalId || githubExt.providerUserId || ''),
            username: githubExt.username || '',
        };

        let oauthTokens = [];
        try {
            const tokenRes = await clerkClient.users.getUserOauthAccessToken(userId, 'oauth_github');
            const items = Array.isArray(tokenRes) ? tokenRes : tokenRes?.data || [];
            oauthTokens = items.map((item) => item?.token).filter(Boolean);
        } catch {
            // Token retrieval is optional; externalId matching remains available
        }

        return {
            authMode: 'clerk_github',
            githubAccount,
            oauthTokens,
        };
    } catch {
        return { authMode: 'github_oauth', githubAccount: null, oauthTokens: [] };
    }
}

/**
 * Verifies the authenticated user owns and has active access to the specified repository.
 */
async function requireOwnedActiveRepository(userId, repoId) {
    const repoRecord = await githubRepository.findRepositoryByUserAndRepoId(userId, repoId);

    if (!repoRecord) {
        throw new AppError(404, 'Repository not found in your synced GitHub App repositories');
    }

    if (!repoRecord.isActive) {
        throw new AppError(
            403,
            'GitHub App access to this repository was revoked. Re-authorize the repository on GitHub and refresh.'
        );
    }

    return repoRecord;
}

/**
 * Returns user installation metadata and auth mode without hitting GitHub REST APIs.
 */
/**
 * The user's repositories as last synced from GitHub, without calling GitHub or Clerk.
 */
async function listSyncedRepositories(userId) {
    const rows = await githubRepository.findRepositoriesByUser(userId);
    return rows.map(formatRepoDto);
}

async function getUserInstallationSummary(userId, { redirectUri } = {}) {
    const [installations, authCtx, installUrl] = await Promise.all([
        githubRepository.findInstallationsByUser(userId),
        resolveClerkGithubContext(userId),
        githubClient.resolveAppInstallUrl(),
    ]);

    return {
        authMode: authCtx.authMode,
        githubUsername: authCtx.githubAccount?.username || null,
        githubConfigured: githubClient.isGithubConfigured(),
        installUrl,
        oauthAuthorizeUrl: githubClient.getOAuthAuthorizeUrl(redirectUri),
        installations: installations.map((inst) => ({
            id: inst.id,
            installationId: inst.installationId,
            configureUrl: `https://github.com/settings/installations/${inst.installationId}`,
            createdAt: inst.createdAt,
        })),
    };
}

/**
 * Lists user repositories strictly from PostgreSQL (never calling GitHub on page load).
 */
async function listUserRepositories(userId, { redirectUri } = {}) {
    const [rows, summary] = await Promise.all([
        githubRepository.findRepositoriesByUser(userId),
        getUserInstallationSummary(userId, { redirectUri }),
    ]);

    return {
        repositories: rows.map(formatRepoDto),
        ...summary,
    };
}

async function discoverClerkInstallations(userId, authCtx, existingInstallations) {
    if (authCtx.authMode !== 'clerk_github' || !githubClient.isGithubConfigured()) {
        return existingInstallations;
    }

    const knownIds = new Set(existingInstallations.map((item) => item.installationId));
    const discoveredIds = [];

    if (authCtx.oauthTokens.length > 0) {
        try {
            const oauthInstalls = await githubClient.listInstallationsForUserToken(authCtx.oauthTokens[0]);
            for (const inst of oauthInstalls) {
                if (!knownIds.has(inst.installationId)) {
                    discoveredIds.push(inst.installationId);
                    knownIds.add(inst.installationId);
                }
            }
        } catch {
            // Fall through to username lookup below
        }
    }

    if (discoveredIds.length === 0 && authCtx.githubAccount?.username) {
        try {
            const personal = await githubClient.findInstallationByUsername(authCtx.githubAccount.username);
            if (personal && !knownIds.has(personal.installationId)) {
                discoveredIds.push(personal.installationId);
            }
        } catch {
            // Non-fatal if user hasn't installed app yet
        }
    }

    for (const installId of discoveredIds) {
        await githubRepository.upsertInstallation({ installationId: installId, userId });
    }

    if (discoveredIds.length === 0) {
        return existingInstallations;
    }

    return githubRepository.findInstallationsByUser(userId);
}

/**
 * Explicitly refreshes all repositories across the user's installed GitHub Apps.
 */
async function refreshUserRepositories(userId, { redirectUri } = {}) {
    const [existingInstallations, authCtx] = await Promise.all([
        githubRepository.findInstallationsByUser(userId),
        resolveClerkGithubContext(userId),
    ]);

    const installations = await discoverClerkInstallations(userId, authCtx, existingInstallations);

    if (installations.length === 0) {
        return listUserRepositories(userId, { redirectUri });
    }

    for (const inst of installations) {
        const repos = await githubClient.listInstallationRepositories(inst.installationId);
        await githubRepository.syncRepositoriesForInstallation({
            userId,
            installationId: inst.installationId,
            repos,
        });
    }

    return listUserRepositories(userId, { redirectUri });
}

/**
 * Verifies installation ownership via hybrid auth (OAuth code OR verified Clerk GitHub login),
 * links the installation in Postgres, and immediately syncs accessible repositories.
 */
async function linkInstallationForUser(userId, { installationId, code, redirectUri }) {
    const authCtx = await resolveClerkGithubContext(userId);
    const verifiedInstallationIds = [];

    if (code) {
        const oauthInstallations = await githubClient.listInstallationsForOAuthCode(code);
        if (installationId) {
            const match = oauthInstallations.find((item) => item.installationId === String(installationId));
            if (!match) {
                throw new AppError(
                    403,
                    'Your authorized GitHub user does not have access to the specified installation.'
                );
            }
            verifiedInstallationIds.push(String(installationId));
        } else {
            for (const item of oauthInstallations) {
                verifiedInstallationIds.push(item.installationId);
            }
        }
    } else {
        if (authCtx.authMode !== 'clerk_github') {
            throw new AppError(
                403,
                'GitHub OAuth authorization is required for Google or email accounts before linking an installation.'
            );
        }

        let verified = false;
        if (authCtx.oauthTokens.length > 0) {
            try {
                const tokenInstalls = await githubClient.listInstallationsForUserToken(
                    authCtx.oauthTokens[0]
                );
                verified = tokenInstalls.some((item) => item.installationId === String(installationId));
            } catch {
                verified = false;
            }
        }

        if (!verified) {
            const instDetails = await githubClient.getInstallationById(installationId);
            const matchesExternalId =
                authCtx.githubAccount?.externalId &&
                instDetails.accountId === authCtx.githubAccount.externalId;
            const matchesUsername =
                authCtx.githubAccount?.username &&
                instDetails.accountLogin &&
                instDetails.accountLogin.toLowerCase() === authCtx.githubAccount.username.toLowerCase();

            if (!matchesExternalId && !matchesUsername) {
                throw new AppError(
                    403,
                    'This GitHub App installation does not match your signed-in GitHub account. Authorize with OAuth to grant access.'
                );
            }
        }

        verifiedInstallationIds.push(String(installationId));
    }

    for (const id of verifiedInstallationIds) {
        await githubRepository.upsertInstallation({ installationId: id, userId });
        const repos = await githubClient.listInstallationRepositories(id);
        await githubRepository.syncRepositoriesForInstallation({
            userId,
            installationId: id,
            repos,
        });
    }

    return listUserRepositories(userId, { redirectUri });
}

/**
 * Lists live GitHub branches for a user-owned repository, marking the default branch first.
 */
async function listBranches(userId, repoId) {
    const repoRecord = await requireOwnedActiveRepository(userId, repoId);
    const { owner, repo } = splitFullName(repoRecord.fullName);

    const [repoMeta, rawBranches] = await Promise.all([
        githubClient.getRepositoryMeta(repoRecord.installationId, owner, repo),
        githubClient.listRepositoryBranches(repoRecord.installationId, owner, repo),
    ]);

    const defaultBranch = repoMeta.defaultBranch || 'main';
    const branches = rawBranches
        .map((branch) => ({
            name: branch.name,
            commitSha: branch.commitSha,
            protected: branch.protected,
            isDefault: branch.name === defaultBranch,
        }))
        .sort((a, b) => {
            if (a.isDefault && !b.isDefault) return -1;
            if (!a.isDefault && b.isDefault) return 1;
            return a.name.localeCompare(b.name);
        });

    return {
        repoId: repoRecord.repoId,
        fullName: repoRecord.fullName,
        defaultBranch,
        isPrivate: repoMeta.isPrivate,
        empty: branches.length === 0,
        branches,
    };
}

function normalizeTreeEntries(entries, basePathPrefix = '') {
    return entries
        .filter((entry) => entry && entry.path && (entry.type === 'tree' || entry.type === 'blob'))
        .filter((entry) => !entry.path.split('/').includes('.git'))
        .map((entry) => {
            const fullPath = basePathPrefix ? `${basePathPrefix}/${entry.path}` : entry.path;
            const segments = fullPath.split('/');
            return {
                path: fullPath,
                name: segments[segments.length - 1],
                directory: segments.length > 1 ? `/${segments.slice(0, -1).join('/')}` : '/',
                type: entry.type,
                sha: entry.sha,
                size: entry.size || 0,
            };
        });
}

async function resolveRootBranchTree(repoRecord, requestedBranch) {
    const { owner, repo } = splitFullName(repoRecord.fullName);

    let targetBranch = requestedBranch;
    if (!targetBranch) {
        const meta = await githubClient.getRepositoryMeta(repoRecord.installationId, owner, repo);
        targetBranch = meta.defaultBranch || 'main';
    }

    const branchDetails = await githubClient.getBranchDetails(
        repoRecord.installationId,
        owner,
        repo,
        targetBranch
    );

    if (!branchDetails) {
        return {
            owner,
            repo,
            branch: targetBranch,
            commitSha: '',
            treeSha: '',
            empty: true,
            truncated: false,
            mode: 'full',
            entries: [],
            partialRecursiveEntries: [],
        };
    }

    const cacheKey = `${repoRecord.repoId}:${branchDetails.commitSha}:root`;
    const cached = getCachedTree(cacheKey);
    if (cached) {
        return cached;
    }

    const recursiveTree = await githubClient.getGitTree(
        repoRecord.installationId,
        owner,
        repo,
        branchDetails.treeSha,
        { recursive: true }
    );

    let result;
    if (!recursiveTree.truncated) {
        result = {
            owner,
            repo,
            branch: branchDetails.name,
            commitSha: branchDetails.commitSha,
            treeSha: branchDetails.treeSha,
            empty: false,
            truncated: false,
            mode: 'full',
            entries: normalizeTreeEntries(recursiveTree.tree),
            partialRecursiveEntries: [],
        };
    } else {
        // Fallback cleanly to non-recursive root tree when GitHub truncates large monorepos
        const rootLevelTree = await githubClient.getGitTree(
            repoRecord.installationId,
            owner,
            repo,
            branchDetails.treeSha,
            { recursive: false }
        );
        result = {
            owner,
            repo,
            branch: branchDetails.name,
            commitSha: branchDetails.commitSha,
            treeSha: branchDetails.treeSha,
            empty: false,
            truncated: true,
            mode: 'lazy',
            entries: normalizeTreeEntries(rootLevelTree.tree),
            partialRecursiveEntries: normalizeTreeEntries(recursiveTree.tree),
        };
    }

    setCachedTree(cacheKey, result);
    return result;
}

/**
 * Fetches repository directory tree (supporting full recursive trees and lazy subtree expansion).
 */
async function getRepositoryTree(userId, repoId, { branch, path: rawPath, treeSha } = {}) {
    const repoRecord = await requireOwnedActiveRepository(userId, repoId);
    const cleanPath = sanitizeRepoPath(rawPath);
    const { owner, repo } = splitFullName(repoRecord.fullName);

    if (!cleanPath && !treeSha) {
        const resolved = await resolveRootBranchTree(repoRecord, branch);
        return {
            repoId: repoRecord.repoId,
            fullName: repoRecord.fullName,
            branch: resolved.branch,
            commitSha: resolved.commitSha,
            treeSha: resolved.treeSha,
            empty: resolved.empty,
            truncated: resolved.truncated,
            mode: resolved.mode,
            path: '/',
            entries: resolved.entries,
        };
    }

    let targetBranch = branch;
    if (!targetBranch) {
        const meta = await githubClient.getRepositoryMeta(repoRecord.installationId, owner, repo);
        targetBranch = meta.defaultBranch || 'main';
    }
    let entries = [];
    let resolvedSha = treeSha || '';
    let truncated = false;

    if (treeSha) {
        const subTree = await githubClient.getGitTree(repoRecord.installationId, owner, repo, treeSha, {
            recursive: false,
        });
        entries = normalizeTreeEntries(subTree.tree, cleanPath);
        truncated = subTree.truncated;
        resolvedSha = subTree.sha;
    } else {
        const contents = await githubClient.getContentsDirectory(
            repoRecord.installationId,
            owner,
            repo,
            cleanPath,
            targetBranch
        );
        entries = normalizeTreeEntries(contents);
    }

    return {
        repoId: repoRecord.repoId,
        fullName: repoRecord.fullName,
        branch: targetBranch,
        treeSha: resolvedSha,
        empty: false,
        truncated,
        mode: 'lazy',
        path: cleanPath ? `/${cleanPath}` : '/',
        entries,
    };
}

const FRONTEND_DIR_HINTS = new Set(['frontend', 'web', 'client', 'app', 'ui', 'site', 'portal']);
const BACKEND_DIR_HINTS = new Set(['backend', 'server', 'api', 'worker', 'workers']);
const MONOREPO_ROOT_FOLDERS = new Set([
    'apps',
    'packages',
    'services',
    'frontend',
    'web',
    'client',
    'admin',
    'backend',
    'docs',
]);

function scorePackageSuggestion(match, totalMatches) {
    if (totalMatches === 1) {
        return { score: 100, reason: 'Only package.json found in repository' };
    }

    if (match.isRoot) {
        return { score: 25, reason: 'Repository root (often a workspace manager in monorepos)' };
    }

    const segments = match.directory.replace(/^\//, '').split('/').filter(Boolean);
    const lowerSegments = segments.map((s) => s.toLowerCase());
    const lastSeg = lowerSegments[lowerSegments.length - 1] || '';

    if (lowerSegments[0] === 'apps' && FRONTEND_DIR_HINTS.has(lastSeg)) {
        return { score: 95, reason: 'Primary frontend workspace under /apps' };
    }
    if (FRONTEND_DIR_HINTS.has(lastSeg)) {
        return { score: 90, reason: 'Web frontend application directory' };
    }
    if (lowerSegments[0] === 'apps' && !BACKEND_DIR_HINTS.has(lastSeg)) {
        return { score: 80, reason: 'Application directory under /apps' };
    }
    if (BACKEND_DIR_HINTS.has(lastSeg)) {
        return { score: 45, reason: 'Service/API application directory' };
    }
    if (lowerSegments[0] === 'packages') {
        return { score: 35, reason: 'Shared monorepo package directory' };
    }
    return { score: 65 - match.depth * 5, reason: 'Application package.json directory' };
}

/**
 * Automatically locates root and nested `package.json` files without forcing selection.
 */
async function detectPackageJsonLocations(userId, repoId, { branch } = {}) {
    const repoRecord = await requireOwnedActiveRepository(userId, repoId);
    const resolved = await resolveRootBranchTree(repoRecord, branch);

    if (resolved.empty) {
        return {
            repoId: repoRecord.repoId,
            branch: resolved.branch,
            commitSha: '',
            partialScan: false,
            total: 0,
            recommendedRoot: null,
            locations: [],
        };
    }

    const candidateMap = new Map();
    const collectEntries = (list) => {
        for (const entry of list) {
            if (entry.type !== 'blob') continue;
            const parts = entry.path.split('/');
            if (parts.includes('node_modules')) continue;
            if (parts[parts.length - 1] !== 'package.json') continue;

            const isRoot = parts.length === 1;
            const directory = isRoot ? '/' : `/${parts.slice(0, -1).join('/')}`;
            candidateMap.set(entry.path, {
                filePath: `/${entry.path}`,
                directory,
                label: directory === '/' ? '/ (Repository Root)' : directory,
                isRoot,
                depth: isRoot ? 0 : parts.length - 1,
            });
        }
    };

    collectEntries(resolved.entries);
    if (resolved.partialRecursiveEntries?.length) {
        collectEntries(resolved.partialRecursiveEntries);
    }

    // Bounded shallow Contents API fallback when GitHub truncated the recursive tree
    if (resolved.truncated) {
        const topDirs = resolved.entries
            .filter((entry) => entry.type === 'tree' && MONOREPO_ROOT_FOLDERS.has(entry.name.toLowerCase()))
            .slice(0, 8);

        let budget = 15;
        for (const dir of topDirs) {
            if (budget <= 0) break;
            budget -= 1;
            const level1 = await githubClient.getContentsDirectory(
                repoRecord.installationId,
                resolved.owner,
                resolved.repo,
                dir.path,
                resolved.commitSha
            );
            collectEntries(level1);

            const subDirs = level1.filter((child) => child.type === 'tree').slice(0, 5);
            for (const sub of subDirs) {
                if (budget <= 0) break;
                budget -= 1;
                const level2 = await githubClient.getContentsDirectory(
                    repoRecord.installationId,
                    resolved.owner,
                    resolved.repo,
                    sub.path,
                    resolved.commitSha
                );
                collectEntries(level2);
            }
        }
    }

    const rawMatches = Array.from(candidateMap.values());
    const scored = rawMatches
        .map((match) => {
            const { score, reason } = scorePackageSuggestion(match, rawMatches.length);
            return { ...match, score, reason };
        })
        .sort((a, b) => {
            if (b.score !== a.score) return b.score - a.score;
            if (a.depth !== b.depth) return a.depth - b.depth;
            return a.directory.localeCompare(b.directory);
        });

    const locations = scored.map((item, index) => ({
        filePath: item.filePath,
        directory: item.directory,
        label: item.label,
        isRoot: item.isRoot,
        depth: item.depth,
        recommended: index === 0,
        reason: item.reason,
    }));

    return {
        repoId: repoRecord.repoId,
        branch: resolved.branch,
        commitSha: resolved.commitSha,
        partialScan: resolved.truncated,
        total: locations.length,
        recommendedRoot: locations[0]?.directory || null,
        locations,
    };
}

const FRAMEWORK_PRESETS = [
    { id: 'vite', label: 'Vite', buildCommand: 'npm run build', outputDirectory: 'dist' },
    { id: 'nextjs-static', label: 'Next.js (Static Export)', buildCommand: 'npm run build', outputDirectory: 'out' },
    { id: 'cra', label: 'Create React App', buildCommand: 'npm run build', outputDirectory: 'build' },
    { id: 'vue', label: 'Vue CLI', buildCommand: 'npm run build', outputDirectory: 'dist' },
    { id: 'svelte', label: 'SvelteKit', buildCommand: 'npm run build', outputDirectory: 'build' },
    { id: 'astro', label: 'Astro', buildCommand: 'npm run build', outputDirectory: 'dist' },
    { id: 'static', label: 'Static HTML (No Build)', buildCommand: '', outputDirectory: '.' },
    { id: 'custom', label: 'Other / Custom', buildCommand: 'npm run build', outputDirectory: 'dist' },
];

function joinRelativePath(cleanRoot, filename) {
    return cleanRoot ? `${cleanRoot}/${filename}` : filename;
}

function getPackageManagerCommands(pm) {
    if (pm === 'pnpm') {
        return { packageManager: 'pnpm', installCommand: 'pnpm install', buildCommand: 'pnpm run build' };
    }
    if (pm === 'yarn') {
        return { packageManager: 'yarn', installCommand: 'yarn install', buildCommand: 'yarn build' };
    }
    return { packageManager: 'npm', installCommand: 'npm install', buildCommand: 'npm run build' };
}

function detectFrameworkFromPackageJson(pkg) {
    const deps = {
        ...(pkg?.dependencies || {}),
        ...(pkg?.devDependencies || {}),
    };

    if (deps.next) return FRAMEWORK_PRESETS.find((p) => p.id === 'nextjs-static');
    if (deps.astro) return FRAMEWORK_PRESETS.find((p) => p.id === 'astro');
    if (deps['@sveltejs/kit']) return FRAMEWORK_PRESETS.find((p) => p.id === 'svelte');
    if (deps.vite) return FRAMEWORK_PRESETS.find((p) => p.id === 'vite');
    if (deps['react-scripts']) return FRAMEWORK_PRESETS.find((p) => p.id === 'cra');
    if (deps['@vue/cli-service']) return FRAMEWORK_PRESETS.find((p) => p.id === 'vue');
    return FRAMEWORK_PRESETS.find((p) => p.id === 'custom');
}

/**
 * Inspects package.json, lockfiles, and optional .nvmrc/.node-version at the target root directory
 * to recommend minimal beginner-friendly build defaults.
 */
async function detectBuildSettings(userId, repoId, { branch, root } = {}) {
    const repoRecord = await requireOwnedActiveRepository(userId, repoId);
    const cleanRoot = sanitizeRepoPath(root);
    const rootDirectory = cleanRoot ? `/${cleanRoot}` : '/';
    const resolved = await resolveRootBranchTree(repoRecord, branch);

    const presetOptions = FRAMEWORK_PRESETS.map((p) => ({
        id: p.id,
        label: p.label,
        buildCommand: p.buildCommand,
        outputDirectory: p.outputDirectory,
    }));

    if (resolved.empty) {
        return {
            repoId: repoRecord.repoId,
            branch: resolved.branch,
            rootDirectory,
            packageManager: 'npm',
            hasPackageJson: false,
            detectedFramework: 'static',
            frameworkLabel: 'Static HTML (No Build)',
            installCommand: '',
            buildCommand: '',
            outputDirectory: '.',
            nodeVersion: 'auto',
            detectedNodeVersion: null,
            presets: presetOptions,
            empty: true,
        };
    }

    const cacheKey = `build:${repoRecord.repoId}:${resolved.commitSha}:${rootDirectory}`;
    const cached = getCachedTree(cacheKey);
    if (cached) {
        return cached;
    }

    const filePathSet = new Set(resolved.entries.map((entry) => entry.path));
    if (resolved.partialRecursiveEntries?.length) {
        for (const entry of resolved.partialRecursiveEntries) {
            filePathSet.add(entry.path);
        }
    }

    // If truncated and inspecting a subdirectory, fetch directory listing once to catch lockfiles/.nvmrc
    if (resolved.truncated && cleanRoot) {
        const subEntries = await githubClient.getContentsDirectory(
            repoRecord.installationId,
            resolved.owner,
            resolved.repo,
            cleanRoot,
            resolved.commitSha
        );
        for (const entry of subEntries) {
            filePathSet.add(entry.path);
        }
    }

    const pkgRaw = await githubClient.getFileContent(
        repoRecord.installationId,
        resolved.owner,
        resolved.repo,
        joinRelativePath(cleanRoot, 'package.json'),
        resolved.commitSha
    );

    let parsedPkg = null;
    if (pkgRaw) {
        try {
            parsedPkg = JSON.parse(pkgRaw);
        } catch {
            parsedPkg = null;
        }
    }

    const hasFile = (filename) =>
        filePathSet.has(joinRelativePath(cleanRoot, filename)) || filePathSet.has(filename);

    let pm = 'npm';
    if (hasFile('pnpm-lock.yaml')) {
        pm = 'pnpm';
    } else if (hasFile('yarn.lock')) {
        pm = 'yarn';
    } else if (hasFile('package-lock.json')) {
        pm = 'npm';
    }

    const pmCommands = getPackageManagerCommands(pm);

    let detectedNodeVersion = null;
    const nvmCandidates = [
        joinRelativePath(cleanRoot, '.nvmrc'),
        joinRelativePath(cleanRoot, '.node-version'),
        '.nvmrc',
        '.node-version',
    ];
    const existingNvmPath = nvmCandidates.find((candidate) => filePathSet.has(candidate));
    if (existingNvmPath) {
        const rawNode = await githubClient.getFileContent(
            repoRecord.installationId,
            resolved.owner,
            resolved.repo,
            existingNvmPath,
            resolved.commitSha
        );
        if (rawNode && rawNode.trim()) {
            detectedNodeVersion = rawNode.trim().replace(/^v/i, '').split('\n')[0].trim();
        }
    }

    let payload;
    if (!parsedPkg) {
        payload = {
            repoId: repoRecord.repoId,
            branch: resolved.branch,
            rootDirectory,
            packageManager: pm,
            hasPackageJson: false,
            detectedFramework: 'static',
            frameworkLabel: 'Static HTML (No Build)',
            installCommand: '',
            buildCommand: '',
            outputDirectory: '.',
            nodeVersion: 'auto',
            detectedNodeVersion,
            presets: presetOptions,
        };
    } else {
        const matchedPreset = detectFrameworkFromPackageJson(parsedPkg);
        const hasBuildScript = Boolean(parsedPkg.scripts && parsedPkg.scripts.build);
        const hasRootIndexHtml = filePathSet.has(joinRelativePath(cleanRoot, 'index.html'));

        if (matchedPreset.id === 'custom' && !hasBuildScript && hasRootIndexHtml) {
            payload = {
                repoId: repoRecord.repoId,
                branch: resolved.branch,
                rootDirectory,
                packageManager: pm,
                hasPackageJson: true,
                detectedFramework: 'static',
                frameworkLabel: 'Static HTML (No Build)',
                installCommand: pmCommands.installCommand,
                buildCommand: '',
                outputDirectory: '.',
                nodeVersion: 'auto',
                detectedNodeVersion,
                presets: presetOptions,
            };
        } else {
            payload = {
                repoId: repoRecord.repoId,
                branch: resolved.branch,
                rootDirectory,
                packageManager: pm,
                hasPackageJson: true,
                detectedFramework: matchedPreset.id,
                frameworkLabel: matchedPreset.label,
                installCommand: pmCommands.installCommand,
                buildCommand: hasBuildScript || matchedPreset.id !== 'custom' ? pmCommands.buildCommand : '',
                outputDirectory: matchedPreset.outputDirectory,
                nodeVersion: 'auto',
                detectedNodeVersion,
                presets: presetOptions,
            };
        }
    }

    setCachedTree(cacheKey, payload);
    return payload;
}

module.exports = {
    listSyncedRepositories,
    getUserInstallationSummary,
    listUserRepositories,
    refreshUserRepositories,
    linkInstallationForUser,
    listBranches,
    getRepositoryTree,
    detectPackageJsonLocations,
    detectBuildSettings,
    _internal: {
        scorePackageSuggestion,
        detectFrameworkFromPackageJson,
        FRAMEWORK_PRESETS,
        treeCache,
    },
};
