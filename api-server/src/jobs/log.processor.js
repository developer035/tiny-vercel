const { v4: uuidv4 } = require('uuid');
const logsRepository = require('../modules/logs/logs.repository');
const logsService = require('../modules/logs/logs.service');
const deploymentsService = require('../modules/deployments/deployments.service');

/**
 * Processes a single container log event consumed from Kafka:
 * persists to ClickHouse, advances Postgres deployment status, and forwards via Socket.io.
 */
async function processKafkaLogMessage(parsed) {
    const {
        PROJECT_ID,
        project,
        DEPLOYMENT_ID,
        deployment_id,
        stage = 'build',
        category = 'build',
        level = 'info',
        log = '',
        timestamp,
        ...rest
    } = parsed;

    const resolvedDeploymentId = DEPLOYMENT_ID || deployment_id || '';
    const resolvedProjectId = PROJECT_ID || project || '';
    const ts = timestamp || new Date().toISOString();
    const rawMeta = Object.keys(rest).length ? JSON.stringify(rest) : '{}';
    const serializedLog = typeof log === 'string' ? log : JSON.stringify(log);
    const logEventId = uuidv4();

    await logsRepository.insertDeploymentLog({
        eventId: logEventId,
        deploymentId: resolvedDeploymentId,
        projectId: resolvedProjectId,
        stage,
        category,
        level,
        log: serializedLog,
        timestamp: ts,
        rawMeta,
    });

    await deploymentsService.handleLogStatusTransition(
        resolvedDeploymentId,
        resolvedProjectId,
        stage,
        level
    );

    const logPayload = {
        event_id: logEventId,
        project: resolvedProjectId,
        deployment_id: resolvedDeploymentId,
        stage,
        category,
        level,
        log: serializedLog,
        timestamp: ts,
        ...rest,
    };
    logsService.handleIncomingLog(logPayload, `logs:${resolvedProjectId}`);
}

module.exports = {
    processKafkaLogMessage,
};
