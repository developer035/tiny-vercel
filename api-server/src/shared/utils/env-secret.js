const fs = require('node:fs');
const path = require('node:path');
const { ANSI } = require('../../config/logger');

/**
 * Unwraps matching surrounding single or double quotes from a trimmed env string.
 */
function stripSurroundingQuotes(raw) {
    const trimmed = String(raw || '').trim();
    if (trimmed.length >= 2) {
        const first = trimmed[0];
        const last = trimmed[trimmed.length - 1];
        if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
            return trimmed.slice(1, -1).trim();
        }
    }
    return trimmed;
}

/**
 * Returns true when a string looks like an inline PEM block rather than a file path.
 */
function isPemContent(value) {
    return /-----BEGIN [A-Z0-9 ]+-----/.test(String(value || ''));
}

/**
 * Returns true when a string looks like inline JSON rather than a file path.
 */
function isJsonContent(value) {
    return stripSurroundingQuotes(value).startsWith('{');
}

/**
 * Normalizes inline PEM strings from .env (outer quotes, escaped \n, CRLF, or collapsed spaces).
 */
function normalizePemContent(raw) {
    const text = stripSurroundingQuotes(raw)
        .replace(/\\r\\n/g, '\n')
        .replace(/\\n/g, '\n')
        .replace(/\r\n/g, '\n')
        .trim();

    if (!text) return '';

    return text.replace(
        /(-----BEGIN [A-Z0-9 ]+-----)([\s\S]*?)(-----END [A-Z0-9 ]+-----)/g,
        (_, header, body, footer) => {
            if (body.includes(':')) {
                return `${header}\n${body.trim()}\n${footer}`;
            }
            const cleanBase64 = body.replace(/\s+/g, '');
            const lines = cleanBase64.match(/.{1,64}/g) || [];
            return `${header}\n${lines.join('\n')}\n${footer}`;
        }
    );
}

/**
 * Resolves the first existing file matching rawPath directly, relative to rootDir, or extra candidates.
 */
function resolveExistingFilePath(rawPath, rootDir, extraCandidates = []) {
    const trimmed = stripSurroundingQuotes(rawPath);
    if (!trimmed) return null;

    const rawCandidates = [
        path.resolve(trimmed),
        ...(rootDir ? [path.resolve(rootDir, trimmed)] : []),
        ...extraCandidates,
    ];
    const seen = new Set();

    for (const candidate of rawCandidates) {
        if (!candidate || seen.has(candidate)) continue;
        seen.add(candidate);
        try {
            if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
                return candidate;
            }
        } catch {
            // Ignore inaccessible candidate paths
        }
    }

    return null;
}

/**
 * Reads a runtime env variable while honoring explicit empty-string overrides in process.env.
 */
function readEnvVar(name, fallback = '') {
    return Object.prototype.hasOwnProperty.call(process.env, name)
        ? String(process.env[name] ?? '')
        : String(fallback ?? '');
}

/**
 * Resolves a secret/credential preferring an explicit file path first,
 * and falling back to the exact inline env value when no path is configured.
 */
function resolvePathOrEnvValue({
    pathValue = '',
    inlineValue = '',
    rootDir = process.cwd(),
    extraPathCandidates = [],
    fallbackPaths = [],
    isInlineValue = isPemContent,
    normalizeInline = normalizePemContent,
    label = 'Credential',
} = {}) {
    const trimmedPath = stripSurroundingQuotes(pathValue);
    if (trimmedPath) {
        if (isInlineValue(trimmedPath)) {
            return normalizeInline(trimmedPath);
        }

        const resolvedFile = resolveExistingFilePath(trimmedPath, rootDir, extraPathCandidates);
        if (!resolvedFile) {
            console.warn(`${ANSI.yellow}⚠ ${label} file not found: ${trimmedPath}${ANSI.reset}`);
            return null;
        }

        try {
            return fs.readFileSync(resolvedFile, 'utf8');
        } catch (err) {
            console.warn(
                `${ANSI.yellow}⚠ Failed to read ${label} file (${resolvedFile}): ${err.message}${ANSI.reset}`
            );
            return null;
        }
    }

    const trimmedInline = stripSurroundingQuotes(inlineValue);
    if (trimmedInline) {
        return normalizeInline(trimmedInline);
    }

    for (const fallback of fallbackPaths) {
        try {
            if (fallback && fs.existsSync(fallback) && fs.statSync(fallback).isFile()) {
                return fs.readFileSync(fallback, 'utf8');
            }
        } catch {
            // Ignore unreadable fallback files
        }
    }

    return null;
}

module.exports = {
    stripSurroundingQuotes,
    isPemContent,
    isJsonContent,
    normalizePemContent,
    resolveExistingFilePath,
    readEnvVar,
    resolvePathOrEnvValue,
};
