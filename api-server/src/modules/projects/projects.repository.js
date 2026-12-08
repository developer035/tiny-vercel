const { prisma } = require('../../config/database');

/**
 * Lists all projects owned by a user along with their 5 most recent deployments.
 */
function findAllByOwner(ownerId) {
    return prisma.project.findMany({
        where: { ownerId },
        orderBy: { createdAt: 'desc' },
        include: {
            repository: {
                select: {
                    id: true,
                    repoId: true,
                    fullName: true,
                    pushedAt: true,
                    latestCommitSha: true,
                },
            },
            Deployment: {
                orderBy: { createdAt: 'desc' },
                take: 5,
            },
        },
    });
}

/**
 * Retrieves a single project with all associated deployments sorted newest-first.
 */
function findByIdWithDeployments(id) {
    return prisma.project.findUnique({
        where: { id },
        include: {
            repository: {
                select: {
                    id: true,
                    repoId: true,
                    fullName: true,
                    pushedAt: true,
                    latestCommitSha: true,
                },
            },
            Deployment: {
                orderBy: { createdAt: 'desc' },
            },
        },
    });
}

/**
 * Lists all projects owned by a user ordered oldest-first for conflict checks.
 */
function findExistingByOwner(ownerId) {
    return prisma.project.findMany({
        where: { ownerId },
        orderBy: { createdAt: 'asc' },
    });
}

/**
 * Checks whether any project (across all users) uses the given subdomain slug.
 */
function findIdBySubDomain(subDomain) {
    return prisma.project.findFirst({
        where: { subDomain },
        select: { id: true },
    });
}

/**
 * Inserts a new project record.
 */
function createProject({ name, gitURL, subDomain, ownerId }) {
    return prisma.project.create({
        data: {
            name,
            gitURL,
            subDomain,
            ownerId,
        },
    });
}

module.exports = {
    findAllByOwner,
    findByIdWithDeployments,
    findExistingByOwner,
    findIdBySubDomain,
    createProject,
};
