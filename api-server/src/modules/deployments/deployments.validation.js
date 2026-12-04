const { z } = require('zod');

const triggerDeploySchema = z.object({
    projectId: z
        .string({ required_error: 'projectId is required' })
        .min(1, 'projectId cannot be empty'),
});

module.exports = {
    triggerDeploySchema,
};
