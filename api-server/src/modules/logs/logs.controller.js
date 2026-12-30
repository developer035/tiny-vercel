const logsService = require('./logs.service');

/**
 * GET /logs/:id - Queries persistent historical deployment logs from Cloud Logging.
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
            error.publicMessage = 'Failed to fetch deployment logs';
        }
        throw error;
    }
}

module.exports = {
    getDeploymentLogs,
};
