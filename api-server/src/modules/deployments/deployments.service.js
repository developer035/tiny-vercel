const env = require('../../config/env');
const { ANSI } = require('../../config/logger');
const AppError = require('../../shared/errors/app-error');
const cloudRun = require('../../integrations/cloud-run/cloud-run.service');
const githubClient = require('../../integrations/github/github.client');
const socketServer = require('../../integrations/socket/socket.server');
const logsService = require('../logs/logs.service');
const environmentsService = require('../environments/environments.service');
const { buildProxyUrl } = require('../../shared/utils/url');
const deploymentsRepository = require('./deployments.repository');

const DEPLOYMENT_ALLOWED_FROM = {
    IN_PROGRESS: ['NOT_STARTED', 'QUEUED'],
    READY: ['NOT_STARTED', 'QUEUED', 'IN_PROGRESS'],
    FAIL: ['NOT_STARTED', 'QUEUED', 'IN_PROGRESS'],
    CANCELLED: ['NOT_STARTED', 'QUEUED', 'IN_PROGRESS'],
};

const DEPLOYMENT_STATUS_RANK = {
    NOT_STARTED: 0,
    QUEUED: 1,
    IN_PROGRESS: 2,
    READY: 3,
    FAIL: 3,
    CANCELLED: 3,
};

const ACTIVE_STATUSES = ['NOT_STARTED', 'QUEUED', 'IN_PROGRESS'];
// An unfinished build whose status has not moved for this long is checked against Cloud Run
const RECONCILE_AFTER_MS = 2 * 60 * 1000;
const RECONCILE_INTERVAL_MS = 60 * 1000;
const MCP_DEPLOYS_PER_HOUR = 20;
const GRPC_NOT_FOUND = 5;
const lastReconcileAt = new Map();

const ACTIVE_BUILD_STAGES = new Set([
    'container',
    'source',
    'environment',
    'install',
    'build',
    'upload',
]);

const deploymentStatusCache = new Map();
const deploymentStatusDebounce = new Map();

function cacheDeploymentStatus(deploymentId, status) {
    if (deploymentStatusCache.size > 500) {
        const oldestKey = deploymentStatusCache.keys().next().value;
        deploymentStatusCache.delete(oldestKey);
    }
    deploymentStatusCache.set(deploymentId, status);
}

/**
 * Tells the deployment's owner, and nobody else, about a status change. The dashboard
 * also polls, so a failure here is logged rather than raised.
 */
async function notifyOwner(deploymentId, event) {
    try {
        const deployment = await deploymentsRepository.findOwnerById(deploymentId);
        socketServer.emitToUser(deployment?.project?.ownerId, 'deployment:status', event);
    } catch (err) {
        console.error(`${ANSI.red}✖ Failed to announce deployment status (${deploymentId}):${ANSI.reset}`, err.message);
    }
}

/**
 * Advances deployment status monotonically in Postgres and tells the owner via Socket.io.
 */
async function updateDeploymentStatus(deploymentId, projectSlug, nextStatus, projectId = null) {
    if (!deploymentId || !DEPLOYMENT_ALLOWED_FROM[nextStatus]) return false;

    const cachedStatus = deploymentStatusCache.get(deploymentId);
    if (cachedStatus && DEPLOYMENT_STATUS_RANK[cachedStatus] >= DEPLOYMENT_STATUS_RANK[nextStatus]) {
        return false;
    }

    try {
        const result = await deploymentsRepository.transitionStatusIfAllowed(
            deploymentId,
            nextStatus,
            DEPLOYMENT_ALLOWED_FROM[nextStatus]
        );

        cacheDeploymentStatus(deploymentId, nextStatus);

        if (result.count > 0) {
            console.log(`${ANSI.cyan}[DB]${ANSI.reset} Deployment ${deploymentId.slice(0, 8)} status -> ${nextStatus}`);
            await notifyOwner(deploymentId, {
                deploymentId,
                project: projectSlug || '',
                projectId: projectId || null,
                status: nextStatus,
                timestamp: new Date().toISOString(),
            });
            return true;
        }
    } catch (err) {
        console.error(
            `${ANSI.red}✖ Failed to update deployment status (${deploymentId} -> ${nextStatus}):${ANSI.reset}`,
            err.message
        );
    }
    return false;
}

/**
 * Updates deployment status from incoming build log events:
 * terminal stages (`READY`/`FAIL`) apply immediately, while `IN_PROGRESS` is debounced per deployment.
 */
