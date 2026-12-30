const env = require('../../config/env');
const { ANSI } = require('../../config/logger');
const { getCloudRunClient, getExecutionsClient, getJobResourceName } = require('./cloud-run.client');

/**
 * Only the short execution name is stored: the full resource name carries the GCP project ID.
 */
function toExecutionResourceName(executionName) {
    return `${getJobResourceName()}/executions/${executionName}`;
}

/**
 * Maps a Cloud Run Execution to a deployment status, or null while it is still running.
 */
function getExecutionOutcome(execution) {
    if (execution?.cancelledCount > 0) return 'CANCELLED';
    if (!execution?.completionTime) return null;
    if (execution.failedCount > 0) return 'FAIL';
    if (execution.succeededCount > 0) return 'READY';
    return null;
}

function requireExecutionsClient() {
    const client = getExecutionsClient();
    if (!client) {
        throw new Error('GCP_PROJECT_ID is not configured on this server');
    }
    return client;
}

/**
 * Asks Cloud Run how an execution ended. Returns null while it is still running.
 */
async function fetchExecutionOutcome(executionName) {
    const [execution] = await requireExecutionsClient().getExecution({
        name: toExecutionResourceName(executionName),
    });
    return getExecutionOutcome(execution);
}

/**
 * Requests cancellation of a running execution. Rejects if Cloud Run refuses.
 */
async function cancelExecution(executionName) {
    await requireExecutionsClient().cancelExecution({
        name: toExecutionResourceName(executionName),
    });
}

/**
 * Dispatches the configured Cloud Run builder job with injected container env vars
 * and attaches a background LRO watcher as a fallback if the log stream misses terminal status.
 * Returns the short name of the execution that was started.
 */
async function dispatchBuildJob(containerEnv, { onSucceeded, onFailed, onCancelled, deploymentId } = {}) {
    const runClient = getCloudRunClient();
    if (!runClient) {
        throw new Error('GCP_PROJECT_ID is not configured on this server');
    }

    const [operation] = await runClient.runJob({
        name: getJobResourceName(),
        overrides: {
            containerOverrides: [
                {
                    name: 'builder-image',
                    env: containerEnv,
                },
            ],
        },
    });

    const executionName = operation?.metadata?.name?.split('/').pop() || null;
    const handlers = { READY: onSucceeded, FAIL: onFailed, CANCELLED: onCancelled };
    const settle = async (outcome) => {
        await handlers[outcome]?.();
    };

    if (operation && typeof operation.promise === 'function') {
        operation
            .promise()
            .then(([execution]) => settle(getExecutionOutcome(execution)))
            .catch(async (execErr) => {
                console.error(
                    `${ANSI.red}✖ Cloud Run Job execution error (${deploymentId || 'unknown'}):${ANSI.reset}`,
                    execErr?.message || execErr
                );
                // The watcher also rejects for cancelled builds and polling errors, so ask Cloud Run
                if (executionName) {
                    try {
                        await settle(await fetchExecutionOutcome(executionName));
                        return;
                    } catch {
                        // Fall back to treating the build as failed
                    }
                }
                await settle('FAIL');
            });
    }

    return {
        job: env.gcp.cloudRunJob,
        region: env.gcp.region,
        executionName,
    };
}

module.exports = {
    dispatchBuildJob,
    fetchExecutionOutcome,
    cancelExecution,
    getExecutionOutcome,
};
