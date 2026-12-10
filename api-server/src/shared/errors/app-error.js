/**
 * Domain-aware HTTP error that preserves existing API JSON payload shapes.
 */
class AppError extends Error {
    constructor(
        statusCode,
        message,
        { field = null, data = null, payloadKey = 'message', includeStatus = true } = {}
    ) {
        super(typeof message === 'string' ? message : 'Request failed');
        this.name = 'AppError';
        this.statusCode = statusCode;
        this.payloadMessage = message;
        this.field = field;
        this.data = data;
        this.payloadKey = payloadKey;
        this.includeStatus = includeStatus;
    }
}

module.exports = AppError;
