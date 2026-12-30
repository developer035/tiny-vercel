/*
 * Presents a deployment as an MCP task, with the deployment ID as the task ID, so there
 * is no second record to keep in sync. This is the only file that depends on the SDK's
 * experimental TaskStore interface.
 */
const { ProtocolError, ProtocolErrorCode } = require('@modelcontextprotocol/server');
const { WRITE_SCOPE } = require('../mcp.auth');
const { describeError, isNotFound } = require('../mcp.errors');
const { presentDeploymentDetails } = require('../mcp.presenters');
const { jsonResult } = require('../mcp.result');

function toTask(deployment, proxy, pollIntervalMs) {
    const task = {
        taskId: deployment.id,
        createdAt: new Date(deployment.createdAt).toISOString(),
        lastUpdatedAt: new Date(deployment.updatedAt).toISOString(),
        // Deployments are kept, so tasks do not expire
        ttlMs: null,
        pollIntervalMs,
    };

    switch (deployment.status) {
        case 'READY':
            return {
                ...task,
                status: 'completed',
                statusMessage: 'Deployment is live.',
                result: jsonResult(presentDeploymentDetails(deployment, proxy)),
            };
        case 'FAIL':
            // A failed build is a tool result with an error, not a failed protocol request
            return {
                ...task,
                status: 'completed',
                statusMessage: 'The build failed.',
                result: { ...jsonResult(presentDeploymentDetails(deployment, proxy)), isError: true },
            };
        case 'CANCELLED':
            return { ...task, status: 'cancelled', statusMessage: 'The build was cancelled.' };
        default:
            return {
                ...task,
                status: 'working',
                statusMessage: deployment.status === 'IN_PROGRESS' ? 'Building.' : 'Waiting for the build to start.',
            };
    }
}

function parsePrincipal(principal) {
    return principal ? JSON.parse(principal) : null;
}

function createDeploymentTaskStore({ deployments, proxy }) {
    // Returns null when the caller may not see the deployment, which the SDK reports as "Task not found"
    async function find(taskId, user) {
        if (!user) return null;
        try {
            return await deployments.getDeploymentForUser(taskId, user.userId);
        } catch (error) {
            if (isNotFound(error)) return null;
            throw new ProtocolError(ProtocolErrorCode.InternalError, describeError(error));
        }
    }

    return {
        async create({ principal, context, pollIntervalMs }) {
            const deployment = await find(context.deploymentId, parsePrincipal(principal));
            if (!deployment) throw new ProtocolError(ProtocolErrorCode.InternalError, 'Deployment could not be read.');
            const task = toTask(deployment, proxy, pollIntervalMs);
            // Lets the first reply say that an earlier build was returned instead of a new one
            return context.note ? { ...task, statusMessage: context.note } : task;
        },

        async get(taskId, { principal, pollIntervalMs = 5000 }) {
            const deployment = await find(taskId, parsePrincipal(principal));
            return deployment ? toTask(deployment, proxy, pollIntervalMs) : undefined;
        },

        // Builds never ask for input, so there is nothing to apply
        async update(taskId, _inputResponses, { principal }) {
            return Boolean(await find(taskId, parsePrincipal(principal)));
        },

        async cancel(taskId, { principal }) {
            const user = parsePrincipal(principal);
            if (!(await find(taskId, user))) return false;
            if (!user.canWrite) {
                throw new ProtocolError(ProtocolErrorCode.InvalidParams, `Cancelling needs the ${WRITE_SCOPE} permission.`);
            }
            try {
                await deployments.cancelDeployment(taskId, user.userId);
            } catch (error) {
                throw new ProtocolError(ProtocolErrorCode.InternalError, describeError(error));
            }
            return true;
        },
    };
}

module.exports = {
    createDeploymentTaskStore,
    toTask,
};
