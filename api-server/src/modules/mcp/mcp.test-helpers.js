/*
 * A stand-in for Clerk's token check, shared by the tests that drive the MCP endpoint.
 */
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

module.exports = {
    fakeClerkClient,
};
