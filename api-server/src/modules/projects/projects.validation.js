const { z } = require('zod');
const { replaceEnvironmentBodySchema } = require('../environments/environments.validation');

const SUBDOMAIN_REGEX = /^[a-z0-9]([a-z0-9-]{1,61}[a-z0-9])?$/;
const PROJECT_NAME_MAX_LENGTH = 100;

const envScopeItemsSchema = z.preprocess(
    (val) => (Array.isArray(val) ? { variables: val } : val),
    replaceEnvironmentBodySchema
);

const optionalTrimmedQuery = z.preprocess(
    (val) => (typeof val === 'string' && val.trim() === '' ? undefined : val),
    z.string().trim().max(200).optional()
);

const optionalUuidQuery = z.preprocess(
    (val) => (typeof val === 'string' && val.trim() === '' ? undefined : val),
    z.string().trim().uuid('excludeProjectId must be a valid UUID').optional()
);

const availabilityQuerySchema = z
    .object({
        name: optionalTrimmedQuery,
        subDomain: optionalTrimmedQuery,
        excludeProjectId: optionalUuidQuery,
    })
    .refine((q) => Boolean(q.name || q.subDomain), {
        message: 'Provide at least name or subDomain to check availability',
    });

const createProjectSchema = z.object({
    repositoryId: z
        .string({ required_error: 'Repository selection is required' })
        .trim()
        .min(1, 'Repository selection is required'),
    name: z
        .string({ required_error: 'Project name is required' })
        .trim()
        .min(1, 'Project name is required')
        .max(PROJECT_NAME_MAX_LENGTH, `Project name must be at most ${PROJECT_NAME_MAX_LENGTH} characters`),
    subDomain: z
        .string({ required_error: 'Subdomain slug is required' })
        .trim()
        .toLowerCase()
        .regex(
            SUBDOMAIN_REGEX,
            'Subdomain must be 3-63 characters, start and end with a lowercase letter or number, and contain only lowercase letters, numbers, and hyphens.'
        ),
    productionBranch: z.string().trim().min(1).max(255).nullable().optional(),
    autoDeploy: z.boolean().optional().default(true),
    rootDirectory: z
        .string()
        .trim()
        .max(255)
        .optional()
        .default('/')
        .refine((v) => !v.includes('..') && !v.includes('\0'), 'Invalid root directory path'),
    framework: z.string().trim().max(64).nullable().optional(),
    installCommand: z.string().trim().max(500).nullable().optional(),
    buildCommand: z.string().trim().max(500).nullable().optional(),
    outputDirectory: z
        .string()
        .trim()
        .max(255)
        .nullable()
        .optional()
        .refine((v) => !v || (!v.includes('..') && !v.includes('\0')), 'Invalid output directory path'),
    nodeVersion: z.enum(['auto', '22', '20', '18']).optional().default('auto'),
    envVars: z
        .object({
            PRODUCTION: envScopeItemsSchema.optional(),
            PREVIEW: envScopeItemsSchema.optional(),
            DEPLOYMENT: envScopeItemsSchema.optional(),
        })
        .optional()
        .default({}),
    deployNow: z.boolean().optional().default(true),
});

module.exports = {
    SUBDOMAIN_REGEX,
    PROJECT_NAME_MAX_LENGTH,
    availabilityQuerySchema,
    createProjectSchema,
};
