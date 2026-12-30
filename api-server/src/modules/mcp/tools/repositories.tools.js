const z = require('zod');
const { requireUser } = require('../mcp.auth');
const { withToolErrors } = require('../mcp.errors');
const { presentRepository, presentInspection } = require('../mcp.presenters');
const { jsonResult } = require('../mcp.result');

function registerRepositoryTools(server, { services, dashboardUrl }) {
    server.registerTool(
        'list_repositories',
        {
            title: 'List repositories',
            description:
                "Lists the GitHub repositories the user has connected to Tiny Vercel, most recently pushed first, " +
                'as of the last sync on the dashboard.',
            inputSchema: z.object({
                query: z.string().max(100).optional().describe('Part of the repository name'),
                limit: z.number().int().min(1).max(50).default(20),
            }),
            annotations: { readOnlyHint: true, openWorldHint: false },
        },
        withToolErrors(async ({ query, limit }, ctx) => {
            const { userId } = requireUser(ctx);
            const all = await services.github.listSyncedRepositories(userId);
            const needle = (query || '').toLowerCase();
            const matches = all.filter((repository) => repository.fullName.toLowerCase().includes(needle));
            const connect = dashboardUrl ? `${dashboardUrl}/new` : 'the New Project page of the dashboard';
            return jsonResult({
                repositories: matches.slice(0, limit).map(presentRepository),
                total: matches.length,
                ...(all.length === 0
                    ? { nextStep: `No repositories are connected. Ask the user to connect GitHub at ${connect}.` }
                    : {}),
            });
        })
    );

    server.registerTool(
        'inspect_repository',
        {
            title: 'Inspect repository',
            description:
                'Shows the framework, build commands and folders with a package.json for one repository, ' +
                'before creating a project from it.',
            inputSchema: z.object({
                repositoryId: z.string().min(1).max(64).describe('Repository ID from list_repositories'),
                branch: z.string().trim().min(1).max(255).optional().describe('Defaults to the default branch'),
                rootDirectory: z.string().max(255).optional().describe('Defaults to the recommended folder'),
            }),
            annotations: { readOnlyHint: true, openWorldHint: true },
        },
        withToolErrors(async ({ repositoryId, branch, rootDirectory }, ctx) => {
            const { userId } = requireUser(ctx);
            const scan = await services.github.detectPackageJsonLocations(userId, repositoryId, { branch });
            const settings = await services.github.detectBuildSettings(userId, repositoryId, {
                branch: scan.branch,
                root: rootDirectory ?? scan.recommendedRoot ?? '/',
            });
            return jsonResult(presentInspection(scan, settings));
        })
    );
}

module.exports = registerRepositoryTools;
