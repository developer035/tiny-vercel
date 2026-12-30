const { JobsClient, ExecutionsClient } = require('@google-cloud/run').v2;
const { GoogleAuth, JWT } = require('google-auth-library');
const env = require('../../config/env');
const { ANSI } = require('../../config/logger');
const {
    isJsonContent,
    normalizePemContent,
    readEnvVar,
    resolveExistingFilePath,
    stripSurroundingQuotes,
} = require('../../shared/utils/env-secret');

function buildClientOptionsFromJson(rawJson) {
    const cleaned = stripSurroundingQuotes(rawJson);
    const parsed = JSON.parse(cleaned);
    if (!parsed || !parsed.client_email || !parsed.private_key) {
        throw new Error('Service account JSON must include client_email and private_key');
    }

    const authClient = new JWT({
        email: parsed.client_email,
        key: normalizePemContent(parsed.private_key),
        scopes: JobsClient.scopes,
    });
    const projectId = env.gcp.projectId || parsed.project_id || '';

    return {
        auth: new GoogleAuth({ authClient }),
        ...(projectId ? { projectId } : {}),
    };
}

function resolveGcpClientOptions() {
    const explicitPath = readEnvVar('GOOGLE_APPLICATION_CREDENTIALS_PATH', '');
    const defaultCredsVar = readEnvVar('GOOGLE_APPLICATION_CREDENTIALS', '');
    const pathCandidate =
        explicitPath.trim() || (!isJsonContent(defaultCredsVar) ? defaultCredsVar.trim() : '');
    const inlineJson =
        readEnvVar('GOOGLE_APPLICATION_CREDENTIALS_JSON', env.gcp.credentialsJson).trim() ||
        (isJsonContent(defaultCredsVar) ? defaultCredsVar.trim() : '');

    if (pathCandidate) {
        if (isJsonContent(pathCandidate)) {
            return buildClientOptionsFromJson(pathCandidate);
        }

        const resolvedFile = resolveExistingFilePath(pathCandidate, env.rootDir);
        if (!resolvedFile) {
            console.warn(`${ANSI.yellow}⚠ GCP credentials file not found: ${pathCandidate}${ANSI.reset}`);
            return env.gcp.projectId ? { projectId: env.gcp.projectId } : {};
        }

        return {
            keyFilename: resolvedFile,
            ...(env.gcp.projectId ? { projectId: env.gcp.projectId } : {}),
        };
    }

    if (inlineJson) {
        return buildClientOptionsFromJson(inlineJson);
    }

    return env.gcp.projectId ? { projectId: env.gcp.projectId } : {};
}

let runClient = null;
let executionsClient = null;

if (env.gcp.projectId) {
    try {
        const options = resolveGcpClientOptions();
        runClient = new JobsClient(options);
        executionsClient = new ExecutionsClient(options);
    } catch (err) {
        console.warn(`${ANSI.yellow}⚠ Failed to initialize Cloud Run client: ${err.message}${ANSI.reset}`);
        runClient = new JobsClient();
        executionsClient = new ExecutionsClient();
    }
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
 * Returns the Cloud Run ExecutionsClient singleton, or null if GCP_PROJECT_ID is missing.
 */
function getExecutionsClient() {
    return executionsClient;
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
    getExecutionsClient,
    getJobResourceName,
    resolveGcpClientOptions,
};
