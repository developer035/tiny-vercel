const { z } = require('zod');

const ENVIRONMENT_TYPES = ['PRODUCTION', 'PREVIEW', 'DEPLOYMENT'];
const ENV_KEY_REGEX = /^[A-Z_][A-Z0-9_]*$/;

const RESERVED_ENV_KEYS = new Set([
    'PROJECT_ID',
    'PROJECT_UUID',
    'DEPLOYMENT_ID',
    'GIT_REPOSITORY_URL',
    'CLOUDFLARE_ACCOUNT_ID',
    'R2_ACCESS_KEY_ID',
    'R2_SECRET_ACCESS_KEY',
    'KAFKA_BROKER',
    'KAFKA_USERNAME',
    'KAFKA_PASSWORD',
    'KAFKA_CA_CERT',
    'KAFKA_CA_CONTENT',
    'KAFKA_CA_PEM',
    'KAFKA_CA_PATH',
    'KAFKA_TOPIC',
    'KAFKA_SASL_MECHANISM',
    'ENCRYPTION_PRIVATE_KEY',
    'ENCRYPTION_PRIVATE_KEY_PATH',
    'USER_CONFIG_ENV_JSON',
    'USER_SECURE_ENV_JSON',
    'GIT_BRANCH',
    'GIT_ACCESS_TOKEN',
    'BUILD_ROOT_DIRECTORY',
    'FRAMEWORK',
    'INSTALL_COMMAND',
    'BUILD_COMMAND',
    'OUTPUT_DIR',
    'NODE_VERSION',
    'FNM_DIR',
    'PATH',
    'HOME',
]);

const environmentTypeSchema = z.enum(ENVIRONMENT_TYPES, {
    errorMap: () => ({ message: 'environmentType must be PRODUCTION, PREVIEW, or DEPLOYMENT' }),
});

const variableItemSchema = z.object({
    key: z
        .string({ required_error: 'Variable key is required' })
        .trim()
        .min(1, 'Variable key cannot be empty')
        .max(128, 'Variable key must be at most 128 characters')
        .regex(
            ENV_KEY_REGEX,
            'Key must start with A-Z or _ and contain only uppercase letters, numbers, and underscores'
        ),
    kind: z.enum(['SECURE', 'CONFIG']).default('CONFIG'),
    value: z.string().nullable().optional(),
    keepExisting: z.boolean().optional().default(false),
});

const replaceEnvironmentBodySchema = z
    .object({
        variables: z.array(variableItemSchema).max(200, 'Maximum 200 variables per environment'),
    })
    .superRefine((data, ctx) => {
        const seen = new Set();
        data.variables.forEach((item, index) => {
            if (RESERVED_ENV_KEYS.has(item.key)) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    path: ['variables', index, 'key'],
                    message: `'${item.key}' is reserved by Tiny Vercel runtime and cannot be overridden`,
                });
            }
            if (seen.has(item.key)) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    path: ['variables', index, 'key'],
                    message: `Duplicate variable key '${item.key}'`,
                });
            }
            seen.add(item.key);
        });
    });

module.exports = {
    ENVIRONMENT_TYPES,
    ENV_KEY_REGEX,
    RESERVED_ENV_KEYS,
    environmentTypeSchema,
    replaceEnvironmentBodySchema,
};
