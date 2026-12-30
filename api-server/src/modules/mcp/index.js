const env = require('../../config/env');
const { ANSI } = require('../../config/logger');

/**
 * Returns the MCP router wired to the real services, or null when MCP is not configured.
 */
function getOptionalMcpRouter() {
    if (!env.mcp.resourceUrl) return null;

    if (!env.clerk.secretKey || !env.clerk.publishableKey) {
        console.warn(
            `${ANSI.yellow}⚠ MCP is disabled: CLERK_SECRET_KEY and CLERK_PUBLISHABLE_KEY are both required.${ANSI.reset}`
        );
        return null;
    }

    // Loaded here so that a server without MCP does not load the MCP libraries
    const { createMcpRouter } = require('./mcp.routes');
    return createMcpRouter({
        resourceUrl: env.mcp.resourceUrl,
        proxy: env.proxy,
        dashboardUrl: env.dashboardUrl,
        services: {
            projects: require('../projects/projects.service'),
            deployments: require('../deployments/deployments.service'),
            logs: require('../logs/logs.service'),
            environments: require('../environments/environments.service'),
            github: require('../github/github.service'),
        },
    });
}

module.exports = {
    getOptionalMcpRouter,
};
