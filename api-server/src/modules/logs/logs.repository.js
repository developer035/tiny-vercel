const {
    buildLogFilter,
    listEntries,
    quote,
} = require('../../integrations/cloud-logging/cloud-logging.entries');

// Tolerates clock differences between the database and Cloud Logging
const CLOCK_SKEW_MS = 60 * 1000;

// Command stderr is logged with its own level, and is where most build errors appear
const PROBLEM_CLAUSE = 'jsonPayload.level=("error" OR "warn" OR "stderr")';

/**
 * Queries ordered historical logs for a specific deployment from Cloud Logging.
 * `newestFirst` keeps the latest lines when there are more than `limit`.
 */
function queryDeploymentLogs({ id, createdAt }, limit, { newestFirst = false, errorsOnly = false } = {}) {
    const since = new Date(createdAt.getTime() - CLOCK_SKEW_MS).toISOString();
    const clauses = [`timestamp>=${quote(since)}`, `jsonPayload.deployment_id=${quote(id)}`];
    if (errorsOnly) clauses.push(PROBLEM_CLAUSE);
    return listEntries({ filter: buildLogFilter(...clauses), limit, newestFirst });
}

module.exports = {
    queryDeploymentLogs,
};
