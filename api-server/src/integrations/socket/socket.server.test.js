/*
 * Who may connect to the live log socket, and what each user receives.
 */
// Set before anything loads .env, which never overrides existing variables, so no real service is reachable
process.env.DATABASE_URL = 'postgresql://test:test@127.0.0.1:1/test';
process.env.GCP_PROJECT_ID = '';
process.env.CLERK_SECRET_KEY = 'sk_test_not_a_real_key';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const http = require('http');
const path = require('path');
const { verifySessionToken } = require('../../middleware/authenticate');
const repository = require('../../modules/deployments/deployments.repository');
const deploymentsService = require('../../modules/deployments/deployments.service');
const { initSocket, emitToRoom } = require('./socket.server');

// The client bundle that ships with the server package, so tests need no extra dependency
const { io: connectClient } = require(
    path.join(path.dirname(require.resolve('socket.io/package.json')), 'client-dist/socket.io.js')
);

const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

function sign(sub, { typ = 'JWT', expiresIn = 60 } = {}) {
    const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const now = Math.floor(Date.now() / 1000);
    // `cat` is how Clerk marks a session token
    const body = `${encode({ alg: 'RS256', typ, cat: 'cl_B7d4PD111AAA' })}.${encode({ sub, iat: now, nbf: now, exp: now + expiresIn })}`;
    return `${body}.${crypto.sign('RSA-SHA256', Buffer.from(body), privateKey).toString('base64url')}`;
}

const verify = (token) => verifySessionToken(token, { jwtKey: publicKey });
const OWNERS = { alpha: 'user_a', bravo: 'user_b' };
const pause = (ms = 150) => new Promise((resolve) => setTimeout(resolve, ms));

async function startServer(t, { canAccessProject = async (userId, slug) => OWNERS[slug] === userId } = {}) {
    t.mock.method(console, 'log', () => {});
    const server = http.createServer();
    const sockets = initSocket(server, {
        verifySessionToken: verify,
        canAccessProject,
        getRecentLogs: (slug) => [{ project: slug, log: `history of ${slug}` }],
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${server.address().port}`;
    const clients = [];
    t.after(async () => {
        clients.forEach((client) => client.close());
        await sockets.close();
    });

    /** Resolves with the connected client and everything it receives, or rejects when refused. */
    return function connect(token) {
        const client = connectClient(url, {
            auth: { token },
            transports: ['websocket'],
            reconnection: false,
            forceNew: true,
        });
        clients.push(client);
        const received = [];
        client.on('message', (raw) => received.push(JSON.parse(raw).log));
        client.on('deployment:status', (event) => received.push(`status:${event.deploymentId}`));
        return new Promise((resolve, reject) => {
            client.on('connect', () => resolve({ client, received }));
            client.on('connect_error', reject);
        });
    };
}

test('accepts only Clerk session tokens', async () => {
    assert.equal(await verify(sign('user_a')), 'user_a');
    // What an MCP client holds: a validly signed OAuth access token
    assert.equal(await verify(sign('user_a', { typ: 'at+jwt' })), null);
    assert.equal(await verify(sign('user_a', { expiresIn: -60 })), null);
    assert.equal(await verify('oat_opaque_token'), null);
    assert.equal(await verify(undefined), null);
});

test('refuses connections without a valid session token', async (t) => {
    const connect = await startServer(t);
    for (const token of [undefined, 'nonsense', sign('user_a', { typ: 'at+jwt' })]) {
        await assert.rejects(connect(token), /Unauthorized/);
    }
});

test('only the owner can follow a project’s logs', async (t) => {
    const connect = await startServer(t);
    const owner = await connect(sign('user_a'));
    const other = await connect(sign('user_b'));
    owner.client.emit('subscribe', 'logs:alpha');
    other.client.emit('subscribe', 'logs:alpha');
    await pause();
    emitToRoom('logs:alpha', 'message', JSON.stringify({ log: 'live line' }));
    await pause();

    assert.deepEqual(owner.received, ['history of alpha', 'live line']);
    assert.deepEqual(other.received, []);
});

test('leaving while ownership is being checked does not join', async (t) => {
    let release;
    const connect = await startServer(t, {
        canAccessProject: () => new Promise((resolve) => (release = () => resolve(true))),
    });
    const { client, received } = await connect(sign('user_a'));
    client.emit('subscribe', 'logs:alpha');
    client.emit('unsubscribe', 'logs:alpha');
    await pause();
    release();
    await pause();
    emitToRoom('logs:alpha', 'message', JSON.stringify({ log: 'live line' }));
    await pause();

    assert.deepEqual(received, []);
});

test('a status change reaches the owner only', async (t) => {
    const connect = await startServer(t);
    t.mock.method(repository, 'transitionStatusIfAllowed', async () => ({ count: 1 }));
    t.mock.method(repository, 'findOwnerById', async () => ({ project: { ownerId: 'user_a' } }));
    const owner = await connect(sign('user_a'));
    const other = await connect(sign('user_b'));

    await deploymentsService.updateDeploymentStatus('deployment-1234', 'alpha', 'READY', 'project-1');
    await pause();

    assert.deepEqual(owner.received, ['status:deployment-1234']);
    assert.deepEqual(other.received, []);
});
