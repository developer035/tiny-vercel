/*
 * Cancel, one-build-at-a-time and stuck-build behaviour, with the database and Cloud Run faked.
 */
// Set before anything loads .env, which never overrides existing variables, so no real service is reachable
process.env.DATABASE_URL = 'postgresql://test:test@127.0.0.1:1/test';
process.env.GCP_PROJECT_ID = '';
process.env.GITHUB_APP_ID = '';

const test = require('node:test');
const assert = require('node:assert/strict');
const cloudRun = require('../../integrations/cloud-run/cloud-run.service');
const environmentsService = require('../environments/environments.service');
const logsService = require('../logs/logs.service');
const repository = require('./deployments.repository');
const service = require('./deployments.service');

const HOUR = 60 * 60 * 1000;
let counter = 0;

function makeDeployment(overrides = {}) {
    counter += 1;
    return {
        id: `dep-${counter}-0000-0000`,
        projectId: 'proj-1',
        status: 'IN_PROGRESS',
        executionName: 'job-abc',
        createdAt: new Date(),
        updatedAt: new Date(),
        ...overrides,
    };
}

const project = {
    id: 'proj-1',
    name: 'Demo',
    subDomain: 'demo',
    ownerId: 'user_1',
    repository: { fullName: 'a/demo', isActive: true },
};

/** Backs the repository with one in-memory deployment and records Cloud Run calls. */
function setup(t, deployment, cloud = {}) {
    const calls = { cancel: 0, dispatch: 0, execution: 0, saved: null };
    const rows = deployment ? [{ ...deployment, project }] : [];

    t.mock.method(console, 'log', () => {});
    t.mock.method(console, 'error', () => {});
    t.mock.method(logsService, 'publishApiLog', () => {});
    t.mock.method(environmentsService, 'resolveBuildEnvironmentPayloads', async () => ({
        configVars: {},
        secureEnvelopes: {},
    }));

    t.mock.method(repository, 'findProjectById', async () => project);
    t.mock.method(repository, 'findOwnerById', async () => ({ project: { ownerId: project.ownerId } }));
    t.mock.method(repository, 'findByIdWithProject', async (id) => {
        const row = rows.find((r) => r.id === id);
        return row ? { ...row } : null;
    });
    t.mock.method(repository, 'findByProject', async (_id, { statuses } = {}) =>
        rows.filter((r) => !statuses || statuses.includes(r.status)).map((r) => ({ ...r }))
    );
    t.mock.method(repository, 'transitionStatusIfAllowed', async (id, status, allowedFrom) => {
        const row = rows.find((r) => r.id === id);
        if (!row || !allowedFrom.includes(row.status)) return { count: 0 };
        row.status = status;
        return { count: 1 };
    });
    t.mock.method(repository, 'createQueuedDeploymentIfIdle', async (_id, metadata, { activeStatuses }) => {
        const running = rows.find((r) => activeStatuses.includes(r.status));
        if (running) return { deployment: running, created: false };
        const created = makeDeployment({ status: 'QUEUED', executionName: null, trigger: metadata.trigger, project });
        rows.push(created);
        return { deployment: created, created: true };
    });
    t.mock.method(repository, 'setExecutionName', async (_id, name) => {
        calls.saved = name;
    });

    t.mock.method(cloudRun, 'cancelExecution', async () => {
        calls.cancel += 1;
        if (cloud.cancelError) throw cloud.cancelError;
    });
    t.mock.method(cloudRun, 'fetchExecutionOutcome', async () => {
        calls.execution += 1;
        return cloud.outcome ?? null;
    });
    t.mock.method(cloudRun, 'dispatchBuildJob', async () => {
        calls.dispatch += 1;
        return { executionName: 'job-new' };
    });

    return { calls, rows };
}

test('reads the outcome of a Cloud Run execution', () => {
    const outcome = cloudRun.getExecutionOutcome;
    assert.equal(outcome({ runningCount: 1 }), null);
    assert.equal(outcome({ completionTime: {}, succeededCount: 1 }), 'READY');
    assert.equal(outcome({ completionTime: {}, failedCount: 1 }), 'FAIL');
    assert.equal(outcome({ completionTime: {}, cancelledCount: 1 }), 'CANCELLED');
});