async function handleLogStatusTransition(deploymentId, projectSlug, stage, level) {
    if (!deploymentId) return;

    const isTerminal = stage === 'ready' || level === 'ready' || stage === 'error';
    const nextStatus =
        stage === 'ready' || level === 'ready'
            ? 'READY'
            : stage === 'error'
              ? 'FAIL'
              : ACTIVE_BUILD_STAGES.has(stage)
                ? 'IN_PROGRESS'
                : null;

    if (!nextStatus) return;

    if (isTerminal) {
        const pending = deploymentStatusDebounce.get(deploymentId);
        if (pending) {
            clearTimeout(pending.timer);
            deploymentStatusDebounce.delete(deploymentId);
        }
        await updateDeploymentStatus(deploymentId, projectSlug, nextStatus);
        return;
    }

    const pending = deploymentStatusDebounce.get(deploymentId);
    const nextRank = DEPLOYMENT_STATUS_RANK[nextStatus] || 0;
    if (!pending || nextRank > pending.rank) {
        if (pending) clearTimeout(pending.timer);
        const timer = setTimeout(async () => {
            deploymentStatusDebounce.delete(deploymentId);
            await updateDeploymentStatus(deploymentId, projectSlug, nextStatus);
        }, 300);
        deploymentStatusDebounce.set(deploymentId, { status: nextStatus, rank: nextRank, timer });
    }
}

/**
 * Clears any queued status debounce timers during graceful server shutdown.
 */
function clearPendingStatusTimers() {
    for (const pending of deploymentStatusDebounce.values()) {
        clearTimeout(pending.timer);
    }
    deploymentStatusDebounce.clear();
}

async function buildContainerEnv(project, deployment, gitAccessToken = null) {
    const repoUrl = project?.repository?.fullName
        ? `https://github.com/${project.repository.fullName}.git`
        : '';

    const containerEnv = [
        { name: 'GIT_REPOSITORY_URL', value: repoUrl },
        { name: 'PROJECT_ID', value: project.subDomain },
        { name: 'PROJECT_UUID', value: project.id },
        { name: 'DEPLOYMENT_ID', value: deployment.id },
    ];

    if (gitAccessToken) {
        containerEnv.push({ name: 'GIT_ACCESS_TOKEN', value: gitAccessToken });
    }

    const activeBranch = deployment?.branch || project?.productionBranch;
    if (activeBranch) {
        containerEnv.push({ name: 'GIT_BRANCH', value: activeBranch });
    }

    if (project.rootDirectory && project.rootDirectory !== '/') {
        containerEnv.push({ name: 'BUILD_ROOT_DIRECTORY', value: project.rootDirectory });
    }

    if (project.framework) {
        containerEnv.push({ name: 'FRAMEWORK', value: project.framework });
    }

    if (project.installCommand !== undefined && project.installCommand !== null) {
        containerEnv.push({ name: 'INSTALL_COMMAND', value: project.installCommand });
    }

    if (project.buildCommand !== undefined && project.buildCommand !== null) {
        containerEnv.push({ name: 'BUILD_COMMAND', value: project.buildCommand });
    }

    if (project.outputDirectory) {
        containerEnv.push({ name: 'OUTPUT_DIR', value: project.outputDirectory });
    }

    if (project.nodeVersion && project.nodeVersion !== 'auto') {
        containerEnv.push({ name: 'NODE_VERSION', value: project.nodeVersion });
    }

    const baseEnvType =
        deployment?.branch &&
        project?.productionBranch &&
        deployment.branch !== project.productionBranch
            ? 'PREVIEW'
            : 'PRODUCTION';

    const { configVars, secureEnvelopes } =
        await environmentsService.resolveBuildEnvironmentPayloads(project.id, baseEnvType);

    if (Object.keys(configVars).length > 0) {
        containerEnv.push({
            name: 'USER_CONFIG_ENV_JSON',
            value: JSON.stringify(configVars),
        });
    }

    if (Object.keys(secureEnvelopes).length > 0) {
        containerEnv.push({
            name: 'USER_SECURE_ENV_JSON',
            value: JSON.stringify(secureEnvelopes),
        });
    }

    return containerEnv;
}

