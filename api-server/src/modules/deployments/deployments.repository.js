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
 * Creates a QUEUED deployment unless the project already has an unfinished one.
 * Locking the project row makes the check and the insert safe against concurrent requests.
 * `quota` optionally caps how many deployments one owner may start through a trigger.
 */
function createQueuedDeploymentIfIdle(projectId, metadata = {}, { activeStatuses, quota } = {}) {
    return prisma.$transaction(
        async (tx) => {
            await tx.$queryRaw`SELECT "id" FROM "Project" WHERE "id" = ${projectId} FOR UPDATE`;

            const running = await tx.deployment.findFirst({
                where: { projectId, status: { in: activeStatuses } },
                orderBy: { createdAt: 'desc' },
            });
            if (running) return { deployment: running, created: false };

            if (quota) {
                const used = await tx.deployment.count({
                    where: {
                        trigger: metadata.trigger,
                        createdAt: { gte: quota.since },
                        project: { ownerId: quota.ownerId },
                    },
                });
                if (used >= quota.max) return { deployment: null, created: false };
            }

            const deployment = await tx.deployment.create({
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
            return { deployment, created: true };
        },
        // Allows for a cold start of the serverless database
        { maxWait: 10000, timeout: 15000 }
    );
}

/**
 * Records which Cloud Run execution is building a deployment.
 */
function setExecutionName(id, executionName) {
    return prisma.deployment.update({
        where: { id },
        data: { executionName },
    });
}

/**
 * Lists a project's deployments newest-first, optionally limited to certain statuses.
 */
function findByProject(projectId, { statuses, take } = {}) {
    return prisma.deployment.findMany({
        where: { projectId, ...(statuses ? { status: { in: statuses } } : {}) },
        orderBy: { createdAt: 'desc' },
        ...(take ? { take } : {}),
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
    createQueuedDeploymentIfIdle,
    setExecutionName,
    findByProject,
    findByIdWithProject,
    findOwnerById,
    transitionStatusIfAllowed,
};
