const path = require('path');
const dotenv = require('dotenv');
const { ANSI } = require('./logger');
const { normalizeBaseDomain } = require('../shared/utils/url');

const rootDir = path.resolve(__dirname, '../..');

// Load api-server/.env explicitly so running from workspace root or api-server/ behaves identically
dotenv.config({ path: path.join(rootDir, '.env') });

const rawGcpCredentials = (process.env.GOOGLE_APPLICATION_CREDENTIALS || '').trim();
const gcpCredentialsIsJson = rawGcpCredentials.startsWith('{');

const env = {
    rootDir,
    port: process.env.PORT || 9000,
    databaseUrl: process.env.DATABASE_URL || '',
    clerk: {
        secretKey: process.env.CLERK_SECRET_KEY || '',
        publishableKey: process.env.CLERK_PUBLISHABLE_KEY || '',
    },
    gcp: {
        projectId: process.env.GCP_PROJECT_ID || '',
        region: process.env.GCP_REGION || 'asia-south1',
        cloudRunJob: process.env.CLOUD_RUN_JOB || 'tiny-vercel',
        credentialsPath:
            process.env.GOOGLE_APPLICATION_CREDENTIALS_PATH ||
            (!gcpCredentialsIsJson ? rawGcpCredentials : ''),
        credentialsJson:
            process.env.GOOGLE_APPLICATION_CREDENTIALS_JSON ||
            (gcpCredentialsIsJson ? rawGcpCredentials : ''),
    },
    proxy: {
        protocol: (process.env.PROXY_PROTOCOL || 'https').trim().replace(/:\/?\/?$/, ''),
        baseDomain: normalizeBaseDomain(process.env.PROXY_BASE_DOMAIN || 'tvdeploy.rohantewari.dev'),
    },
    cors: {
        origin: process.env.CORS_ORIGIN || process.env.FRONTEND_URL || '',
    },
    // Public address of the web dashboard, for links handed out by MCP tools
    dashboardUrl: (process.env.DASHBOARD_URL || '').trim().replace(/\/+$/, ''),
    // Longest a build job can run, including Cloud Run retries
    buildMaxMinutes: Number(process.env.BUILD_MAX_MINUTES) || 60,
    mcp: {
        resourceUrl: (process.env.MCP_RESOURCE_URL || '').trim(),
    },
    github: {
        appId: process.env.GITHUB_APP_ID || '',
        appSlug: process.env.GITHUB_APP_SLUG || '',
        privateKey: process.env.GITHUB_APP_PRIVATE_KEY || '',
        privateKeyPath: process.env.GITHUB_APP_PRIVATE_KEY_PATH || '',
        clientId: process.env.GITHUB_APP_CLIENT_ID || '',
        clientSecret: process.env.GITHUB_APP_CLIENT_SECRET || '',
    },
    encryption: {
        publicKeyPath: process.env.ENCRYPTION_PUBLIC_KEY_PATH || '',
        publicKey: process.env.ENCRYPTION_PUBLIC_KEY || '',
    },
};

if (!env.clerk.secretKey) {
    console.warn(
        `${ANSI.yellow}⚠ CLERK_SECRET_KEY is missing from environment variables. Protected routes will reject requests.${ANSI.reset}`
    );
}

module.exports = env;
