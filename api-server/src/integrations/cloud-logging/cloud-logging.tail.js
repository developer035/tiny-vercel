const env = require('../../config/env');
const { ANSI } = require('../../config/logger');
const { getLoggingClient } = require('./cloud-logging.client');
const {
    buildLogFilter,
    quote,
    getEntryTimeMs,
    mapLogEntry,
    compareLogs,
    listEntries,
} = require('./cloud-logging.entries');

const GRPC_PERMISSION_DENIED = 7;
const BUFFER_WINDOW_SECONDS = 2;
const MIN_RECONNECT_MS = 1000;
const MAX_RECONNECT_MS = 60 * 1000;
const STABLE_STREAM_MS = 60 * 1000;
const CATCH_UP_DELAY_MS = 5000;
const CATCH_UP_OVERLAP_MS = 30 * 1000;
const CATCH_UP_LIMIT = 5000;
const STARTUP_LOOKBACK_MS = 60 * 60 * 1000;
const MAX_SEEN_IDS = 20000;

let handlers = null;
let stopped = true;
let activeStream = null;
let reconnectTimer = null;
let reconnectAttempts = 0;
let catchUpTimer = null;
let catchUpFromMs = null;
let lastSeenMs = 0;
let queue = Promise.resolve();
const seenIds = new Set();

function describeError(err) {
    return err?.code === GRPC_PERMISSION_DENIED
        ? `${err.message} (grant roles/logging.viewer to the API server's service account)`
        : err?.message || String(err);
}

function markSeen(eventId) {
    if (seenIds.has(eventId)) return false;
    seenIds.add(eventId);
    if (seenIds.size > MAX_SEEN_IDS) {
        seenIds.delete(seenIds.values().next().value);
    }
    return true;
}

/**
 * Queues unseen logs so they are handled one at a time, in order.
 */
function enqueueLogs(logs) {
    for (const log of logs) {
        if (!markSeen(log.event_id)) continue;
        queue = queue
            .then(() => handlers.onLog(log))
            .catch((err) => {
                console.error(`${ANSI.red}✖ Failed to process build log:${ANSI.reset}`, err.message);
            });
    }
}

/**
 * Schedules a re-read of stored entries to fill a gap in the live stream.
 * Requests made while one is pending are merged into it.
 */
function scheduleCatchUp(fromMs) {
    catchUpFromMs = catchUpFromMs === null ? fromMs : Math.min(catchUpFromMs, fromMs);
    if (catchUpTimer || stopped) return;

    catchUpTimer = setTimeout(async () => {
        const since = new Date(catchUpFromMs - CATCH_UP_OVERLAP_MS).toISOString();
        catchUpTimer = null;
        catchUpFromMs = null;
        try {
            const logs = await listEntries({
                filter: buildLogFilter(`timestamp>=${quote(since)}`),
                limit: CATCH_UP_LIMIT,
            });
            if (!stopped) enqueueLogs(logs);
        } catch (err) {
            console.error(`${ANSI.red}✖ Build log catch-up failed:${ANSI.reset}`, describeError(err));
        }
    }, CATCH_UP_DELAY_MS);
}

function handleTailResponse(response) {
    const previousSeenMs = lastSeenMs;
    const entries = response.entries || [];
    for (const entry of entries) {
        lastSeenMs = Math.max(lastSeenMs, getEntryTimeMs(entry) || 0);
    }
    enqueueLogs(entries.map(mapLogEntry).sort(compareLogs));

    const suppressed = (response.suppressionInfo || []).reduce(
        (total, info) => total + (info.suppressedCount || 0),
        0
    );
    if (suppressed > 0) {
        console.warn(
            `${ANSI.yellow}⚠ Live tail skipped at least ${suppressed} log entries. Re-reading them.${ANSI.reset}`
        );
        scheduleCatchUp(previousSeenMs);
    }
}

async function openStream() {
    const openedAt = Date.now();
    let closed = false;

    const handleClose = (err) => {
        if (closed) return;
        closed = true;
        activeStream = null;
        if (stopped) return;

        if (Date.now() - openedAt >= STABLE_STREAM_MS) reconnectAttempts = 0;
        const backoffMs = Math.min(MIN_RECONNECT_MS * 2 ** reconnectAttempts, MAX_RECONNECT_MS);
        const delayMs = Math.round(backoffMs * (0.5 + Math.random() / 2));
        reconnectAttempts += 1;

        console.warn(
            `${ANSI.yellow}⚠ Cloud Logging tail closed${err ? `: ${describeError(err)}` : ''}. ` +
                `Reconnecting in ${delayMs}ms${ANSI.reset}`
        );
        reconnectTimer = setTimeout(() => {
            openStream();
            scheduleCatchUp(lastSeenMs);
        }, delayMs);
    };

    try {
        const client = getLoggingClient();
        // tailLogEntries() rethrows initialization errors out of band, which would crash
        // the process, so initialize first to route them into the reconnect path
        await client.initialize();
        if (stopped) return;
        const stream = client.tailLogEntries();
        activeStream = stream;
        stream.on('data', handleTailResponse);
        stream.on('error', handleClose);
        stream.on('end', () => handleClose());
        stream.on('close', () => handleClose());
        stream.write({
            resourceNames: [`projects/${env.gcp.projectId}`],
            filter: buildLogFilter(),
            bufferWindow: { seconds: BUFFER_WINDOW_SECONDS },
        });
    } catch (err) {
        handleClose(err);
    }
}

/**
 * Re-applies terminal statuses for builds that finished while this server was down.
 */
async function recoverTerminalStatuses() {
    const since = new Date(Date.now() - STARTUP_LOOKBACK_MS).toISOString();
    try {
        const logs = await listEntries({
            filter: buildLogFilter(
                `timestamp>=${quote(since)}`,
                'jsonPayload.stage=("ready" OR "error")'
            ),
            limit: CATCH_UP_LIMIT,
        });
        for (const log of logs) {
            await handlers.onRecoveredTerminalLog(log);
        }
    } catch (err) {
        console.error(`${ANSI.red}✖ Build status recovery failed:${ANSI.reset}`, describeError(err));
    }
}

/**
 * Streams build worker logs from Cloud Logging for the lifetime of the server.
 * `onLog` receives each live log once; `onRecoveredTerminalLog` receives recent
 * ready/error logs at startup and should only update deployment status.
 */
function startLogTail({ onLog, onRecoveredTerminalLog }) {
    if (!getLoggingClient()) {
        console.warn(`${ANSI.yellow}⚠ Cloud Logging is not configured. Live build logs are disabled.${ANSI.reset}`);
        return;
    }

    handlers = { onLog, onRecoveredTerminalLog };
    stopped = false;
    lastSeenMs = Date.now();
    openStream();
    recoverTerminalStatuses();
    console.log(`${ANSI.cyan}ℹ${ANSI.reset} Tailing build logs for Cloud Run job: ${env.gcp.cloudRunJob}`);
}

/**
 * Stops tailing and cancels pending reconnects on server shutdown.
 */
function stopLogTail() {
    stopped = true;
    clearTimeout(reconnectTimer);
    clearTimeout(catchUpTimer);
    catchUpTimer = null;
    if (activeStream) {
        activeStream.cancel();
        activeStream = null;
    }
}

module.exports = {
    startLogTail,
    stopLogTail,
};
