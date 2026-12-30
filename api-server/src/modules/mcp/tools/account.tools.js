const { requireUser } = require('../mcp.auth');
const { withToolErrors } = require('../mcp.errors');
const { jsonResult } = require('../mcp.result');

function registerAccountTools(server) {
    server.registerTool(
        'whoami',
        {
            title: 'Who am I',
            description: 'Shows which Tiny Vercel account is connected and whether it may start or cancel deployments.',
            annotations: { readOnlyHint: true, openWorldHint: false },
        },
        withToolErrors(async (ctx) => {
            const user = requireUser(ctx);
            return jsonResult({ userId: user.userId, canDeploy: user.canWrite });
        })
    );
}

module.exports = registerAccountTools;
