const z = require('zod');
const { requireAdditionalScopes } = require('@clerk/mcp-tools/express');
const { SUBDOMAIN_REGEX, PROJECT_NAME_MAX_LENGTH } = require('../../projects/projects.validation');
const { WRITE_SCOPE, requireUser, requireWriter } = require('../mcp.auth');
const { withToolErrors } = require('../mcp.errors');
const {
    presentProject,
    presentProjectDetails,
    presentCreatedProject,
    presentEnvironmentChecklist,
} = require('../mcp.presenters');
const { jsonResult } = require('../mcp.result');

const readOnly = { readOnlyHint: true, openWorldHint: false };

function registerProjectTools(server, { services, proxy, dashboardUrl }) {
    // The project exists by now, so a failed check is reported in the reply rather than raised
    const environmentOf = async (userId, projectId) => {
        try {
            const checklist = await services.environments.getEnvironmentChecklist(userId, projectId);
            return presentEnvironmentChecklist(checklist, dashboardUrl);
        } catch (error) {
            console.warn('MCP: could not check variables of a new project:', error.message);
            return null;
        }
    };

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

    server.registerTool(
        'create_project',
        {
            title: 'Create project',
            description:
                'Creates a project from one of the repositories in list_repositories, using the build settings ' +
                'detected in it. It does not deploy. Call inspect_repository first to choose the branch and ' +
                'root directory.',
            inputSchema: z.object({
                repositoryId: z.string().min(1).max(64).describe('Repository ID from list_repositories'),
                name: z.string().trim().min(1).max(PROJECT_NAME_MAX_LENGTH).describe('Project name'),
                subDomain: z
                    .string()
                    .regex(SUBDOMAIN_REGEX)
                    .optional()
                    .describe('Address of the live site. Generated when left out'),
                branch: z.string().trim().min(1).max(255).optional().describe('Defaults to the default branch'),
                rootDirectory: z
                    .string()
                    .max(255)
                    .optional()
                    .describe('Folder holding the app, as reported by inspect_repository. Defaults to the root'),
            }),
            annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
            scopeChallenge: requireAdditionalScopes(WRITE_SCOPE),
        },
        withToolErrors(async (input, ctx) => {
            const { userId } = requireWriter(ctx);
            const project = await services.projects.createProjectFromRepository(userId, input);
            const environment = await environmentOf(userId, project.id);
            return jsonResult(presentCreatedProject(project, proxy, environment));
        })
    );
}

module.exports = registerProjectTools;
