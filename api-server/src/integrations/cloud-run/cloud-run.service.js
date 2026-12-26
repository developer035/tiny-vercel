const env = require('../../config/env');
const { ANSI } = require('../../config/logger');
const { getCloudRunClient, getJobResourceName } = require('./cloud-run.client');

/**
 * Dispatches the configured Cloud Run builder job with injected container env vars
 * and attaches a background LRO watcher as a fallback if the log stream misses terminal status.
 */
async function dispatchBuildJob(containerEnv, { onSucceeded, onFailed, deploymentId } = {}) {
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

    if (operation && typeof operation.promise === 'function') {
        operation
            .promise()
            .then(async ([execution]) => {
                const failedCount = execution?.failedCount || 0;
                const succeededCount = execution?.succeededCount || 0;
                if (failedCount > 0 && typeof onFailed === 'function') {
                    await onFailed();
                } else if (succeededCount > 0 && typeof onSucceeded === 'function') {
                    await onSucceeded();
                }
            })
            .catch(async (execErr) => {
                console.error(
                    `${ANSI.red}✖ Cloud Run Job execution error (${deploymentId || 'unknown'}):${ANSI.reset}`,
                    execErr?.message || execErr
                );
                if (typeof onFailed === 'function') {
                    await onFailed();
                }
            });
    }

    return {
        job: env.gcp.cloudRunJob,
        region: env.gcp.region,
    };
}

module.exports = {
    dispatchBuildJob,
};