async function resolveDispatchGitMetadata(project) {
    const repo = project.repository;
    if (!repo || !repo.fullName || !repo.isActive) {
        throw new AppError(
            400,
            'Project GitHub repository access is unavailable. Please reconnect GitHub App access.'
        );
    }

    const branch = project.productionBranch || null;
    let commitSha = null;
    let gitAccessToken = null;

    if (repo.installationId && githubClient.isGithubConfigured()) {
        const tokenRes = await githubClient.createInstallationAccessToken(
            repo.installationId,
            repo.repoId
        );
        gitAccessToken = tokenRes?.token || null;

        if (branch) {
            try {
                const [owner, repoName] = repo.fullName.split('/');
                if (owner && repoName) {
                    const branchMeta = await githubClient.getBranchDetails(
                        repo.installationId,
                        owner,
                        repoName,
                        branch
                    );
                    commitSha = branchMeta?.commitSha || null;
                }
            } catch {
                // Branch tip SHA lookup is informational metadata only
            }
        }
    }

    return { branch, commitSha, gitAccessToken };
}

/**
 * Settles an unfinished deployment whose outcome the log stream missed, for example
 * because the server restarted or the build died without logging.
 * Never throws: on any doubt the deployment is returned unchanged.
 */
async function reconcileDeployment(deployment, projectSlug) {
    if (!ACTIVE_STATUSES.includes(deployment.status)) return deployment;

    const now = Date.now();
    if (now - deployment.updatedAt.getTime() < RECONCILE_AFTER_MS) return deployment;
    if (now - (lastReconcileAt.get(deployment.id) || 0) < RECONCILE_INTERVAL_MS) return deployment;
    if (lastReconcileAt.size > 500) lastReconcileAt.clear();
    lastReconcileAt.set(deployment.id, now);

    const overdue = now - deployment.createdAt.getTime() > env.buildMaxMinutes * 60 * 1000;
    let outcome = null;

    if (deployment.executionName) {
        try {
            outcome = await cloudRun.fetchExecutionOutcome(deployment.executionName);
        } catch (err) {
            if (err?.code === GRPC_NOT_FOUND && overdue) {
                outcome = 'FAIL';
            } else {
                console.error(
                    `${ANSI.red}✖ Failed to check build execution (${deployment.id}):${ANSI.reset}`,
                    err.message
                );
            }
        }
    } else if (overdue) {
        outcome = 'FAIL';
    }

    if (!outcome) return deployment;

    await updateDeploymentStatus(deployment.id, projectSlug, outcome, deployment.projectId);
    return { ...deployment, status: outcome };
}

async function requireOwnedProject(userId, projectId) {
    const project = await deploymentsRepository.findProjectById(projectId);

    if (!project) {
        throw new AppError(404, 'Project not found', { payloadKey: 'error', includeStatus: false });
    }

    if (project.ownerId !== userId) {
        throw new AppError(403, 'Forbidden: you do not have access to this project', { payloadKey: 'error' });
    }

    return project;
}

function describeDeployment(project, deployment, extra) {
    return {
        deploymentId: deployment.id,
        projectId: project.id,
        subDomain: project.subDomain,
        url: buildProxyUrl(project.subDomain, env.proxy),
        branch: deployment.branch || null,
        commitSha: deployment.commitSha || null,
        ...extra,
    };
}

/**
 * Verifies ownership, persists a QUEUED deployment, emits initial provisioning logs,
 * and dispatches the Cloud Run builder job. A project builds one deployment at a time,
 * because builds share the same artifact folder: while one is running it is returned
 * with `alreadyRunning: true` instead of starting another.
 */
