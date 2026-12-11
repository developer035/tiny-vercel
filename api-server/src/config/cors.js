const env = require('./env');

function resolveAllowedOrigins() {
    const raw = String(env.cors?.origin || '').trim();
    if (!raw || raw === '*') {
        return '*';
    }
    const list = raw
        .split(',')
        .map((origin) => origin.trim().replace(/\/+$/, ''))
        .filter(Boolean);
    return list.length === 1 ? list[0] : list.length > 1 ? list : '*';
}

const allowedOrigin = resolveAllowedOrigins();

/**
 * CORS settings shared between Express HTTP endpoints and Socket.io server.
 */
const expressCorsOptions =
    allowedOrigin === '*' ? {} : { origin: allowedOrigin };

const socketCorsOptions = {
    origin: allowedOrigin,
    methods: ['GET', 'POST'],
};

module.exports = {
    expressCorsOptions,
    socketCorsOptions,
    resolveAllowedOrigins,
};
