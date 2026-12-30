/*
 * Reads the variable names a repository says it needs from its .env.example.
 * Only names leave this module: example values are dropped, because people sometimes commit real ones.
 */
const githubClient = require('../../integrations/github/github.client');
const { sanitizeRepoPath } = require('../github/github.validation');
const { ENV_KEY_REGEX, RESERVED_ENV_KEYS } = require('./environments.validation');

const EXAMPLE_FILES = ['.env.example', '.env.sample', '.env.template'];
// Frameworks copy these into the browser bundle, so hiding them protects nothing
const PUBLIC_PREFIXES = ['VITE_', 'NEXT_PUBLIC_', 'REACT_APP_', 'PUBLIC_'];
const MAX_EXAMPLE_CHARS = 64 * 1024;
const MAX_NAMES = 200;
const MAX_NAME_LENGTH = 128;

const ASSIGNMENT_REGEX = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/;
// No space before "=", so that prose in comments is not read as a variable
const COMMENTED_REGEX = /^#+\s*(?:export\s+)?([A-Z_][A-Z0-9_]*)=/;

function closesQuote(text, quote) {
    for (let index = 0; index < text.length; index += 1) {
        if (text[index] === '\\') index += 1;
        else if (text[index] === quote) return true;
    }
    return false;
}

/**
 * Returns the line that ends a quoted value starting on `start`, so that the middle of a
 * multi-line secret is never mistaken for variable names.
 */
function lastLineOfValue(lines, start, value) {
    const quote = value[0];
    if (!['"', "'", '`'].includes(quote) || closesQuote(value.slice(1), quote)) return start;
    for (let index = start + 1; index < lines.length; index += 1) {
        if (closesQuote(lines[index], quote)) return index;
    }
    return start;
}

/**
 * Returns `[{ name, optional }]` for the variables declared in an example env file.
 * Lines that are commented out are optional.
 */
function parseEnvExample(text) {
    const lines = String(text || '').slice(0, MAX_EXAMPLE_CHARS).split(/\r?\n/);
    const found = new Map();

    const add = (name, optional) => {
        if (!ENV_KEY_REGEX.test(name) || name.length > MAX_NAME_LENGTH || RESERVED_ENV_KEYS.has(name)) return;
        if (!found.has(name) && found.size >= MAX_NAMES) return;
        found.set(name, optional && (found.get(name) ?? true));
    };

    for (let index = 0; index < lines.length; index += 1) {
        const line = lines[index].trim();
        if (line.startsWith('#')) {
            const commented = COMMENTED_REGEX.exec(line);
            if (commented) add(commented[1], true);
            continue;
        }
        const assignment = ASSIGNMENT_REGEX.exec(line);
        if (!assignment) continue;
        add(assignment[1], false);
        index = lastLineOfValue(lines, index, assignment[2].trim());
    }

    return [...found].map(([name, optional]) => ({ name, optional }));
}

function suggestKind(name) {
    return PUBLIC_PREFIXES.some((prefix) => name.startsWith(prefix)) ? 'CONFIG' : 'SECURE';
}

/**
 * Finds the example file for a project, looking in its root directory before the repository root.
 * Resolves to `{ file, variables }`, or null when the repository has none.
 */
async function findExampleVariables({ installationId, fullName, rootDirectory, branch }) {
    const [owner, repo] = String(fullName).split('/');
    const root = sanitizeRepoPath(rootDirectory);

    for (const directory of new Set([root, ''])) {
        for (const fileName of EXAMPLE_FILES) {
            const file = directory ? `${directory}/${fileName}` : fileName;
            const text = await githubClient.getFileContent(installationId, owner, repo, file, branch || undefined);
            if (text !== null) return { file, variables: parseEnvExample(text) };
        }
    }
    return null;
}

module.exports = {
    parseEnvExample,
    suggestKind,
    findExampleVariables,
};
