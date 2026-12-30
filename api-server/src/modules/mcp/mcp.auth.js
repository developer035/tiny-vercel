const AppError = require('../../shared/errors/app-error');

const READ_SCOPE = 'profile';
const WRITE_SCOPE = 'deployments:write';

/**
 * Reads the signed-in Clerk user from a verified token, or null when there is none.
 */
function getUser(authInfo) {
    const userId = authInfo?.extra?.userId;
    if (!userId) return null;
    return { userId, canWrite: Boolean(authInfo.scopes?.includes(WRITE_SCOPE)) };
}

function requireUser(ctx) {
    const user = getUser(ctx.http?.authInfo);
    if (!user) throw new AppError(401, 'Sign in to Tiny Vercel to use this tool.');
    return user;
}

/**
 * For tools that change something. The scope challenge already answers 403; this keeps
 * the tool safe if it is ever skipped.
 */
function requireWriter(ctx) {
    const user = requireUser(ctx);
    if (!user.canWrite) throw new AppError(401, `This needs the ${WRITE_SCOPE} permission.`);
    return user;
}

/**
 * Identifies the caller to the task store. Tied to the user, never to the client app,
 * which many users share. Carries write access because task methods skip tool scope checks.
 */
function taskPrincipal(ctx) {
    const user = getUser(ctx.http?.authInfo);
    return user ? JSON.stringify(user) : undefined;
}

module.exports = {
    READ_SCOPE,
    WRITE_SCOPE,
    getUser,
    requireUser,
    requireWriter,
    taskPrincipal,
};
