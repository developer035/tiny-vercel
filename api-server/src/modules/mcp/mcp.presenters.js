const { buildProxyUrl } = require('../../shared/utils/url');

// Terminal colour and cursor codes, then any other control character except tab
const ANSI_REGEX = /\x1b\[[0-9;?]*[ -/]*[@-~]/g;
const CONTROL_REGEX = /[\x00-\x08\x0b-\x1f\x7f]/g;
const MAX_TEXT_LENGTH = 200;
const MAX_LINE_LENGTH = 1000;
const MAX_LOG_CHARS = 30000;
const ACTIVE_STATUSES = new Set(['NOT_STARTED', 'QUEUED', 'IN_PROGRESS']);

/*
 * Presenters pick fields by name, so that new database columns are never exposed by accident.
 */

function truncate(text, max) {
    if (typeof text !== 'string') return text ?? null;
    return text.length > max ? `${text.slice(0, max)}…` : text;
}

function toIso(value) {
    return value ? new Date(value).toISOString() : null;
}

function presentDeployment(deployment) {
    return {
        deploymentId: deployment.id,
        status: deployment.status,
        branch: deployment.branch ?? null,
        commitSha: deployment.commitSha ?? null,
        commitMessage: truncate(deployment.commitMessage, MAX_TEXT_LENGTH),
        commitAuthor: deployment.commitAuthor ?? null,
        trigger: deployment.trigger,
        createdAt: toIso(deployment.createdAt),
        updatedAt: toIso(deployment.updatedAt),
    };
}

function presentProject(project, proxy) {
    const latest = project.Deployment?.[0];
    return {
        projectId: project.id,
        name: project.name,
        url: buildProxyUrl(project.subDomain, proxy),
        repository: project.repository?.fullName ?? null,
        productionBranch: project.productionBranch ?? null,
        latestDeployment: latest ? presentDeployment(latest) : null,
    };
}

function presentProjectDetails(project, proxy) {
    return {
        ...presentProject(project, proxy),
        framework: project.framework ?? null,
        rootDirectory: project.rootDirectory ?? null,
        installCommand: project.installCommand ?? null,
        buildCommand: project.buildCommand ?? null,
        outputDirectory: project.outputDirectory ?? null,
        nodeVersion: project.nodeVersion ?? null,
        recentDeployments: (project.Deployment || []).slice(0, 5).map(presentDeployment),
    };
}

/**
 * Says what an agent can do next for a deployment in its current state.
 */
function nextStep(status) {
    if (ACTIVE_STATUSES.has(status)) return 'Still building. Call get_deployment again in about 10 seconds.';
    if (status === 'FAIL') return 'Call get_deployment_logs with errorsOnly set to true to find the cause.';
    return null;
}

function presentDeploymentDetails(deployment, proxy) {
    const step = nextStep(deployment.status);
    return {
        ...presentDeployment(deployment),
        projectId: deployment.projectId,
        projectName: deployment.project?.name ?? null,
        url: buildProxyUrl(deployment.project?.subDomain, proxy),
        ...(step ? { nextStep: step } : {}),
    };
}

/**
 * Renders log entries as plain text, keeping the newest lines when over the size cap.
 */
function presentLogs(logs) {
    const lines = logs.map((entry) => {
        const message = String(entry.log ?? '').replace(ANSI_REGEX, '').replace(CONTROL_REGEX, '');
        return `${entry.timestamp} [${entry.stage}/${entry.level}] ${truncate(message, MAX_LINE_LENGTH)}`;
    });

    let start = lines.length;
    let size = 0;
    while (start > 0 && size + lines[start - 1].length + 1 <= MAX_LOG_CHARS) {
        start -= 1;
        size += lines[start].length + 1;
    }

    return { text: lines.slice(start).join('\n'), shown: lines.length - start, omitted: start };
}

module.exports = {
    presentDeployment,
    presentDeploymentDetails,
    presentProject,
    presentProjectDetails,
    presentLogs,
    nextStep,
};
