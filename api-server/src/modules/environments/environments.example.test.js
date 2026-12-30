/*
 * Reading variable names, and only names, from a repository's example env file.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const githubClient = require('../../integrations/github/github.client');
const { parseEnvExample, suggestKind, findExampleVariables } = require('./environments.example');

const names = (text) => parseEnvExample(text).map(({ name, optional }) => (optional ? `${name}?` : name));

test('reads names, treating commented lines as optional', () => {
    const text = [
        '# Database. NOTE = required',
        'DATABASE_URL=postgres://localhost/app',
        'export API_KEY = "abc # not a comment"',
        '# SENTRY_DSN=',
        '#export LOG_LEVEL=debug',
        'EMPTY=',
        '',
        'not a variable',
    ].join('\r\n');

    assert.deepEqual(names(text), ['DATABASE_URL', 'API_KEY', 'SENTRY_DSN?', 'LOG_LEVEL?', 'EMPTY']);
});

test('skips reserved, lowercase and repeated names', () => {
    const text = 'PATH=/bin\nNODE_VERSION=20\nlower_case=1\nTOKEN=a\n# TOKEN=b\n# PORT=1\nPORT=2';
    assert.deepEqual(names(text), ['TOKEN', 'PORT']);
});

test('never reads names out of the middle of a multi-line value', () => {
    const text = 'PRIVATE_KEY="-----BEGIN KEY-----\nMIIBSECRETPART=\n-----END KEY-----"\nAFTER=1';
    assert.deepEqual(names(text), ['PRIVATE_KEY', 'AFTER']);
    // A quote that is never closed must not swallow the rest of the file
    assert.deepEqual(names('BROKEN="\nAFTER=1'), ['BROKEN', 'AFTER']);
});

test('suggests CONFIG only for names that end up in the browser anyway', () => {
    assert.equal(suggestKind('VITE_API_URL'), 'CONFIG');
    assert.equal(suggestKind('NEXT_PUBLIC_SITE'), 'CONFIG');
    assert.equal(suggestKind('STRIPE_SECRET_KEY'), 'SECURE');
});

test('looks in the root directory before the repository root', async (t) => {
    const files = { '.env.example': 'ROOT=1', 'web/.env.sample': 'WEB=1' };
    const read = t.mock.method(githubClient, 'getFileContent', async (...args) => files[args[3]] ?? null);
    const source = { installationId: '1', fullName: 'alice/shop', branch: 'main' };

    const nested = await findExampleVariables({ ...source, rootDirectory: '/web' });
    assert.equal(nested.file, 'web/.env.sample');
    assert.deepEqual(read.mock.calls[0].arguments, ['1', 'alice', 'shop', 'web/.env.example', 'main']);

    const top = await findExampleVariables({ ...source, rootDirectory: '/' });
    assert.equal(top.file, '.env.example');

    delete files['.env.example'];
    assert.equal(await findExampleVariables({ ...source, rootDirectory: '/' }), null);
});
