const { generateSlug } = require('random-word-slugs');
const { v4: uuidv4 } = require('uuid');
const AppError = require('../../shared/errors/app-error');
const { normalizeGithubUrl, normalizeSubDomain } = require('../../shared/utils/url');
const { SUBDOMAIN_REGEX } = require('./projects.validation');
const projectsRepository = require('./projects.repository');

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

/**
 * Validates per-user name/repo uniqueness and global subdomain uniqueness, then creates the project.
 */
async function createProjectForUser(userId, { name, gitURL, subDomain: providedSubDomain }) {
    const canonicalGitURL = normalizeGithubUrl(gitURL);
    if (!canonicalGitURL) {
        throw new AppError(
            400,
            'Please provide a valid GitHub repository URL (e.g. https://github.com/owner/repo)',
            { payloadKey: 'error', includeStatus: false }
        );
    }

    const userProjects = await projectsRepository.findExistingByOwner(userId);

    const duplicateName = userProjects.find(
        (p) => p.name.trim().toLowerCase() === name.trim().toLowerCase()
    );
    if (duplicateName) {
        throw new AppError(
            409,
            `You already have a project named '${duplicateName.name}'. Please choose a different project name.`,
            { field: 'name', data: { existingProject: duplicateName } }
        );
    }

    const duplicateRepo = userProjects.find((p) => {
        const normalizedExisting = normalizeGithubUrl(p.gitURL);
        return normalizedExisting
            ? normalizedExisting === canonicalGitURL
            : p.gitURL.trim().toLowerCase() === canonicalGitURL;
    });
    if (duplicateRepo) {
        throw new AppError(
            409,
            `You already have a project ('${duplicateRepo.name}') for this GitHub repository.`,
            { field: 'gitURL', data: { existingProject: duplicateRepo } }
        );
    }

    const resolvedSubDomain = await resolveProjectSubDomain(providedSubDomain);

    return projectsRepository.createProject({
        name: name.trim(),
        gitURL: canonicalGitURL,
        subDomain: resolvedSubDomain,
        ownerId: userId,
    });
}

module.exports = {
    listUserProjects,
    getProjectForUser,
    generateUniqueSubDomain,
    createProjectForUser,
};
