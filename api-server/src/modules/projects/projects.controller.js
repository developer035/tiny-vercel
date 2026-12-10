const { createProjectSchema, availabilityQuerySchema } = require('./projects.validation');
const projectsService = require('./projects.service');

/**
 * GET /projects - Lists all projects owned by the authenticated user.
 */
async function listProjects(req, res) {
    try {
        const projects = await projectsService.listUserProjects(req.userId);
        return res.json({
            status: 'success',
            data: { projects },
        });
    } catch (error) {
        if (error instanceof Error && !error.publicMessage) {
            error.publicMessage = 'Failed to fetch projects';
        }
        throw error;
    }
}

/**
 * GET /project/:id - Retrieves a single project by ID for the authenticated owner.
 */
async function getProject(req, res) {
    try {
        const project = await projectsService.getProjectForUser(req.params.id, req.userId);
        return res.json({
            status: 'success',
            data: { project },
        });
    } catch (error) {
        if (error instanceof Error && !error.publicMessage) {
            error.publicMessage = 'Failed to fetch project';
        }
        throw error;
    }
}

/**
 * GET /slug/generate - Returns a globally unique generated subdomain slug.
 */
async function generateSubdomain(req, res) {
    try {
        const subDomain = await projectsService.generateUniqueSubDomain();
        return res.json({
            status: 'success',
            data: { subDomain },
        });
    } catch (error) {
        if (error instanceof Error && !error.publicMessage) {
            error.publicMessage = 'Failed to generate unique subdomain';
        }
        throw error;
    }
}

/**
 * POST /project - Validates request body and creates a new project for the user.
 */
async function createProject(req, res) {
    const safeParseResult = createProjectSchema.safeParse(req.body);
    if (!safeParseResult.success) {
        return res.status(400).json({
            error: safeParseResult.error.issues || safeParseResult.error.errors,
        });
    }

    try {
        const result = await projectsService.createProjectForUser(req.userId, safeParseResult.data);
        return res.status(201).json({
            status: 'success',
            data: result,
        });
    } catch (error) {
        if (error instanceof Error && !error.publicMessage) {
            error.publicMessage = 'Failed to create project in database';
        }
        throw error;
    }
}

/**
 * GET /projects/availability - Checks per-owner name and global subdomain availability in Postgres.
 */
async function checkAvailability(req, res) {
    const parsed = availabilityQuerySchema.safeParse(req.query || {});
    if (!parsed.success) {
        return res.status(400).json({
            status: 'error',
            error: parsed.error.issues || parsed.error.errors,
            message: parsed.error.issues?.[0]?.message || 'Invalid availability query parameters',
        });
    }

    try {
        const result = await projectsService.checkProjectAvailability(req.userId, parsed.data);
        return res.json({
            status: 'success',
            data: result,
        });
    } catch (error) {
        if (error instanceof Error && !error.publicMessage) {
            error.publicMessage = 'Failed to check project availability';
        }
        throw error;
    }
}

module.exports = {
    listProjects,
    getProject,
    generateSubdomain,
    createProject,
    checkAvailability,
};
