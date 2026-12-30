const { generateSlug } = require('random-word-slugs');
const { v4: uuidv4 } = require('uuid');
const AppError = require('../../shared/errors/app-error');
const { normalizeSubDomain } = require('../../shared/utils/url');
const { sanitizeRepoPath } = require('../github/github.validation');
const environmentsService = require('../environments/environments.service');
const githubService = require('../github/github.service');
const deploymentsService = require('../deployments/deployments.service');
const { SUBDOMAIN_REGEX, PROJECT_NAME_MAX_LENGTH } = require('./projects.validation');
const projectsRepository = require('./projects.repository');

const SUBDOMAIN_VALIDATION_MESSAGE =
    'Subdomain must be 3-63 characters, start and end with a lowercase letter or number, and contain only lowercase letters, numbers, and hyphens.';

/**
 * Returns all projects owned by the authenticated user.
 */
function listUserProjects(userId) {
    return projectsRepository.findAllByOwner(userId);
}

/**
 * Retrieves a single project, verifying existence and user ownership.
 */
async function getProjectForUser(id, userId) {
    const project = await projectsRepository.findByIdWithDeployments(id);

    if (!project) {
        throw new AppError(404, 'Project not found');
    }

    if (project.ownerId !== userId) {
        throw new AppError(403, 'Forbidden: you do not have access to this project');
    }

    return project;
}

/**
 * Says whether the user owns the project served at this subdomain.
 */
async function isProjectOwner(userId, subDomain) {
    return Boolean(await projectsRepository.findOwnedIdBySubDomain(userId, subDomain));
}

/**
 * Generates a globally unique subdomain slug across all projects.
 */
async function generateUniqueSubDomain() {
    for (let attempt = 0; attempt < 10; attempt++) {
        const candidate = generateSlug();
        const exists = await projectsRepository.findIdBySubDomain(candidate);
        if (!exists) return candidate;
    }
    return `${generateSlug()}-${uuidv4().slice(0, 6)}`;
}

async function resolveProjectSubDomain(providedSubDomain) {
    if (!providedSubDomain || typeof providedSubDomain !== 'string' || !providedSubDomain.trim()) {
        return generateUniqueSubDomain();
    }

    const canonicalSub = normalizeSubDomain(providedSubDomain);
    if (!canonicalSub || !SUBDOMAIN_REGEX.test(canonicalSub)) {
        throw new AppError(
            400,
            'Subdomain must be 3-63 characters, start and end with a lowercase letter or number, and contain only lowercase letters, numbers, and hyphens.',
            { field: 'subDomain' }
        );
    }

    const existingSub = await projectsRepository.findIdBySubDomain(canonicalSub);
    if (existingSub) {
        throw new AppError(
            409,
            `Subdomain '${canonicalSub}' is already in use by another project. Please regenerate or pick a different subdomain.`,
            { field: 'subDomain' }
        );
    }

    return canonicalSub;
}

function normalizeRootDirectoryPath(rawRoot) {
    const clean = sanitizeRepoPath(rawRoot || '');
    return clean ? `/${clean}` : '/';
}

/**
 * Validates repository ownership, uniqueness, and initial environment encryption,
 * then creates the project + environment documents atomically and optionally starts a deployment.
 */
async function createProjectForUser(userId, input) {
    const cleanRootDirectory = normalizeRootDirectoryPath(input.rootDirectory);
    const trimmedName = input.name.trim();
    const resolvedSubDomain = await resolveProjectSubDomain(input.subDomain);

    const repo = await projectsRepository.findOwnedActiveRepository(userId, input.repositoryId);
    if (!repo) {
        throw new AppError(
            404,
            'Selected GitHub repository was not found or access has been revoked.',
            { field: 'repositoryId' }
        );
    }

    const existingName = await projectsRepository.findByOwnerAndNameInsensitive(userId, trimmedName);
    if (existingName) {
        throw new AppError(
            409,
            `You already have a project named '${existingName.name}'. Please choose a different project name.`,
            { field: 'name', data: { existingProject: existingName } }
        );
    }

    // Build and encrypt environment documents before opening the database transaction
    // so encryption configuration errors (503) abort cleanly without orphan rows.
    const environmentDocuments = [];
    for (const scope of ['PRODUCTION', 'PREVIEW', 'DEPLOYMENT']) {
        const scopeVariables = input.envVars?.[scope]?.variables;
        if (Array.isArray(scopeVariables) && scopeVariables.length > 0) {
            environmentDocuments.push({
                environmentType: scope,
                variables: environmentsService.buildEnvironmentDocumentForCreate(scopeVariables),
            });
        }
    }

    let createdProject;
    try {
        createdProject = await projectsRepository.createProjectWithEnvironments({
            repositoryId: repo.id,
            environmentDocuments,
            projectData: {
                name: trimmedName,
                subDomain: resolvedSubDomain,
                ownerId: userId,
                repositoryId: repo.id,
                productionBranch: input.productionBranch ? input.productionBranch.trim() : null,
                autoDeploy: input.autoDeploy !== false,
                rootDirectory: cleanRootDirectory,
                framework: input.framework || null,
                installCommand: input.installCommand ?? null,
                buildCommand: input.buildCommand ?? null,
                outputDirectory: input.outputDirectory ?? null,
                nodeVersion: input.nodeVersion || 'auto',
            },
        });
    } catch (err) {
        if (err?.code === 'P2002') {
            throw new AppError(
                409,
                'A project with that name or subdomain already exists. Please adjust and try again.'
            );
        }
        throw err;
    }

    let deployment = null;
    let deploymentError = null;
    if (input.deployNow !== false) {
        try {
            deployment = await deploymentsService.triggerDeployment(userId, createdProject.id);
        } catch (err) {
            deploymentError =
                err?.message || 'Project was created, but triggering the initial deployment failed.';
        }
    }

    return {
        project: createdProject,
        deployment,
        ...(deploymentError ? { deploymentError } : {}),
    };
}

