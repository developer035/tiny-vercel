const { Server } = require('socket.io');
const { v4: uuidv4 } = require('uuid');
const { socketCorsOptions } = require('../../config/cors');
const { ANSI } = require('../../config/logger');

let io = null;

const userRoom = (userId) => `user:${userId}`;

/**
 * Attaches Socket.io to an HTTP server and manages project log room subscriptions.
 * Every connection needs a session token, and only a project's owner may follow its logs.
 * The checks and `getRecentLogs` are injected from server bootstrap to avoid circular imports;
 * without them nobody can connect or subscribe.
 */
function initSocket(httpServer, { getRecentLogs, verifySessionToken, canAccessProject } = {}) {
    io = new Server(httpServer, {
        cors: socketCorsOptions,
    });

    io.use(async (socket, next) => {
        try {
            const userId = await verifySessionToken(socket.handshake.auth?.token);
            if (!userId) return next(new Error('Unauthorized'));
            socket.data.userId = userId;
            return next();
        } catch {
            return next(new Error('Unauthorized'));
        }
    });

    io.on('connection', (socket) => {
        const { userId } = socket.data;
        // Latest subscribe request per slug, so a slow ownership check cannot undo an unsubscribe
        const pending = new Map();

        socket.join(userRoom(userId));
        console.log(`${ANSI.gray}[WS]${ANSI.reset} Client connected: ${socket.id}`);

        socket.on('subscribe', async (channelOrSlug) => {
            const projectSlug = String(channelOrSlug || '').replace('logs:', '');
            if (!projectSlug) return;
            const canonicalRoom = `logs:${projectSlug}`;

            const request = Symbol(projectSlug);
            pending.set(projectSlug, request);
            let allowed = false;
            try {
                allowed = await canAccessProject(userId, projectSlug);
            } catch (err) {
                console.error(`${ANSI.red}✖ [WS] Could not check access to ${canonicalRoom}:${ANSI.reset}`, err.message);
            }
            if (pending.get(projectSlug) !== request || !socket.connected) return;
            pending.delete(projectSlug);
            if (!allowed) return;

            socket.join(canonicalRoom);

            console.log(`${ANSI.gray}[WS]${ANSI.reset} Socket ${socket.id} subscribed to: ${canonicalRoom}`);

            const history = typeof getRecentLogs === 'function' ? getRecentLogs(projectSlug) : [];
            if (history && history.length > 0) {
                for (const item of history) {
                    socket.emit('message', JSON.stringify(item));
                }
            } else {
                socket.emit(
                    'message',
                    JSON.stringify({
                        event_id: uuidv4(),
                        project: projectSlug,
                        log: `Connected to log stream for ${projectSlug}`,
                        level: 'info',
                        stage: 'provisioning',
                        category: 'container',
                        timestamp: new Date().toISOString(),
                    })
                );
            }
        });

        socket.on('unsubscribe', (channelOrSlug) => {
            const projectSlug = String(channelOrSlug || '').replace('logs:', '');
            const canonicalRoom = `logs:${projectSlug}`;
            pending.delete(projectSlug);
            socket.leave(canonicalRoom);
            console.log(`${ANSI.gray}[WS]${ANSI.reset} Socket ${socket.id} unsubscribed from: ${canonicalRoom}`);
        });

        socket.on('disconnect', () => {
            console.log(`${ANSI.gray}[WS]${ANSI.reset} Client disconnected: ${socket.id}`);
        });
    });

    return io;
}

/**
 * Emits an event to a specific Socket.io room when Socket.io is initialized.
 */
function emitToRoom(room, event, payload) {
    if (io && room) {
        io.to(room).emit(event, payload);
    }
}

/**
 * Emits an event to every connection belonging to one user.
 */
function emitToUser(userId, event, payload) {
    if (userId) {
        emitToRoom(userRoom(userId), event, payload);
    }
}

module.exports = {
    initSocket,
    emitToRoom,
    emitToUser,
};
