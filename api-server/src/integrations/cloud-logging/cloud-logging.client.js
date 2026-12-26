const { LoggingServiceV2Client } = require('@google-cloud/logging').v2;
const env = require('../../config/env');
const { ANSI } = require('../../config/logger');
const { resolveGcpClientOptions } = require('../cloud-run/cloud-run.client');

let loggingClient = null;

if (env.gcp.projectId) {
    try {
        loggingClient = new LoggingServiceV2Client(resolveGcpClientOptions());
    } catch (err) {
        console.warn(
            `${ANSI.yellow}⚠ Failed to initialize Cloud Logging client: ${err.message}${ANSI.reset}`
        );
    }
} else {
    console.warn(`${ANSI.yellow}⚠ GCP_PROJECT_ID not set. Cloud Logging is disabled.${ANSI.reset}`);
}

/**
 * Returns the Cloud Logging client singleton, or null when disabled.
 */
function getLoggingClient() {
    return loggingClient;
}

/**
 * Closes the Cloud Logging gRPC channel on shutdown.
 */
async function closeLoggingClient() {
    if (loggingClient) {
        await loggingClient.close();
    }
}

module.exports = {
    getLoggingClient,
    closeLoggingClient,
};
