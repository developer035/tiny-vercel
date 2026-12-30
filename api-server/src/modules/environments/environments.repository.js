const { prisma } = require('../../config/database');

/**
 * Fetches minimal project ownership metadata for environment authorization.
 */
function findProjectOwnerById(projectId) {
    return prisma.project.findUnique({
        where: { id: projectId },
        select: { id: true, ownerId: true, productionBranch: true },
    });
}

/**
 * The project's owner, branch, root directory and repository, for reading its example env file.
 */
function findProjectSource(projectId) {
    return prisma.project.findUnique({
        where: { id: projectId },
        select: {
            id: true,
            ownerId: true,
            productionBranch: true,
            rootDirectory: true,
            repository: { select: { installationId: true, fullName: true, isActive: true } },
        },
    });
}

/**
 * Fetches all saved environment documents for a project.
 */
function findAllByProject(projectId) {
    return prisma.projectEnvironment.findMany({
        where: { projectId },
    });
}

/**
 * Fetches a single `(projectId, environmentType)` document.
 */
function findByProjectAndType(projectId, environmentType) {
    return prisma.projectEnvironment.findUnique({
        where: {
            projectId_environmentType: {
                projectId,
                environmentType,
            },
        },
    });
}

/**
 * Replaces the full `variables` JSONB document for one environment scope.
 */
function upsertDocument(projectId, environmentType, variables) {
    return prisma.projectEnvironment.upsert({
        where: {
            projectId_environmentType: {
                projectId,
                environmentType,
            },
        },
        create: {
            projectId,
            environmentType,
            variables,
        },
        update: {
            variables,
        },
    });
}

module.exports = {
    findProjectOwnerById,
    findProjectSource,
    findAllByProject,
    findByProjectAndType,
    upsertDocument,
};
