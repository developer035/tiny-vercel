const z = require('zod');
const { requireUser } = require('../mcp.auth');
const { withToolErrors } = require('../mcp.errors');
const { presentEnvironmentChecklist } = require('../mcp.presenters');
const { jsonResult } = require('../mcp.result');

/*
 * No tool here takes or returns a variable value, so secrets never pass through a model.
 */

function registerEnvironmentTools(server, { services, dashboardUrl }) {
    server.registerTool(
        'check_environment',
        {
            title: 'Check environment variables',
            description:
                "Names the environment variables a project still needs, read from its repository's .env.example, " +
                'and gives the dashboard link where the user enters the values. Never returns or accepts values.',
            inputSchema: z.object({ projectId: z.uuid().describe('Project ID from list_projects') }),
            annotations: { readOnlyHint: true, openWorldHint: true },
        },
        withToolErrors(async ({ projectId }, ctx) => {
            const { userId } = requireUser(ctx);
            const checklist = await services.environments.getEnvironmentChecklist(userId, projectId);
            return jsonResult(presentEnvironmentChecklist(checklist, dashboardUrl));
        })
    );
}

module.exports = registerEnvironmentTools;
