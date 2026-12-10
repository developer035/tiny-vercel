const { PrismaClient } = require('@prisma/client');
const env = require('./env');

const dbUrl = env.databaseUrl;

// Extend timeouts on Neon serverless pooler URLs to tolerate scale-to-zero cold starts
const prisma = new PrismaClient(
    dbUrl
        ? {
              datasources: {
                  db: {
                      url: dbUrl.includes('connect_timeout=')
                          ? dbUrl
                          : `${dbUrl}${dbUrl.includes('?') ? '&' : '?'}connect_timeout=15&pool_timeout=30`,
                  },
              },
          }
        : {}
);

/**
 * Cleanly closes the Prisma database connection pool.
 */
async function disconnectDatabase() {
    await prisma.$disconnect();
}

module.exports = {
    prisma,
    disconnectDatabase,
};
