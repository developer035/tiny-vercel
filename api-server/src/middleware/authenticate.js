const { clerkMiddleware, getAuth, verifyToken } = require('@clerk/express');
const env = require('../config/env');

/**
 * Returns @clerk/express middleware only when both publishable and secret keys are set;
 * otherwise JWT verification happens directly via verifyToken on protected routes.
 */
function getOptionalClerkMiddleware() {
    if (env.clerk.publishableKey && env.clerk.secretKey) {
        return clerkMiddleware();
    }
    return null;
}

/**
 * Verifies a Clerk session token and returns its user ID, or null when it is not one.
 * OAuth access tokens, such as the ones MCP clients hold, carry another header type
 * and are refused.
 */
async function verifySessionToken(token, { secretKey = env.clerk.secretKey, jwtKey } = {}) {
    if (typeof token !== 'string' || !token || (!secretKey && !jwtKey)) return null;
    try {
        const payload = await verifyToken(token, { secretKey, jwtKey });
        return payload?.sub || null;
    } catch {
        return null;
    }
}

/**
 * Extracts and verifies the authenticated Clerk user ID, attaching it to `req.userId`.
 */
async function authenticate(req, res, next) {
    const secretKey = env.clerk.secretKey || process.env.CLERK_SECRET_KEY;
    const publishableKey = env.clerk.publishableKey || process.env.CLERK_PUBLISHABLE_KEY;

    if (!secretKey) {
        return res.status(500).json({
            status: 'error',
            error: 'Authentication is not configured on this server (CLERK_SECRET_KEY missing)',
        });
    }

    if (publishableKey) {
        const { userId } = getAuth(req);
        if (!userId) {
            return res.status(401).json({ status: 'error', error: 'Unauthorized' });
        }
        req.userId = userId;
        return next();
    }

    const authHeader = req.headers.authorization || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match) {
        return res.status(401).json({ status: 'error', error: 'Unauthorized' });
    }

    const userId = await verifySessionToken(match[1], { secretKey });
    if (!userId) {
        return res.status(401).json({ status: 'error', error: 'Unauthorized' });
    }
    req.userId = userId;
    return next();
}

module.exports = {
    getOptionalClerkMiddleware,
    verifySessionToken,
    authenticate,
};
