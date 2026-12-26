const {
    buildLogFilter,
    listEntries,
    quote,
} = require('../../integrations/cloud-logging/cloud-logging.entries');

// Tolerates clock differences between the database and Cloud Logging
const CLOCK_SKEW_MS = 60 * 1000;

/**
 * Queries ordered historical logs for a specific deployment from Cloud Logging.
 */
function queryDeploymentLogs({ id, createdAt }, limit) {
    const since = new Date(createdAt.getTime() - CLOCK_SKEW_MS).toISOString();
    return listEntries({
        filter: buildLogFilter(
            `timestamp>=${quote(since)}`,
            `jsonPayload.deployment_id=${quote(id)}`
        ),
        limit,
    });
}

module.exports = {
    queryDeploymentLogs,
};
