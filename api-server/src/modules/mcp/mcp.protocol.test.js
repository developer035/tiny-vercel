/*
 * Drives the real MCP endpoint over HTTP with fake services and a fake Clerk client.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { Client, StreamableHTTPClientTransport } = require('@modelcontextprotocol/client');
const AppError = require('../../shared/errors/app-error');
const { createMcpRouter } = require('./mcp.routes');

process.env.CLERK_PUBLISHABLE_KEY = `pk_test_${Buffer.from('example.clerk.accounts.dev$').toString('base64')}`;

const PROJECT_ID = '11111111-1111-4111-8111-111111111111';
const PROXY = { protocol: 'https', baseDomain: 'sites.test' };
const TASKS = 'io.modelcontextprotocol/tasks';

// Every user connects through the same client application
const TOKENS = {
    alice: { userId: 'user_alice', scopes: ['profile', 'deployments:write'] },
    'alice-reader': { userId: 'user_alice', scopes: ['profile'] },
    bob: { userId: 'user_bob', scopes: ['profile', 'deployments:write'] },
    'other-audience': { userId: 'user_alice', scopes: ['profile'], audience: 'https://elsewhere.test/mcp' },
};

function fakeClerkClient(expectedAudience) {
    return {
        async authenticateRequest(request, { audience }) {
            const token = request.headers.get('authorization').slice('Bearer '.length);
            const found = TOKENS[token];
            const accepted = [audience].flat();
            if (!found || !accepted.includes(found.audience || expectedAudience)) {
                return {
                    isAuthenticated: false,
                    reason: 'token-verification-failed',
                    message: 'Invalid JWT audience claim (aud).',
                };
            }
            return {
                isAuthenticated: true,
                toAuth: () => ({
                    isAuthenticated: true,
                    tokenType: 'oauth_token',
                    id: 'oat_1',
                    subject: found.userId,
                    userId: found.userId,
                    clientId: 'client_shared',
                    scopes: found.scopes,
                    getToken: async () => token,
                }),
            };
        },
    };
}

function fakeServices() {
    const project = {
        id: PROJECT_ID,
        ownerId: 'user_alice',
        name: 'Demo',
        subDomain: 'demo',
        repository: { fullName: 'alice/demo', installationId: 'secret-installation' },
    };
    const deployments = new Map();
    let counter = 0;

    const owned = (id, userId) => {
        const deployment = deployments.get(id);
        if (!deployment) throw new AppError(404, 'Deployment not found');
        if (project.ownerId !== userId) throw new AppError(403, 'Forbidden');
        return { ...deployment, project };
    };
    const ownedProject = (projectId, userId) => {
        if (projectId !== project.id) throw new AppError(404, 'Project not found');
        if (project.ownerId !== userId) throw new AppError(403, 'Forbidden');
        return project;
    };
    const set = (id, status) => Object.assign(deployments.get(id), { status, updatedAt: new Date() });

    return {
        set,
        deployments: {
            async triggerDeployment(userId, projectId, { trigger }) {
                ownedProject(projectId, userId);
                const running = [...deployments.values()].find((d) => d.status === 'QUEUED');
                if (running) {
                    return { deploymentId: running.id, url: 'https://demo.sites.test', alreadyRunning: true };
                }
                counter += 1;
                const id = `22222222-2222-4222-8222-${String(counter).padStart(12, '0')}`;
                deployments.set(id, {
                    id,
                    projectId,
                    trigger,
                    status: 'QUEUED',
                    createdAt: new Date(),
                    updatedAt: new Date(),
                });
                return { deploymentId: id, url: 'https://demo.sites.test', alreadyRunning: false };
            },
            async getDeploymentForUser(id, userId) {
                return owned(id, userId);
            },
            async listDeploymentsForUser(projectId, userId) {
                ownedProject(projectId, userId);
                return [...deployments.values()];
            },
            async cancelDeployment(id, userId) {
                const deployment = owned(id, userId);
                const cancelled = deployment.status === 'QUEUED';
                if (cancelled) set(id, 'CANCELLED');
                return { deployment: owned(id, userId), cancelled };
            },
        },
        projects: {
            async listUserProjects(userId) {
                return userId === project.ownerId ? [project] : [];
            },
            async getProjectForUser(id, userId) {
                return ownedProject(id, userId);
            },
        },
        logs: {
            async getLogTailForUser(userId, id) {
                owned(id, userId);
                return [{ timestamp: '2026-01-01T00:00:00Z', stage: 'build', level: 'stderr', log: '\x1b[31mboom\x1b[0m' }];
            },
        },
    };
}

async function startServer(t) {
    const app = express();
    app.use(express.json());
    const server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    t.after(() => {
        server.closeAllConnections();
        server.close();
    });

    const url = `http://127.0.0.1:${server.address().port}/mcp`;
    const services = fakeServices();
    app.use(createMcpRouter({ resourceUrl: url, services, proxy: PROXY, clerkClient: fakeClerkClient(url) }));
    return { url, services };
}

/** Sends one 2026-07-28 request, optionally declaring the Tasks extension. */
async function rpc(url, token, method, params, { tasks = true } = {}) {
    const headers = {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        'mcp-protocol-version': '2026-07-28',
        'mcp-method': method,
    };
    const name = params.name || params.taskId;
    if (name) headers['mcp-name'] = name;
    if (token) headers.authorization = `Bearer ${token}`;

    const response = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method,
            params: {
                ...params,
                _meta: {
                    'io.modelcontextprotocol/protocolVersion': '2026-07-28',
                    'io.modelcontextprotocol/clientInfo': { name: 'test', version: '1' },
                    'io.modelcontextprotocol/clientCapabilities': tasks ? { extensions: { [TASKS]: {} } } : {},
                },
            },
        }),
    });
    const text = await response.text();
    const data = text.startsWith('{') ? text : text.split('\n').filter((l) => l.startsWith('data:')).pop()?.slice(5);
    return { status: response.status, headers: response.headers, body: data ? JSON.parse(data) : null };
}

