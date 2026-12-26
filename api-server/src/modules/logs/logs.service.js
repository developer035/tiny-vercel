const { v4: uuidv4 } = require('uuid');
const { formatTerminalLog } = require('../../config/logger');
const { getLoggingClient } = require('../../integrations/cloud-logging/cloud-logging.client');
const { emitToRoom } = require('../../integrations/socket/socket.server');
const AppError = require('../../shared/errors/app-error');
const deploymentsRepository = require('../deployments/deployments.repository');
const logsRepository = require('./logs.repository');

const MAX_LOG_HISTORY = 150;
const MAX_QUERY_LIMIT = 5000;
const logHistory = new Map();

/**
 * Appends a log entry to the bounded per-project in-memory ring buffer.
 */
function storeLog(project, payload) {
    if (!project) return;
    if (!logHistory.has(project)) {
        logHistory.set(project, []);
    }
    const history = logHistory.get(project);
    history.push(payload);
    if (history.length > MAX_LOG_HISTORY) {
        history.shift();
    }
}

/**
 * Returns recent in-memory log entries for a project slug.
 */
function getRecentLogs(projectSlug) {
    return logHistory.get(projectSlug) || [];
}

/**
 * Caches, formats to server stdout, and broadcasts a live log payload to Socket.io subscribers.
 */
function handleIncomingLog(payload, channel) {
    storeLog(payload.project, payload);
    console.log(formatTerminalLog(payload));

    const payloadStr = JSON.stringify(payload);
    const targetRoom = channel || (payload.project ? `logs:${payload.project}` : null);
    if (targetRoom) {
        emitToRoom(targetRoom, 'message', payloadStr);
    }
}

/**
 * Emits an API-server-originated lifecycle log (e.g. provisioning or Cloud Run dispatch).
 */
function publishApiLog(
    project,
    log,
    { stage = 'provisioning', category = 'container', level = 'info', meta = {} } = {}
) {
    const payload = {
        event_id: uuidv4(),
        project,
        log,
        stage,
        category,
        level,
        timestamp: new Date().toISOString(),
        ...meta,
    };

    handleIncomingLog(payload, `logs:${project}`);
}

/**
 * Verifies deployment ownership and fetches ordered persistent logs from Cloud Logging.
 */
async function getDeploymentLogsForUser(userId, deploymentId, limit = 1000) {
    const deployment = await deploymentsRepository.findOwnerById(deploymentId);

    if (!deployment) {
        throw new AppError(404, 'Deployment not found');
    }

    if (!deployment.project || deployment.project.ownerId !== userId) {
        throw new AppError(403, 'Forbidden: you do not have access to these logs');
    }

    if (!getLoggingClient()) {
        throw new AppError(503, 'Cloud Logging is not configured on this server');
    }

    const boundedLimit = Math.min(Math.max(Math.trunc(limit), 1), MAX_QUERY_LIMIT);
    return logsRepository.queryDeploymentLogs(deployment, boundedLimit);
}

module.exports = {
    getRecentLogs,
    handleIncomingLog,
    publishApiLog,
    getDeploymentLogsForUser,
};
