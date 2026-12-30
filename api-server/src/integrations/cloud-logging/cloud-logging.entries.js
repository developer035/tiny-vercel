const env = require('../../config/env');
const { getLoggingClient } = require('./cloud-logging.client');

// Must match LOG_SOURCE in build-server/script.js
const LOG_SOURCE = 'tiny-vercel-builder';
const MAX_PAGE_SIZE = 1000;
// A page can be empty yet still carry a token, so bound the requests spent per query
const MAX_PAGES = 20;
const EXECUTION_LABEL = 'run.googleapis.com/execution_name';
const ATTEMPT_LABEL = 'run.googleapis.com/task_attempt';

/**
 * Quotes a value as a Logging query language string literal.
 */
function quote(value) {
    return JSON.stringify(String(value));
}

/**
 * Builds the filter selecting build worker entries, optionally narrowed by extra clauses.
 */
function buildLogFilter(...extraClauses) {
    const { projectId, region, cloudRunJob } = env.gcp;
    return [
        'resource.type="cloud_run_job"',
        `resource.labels.job_name=${quote(cloudRunJob)}`,
        `resource.labels.location=${quote(region)}`,
        `logName=${quote(`projects/${projectId}/logs/run.googleapis.com%2Fstdout`)}`,
        `jsonPayload.log_source=${quote(LOG_SOURCE)}`,
        ...extraClauses,
    ].join(' AND ');
}

function decodeValue(value) {
    if (!value) return null;
    if (value.structValue) return decodeStruct(value.structValue);
    if (value.listValue) return (value.listValue.values || []).map(decodeValue);
    return value.stringValue ?? value.numberValue ?? value.boolValue ?? null;
}

/**
 * Converts a protobuf Struct into a plain object.
 */
function decodeStruct(struct) {
    return Object.fromEntries(
        Object.entries(struct?.fields || {}).map(([key, value]) => [key, decodeValue(value)])
    );
}

/**
 * Returns the entry's Cloud Logging timestamp in epoch milliseconds, or null when absent.
 */
function getEntryTimeMs(entry) {
    if (!entry?.timestamp) return null;
    return Number(entry.timestamp.seconds || 0) * 1000 + Math.floor((entry.timestamp.nanos || 0) / 1e6);
}

/**
 * Maps a raw LogEntry to the log shape consumed by the REST API and Socket.io clients.
 */
function mapLogEntry(entry) {
    const {
        message,
        log_source,
        project = '',
        deployment_id = '',
        stage = 'build',
        category = 'build',
        level = 'info',
        emitted_at,
        seq = 0,
        ...meta
    } = decodeStruct(entry.jsonPayload);
    const attempt = entry.labels?.[ATTEMPT_LABEL];

    return {
        event_id: entry.insertId,
        deployment_id,
        project,
        project_id: project,
        stage,
        category,
        level,
        log: message ?? '',
        timestamp: emitted_at || new Date(getEntryTimeMs(entry) ?? Date.now()).toISOString(),
        seq,
        severity: entry.severity || null,
        execution: entry.labels?.[EXECUTION_LABEL] || null,
        attempt: attempt === undefined ? null : Number(attempt),
        meta,
    };
}

/**
 * Orders logs by emit time, using the worker's sequence number within the same millisecond.
 */
function compareLogs(a, b) {
    return Date.parse(a.timestamp) - Date.parse(b.timestamp) || a.seq - b.seq;
}

/**
 * Lists stored build log entries matching the filter, returned oldest first.
 * When more than `limit` match, `newestFirst` keeps the latest ones instead of the earliest.
 */
async function listEntries({ filter, limit, newestFirst = false }) {
    const client = getLoggingClient();
    // As in the tail: an initialization error inside listLogEntries() would crash the process
    await client.initialize();
    const entries = [];
    let pageToken = '';

    for (let page = 0; page < MAX_PAGES && entries.length < limit; page++) {
        const [pageEntries, , response] = await client.listLogEntries(
            {
                resourceNames: [`projects/${env.gcp.projectId}`],
                filter,
                orderBy: newestFirst ? 'timestamp desc' : 'timestamp asc',
                pageSize: Math.min(limit, MAX_PAGE_SIZE),
                pageToken,
            },
            { autoPaginate: false }
        );
        entries.push(...pageEntries);
        pageToken = response?.nextPageToken || '';
        if (!pageToken) break;
    }

    return entries.slice(0, limit).map(mapLogEntry).sort(compareLogs);
}

module.exports = {
    buildLogFilter,
    quote,
    getEntryTimeMs,
    mapLogEntry,
    compareLogs,
    listEntries,
};
