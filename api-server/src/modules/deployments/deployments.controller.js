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
            message: 'Deployment queued and container dispatched successfully',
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

module.exports = {
    triggerDeployment,
    getDeployment,
};