async function triggerDeployment(userId, projectId, { trigger = 'MANUAL' } = {}) {
    const project = await requireOwnedProject(userId, projectId);

    // Settle builds that have really finished so they do not block this one
    const unfinished = await deploymentsRepository.findByProject(projectId, { statuses: ACTIVE_STATUSES });
    for (const stale of unfinished) {
        await reconcileDeployment(stale, project.subDomain);
    }

    const { branch, commitSha, gitAccessToken } = await resolveDispatchGitMetadata(project);

    let createdDeploymentId = null;

    try {
        const { deployment, created } = await deploymentsRepository.createQueuedDeploymentIfIdle(
            projectId,
            { branch, commitSha, trigger },
            {
                activeStatuses: ACTIVE_STATUSES,
                quota:
                    trigger === 'MCP'
                        ? { ownerId: userId, max: MCP_DEPLOYS_PER_HOUR, since: new Date(Date.now() - 60 * 60 * 1000) }
                        : null,
            }
        );

        if (!deployment) {
            throw new AppError(
                429,
                `Limit of ${MCP_DEPLOYS_PER_HOUR} agent deployments per hour reached. Try again later or deploy from the dashboard.`
            );
        }

        if (!created) {
            return describeDeployment(project, deployment, {
                alreadyRunning: true,
                newerCommitAvailable: Boolean(
                    commitSha && deployment.commitSha && commitSha !== deployment.commitSha
                ),
            });
        }

        createdDeploymentId = deployment.id;
        cacheDeploymentStatus(deployment.id, 'QUEUED');

        logsService.publishApiLog(
            project.subDomain,
            `Received deployment request for project '${project.name}' (Deployment: ${deployment.id})`,
            { stage: 'provisioning', category: 'container', level: 'info' }
        );

        logsService.publishApiLog(
            project.subDomain,
            `[Step 0/5] Initiating Google Cloud Run Job '${env.gcp.cloudRunJob}' in region '${env.gcp.region}'...`,
            { stage: 'provisioning', category: 'container', level: 'step' }
        );

        const containerEnv = await buildContainerEnv(project, deployment, gitAccessToken);

        const settle = (status) => () =>
            updateDeploymentStatus(deployment.id, project.subDomain, status, project.id);
        const { executionName } = await cloudRun.dispatchBuildJob(containerEnv, {
            deploymentId: deployment.id,
            onFailed: settle('FAIL'),
            onSucceeded: settle('READY'),
            onCancelled: settle('CANCELLED'),
        });

        if (executionName) {
            // The build is already running, so failing to record its name must not fail the deploy
            await deploymentsRepository.setExecutionName(deployment.id, executionName).catch((err) => {
                console.error(`${ANSI.red}✖ Failed to save execution name (${deployment.id}):${ANSI.reset}`, err.message);
            });
        }

        logsService.publishApiLog(
            project.subDomain,
            'Cloud Run Job container dispatched. Waiting for build worker to boot...',
            { stage: 'provisioning', category: 'container', level: 'info' }
        );

        return describeDeployment(project, deployment, { alreadyRunning: false });
    } catch (error) {
        if (createdDeploymentId) {
            await updateDeploymentStatus(createdDeploymentId, project.subDomain, 'FAIL', project.id);
        }
        throw error;
    }
}

/**
 * Retrieves a single deployment record after checking project ownership.
 */
async function getDeploymentForUser(id, userId) {
    const deployment = await deploymentsRepository.findByIdWithProject(id);

    if (!deployment) {
        throw new AppError(404, 'Deployment not found');
    }

    if (!deployment.project || deployment.project.ownerId !== userId) {
        throw new AppError(403, 'Forbidden: you do not have access to this deployment');
    }

    return reconcileDeployment(deployment, deployment.project.subDomain);
}

/**
 * Lists a project's most recent deployments after checking ownership.
 */
async function listDeploymentsForUser(projectId, userId, limit = 10) {
    const project = await requireOwnedProject(userId, projectId);
    const deployments = await deploymentsRepository.findByProject(projectId, { take: limit });
    return Promise.all(deployments.map((deployment) => reconcileDeployment(deployment, project.subDomain)));
}

/**
 * Stops a running build. A finished deployment is returned unchanged with `cancelled: false`.
 */
async function cancelDeployment(id, userId) {
    const deployment = await getDeploymentForUser(id, userId);

    if (!ACTIVE_STATUSES.includes(deployment.status)) {
        return { deployment, cancelled: false };
    }

    if (!deployment.executionName) {
        throw new AppError(409, 'This build is still starting. Try cancelling again in a few seconds.');
    }

    const projectSlug = deployment.project.subDomain;
    let status = 'CANCELLED';

    try {
        await cloudRun.cancelExecution(deployment.executionName);
    } catch (err) {
        // The build may have finished in the meantime
        const outcome = await cloudRun.fetchExecutionOutcome(deployment.executionName).catch(() => null);
        if (!outcome) {
            console.error(`${ANSI.red}✖ Failed to cancel build (${id}):${ANSI.reset}`, err.message);
            throw new AppError(502, 'Google Cloud could not stop this build, so it is still running.');
        }
        status = outcome;
    }

    await updateDeploymentStatus(id, projectSlug, status, deployment.projectId);
    const settled = (await deploymentsRepository.findByIdWithProject(id)) || { ...deployment, status };

    if (settled.status === 'CANCELLED') {
        logsService.publishApiLog(projectSlug, 'Deployment cancelled on request.', {
            stage: 'provisioning',
            category: 'container',
            level: 'warn',
            meta: { deployment_id: id },
        });
    }

    return { deployment: settled, cancelled: settled.status === 'CANCELLED' };
}

module.exports = {
    updateDeploymentStatus,
    handleLogStatusTransition,
    clearPendingStatusTimers,
    buildContainerEnv,
    reconcileDeployment,
    triggerDeployment,
    getDeploymentForUser,
    listDeploymentsForUser,
    cancelDeployment,
};
