const { prisma } = require('../../config/database');

/**
 * Lists all GitHub App installation links owned by the authenticated user.
 */
function findInstallationsByUser(userId) {
    return prisma.installation.findMany({
        where: { userId },
        orderBy: { createdAt: 'asc' },
    });
}

/**
 * Persists or updates a verified GitHub App installation record for a user.
 */
function upsertInstallation({ installationId, userId }) {
    return prisma.installation.upsert({
        where: { installationId: String(installationId) },
        create: {
            installationId: String(installationId),
            userId,
        },
        update: {
            userId,
        },
    });
}

/**
 * Lists all active repositories synced for the user along with linked Tiny Vercel projects.
 */
function findRepositoriesByUser(userId) {
    return prisma.repository.findMany({
        where: {
            userId,
            isActive: true,
        },
        orderBy: [{ pushedAt: 'desc' }, { updatedAt: 'desc' }],
        include: {
            projects: {
                select: {
                    id: true,
                    name: true,
                    subDomain: true,
                    productionBranch: true,
                    createdAt: true,
                },
                orderBy: { createdAt: 'desc' },
            },
        },
    });
}

/**
 * Looks up a single repository by its composite (userId, repoId) candidate key.
 */
function findRepositoryByUserAndRepoId(userId, repoId) {
    return prisma.repository.findUnique({
        where: {
            userId_repoId: {
                userId,
                repoId: String(repoId),
            },
        },
        include: {
            projects: {
                select: {
                    id: true,
                    name: true,
                    subDomain: true,
                    productionBranch: true,
                },
            },
        },
    });
}

/**
 * Synchronizes GitHub App accessible repositories for one user installation inside a transaction.
 * Newly removed repositories are soft-deactivated (`isActive = false`) to keep linked projects intact.
 */
async function syncRepositoriesForInstallation({ userId, installationId, repos }) {
    const normalizedInstallId = String(installationId);
    const activeRepoIds = repos.map((repo) => String(repo.repoId));

    return prisma.$transaction(async (tx) => {
        for (const repo of repos) {
            const repoIdStr = String(repo.repoId);
            await tx.repository.upsert({
                where: {
                    userId_repoId: {
                        userId,
                        repoId: repoIdStr,
                    },
                },
                create: {
                    repoId: repoIdStr,
                    installationId: normalizedInstallId,
                    userId,
                    fullName: repo.fullName,
                    pushedAt: repo.pushedAt || null,
                    isDeployed: false,
                    isActive: true,
                },
                update: {
                    installationId: normalizedInstallId,
                    fullName: repo.fullName,
                    ...(repo.pushedAt ? { pushedAt: repo.pushedAt } : {}),
                    isActive: true,
                },
            });
        }

        await tx.repository.updateMany({
            where: {
                userId,
                installationId: normalizedInstallId,
                isActive: true,
                ...(activeRepoIds.length > 0 ? { repoId: { notIn: activeRepoIds } } : {}),
            },
            data: {
                isActive: false,
            },
        });
    });
}

module.exports = {
    findInstallationsByUser,
    upsertInstallation,
    findRepositoriesByUser,
    findRepositoryByUserAndRepoId,
    syncRepositoriesForInstallation,
};
