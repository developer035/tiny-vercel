const { z } = require('zod');

const SUBDOMAIN_REGEX = /^[a-z0-9]([a-z0-9-]{1,61}[a-z0-9])?$/;

const createProjectSchema = z.object({
    name: z
        .string({ required_error: 'Project name is required' })
        .trim()
        .min(1, 'Project name is required'),
    gitURL: z
        .string({ required_error: 'GitHub repository URL is required' })
        .url('Invalid repository URL'),
    subDomain: z.string().optional(),
});

module.exports = {
    SUBDOMAIN_REGEX,
    createProjectSchema,
};
