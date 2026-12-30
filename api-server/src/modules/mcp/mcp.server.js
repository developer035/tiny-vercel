const { McpServer } = require('@modelcontextprotocol/server');
const { TasksExtension } = require('@modelcontextprotocol/server/ext/tasks');
const { taskPrincipal } = require('./mcp.auth');
const { createDeploymentTaskStore } = require('./tasks/deployment-task.store');
const registerAccountTools = require('./tools/account.tools');
const registerProjectTools = require('./tools/projects.tools');
const registerDeploymentTools = require('./tools/deployments.tools');
const registerLogTools = require('./tools/logs.tools');
const registerEnvironmentTools = require('./tools/environment.tools');
const registerRepositoryTools = require('./tools/repositories.tools');

const POLL_INTERVAL_MS = 5000;
const INSTRUCTIONS =
    'Tiny Vercel builds and hosts web projects from GitHub repositories. ' +
    'Start with list_projects to get project IDs. To set up a new project: list_repositories, inspect_repository, ' +
    'create_project, then check_environment. Before a first deployment, call check_environment. ' +
    'Never ask for, accept or repeat environment variable values: the user types them on the dashboard. ' +
    'After deploy_project, follow progress with get_deployment; if it fails, read get_deployment_logs with errorsOnly.';

/**
 * Returns a factory that builds a fresh MCP server per request. Services are passed in
 * so this module holds no business logic of its own and can be tested without a database.
 */
function createMcpServerFactory({ services, proxy, dashboardUrl }) {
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
        const dependencies = { services, proxy, dashboardUrl, tasks };

        registerAccountTools(server, dependencies);
        registerProjectTools(server, dependencies);
        registerDeploymentTools(server, dependencies);
        registerLogTools(server, dependencies);
        registerEnvironmentTools(server, dependencies);
        registerRepositoryTools(server, dependencies);

        return server;
    };
}

module.exports = {
    createMcpServerFactory,
};
