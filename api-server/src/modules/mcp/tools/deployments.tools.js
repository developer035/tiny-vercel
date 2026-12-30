const z = require('zod');
const { declaresTasksExtension } = require('@modelcontextprotocol/server/ext/tasks');
const { requireAdditionalScopes } = require('@clerk/mcp-tools/express');
const AppError = require('../../../shared/errors/app-error');
const { WRITE_SCOPE, requireUser } = require('../mcp.auth');
const { withToolErrors } = require('../mcp.errors');
const { presentDeployment, presentDeploymentDetails, nextStep } = require('../mcp.presenters');
const { jsonResult } = require('../mcp.result');

const readOnly = { readOnlyHint: true, openWorldHint: false };

function requireWriter(ctx) {
    const user = requireUser(ctx);
    // The scope challenge already answers 403; this keeps the tool safe if it is ever skipped
    if (!user.canWrite) throw new AppError(401, `This needs the ${WRITE_SCOPE} permission.`);
    return user;
}

function describeStartedDeployment(result) {
    const message = result.alreadyRunning
        ? result.newerCommitAvailable
            ? 'A build of an older commit is already running, so no new one was started. Wait for it or cancel it, then deploy again.'
            : 'A build is already running for this project, so no new one was started.'
        : 'Deployment started. The live site is replaced when the build succeeds.';

    return {
        message,
        deploymentId: result.deploymentId,
        url: result.url,
        branch: result.branch,
        commitSha: result.commitSha,
        nextStep: 'Call get_deployment in about 10 seconds to check progress.',
    };
}

function registerDeploymentTools(server, { services, proxy, tasks }) {
    server.registerTool(
        'list_deployments',
        {
            title: 'List deployments',
            description: "Lists a project's most recent deployments, newest first.",
            inputSchema: z.object({
                projectId: z.uuid().describe('Project ID from list_projects'),
                limit: z.number().int().min(1).max(20).default(10),
            }),
            annotations: readOnly,
        },
        withToolErrors(async ({ projectId, limit }, ctx) => {
            const { userId } = requireUser(ctx);
            const deployments = await services.deployments.listDeploymentsForUser(projectId, userId, limit);
            return jsonResult({ deployments: deployments.map(presentDeployment) });
        })
    );

    server.registerTool(
        'get_deployment',
        {
            title: 'Get deployment',
            description: 'Shows the status, commit and URL of one deployment.',
            inputSchema: z.object({ deploymentId: z.uuid().describe('Deployment ID') }),
            annotations: readOnly,
        },
        withToolErrors(async ({ deploymentId }, ctx) => {
            const { userId } = requireUser(ctx);
            const deployment = await services.deployments.getDeploymentForUser(deploymentId, userId);
            return jsonResult(presentDeploymentDetails(deployment, proxy));
        })
    );

    server.registerTool(
        'deploy_project',
        {
            title: 'Deploy project',
            description:
                "Builds the latest commit of the project's production branch and publishes it to the live URL. A project runs one build at a time.",
            inputSchema: z.object({ projectId: z.uuid().describe('Project ID from list_projects') }),
            annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
            scopeChallenge: requireAdditionalScopes(WRITE_SCOPE),
        },
        withToolErrors(async ({ projectId }, ctx) => {
            const { userId } = requireWriter(ctx);
            const result = await services.deployments.triggerDeployment(userId, projectId, { trigger: 'MCP' });

            // Clients that support Tasks get a handle they can follow; the rest poll get_deployment
            if (declaresTasksExtension(ctx)) {
                const note = result.alreadyRunning ? describeStartedDeployment(result).message : undefined;
                return tasks.create(ctx, { context: { deploymentId: result.deploymentId, note } });
            }
            return jsonResult(describeStartedDeployment(result));
        })
    );

    server.registerTool(
        'cancel_deployment',
        {
            title: 'Cancel deployment',
            description: 'Stops a deployment that is still building. The live site keeps its current version unless the build had already started uploading.',
            inputSchema: z.object({ deploymentId: z.uuid().describe('Deployment ID') }),
            annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
            scopeChallenge: requireAdditionalScopes(WRITE_SCOPE),
        },
        withToolErrors(async ({ deploymentId }, ctx) => {
            const { userId } = requireWriter(ctx);
            const { deployment, cancelled } = await services.deployments.cancelDeployment(deploymentId, userId);
            const step = nextStep(deployment.status);
            return jsonResult({
                deploymentId,
                status: deployment.status,
                cancelled,
                message: cancelled
                    ? 'The build was stopped.'
                    : `Nothing was cancelled: the deployment status is ${deployment.status}.`,
                ...(step ? { nextStep: step } : {}),
            });
        })
    );
}

module.exports = registerDeploymentTools;
