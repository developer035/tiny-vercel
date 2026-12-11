const env = require('../../config/env');
const { ANSI } = require('../../config/logger');
const AppError = require('../../shared/errors/app-error');
const { dispatchBuildJob } = require('../../integrations/cloud-run/cloud-run.service');
const githubClient = require('../../integrations/github/github.client');
const { resolveCaCertificateContent } = require('../../integrations/kafka/kafka.client');
const { broadcastEvent } = require('../../integrations/socket/socket.server');
const logsService = require('../logs/logs.service');
const environmentsService = require('../environments/environments.service');
const { buildProxyUrl } = require('../../shared/utils/url');
const deploymentsRepository = require('./deployments.repository');

const DEPLOYMENT_ALLOWED_FROM = {
    IN_PROGRESS: ['NOT_STARTED', 'QUEUED'],
    READY: ['NOT_STARTED', 'QUEUED', 'IN_PROGRESS'],
    FAIL: ['NOT_STARTED', 'QUEUED', 'IN_PROGRESS'],
};

const DEPLOYMENT_STATUS_RANK = {
    NOT_STARTED: 0,
    QUEUED: 1,
    IN_PROGRESS: 2,
    READY: 3,
    FAIL: 3,
};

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
 * Advances deployment status monotonically in Postgres and broadcasts changes via Socket.io.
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
            broadcastEvent('deployment:status', {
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

    if (env.kafka.broker) {
        containerEnv.push(
            { name: 'KAFKA_BROKER', value: env.kafka.broker },
            { name: 'KAFKA_USERNAME', value: env.kafka.username },
            { name: 'KAFKA_PASSWORD', value: env.kafka.password },
            { name: 'KAFKA_TOPIC', value: env.kafka.topic }
        );
        if (env.kafka.hasCustomSaslMechanism) {
            containerEnv.push({ name: 'KAFKA_SASL_MECHANISM', value: env.kafka.saslMechanism });
        }

        // Resolve CA cert content dynamically (path first if set, otherwise inline env value)
        const caContent = resolveCaCertificateContent();
        if (caContent) {
            containerEnv.push(
                { name: 'KAFKA_CA_CERT', value: caContent },
                { name: 'KAFKA_CA_PATH', value: caContent }
            );
        }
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
 * Verifies ownership, persists a QUEUED deployment, emits initial provisioning logs,
 * and dispatches the Cloud Run builder job.
 */
async function triggerDeployment(userId, projectId) {
    const project = await deploymentsRepository.findProjectById(projectId);

    if (!project) {
        throw new AppError(404, 'Project not found', { payloadKey: 'error', includeStatus: false });
    }

    if (project.ownerId !== userId) {
        throw new AppError(403, 'Forbidden: you do not have access to this project', { payloadKey: 'error' });
    }

    const { branch, commitSha, gitAccessToken } = await resolveDispatchGitMetadata(project);

    let createdDeploymentId = null;

    try {
        const deployment = await deploymentsRepository.createQueuedDeployment(projectId, {
            branch,
            commitSha,
            trigger: 'MANUAL',
        });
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

        await dispatchBuildJob(containerEnv, {
            deploymentId: deployment.id,
            onFailed: () => updateDeploymentStatus(deployment.id, project.subDomain, 'FAIL', project.id),
            onSucceeded: () => updateDeploymentStatus(deployment.id, project.subDomain, 'READY', project.id),
        });

        logsService.publishApiLog(
            project.subDomain,
            'Cloud Run Job container dispatched. Waiting for build worker to boot...',
            { stage: 'provisioning', category: 'container', level: 'info' }
        );

        return {
            deploymentId: deployment.id,
            projectId: project.id,
            subDomain: project.subDomain,
            url: buildProxyUrl(project.subDomain, env.proxy),
        };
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

    return deployment;
}

module.exports = {
    updateDeploymentStatus,
    handleLogStatusTransition,
    clearPendingStatusTimers,
    buildContainerEnv,
    triggerDeployment,
    getDeploymentForUser,
};
