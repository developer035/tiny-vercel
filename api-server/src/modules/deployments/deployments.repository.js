const { prisma } = require('../../config/database');

/**
 * Looks up a project by primary ID for deployment authorization and dispatch.
 */
function findProjectById(projectId) {
    return prisma.project.findUnique({
        where: { id: projectId },
        include: {
            repository: {
                select: {
                    id: true,
                    repoId: true,
                    installationId: true,
                    fullName: true,
                    isActive: true,
                },
            },
        },
    });
}

/**
 * Creates a new deployment row initialized to QUEUED.
 */
function createQueuedDeployment(projectId, metadata = {}) {
    return prisma.deployment.create({
        data: {
            project: { connect: { id: projectId } },
            status: 'QUEUED',
            ...(metadata.branch ? { branch: metadata.branch } : {}),
            ...(metadata.commitSha ? { commitSha: metadata.commitSha } : {}),
            ...(metadata.commitMessage ? { commitMessage: metadata.commitMessage } : {}),
            ...(metadata.commitAuthor ? { commitAuthor: metadata.commitAuthor } : {}),
            trigger: metadata.trigger || 'MANUAL',
        },
    });
}

/**
 * Retrieves a deployment with its parent project metadata.
 */
function findByIdWithProject(id) {
    return prisma.deployment.findUnique({
        where: { id },
        include: {
            project: true,
        },
    });
}

/**
 * Retrieves minimal project owner metadata for log authorization.
 */
function findOwnerById(id) {
    return prisma.deployment.findUnique({
        where: { id },
        include: {
            project: {
                select: { ownerId: true },
            },
        },
    });
}

/**
 * Atomically transitions deployment status only when current DB status permits it.
 */
function transitionStatusIfAllowed(deploymentId, nextStatus, allowedFrom) {
    return prisma.deployment.updateMany({
        where: {
            id: deploymentId,
            status: { in: allowedFrom },
        },
        data: { status: nextStatus },
    });
}

module.exports = {
    findProjectById,
    createQueuedDeployment,
    findByIdWithProject,
    findOwnerById,
    transitionStatusIfAllowed,
};
