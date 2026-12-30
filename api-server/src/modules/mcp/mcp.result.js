/**
 * Builds a successful tool result carrying JSON.
 */
function jsonResult(data) {
    return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
}

module.exports = {
    jsonResult,
};
