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
 * Checks case-insensitively whether the user already owns a project with the given name.
 */
function findByOwnerAndNameInsensitive(ownerId, name, excludeProjectId = null) {
    return prisma.project.findFirst({
        where: {
            ownerId,
            name: { equals: name.trim(), mode: 'insensitive' },
            ...(excludeProjectId ? { id: { not: excludeProjectId } } : {}),
        },
        select: { id: true, name: true },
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
 * Finds the project with this subdomain only if `ownerId` owns it.
 */
function findOwnedIdBySubDomain(ownerId, subDomain) {
    return prisma.project.findFirst({
        where: { ownerId, subDomain },
        select: { id: true },
    });
}

/**
 * Checks whether any project (excluding an optional project ID) uses the given subdomain slug.
 */
function findIdBySubDomainExcluding(subDomain, excludeProjectId = null) {
    return prisma.project.findFirst({
        where: {
            subDomain,
            ...(excludeProjectId ? { id: { not: excludeProjectId } } : {}),
        },
        select: { id: true },
    });
}

/**
 * Finds which candidate subdomain slugs are already taken in Postgres.
 */
function findTakenSubDomains(candidates = [], excludeProjectId = null) {
    if (!Array.isArray(candidates) || candidates.length === 0) {
        return Promise.resolve([]);
    }
    return prisma.project.findMany({
        where: {
            subDomain: { in: candidates },
            ...(excludeProjectId ? { id: { not: excludeProjectId } } : {}),
        },
        select: { subDomain: true },
    });
}

/**
 * Looks up an active repository owned by `userId` matching either its DB UUID (`id`) or GitHub `repoId`.
 */
function findOwnedActiveRepository(userId, identifier) {
    const cleanId = String(identifier || '').trim();
    if (!cleanId) return Promise.resolve(null);
    return prisma.repository.findFirst({
        where: {
            userId,
            isActive: true,
            OR: [{ id: cleanId }, { repoId: cleanId }],
        },
    });
}

/**
 * Atomically creates a Project row, optional ProjectEnvironment documents, and marks the repository deployed.
 */
function createProjectWithEnvironments({
    projectData,
    environmentDocuments = [],
    repositoryId,
}) {
    return prisma.$transaction(async (tx) => {
        const project = await tx.project.create({
            data: projectData,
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

        for (const doc of environmentDocuments) {
            await tx.projectEnvironment.upsert({
                where: {
                    projectId_environmentType: {
                        projectId: project.id,
                        environmentType: doc.environmentType,
                    },
                },
                create: {
                    projectId: project.id,
                    environmentType: doc.environmentType,
                    variables: doc.variables,
                },
                update: {
                    variables: doc.variables,
                },
            });
        }

        await tx.repository.update({
            where: { id: repositoryId },
            data: { isDeployed: true },
        });

        return project;
    });
}

module.exports = {
    findAllByOwner,
    findByIdWithDeployments,
    findExistingByOwner,
    findByOwnerAndNameInsensitive,
    findIdBySubDomain,
    findOwnedIdBySubDomain,
    findIdBySubDomainExcluding,
    findTakenSubDomains,
    findOwnedActiveRepository,
    createProjectWithEnvironments,
};
