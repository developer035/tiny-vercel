const { createClient } = require('@clickhouse/client');
const env = require('../../config/env');
const { ANSI } = require('../../config/logger');

let clickhouseClient = null;

if (env.clickhouse.host) {
    const formattedUrl =
        env.clickhouse.host.startsWith('http://') || env.clickhouse.host.startsWith('https://')
            ? env.clickhouse.host
            : `https://${env.clickhouse.host}:${env.clickhouse.port}`;

    clickhouseClient = createClient({
        url: formattedUrl,
        database: env.clickhouse.database,
        username: env.clickhouse.user,
        password: env.clickhouse.password,
    });

    console.log(`${ANSI.green}✔${ANSI.reset} ClickHouse client initialized (${formattedUrl})`);
} else {
    console.warn(`${ANSI.yellow}⚠ CLICKHOUSE_HOST not set. ClickHouse client is disabled.${ANSI.reset}`);
}

/**
 * Returns the configured ClickHouse client singleton, or null when disabled.
 */
function getClickhouseClient() {
    return clickhouseClient;
}

/**
 * Closes the ClickHouse client HTTP pool on shutdown.
 */
async function closeClickhouseClient() {
    if (clickhouseClient) {
        await clickhouseClient.close();
    }
}

module.exports = {
    getClickhouseClient,
    closeClickhouseClient,
};