/**
 * Creates a project using the build settings detected from its repository, for callers that
 * may not choose commands of their own, such as MCP clients. Nothing is deployed, so that
 * environment variables can be filled in first.
 */
async function createProjectFromRepository(userId, { repositoryId, name, subDomain, branch, rootDirectory }) {
    const repo = await projectsRepository.findOwnedActiveRepository(userId, repositoryId);
    if (!repo) {
        throw new AppError(404, 'Selected GitHub repository was not found or access has been revoked.');
    }

    const settings = await githubService.detectBuildSettings(userId, repo.repoId, {
        branch,
        root: rootDirectory,
    });
    if (settings.empty) {
        throw new AppError(400, `Branch '${settings.branch}' was not found in this repository, or it is empty.`);
    }

    const { project } = await createProjectForUser(userId, {
        repositoryId: repo.id,
        name,
        subDomain,
        productionBranch: settings.branch,
        rootDirectory: settings.rootDirectory,
        framework: settings.detectedFramework,
        installCommand: settings.installCommand,
        buildCommand: settings.buildCommand,
        outputDirectory: settings.outputDirectory,
        nodeVersion: 'auto',
        deployNow: false,
    });
    return project;
}

function buildCandidateSubDomains(base) {
    const cleanBase = normalizeSubDomain(base);
    if (!cleanBase) return [];

    const suffixes = ['2', 'app', 'web', '3', 'site'];
    const candidates = [];
    for (const suffix of suffixes) {
        const maxPrefixLen = 63 - suffix.length - 1;
        if (maxPrefixLen < 1) continue;
        const prefix = cleanBase.slice(0, maxPrefixLen).replace(/-+$/g, '');
        if (!prefix) continue;
        const candidate = `${prefix}-${suffix}`;
        if (SUBDOMAIN_REGEX.test(candidate) && !candidates.includes(candidate)) {
            candidates.push(candidate);
        }
    }
    return candidates;
}

async function checkNameAvailability(userId, rawName, excludeProjectId) {
    const trimmed = String(rawName || '').trim();
    if (!trimmed) {
        return { value: '', valid: false, available: false, reason: 'Project name is required.' };
    }
    if (trimmed.length > PROJECT_NAME_MAX_LENGTH) {
        return {
            value: trimmed,
            valid: false,
            available: false,
            reason: `Project name must be at most ${PROJECT_NAME_MAX_LENGTH} characters.`,
        };
    }

    const existing = await projectsRepository.findByOwnerAndNameInsensitive(
        userId,
        trimmed,
        excludeProjectId
    );
    return {
        value: trimmed,
        valid: true,
        available: !existing,
        reason: existing ? `You already have a project named '${existing.name}'.` : '',
    };
}

async function checkSubDomainAvailability(rawSubDomain, excludeProjectId) {
    const candidate = String(rawSubDomain || '').trim().toLowerCase();
    const normalizedHint = normalizeSubDomain(candidate);

    if (!SUBDOMAIN_REGEX.test(candidate)) {
        return {
            value: candidate,
            valid: false,
            available: false,
            reason: SUBDOMAIN_VALIDATION_MESSAGE,
            normalizedHint,
            suggestions: [],
        };
    }

    const existing = await projectsRepository.findIdBySubDomainExcluding(
        candidate,
        excludeProjectId
    );
    if (!existing) {
        return {
            value: candidate,
            valid: true,
            available: true,
            reason: '',
            normalizedHint: candidate,
            suggestions: [],
        };
    }

    const candidatePool = buildCandidateSubDomains(candidate);
    const takenRows = await projectsRepository.findTakenSubDomains(candidatePool, excludeProjectId);
    const takenSet = new Set(takenRows.map((row) => row.subDomain));
    const suggestions = candidatePool.filter((slug) => !takenSet.has(slug)).slice(0, 3);

    return {
        value: candidate,
        valid: true,
        available: false,
        reason: `Subdomain '${candidate}' already exists in the database.`,
        normalizedHint: candidate,
        suggestions,
    };
}

/**
 * Checks per-owner project name availability and global subdomain availability in Postgres.
 */
async function checkProjectAvailability(userId, { name, subDomain, excludeProjectId = null } = {}) {
    const [nameResult, subDomainResult] = await Promise.all([
        name ? checkNameAvailability(userId, name, excludeProjectId) : Promise.resolve(null),
        subDomain ? checkSubDomainAvailability(subDomain, excludeProjectId) : Promise.resolve(null),
    ]);

    return {
        name: nameResult,
        subDomain: subDomainResult,
    };
}

module.exports = {
    listUserProjects,
    getProjectForUser,
    isProjectOwner,
    generateUniqueSubDomain,
    createProjectForUser,
    createProjectFromRepository,
    checkProjectAvailability,
};
