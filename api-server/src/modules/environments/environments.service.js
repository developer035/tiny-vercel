const AppError = require('../../shared/errors/app-error');
const encryptionService = require('../../services/encryption.service');
const environmentsRepository = require('./environments.repository');
const { ENVIRONMENT_TYPES, RESERVED_ENV_KEYS } = require('./environments.validation');

async function requireOwnedProject(userId, projectId) {
    const project = await environmentsRepository.findProjectOwnerById(projectId);
    if (!project) {
        throw new AppError(404, 'Project not found');
    }
    if (project.ownerId !== userId) {
        throw new AppError(403, 'Forbidden: you do not have access to this project');
    }
    return project;
}

/**
 * Normalizes stored JSONB entries for API responses.
 * SECURE keys never return plaintext or ciphertexts back to the browser.
 */
function formatVariablesForClient(variablesDoc = {}) {
    if (!variablesDoc || typeof variablesDoc !== 'object' || Array.isArray(variablesDoc)) {
        return [];
    }

    return Object.entries(variablesDoc)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, entry]) => {
            const kind = entry?.kind === 'SECURE' ? 'SECURE' : 'CONFIG';
            if (kind === 'SECURE') {
                return {
                    key,
                    kind: 'SECURE',
                    value: null,
                    hasValue: true,
                    persisted: true,
                };
            }
            return {
                key,
                kind: 'CONFIG',
                value: typeof entry?.value === 'string' ? entry.value : String(entry?.value ?? ''),
                hasValue: true,
                persisted: true,
            };
        });
}

/**
 * Returns sanitized environment documents across PRODUCTION, PREVIEW, and DEPLOYMENT scopes.
 */
async function getEnvironmentsForProject(userId, projectId) {
    await requireOwnedProject(userId, projectId);
    const rows = await environmentsRepository.findAllByProject(projectId);

    const byType = {
        PRODUCTION: [],
        PREVIEW: [],
        DEPLOYMENT: [],
    };

    for (const row of rows) {
        if (ENVIRONMENT_TYPES.includes(row.environmentType)) {
            byType[row.environmentType] = formatVariablesForClient(row.variables);
        }
    }

    return {
        projectId,
        environments: byType,
    };
}

/**
 * Validates and encrypts variable entries into a storable JSONB document.
 * Shared between initial project creation and subsequent environment updates.
 */
function buildEnvironmentDocument(items = [], existingDoc = {}, { allowKeepExisting = false } = {}) {
    const nextDoc = {};

    for (const item of items) {
        if (item.kind === 'SECURE') {
            const hasNewValue = item.value !== undefined && item.value !== null && String(item.value).length > 0;
            if (allowKeepExisting && item.keepExisting && !hasNewValue) {
                const prior = existingDoc[item.key];
                if (!prior || prior.kind !== 'SECURE' || !prior.encryptedKey) {
                    throw new AppError(
                        400,
                        `Cannot preserve SECURE variable '${item.key}': no previously saved secret exists`
                    );
                }
                nextDoc[item.key] = prior;
            } else {
                if (!hasNewValue) {
                    throw new AppError(400, `SECURE variable '${item.key}' requires a non-empty secret value`);
                }
                nextDoc[item.key] = encryptionService.encryptVariableValue(String(item.value));
            }
        } else {
            nextDoc[item.key] = {
                kind: 'CONFIG',
                value: item.value !== undefined && item.value !== null ? String(item.value) : '',
            };
        }
    }

    return nextDoc;
}

/**
 * Prepares encrypted environment JSONB data prior to transactional project creation.
 */
function buildEnvironmentDocumentForCreate(items = []) {
    return buildEnvironmentDocument(items, {}, { allowKeepExisting: false });
}

/**
 * Replaces the full `variables` JSONB document for one `(projectId, environmentType)` scope.
 * Unchanged SECURE entries sent with `keepExisting: true` retain their existing encrypted envelopes.
 */
async function replaceEnvironmentDocument(userId, projectId, environmentType, items = []) {
    await requireOwnedProject(userId, projectId);
    const existingRow = await environmentsRepository.findByProjectAndType(projectId, environmentType);
    const existingDoc =
        existingRow?.variables && typeof existingRow.variables === 'object' && !Array.isArray(existingRow.variables)
            ? existingRow.variables
            : {};

    const nextDoc = buildEnvironmentDocument(items, existingDoc, { allowKeepExisting: true });

    const saved = await environmentsRepository.upsertDocument(projectId, environmentType, nextDoc);
    return {
        projectId,
        environmentType,
        variables: formatVariablesForClient(saved.variables),
        updatedAt: saved.updatedAt,
    };
}

/**
 * Merges base scope (`PRODUCTION` or `PREVIEW`) with `DEPLOYMENT` overrides and separates
 * readable `CONFIG` values from encrypted `SECURE` envelopes for Cloud Run dispatch.
 */
async function resolveBuildEnvironmentPayloads(projectId, baseType = 'PRODUCTION') {
    const rows = await environmentsRepository.findAllByProject(projectId);
    if (!rows || rows.length === 0) {
        return { configVars: {}, secureEnvelopes: {} };
    }

    const rowMap = new Map(rows.map((r) => [r.environmentType, r.variables || {}]));
    const baseDoc = rowMap.get(baseType) || {};
    const deployDoc = rowMap.get('DEPLOYMENT') || {};
    const mergedDoc = {
        ...(typeof baseDoc === 'object' && !Array.isArray(baseDoc) ? baseDoc : {}),
        ...(typeof deployDoc === 'object' && !Array.isArray(deployDoc) ? deployDoc : {}),
    };

    const configVars = {};
    const secureEnvelopes = {};

    for (const [key, entry] of Object.entries(mergedDoc)) {
        if (RESERVED_ENV_KEYS.has(key) || !entry || typeof entry !== 'object') {
            continue;
        }
        if (entry.kind === 'SECURE' && entry.encryptedKey) {
            secureEnvelopes[key] = entry;
        } else if (entry.kind === 'CONFIG') {
            configVars[key] = typeof entry.value === 'string' ? entry.value : String(entry.value ?? '');
        }
    }

    return { configVars, secureEnvelopes };
}

module.exports = {
    formatVariablesForClient,
    getEnvironmentsForProject,
    buildEnvironmentDocumentForCreate,
    replaceEnvironmentDocument,
    resolveBuildEnvironmentPayloads,
};
