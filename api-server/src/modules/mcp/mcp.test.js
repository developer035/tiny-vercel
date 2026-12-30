const test = require('node:test');
const assert = require('node:assert/strict');
const AppError = require('../../shared/errors/app-error');
const { describeError, NOT_FOUND_MESSAGE, GENERIC_MESSAGE } = require('./mcp.errors');
const { presentDeploymentDetails, presentLogs, presentProjectDetails } = require('./mcp.presenters');
const { toTask } = require('./tasks/deployment-task.store');

const PROXY = { protocol: 'https', baseDomain: 'sites.test' };
const at = new Date('2026-01-01T00:00:00Z');
const deployment = {
    id: 'dep-1',
    projectId: 'proj-1',
    status: 'QUEUED',
    executionName: 'job-abc',
    createdAt: at,
    updatedAt: at,
    project: { name: 'Demo', subDomain: 'demo', ownerId: 'user_1' },
};

test('presenters expose only chosen fields', () => {
    const project = {
        id: 'proj-1',
        name: 'Demo',
        subDomain: 'demo',
        ownerId: 'user_1',
        repositoryId: 'repo-row',
        repository: { fullName: 'a/demo', installationId: '999', repoId: '5' },
        environmentVariables: [{ key: 'API_KEY', value: 'shh' }],
        Deployment: [deployment],
    };
    const output = JSON.stringify([presentProjectDetails(project, PROXY), presentDeploymentDetails(deployment, PROXY)]);
    assert.doesNotMatch(output, /user_1|999|repo-row|shh|API_KEY|job-abc/);
    assert.match(output, /https:\/\/demo\.sites\.test/);
});

test('log output keeps the newest lines within the size cap and strips control codes', () => {
    const logs = Array.from({ length: 100 }, (_, i) => ({
        timestamp: 't',
        stage: 'build',
        level: 'info',
        log: `\x1b[32mline-${i}\x1b[0m\r ${'x'.repeat(2000)}`,
    }));
    const { text, shown, omitted } = presentLogs(logs);
    assert.ok(text.length <= 30000);
    assert.equal(shown + omitted, 100);
    assert.ok(omitted > 0);
    assert.match(text, /line-99 /);
    assert.doesNotMatch(text, /line-0 |\x1b|\r/);
});

test('maps deployment status to task status', () => {
    const status = (value) => toTask({ ...deployment, status: value }, PROXY, 5000);
    for (const value of ['NOT_STARTED', 'QUEUED', 'IN_PROGRESS']) {
        assert.equal(status(value).status, 'working');
    }
    assert.equal(status('READY').status, 'completed');
    assert.equal(status('READY').result.isError, undefined);
    assert.equal(status('FAIL').status, 'completed');
    assert.equal(status('FAIL').result.isError, true);
    assert.equal(status('CANCELLED').status, 'cancelled');
    assert.equal(status('CANCELLED').ttlMs, null);
});

test('errors never reveal other users’ records or internal details', (t) => {
    t.mock.method(console, 'error', () => {});
    assert.equal(describeError(new AppError(403, 'Forbidden: not yours')), NOT_FOUND_MESSAGE);
    assert.equal(describeError(new AppError(404, 'Project not found')), NOT_FOUND_MESSAGE);
    assert.equal(describeError(new AppError(429, 'Slow down')), 'Slow down');
    assert.equal(describeError(new Error('connect ECONNREFUSED 10.0.0.1:5432')), GENERIC_MESSAGE);
});
