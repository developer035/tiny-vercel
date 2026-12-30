const http = require('http');
const env = require('./config/env');
const { ANSI } = require('./config/logger');
const { disconnectDatabase } = require('./config/database');
const { closeLoggingClient } = require('./integrations/cloud-logging/cloud-logging.client');
const { startLogTail, stopLogTail } = require('./integrations/cloud-logging/cloud-logging.tail');
const { initSocket } = require('./integrations/socket/socket.server');
const { applyBuildLogStatus, processBuildLogEntry } = require('./jobs/log.processor');
const logsService = require('./modules/logs/logs.service');
const deploymentsService = require('./modules/deployments/deployments.service');
const projectsService = require('./modules/projects/projects.service');
const { verifySessionToken } = require('./middleware/authenticate');
const createApp = require('./app');

const app = createApp();
const server = http.createServer(app);

initSocket(server, {
    getRecentLogs: logsService.getRecentLogs,
    verifySessionToken,
    canAccessProject: projectsService.isProjectOwner,
});

async function gracefulShutdown(signal, exitCode = 0) {
    console.log(`\n${ANSI.yellow}Received ${signal}. Shutting down API server gracefully...${ANSI.reset}`);
    deploymentsService.clearPendingStatusTimers();
    stopLogTail();
    try {
        await disconnectDatabase();
        await closeLoggingClient();
    } catch (err) {
        console.error('Error during shutdown cleanup:', err);
    }
    process.exit(exitCode);
}

process.on('SIGINT', () => gracefulShutdown('SIGINT', 0));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM', 0));

server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
        console.error(
            `${ANSI.red}✖ Port ${env.port} is already in use. Stop the existing process on port ${env.port} before restarting.${ANSI.reset}`
        );
    } else {
        console.error(`${ANSI.red}✖ HTTP server error:${ANSI.reset}`, err);
    }
    gracefulShutdown('SERVER_ERROR', 1);
});

startLogTail({
    onLog: processBuildLogEntry,
    onRecoveredTerminalLog: applyBuildLogStatus,
});

server.listen(env.port, () => {
    console.log(`${ANSI.green}🚀 Tiny Vercel API running on port ${env.port}${ANSI.reset}`);
});

module.exports = server;
