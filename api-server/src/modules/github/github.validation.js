const { z } = require('zod');
const AppError = require('../../shared/errors/app-error');

const repoIdParamsSchema = z.object({
    repoId: z.string().regex(/^\d+$/, 'repoId must be a numeric GitHub repository ID'),
});

const treeQuerySchema = z.object({
    branch: z.string().trim().min(1).optional(),
    path: z.string().optional(),
    treeSha: z
        .string()
        .trim()
        .regex(/^[0-9a-f]{40}$/i, 'Invalid Git tree SHA')
        .optional(),
});

const packageJsonQuerySchema = z.object({
    branch: z.string().trim().min(1).optional(),
});

const buildSettingsQuerySchema = z.object({
    branch: z.string().trim().min(1).optional(),
    root: z.string().optional(),
});

const installationCallbackSchema = z
    .object({
        installationId: z.union([z.string(), z.number()]).optional(),
        installation_id: z.union([z.string(), z.number()]).optional(),
        code: z.string().trim().min(1).optional(),
    })
    .transform((data) => {
        const rawInstall = data.installationId ?? data.installation_id;
        const installationId =
            rawInstall !== undefined && rawInstall !== null && String(rawInstall).trim() !== ''
                ? String(rawInstall).trim()
                : undefined;
        return {
            installationId,
            code: data.code,
        };
    })
    .refine((data) => Boolean(data.installationId || data.code), {
        message: 'Either installationId or OAuth authorization code is required',
    })
    .refine((data) => !data.installationId || /^\d+$/.test(data.installationId), {
        message: 'installationId must be a numeric GitHub installation ID',
    });

/**
 * Validates and normalizes a repository subpath into relative segments without traversal.
 */
function sanitizeRepoPath(rawPath) {
    if (!rawPath || typeof rawPath !== 'string') return '';
    const trimmed = rawPath.trim().replace(/^\/+|\/+$/g, '');
    if (!trimmed) return '';

    const segments = trimmed.split('/').filter(Boolean);
    if (segments.some((seg) => seg === '..' || seg === '.' || seg.includes('\0'))) {
        throw new AppError(400, 'Invalid repository directory path');
    }
    return segments.join('/');
}

module.exports = {
    repoIdParamsSchema,
    treeQuerySchema,
    packageJsonQuerySchema,
    buildSettingsQuerySchema,
    installationCallbackSchema,
    sanitizeRepoPath,
};
