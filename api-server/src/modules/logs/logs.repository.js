const { getClickhouseClient } = require('../../integrations/clickhouse/clickhouse.client');
const { ANSI } = require('../../config/logger');

/**
 * Inserts a normalized container log event into ClickHouse `deployment_logs`.
 * Failures are logged rather than thrown so log streaming continues uninterrupted.
 */
async function insertDeploymentLog({
    eventId,
    deploymentId,
    projectId,
    stage,
    category,
    level,
    log,
    timestamp,
    rawMeta,
}) {
    const clickhouseClient = getClickhouseClient();
    if (!clickhouseClient) return;

    try {
        // ClickHouse DateTime64(3,'UTC') requires 'YYYY-MM-DD HH:MM:SS.mmm' without 'T' or 'Z'
        const chTimestamp = timestamp.replace('T', ' ').replace(/Z$/, '').slice(0, 23);
        await clickhouseClient.insert({
            table: 'deployment_logs',
            values: [
                {
                    event_id: eventId,
                    deployment_id: deploymentId,
                    project_id: projectId,
                    stage,
                    category,
                    level,
                    log,
                    timestamp: chTimestamp,
                    raw_meta: rawMeta,
                },
            ],
            format: 'JSONEachRow',
        });
    } catch (err) {
        console.error(`${ANSI.red}✖ ClickHouse insert error:${ANSI.reset}`, err.message);
    }
}

/**
 * Queries ordered historical logs for a specific deployment from ClickHouse.
 */
async function queryDeploymentLogs(deploymentId, limit) {
    const clickhouseClient = getClickhouseClient();
    const resultSet = await clickhouseClient.query({
        query: `
            SELECT event_id, deployment_id, project_id, stage, category, level, log, timestamp
            FROM deployment_logs
            WHERE deployment_id = {deployment_id: String}
            ORDER BY timestamp ASC
            LIMIT {limit: UInt32}
        `,
        query_params: { deployment_id: deploymentId, limit },
        format: 'JSONEachRow',
    });

    return resultSet.json();
}

module.exports = {
    insertDeploymentLog,
    queryDeploymentLogs,
};
