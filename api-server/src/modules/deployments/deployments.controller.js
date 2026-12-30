const { triggerDeploySchema } = require('./deployments.validation');
const deploymentsService = require('./deployments.service');

/**
 * POST /deploy - Validates request body and dispatches a containerized Cloud Run build.
 */
async function triggerDeployment(req, res) {
    const safeParseResult = triggerDeploySchema.safeParse(req.body);
    if (!safeParseResult.success) {
        return res.status(400).json({
            error: safeParseResult.error.issues || safeParseResult.error.errors,
        });
    }

    try {
        const result = await deploymentsService.triggerDeployment(req.userId, safeParseResult.data.projectId);
        return res.status(202).json({
            status: 'queued',
            message: result.alreadyRunning
                ? 'A build is already running for this project'
                : 'Deployment queued and container dispatched successfully',
            data: result,
        });
    } catch (error) {
        if (error instanceof Error && !error.publicMessage) {
            error.publicMessage = 'Failed to dispatch deployment';
        }
        throw error;
    }
}

/**
 * GET /deployment/:id - Fetches deployment metadata and status for its authenticated owner.
 */
async function getDeployment(req, res) {
    try {
        const deployment = await deploymentsService.getDeploymentForUser(req.params.id, req.userId);
        return res.json({
            status: 'success',
            data: { deployment },
        });
    } catch (error) {
        if (error instanceof Error && !error.publicMessage) {
            error.publicMessage = 'Failed to fetch deployment';
        }
        throw error;
    }
}

/**
 * POST /deployment/:id/cancel - Stops a running build for its authenticated owner.
 */
async function cancelDeployment(req, res) {
    try {
        const { deployment, cancelled } = await deploymentsService.cancelDeployment(req.params.id, req.userId);
        return res.json({
            status: 'success',
            data: { deployment, cancelled },
        });
    } catch (error) {
        if (error instanceof Error && !error.publicMessage) {
            error.publicMessage = 'Failed to cancel deployment';
        }
        throw error;
    }
}

module.exports = {
    triggerDeployment,
    getDeployment,
    cancelDeployment,
};
