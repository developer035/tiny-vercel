const express = require('express');
const cors = require('cors');
const { createMcpHandler } = require('@modelcontextprotocol/server');
const {
    authorizationServerMetadataHandler,
    clerkInstrumentHandler,
    protectedResourceMetadataHandler,
} = require('@clerk/mcp-tools/express');
const { READ_SCOPE, WRITE_SCOPE } = require('./mcp.auth');
const { createMcpServerFactory } = require('./mcp.server');

/**
 * Builds the router serving the MCP endpoint and its OAuth discovery documents.
 * The endpoint path is taken from `resourceUrl`, the public URL tokens must be issued for.
 */
function createMcpRouter({ resourceUrl, services, proxy, dashboardUrl, clerkClient }) {
    const path = new URL(resourceUrl).pathname;
    const handler = createMcpHandler(createMcpServerFactory({ services, proxy, dashboardUrl }), {
        onerror: (error) => console.warn('MCP:', error.message),
    });
    const authOptions = {
        resourceUrl,
        requiredScopes: [READ_SCOPE],
        // Asked for at sign-in, but only deploy and cancel require it
        challengeScopes: [WRITE_SCOPE],
    };

    const router = express.Router();
    // Tokens travel in the Authorization header, never in cookies, so any origin may call
    const openCors = cors({ origin: '*', exposedHeaders: ['WWW-Authenticate'] });
    const metadataPaths = [`/.well-known/oauth-protected-resource${path}`, '/.well-known/oauth-authorization-server'];

    router.use([path, ...metadataPaths], openCors);
    router.all(metadataPaths[0], protectedResourceMetadataHandler(authOptions));
    // Older clients look for the authorization server's metadata on this host
    router.all(metadataPaths[1], authorizationServerMetadataHandler());
    router.all(
        path,
        clerkInstrumentHandler(handler, {
            ...authOptions,
            // Every request needs a token, so clients start sign-in as soon as they connect
            discoverable: false,
            reporting: false,
            ...(clerkClient ? { clerkClient } : {}),
        })
    );

    return router;
}

module.exports = {
    createMcpRouter,
};