const callTool = (url, token, name, args, options) =>
    rpc(url, token, 'tools/call', { name, arguments: args }, options);

async function connect(t, url, token, options) {
    const client = new Client({ name: 'test', version: '1' }, options);
    await client.connect(
        new StreamableHTTPClientTransport(new URL(url), {
            requestInit: { headers: { Authorization: `Bearer ${token}` } },
        })
    );
    t.after(() => client.close());
    return client;
}

const json = (result) => JSON.parse(result.content[0].text);

test('requires a token and points to the discovery document', async (t) => {
    const { url } = await startServer(t);

    const response = await rpc(url, null, 'tools/list', {});
    assert.equal(response.status, 401);
    const challenge = response.headers.get('www-authenticate');
    assert.match(challenge, /resource_metadata="[^"]*\/\.well-known\/oauth-protected-resource\/mcp"/);
    assert.match(challenge, /deployments:write/);
    assert.equal(response.headers.get('access-control-expose-headers'), 'WWW-Authenticate');

    const metadata = await (await fetch(url.replace('/mcp', '/.well-known/oauth-protected-resource/mcp'))).json();
    assert.equal(metadata.resource, url);
    assert.deepEqual(metadata.scopes_supported, ['profile', 'deployments:write']);
});

test('rejects a token issued for another server', async (t) => {
    const { url } = await startServer(t);
    const response = await rpc(url, 'other-audience', 'tools/list', {});
    assert.equal(response.status, 401);
});

for (const [label, options, version] of [
    ['2025-11-25', undefined, '2025-11-25'],
    ['2026-07-28', { versionNegotiation: { mode: 'auto' } }, '2026-07-28'],
]) {
    test(`an SDK client on ${label} without Tasks can list, deploy, read logs and cancel`, async (t) => {
        const { url } = await startServer(t);
        const client = await connect(t, url, 'alice', options);
        assert.equal(client.getNegotiatedProtocolVersion(), version);

        const { tools } = await client.listTools();
        assert.deepEqual(tools.map((tool) => tool.name).sort(), [
            'cancel_deployment',
            'deploy_project',
            'get_deployment',
            'get_deployment_logs',
            'get_project',
            'list_deployments',
            'list_projects',
            'whoami',
        ]);

        assert.deepEqual(json(await client.callTool({ name: 'whoami', arguments: {} })), {
            userId: 'user_alice',
            canDeploy: true,
        });

        const listed = await client.callTool({ name: 'list_projects', arguments: {} });
        assert.equal(json(listed).projects[0].url, 'https://demo.sites.test');
        assert.doesNotMatch(listed.content[0].text, /secret-installation|user_alice|ownerId/);

        const deployed = json(await client.callTool({ name: 'deploy_project', arguments: { projectId: PROJECT_ID } }));
        const { deploymentId } = deployed;
        assert.ok(deploymentId);

        const again = json(await client.callTool({ name: 'deploy_project', arguments: { projectId: PROJECT_ID } }));
        assert.equal(again.deploymentId, deploymentId);
        assert.match(again.message, /already running/);

        const logs = await client.callTool({ name: 'get_deployment_logs', arguments: { deploymentId } });
        assert.match(logs.content[0].text, /\[build\/stderr\] boom\n<\/build-log>$/);

        const cancelled = json(await client.callTool({ name: 'cancel_deployment', arguments: { deploymentId } }));
        assert.equal(cancelled.status, 'CANCELLED');
        assert.equal(cancelled.cancelled, true);
    });
}

