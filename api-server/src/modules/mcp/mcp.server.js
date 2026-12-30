const { McpServer } = require('@modelcontextprotocol/server');
const { TasksExtension } = require('@modelcontextprotocol/server/ext/tasks');
const { taskPrincipal } = require('./mcp.auth');
const { createDeploymentTaskStore } = require('./tasks/deployment-task.store');
const registerAccountTools = require('./tools/account.tools');
const registerProjectTools = require('./tools/projects.tools');
const registerDeploymentTools = require('./tools/deployments.tools');
const registerLogTools = require('./tools/logs.tools');

const POLL_INTERVAL_MS = 5000;
const INSTRUCTIONS =
    'Tiny Vercel builds and hosts web projects from GitHub repositories. ' +
    'Start with list_projects to get project IDs. After deploy_project, follow progress with get_deployment; ' +
    'if it fails, read get_deployment_logs with errorsOnly.';

/**
 * Returns a factory that builds a fresh MCP server per request. Services are passed in
 * so this module holds no business logic of its own and can be tested without a database.
 */
function createMcpServerFactory({ services, proxy }) {
    const tasks = new TasksExtension(createDeploymentTaskStore({ deployments: services.deployments, proxy }), {
        principal: taskPrincipal,
        defaultTtlMs: null,
        defaultPollIntervalMs: POLL_INTERVAL_MS,
    });

    return () => {
        const server = new McpServer(
            { name: 'tiny-vercel', version: '1.0.0' },
            { instructions: INSTRUCTIONS, extensions: [tasks] }
        );
        const dependencies = { services, proxy, tasks };

        registerAccountTools(server, dependencies);
        registerProjectTools(server, dependencies);
        registerDeploymentTools(server, dependencies);
        registerLogTools(server, dependencies);

        return server;
    };
}

module.exports = {
    createMcpServerFactory,
};
