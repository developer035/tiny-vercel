const { ANSI } = require('../config/logger');
const AppError = require('../shared/errors/app-error');

/**
 * Centralized Express error handler preserving existing error payload shapes.
 */
function errorHandler(err, req, res, next) {
    if (res.headersSent) {
        return next(err);
    }

    if (err instanceof AppError) {
        const payload = {};
        if (err.includeStatus) {
            payload.status = 'error';
        }
        if (err.field) {
            payload.field = err.field;
        }
        if (err.data) {
            payload.data = err.data;
        }
        payload[err.payloadKey] = err.payloadMessage;
        return res.status(err.statusCode).json(payload);
    }

    if (err && err.type === 'entity.parse.failed') {
        return res.status(400).json({
            status: 'error',
            message: 'Invalid JSON request body',
        });
    }

    console.error(`${ANSI.red}✖ Request error:${ANSI.reset}`, err);
    return res.status(500).json({
        status: 'error',
        message: err?.publicMessage || 'Internal server error',
        error: err?.message || 'Unknown error',
    });
}

module.exports = errorHandler;
