const AppError = require('../../shared/errors/app-error');
const environmentsService = require('./environments.service');
const {
    environmentTypeSchema,
    replaceEnvironmentBodySchema,
} = require('./environments.validation');

/**
 * GET /project/:id/environments - Lists sanitized environment documents for all scopes.
 */
async function getProjectEnvironments(req, res) {
    const data = await environmentsService.getEnvironmentsForProject(req.userId, req.params.id);
    return res.json({
        status: 'success',
        data,
    });
}

/**
 * GET /project/:id/environments/checklist - Names the variables still missing, from .env.example.
 */
async function getEnvironmentChecklist(req, res) {
    const data = await environmentsService.getEnvironmentChecklist(req.userId, req.params.id);
    return res.json({
        status: 'success',
        data,
    });
}

/**
 * PUT /project/:id/environments/:environmentType - Replaces the full variables document for one scope.
 */
async function updateProjectEnvironment(req, res) {
    const typeResult = environmentTypeSchema.safeParse(
        String(req.params.environmentType || '').toUpperCase()
    );
    if (!typeResult.success) {
        throw new AppError(400, typeResult.error.issues?.[0]?.message || 'Invalid environment type');
    }

    const bodyResult = replaceEnvironmentBodySchema.safeParse(req.body || {});
    if (!bodyResult.success) {
        return res.status(400).json({
            status: 'error',
            error: bodyResult.error.issues,
            message: bodyResult.error.issues?.[0]?.message || 'Invalid environment variables payload',
        });
    }

    const data = await environmentsService.replaceEnvironmentDocument(
        req.userId,
        req.params.id,
        typeResult.data,
        bodyResult.data.variables
    );

    return res.json({
        status: 'success',
        data,
    });
}

module.exports = {
    getProjectEnvironments,
    getEnvironmentChecklist,
    updateProjectEnvironment,
};
