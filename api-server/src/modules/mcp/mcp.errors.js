const AppError = require('../../shared/errors/app-error');

const NOT_FOUND_MESSAGE = 'Not found, or you do not have access to it.';
const GENERIC_MESSAGE = 'Tiny Vercel could not complete this request. Try again shortly.';

/**
 * Turns an error into a message that is safe to show an agent. 403 reads like 404
 * so that IDs belonging to other users cannot be probed.
 */
function describeError(error) {
    if (error instanceof AppError) {
        if (error.statusCode === 403 || error.statusCode === 404) return NOT_FOUND_MESSAGE;
        return error.message;
    }
    console.error('MCP request failed:', error);
    return GENERIC_MESSAGE;
}

function isNotFound(error) {
    return error instanceof AppError && (error.statusCode === 403 || error.statusCode === 404);
}

/**
 * Wraps a tool handler so failures become tool results the model can read.
 */
function withToolErrors(handler) {
    return async (...args) => {
        try {
            return await handler(...args);
        } catch (error) {
            return { isError: true, content: [{ type: 'text', text: describeError(error) }] };
        }
    };
}

module.exports = {
    NOT_FOUND_MESSAGE,
    GENERIC_MESSAGE,
    describeError,
    isNotFound,
    withToolErrors,
};
