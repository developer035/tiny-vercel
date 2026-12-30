const z = require('zod');
const { requireUser } = require('../mcp.auth');
const { withToolErrors } = require('../mcp.errors');
const { presentProject, presentProjectDetails } = require('../mcp.presenters');
const { jsonResult } = require('../mcp.result');

const readOnly = { readOnlyHint: true, openWorldHint: false };

function registerProjectTools(server, { services, proxy }) {
    server.registerTool(
        'list_projects',
        {
            title: 'List projects',
            description: "Lists the user's Tiny Vercel projects with their live URL and latest deployment.",
            annotations: readOnly,
        },
        withToolErrors(async (ctx) => {
            const { userId } = requireUser(ctx);
            const projects = await services.projects.listUserProjects(userId);
            return jsonResult({ projects: projects.map((project) => presentProject(project, proxy)) });
        })
    );

    server.registerTool(
        'get_project',
        {
            title: 'Get project',
            description: 'Shows one project: repository, build settings and recent deployments.',
            inputSchema: z.object({ projectId: z.uuid().describe('Project ID from list_projects') }),
            annotations: readOnly,
        },
        withToolErrors(async ({ projectId }, ctx) => {
            const { userId } = requireUser(ctx);
            const project = await services.projects.getProjectForUser(projectId, userId);
            return jsonResult(presentProjectDetails(project, proxy));
        })
    );
}

module.exports = registerProjectTools;
