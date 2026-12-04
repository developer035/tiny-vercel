const http = require('http');
const env = require('./config/env');
const { ANSI } = require('./config/logger');
const { disconnectDatabase } = require('./config/database');
const { closeClickhouseClient } = require('./integrations/clickhouse/clickhouse.client');
const { disconnectKafkaConsumer } = require('./integrations/kafka/kafka.client');
const { startKafkaConsumer } = require('./integrations/kafka/kafka.consumer');
const { initSocket } = require('./integrations/socket/socket.server');
const { processKafkaLogMessage } = require('./jobs/log.processor');
const logsService = require('./modules/logs/logs.service');
const deploymentsService = require('./modules/deployments/deployments.service');
const createApp = require('./app');

const app = createApp();
const server = http.createServer(app);

initSocket(server, {
    getRecentLogs: logsService.getRecentLogs,
});

async function gracefulShutdown(signal) {
    console.log(`\n${ANSI.yellow}Received ${signal}. Shutting down API server gracefully...${ANSI.reset}`);
    deploymentsService.clearPendingStatusTimers();
    try {
        await disconnectDatabase();
        await disconnectKafkaConsumer();
        await closeClickhouseClient();
    } catch (err) {
        console.error('Error during shutdown cleanup:', err);
    }
    process.exit(0);
}

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

// Boot Kafka consumer non-blockingly
startKafkaConsumer(processKafkaLogMessage).catch((err) => {
    console.error(`${ANSI.red}✖ Kafka consumer failed to start:${ANSI.reset}`, err.message);
});

server.listen(env.port, () => {
    console.log(`${ANSI.green}🚀 Tiny Vercel API running on port ${env.port}${ANSI.reset}`);
});

module.exports = server;
