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

/**
 * The dashboard page where the user types missing values, or null when DASHBOARD_URL is unset.
 */
function setupLink(dashboardUrl, projectId) {
    return dashboardUrl ? `${dashboardUrl}/project/${projectId}?tab=environments&setup=1` : null;
}

function environmentNextStep({ exampleFile, missing }) {
    if (!exampleFile) {
        return 'The repository has no .env.example, so the variables it needs are unknown. Ask the user whether it needs any before deploying.';
    }
    if (missing.length > 0) {
        return 'Ask the user to enter the missing values on the dashboard, never in this chat. Then call check_environment again.';
    }
    return 'Every variable the example file requires is saved. The project can be deployed with deploy_project.';
}

/**
 * Variable names and where to fill them in. Values are never part of the input or the output.
 */
function presentEnvironmentChecklist(checklist, dashboardUrl) {
    const describe = ({ name, suggestedKind }) => ({ name, suggestedKind });
    const url = setupLink(dashboardUrl, checklist.projectId);
    return {
        projectId: checklist.projectId,
        exampleFile: checklist.exampleFile,
        missing: checklist.missing.map(describe),
        optional: checklist.optional.map(describe),
        alreadySet: checklist.saved,
        ...(url
            ? { setupUrl: url }
            : { setup: 'Open the project in the Tiny Vercel dashboard, then Environment Variables, then Add from .env.example.' }),
        nextStep: environmentNextStep(checklist),
    };
}

function presentCreatedProject(project, proxy, environment) {
    const { latestDeployment, recentDeployments, ...details } = presentProjectDetails(project, proxy);
    return {
        message: 'Project created. Nothing has been deployed yet.',
        ...details,
        ...(environment
            ? { environment }
            : { nextStep: 'Call check_environment to see which variables the project needs before deploying.' }),
    };
}

function presentRepository(repository) {
    return {
        repositoryId: repository.repoId,
        fullName: repository.fullName,
        pushedAt: toIso(repository.pushedAt),
        projects: repository.importedProjects.map(({ id, name }) => ({ projectId: id, name })),
    };
}

function presentInspection(scan, settings) {
    return {
        branch: settings.branch,
        rootDirectory: settings.rootDirectory,
        framework: settings.frameworkLabel,
        hasPackageJson: settings.hasPackageJson,
        installCommand: settings.installCommand,
        buildCommand: settings.buildCommand,
        outputDirectory: settings.outputDirectory,
        recommendedRootDirectory: scan.recommendedRoot,
        packageJsonDirectories: scan.locations.slice(0, 20).map((location) => location.directory),
        ...(settings.empty ? { warning: 'This branch was not found, or it is empty.' } : {}),
    };
}

module.exports = {
    presentCreatedProject,
    presentRepository,
    presentInspection,
    setupLink,
    presentEnvironmentChecklist,
    presentDeployment,
    presentDeploymentDetails,
    presentProject,
    presentProjectDetails,
    presentLogs,
    nextStep,
};
