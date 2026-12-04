const logsService = require('./logs.service');

/**
 * GET /project/:slug/logs - Returns bounded in-memory log history for a project slug.
 */
function getRecentProjectLogs(req, res) {
    const { slug } = req.params;
    const logs = logsService.getRecentLogs(slug);
    return res.json({
        project: slug,
        total: logs.length,
        logs,
    });
}

/**
 * GET /logs/:id - Queries persistent historical deployment logs from ClickHouse.
 */
async function getDeploymentLogs(req, res) {
    try {
        const deploymentId = req.params.id;
        const limit = Number(req.query.limit) || 1000;
        const logs = await logsService.getDeploymentLogsForUser(req.userId, deploymentId, limit);

        return res.json({
            status: 'success',
            deploymentId,
            total: logs.length,
            logs,
        });
    } catch (error) {
        if (error instanceof Error && !error.publicMessage) {
            error.publicMessage = 'Failed to fetch logs from ClickHouse';
        }
        throw error;
    }
}

module.exports = {
    getRecentProjectLogs,
    getDeploymentLogs,
};
