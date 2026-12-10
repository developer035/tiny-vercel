const { Server } = require('socket.io');
const { v4: uuidv4 } = require('uuid');
const { socketCorsOptions } = require('../../config/cors');
const { ANSI } = require('../../config/logger');

let io = null;

/**
 * Attaches Socket.io to an HTTP server and manages project log room subscriptions.
 * `getRecentLogs` is injected from server bootstrap to avoid circular imports with logsService.
 */
function initSocket(httpServer, { getRecentLogs } = {}) {
    io = new Server(httpServer, {
        cors: socketCorsOptions,
    });

    io.on('connection', (socket) => {
        console.log(`${ANSI.gray}[WS]${ANSI.reset} Client connected: ${socket.id}`);

        socket.on('subscribe', (channelOrSlug) => {
            const projectSlug = String(channelOrSlug || '').replace('logs:', '');
            const canonicalRoom = `logs:${projectSlug}`;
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
 * Broadcasts an event to all connected Socket.io clients when initialized.
 */
function broadcastEvent(event, payload) {
    if (io) {
        io.emit(event, payload);
    }
}

module.exports = {
    initSocket,
    emitToRoom,
    broadcastEvent,
};