test('cancel stops the execution and records it', async (t) => {
    const deployment = makeDeployment();
    const { calls, rows } = setup(t, deployment);
    const result = await service.cancelDeployment(deployment.id, 'user_1');
    assert.equal(result.cancelled, true);
    assert.equal(result.deployment.status, 'CANCELLED');
    assert.equal(rows[0].status, 'CANCELLED');
    assert.equal(calls.cancel, 1);
});

test('cancel leaves a finished deployment alone', async (t) => {
    const deployment = makeDeployment({ status: 'READY' });
    const { calls } = setup(t, deployment);
    const result = await service.cancelDeployment(deployment.id, 'user_1');
    assert.equal(result.cancelled, false);
    assert.equal(result.deployment.status, 'READY');
    assert.equal(calls.cancel, 0);
});

test('cancel keeps the status truthful when Google refuses', async (t) => {
    const deployment = makeDeployment();
    const { rows } = setup(t, deployment, { cancelError: new Error('PERMISSION_DENIED') });
    await assert.rejects(service.cancelDeployment(deployment.id, 'user_1'), { statusCode: 502 });
    assert.equal(rows[0].status, 'IN_PROGRESS');
});

test('cancel records the real result when the build finished first', async (t) => {
    const deployment = makeDeployment();
    setup(t, deployment, { cancelError: new Error('FAILED_PRECONDITION'), outcome: 'READY' });
    const result = await service.cancelDeployment(deployment.id, 'user_1');
    assert.equal(result.cancelled, false);
    assert.equal(result.deployment.status, 'READY');
});

test('cancel asks to retry while the build is still starting', async (t) => {
    const deployment = makeDeployment({ status: 'QUEUED', executionName: null });
    setup(t, deployment);
    await assert.rejects(service.cancelDeployment(deployment.id, 'user_1'), { statusCode: 409 });
});

test('only the owner can cancel', async (t) => {
    const deployment = makeDeployment();
    const { calls } = setup(t, deployment);
    await assert.rejects(service.cancelDeployment(deployment.id, 'user_2'), { statusCode: 403 });
    assert.equal(calls.cancel, 0);
});

test('a second deploy returns the running build instead of starting one', async (t) => {
    const running = makeDeployment({ commitSha: 'old' });
    const { calls } = setup(t, running);
    const result = await service.triggerDeployment('user_1', 'proj-1', { trigger: 'MCP' });
    assert.equal(result.alreadyRunning, true);
    assert.equal(result.deploymentId, running.id);
    assert.equal(calls.dispatch, 0);
});

test('deploy starts a build and saves the execution name', async (t) => {
    const { calls } = setup(t, null);
    const result = await service.triggerDeployment('user_1', 'proj-1');
    assert.equal(result.alreadyRunning, false);
    assert.equal(calls.dispatch, 1);
    assert.equal(calls.saved, 'job-new');
});

test('a finished but unrecorded build does not block the next deploy', async (t) => {
    const stale = makeDeployment({ updatedAt: new Date(Date.now() - HOUR) });
    const { calls, rows } = setup(t, stale, { outcome: 'FAIL' });
    const result = await service.triggerDeployment('user_1', 'proj-1');
    assert.equal(rows[0].status, 'FAIL');
    assert.equal(result.alreadyRunning, false);
    assert.equal(calls.dispatch, 1);
});

test('asks Cloud Run about a quiet build at most once a minute', async (t) => {
    const stale = makeDeployment({ updatedAt: new Date(Date.now() - 5 * 60 * 1000) });
    const { calls } = setup(t, stale);
    await service.getDeploymentForUser(stale.id, 'user_1');
    const result = await service.getDeploymentForUser(stale.id, 'user_1');
    assert.equal(result.status, 'IN_PROGRESS');
    assert.equal(calls.execution, 1);
});

test('fails an overdue build that has no execution to check', async (t) => {
    const old = new Date(Date.now() - 3 * HOUR);
    const legacy = makeDeployment({ executionName: null, createdAt: old, updatedAt: old });
    setup(t, legacy);
    const result = await service.getDeploymentForUser(legacy.id, 'user_1');
    assert.equal(result.status, 'FAIL');
});
