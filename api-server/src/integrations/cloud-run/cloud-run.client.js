const { JobsClient } = require('@google-cloud/run').v2;
const env = require('../../config/env');
const { ANSI } = require('../../config/logger');

let runClient = null;

if (env.gcp.projectId) {
    runClient = new JobsClient();
} else {
    console.warn(
        `${ANSI.yellow}⚠ GCP_PROJECT_ID is missing from environment variables. Cloud Run Job dispatch will fail if triggered.${ANSI.reset}`
    );
}

/**
 * Returns the Google Cloud Run JobsClient singleton, or null if GCP_PROJECT_ID is missing.
 */
function getCloudRunClient() {
    return runClient;
}

/**
 * Builds the canonical Cloud Run Job resource path.
 */
function getJobResourceName() {
    return (
        `projects/${env.gcp.projectId}` +
        `/locations/${env.gcp.region}` +
        `/jobs/${env.gcp.cloudRunJob}`
    );
}

module.exports = {
    getCloudRunClient,
    getJobResourceName,
};
