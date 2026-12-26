const logsService = require('../modules/logs/logs.service');
const deploymentsService = require('../modules/deployments/deployments.service');

/**
 * Advances Postgres deployment status from a build log without forwarding the log itself.
 */
async function applyBuildLogStatus({ deployment_id, project, stage, level }) {
    await deploymentsService.handleLogStatusTransition(deployment_id, project, stage, level);
}

/**
 * Processes a single build log streamed from Cloud Logging:
 * advances Postgres deployment status and forwards the log via Socket.io.
 */
async function processBuildLogEntry(log) {
    await applyBuildLogStatus(log);
    logsService.handleIncomingLog(log, `logs:${log.project}`);
}

module.exports = {
    applyBuildLogStatus,
    processBuildLogEntry,
};
