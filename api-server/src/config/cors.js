/**
 * CORS settings shared between Express HTTP endpoints and Socket.io server.
 */
const expressCorsOptions = {};

const socketCorsOptions = {
    origin: '*',
    methods: ['GET', 'POST'],
};

module.exports = {
    expressCorsOptions,
    socketCorsOptions,
};