test('a Tasks client gets a task handle and sees it succeed or fail', async (t) => {
    const { url, services } = await startServer(t);

    for (const [status, isError] of [
        ['READY', false],
        ['FAIL', true],
    ]) {
        const created = await callTool(url, 'alice', 'deploy_project', { projectId: PROJECT_ID });
        assert.equal(created.body.result.resultType, 'task', JSON.stringify(created.body));
        assert.equal(created.body.result.status, 'working');
        const { taskId } = created.body.result;

        const working = await rpc(url, 'alice', 'tasks/get', { taskId });
        assert.equal(working.body.result.status, 'working', JSON.stringify(working.body));

        services.set(taskId, status);
        const done = await rpc(url, 'alice', 'tasks/get', { taskId });
        assert.equal(done.body.result.status, 'completed');
        assert.equal(Boolean(done.body.result.result.isError), isError);
        assert.equal(JSON.parse(done.body.result.result.content[0].text).status, status);
    }
});

test('a second deploy hands a Tasks client the running task and says so', async (t) => {
    const { url } = await startServer(t);
    const first = await callTool(url, 'alice', 'deploy_project', { projectId: PROJECT_ID });
    const second = await callTool(url, 'alice', 'deploy_project', { projectId: PROJECT_ID });
    assert.equal(second.body.result.taskId, first.body.result.taskId);
    assert.match(second.body.result.statusMessage, /already running/);
});

test('allows browser clients to preflight from any origin', async (t) => {
    const { url } = await startServer(t);
    const response = await fetch(url, {
        method: 'OPTIONS',
        headers: {
            origin: 'https://client.test',
            'access-control-request-method': 'POST',
            'access-control-request-headers': 'authorization,content-type,mcp-protocol-version',
        },
    });
    assert.equal(response.status, 204);
    assert.equal(response.headers.get('access-control-allow-origin'), '*');
    assert.match(response.headers.get('access-control-allow-headers'), /authorization/);
});

test('a Tasks client can cancel its task', async (t) => {
    const { url } = await startServer(t);
    const created = await callTool(url, 'alice', 'deploy_project', { projectId: PROJECT_ID });
    const { taskId } = created.body.result;

    const ack = await rpc(url, 'alice', 'tasks/cancel', { taskId });
    assert.equal(ack.status, 200, JSON.stringify(ack.body));
    assert.equal(ack.body.error, undefined, JSON.stringify(ack.body));

    const after = await rpc(url, 'alice', 'tasks/get', { taskId });
    assert.equal(after.body.result.status, 'cancelled');
});

test('another user of the same client app cannot see or cancel a task', async (t) => {
    const { url, services } = await startServer(t);
    const created = await callTool(url, 'alice', 'deploy_project', { projectId: PROJECT_ID });
    const { taskId } = created.body.result;

    for (const method of ['tasks/get', 'tasks/cancel']) {
        const response = await rpc(url, 'bob', method, { taskId });
        assert.equal(response.body.error.code, -32602, `${method}: ${JSON.stringify(response.body)}`);
        assert.doesNotMatch(JSON.stringify(response.body), /demo\.sites|working/);
    }

    const tool = await callTool(url, 'bob', 'get_deployment', { deploymentId: taskId });
    assert.equal(tool.body.result.isError, true);
    assert.equal(tool.body.result.content[0].text, 'Not found, or you do not have access to it.');
    assert.equal((await services.deployments.getDeploymentForUser(taskId, 'user_alice')).status, 'QUEUED');
});

test('a read-only token can read but not deploy or cancel', async (t) => {
    const { url, services } = await startServer(t);
    const created = await callTool(url, 'alice', 'deploy_project', { projectId: PROJECT_ID });
    const { taskId } = created.body.result;

    for (const [name, args] of [
        ['deploy_project', { projectId: PROJECT_ID }],
        ['cancel_deployment', { deploymentId: taskId }],
    ]) {
        const response = await callTool(url, 'alice-reader', name, args);
        assert.equal(response.status, 403, `${name}: ${JSON.stringify(response.body)}`);
        assert.match(response.headers.get('www-authenticate'), /insufficient_scope.*deployments:write/);
    }

    const cancel = await rpc(url, 'alice-reader', 'tasks/cancel', { taskId });
    assert.match(cancel.body.error.message, /deployments:write/);
    const read = await rpc(url, 'alice-reader', 'tasks/get', { taskId });
    assert.equal(read.body.result.status, 'working');
    assert.equal((await services.deployments.getDeploymentForUser(taskId, 'user_alice')).status, 'QUEUED');
});
