const express = require('express');
const cors = require('cors');
const { expressCorsOptions } = require('./config/cors');
const { getOptionalClerkMiddleware } = require('./middleware/authenticate');
const errorHandler = require('./middleware/error-handler');
const { getOptionalMcpRouter } = require('./modules/mcp');
const routes = require('./routes');

/**
 * Configures and returns the Express application without binding a network listener.
 */
function createApp() {
    const app = express();

    app.set('trust proxy', true);
    app.use(express.json());

    // Mounted first: MCP has its own CORS and verifies OAuth tokens itself
    const mcpRouter = getOptionalMcpRouter();
    if (mcpRouter) {
        app.use(mcpRouter);
    }

    app.use(cors(expressCorsOptions));

    const clerkMw = getOptionalClerkMiddleware();
    if (clerkMw) {
        app.use(clerkMw);
    }

    app.use(routes);
    app.use((req, res) => {
        res.status(404).json({
            status: 'error',
            message: 'Route not found',
        });
    });
    app.use(errorHandler);

    return app;
}

module.exports = createApp;

