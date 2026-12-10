const fs = require('fs');
const path = require('path');
const { Kafka } = require('kafkajs');
const env = require('../../config/env');

const CERT_FILENAMES = ['kafca_ca.pem', 'Kafka_Ca.pem', 'kafka.pem'];

function buildFallbackCertPaths() {
    const buildServerDir = path.resolve(env.rootDir, '..', 'build-server');
    return [
        ...CERT_FILENAMES.map((name) => path.resolve(env.rootDir, name)),
        ...CERT_FILENAMES.map((name) => path.resolve(buildServerDir, name)),
    ];
}

function readFirstExistingFile(paths) {
    const found = paths.find((candidate) => fs.existsSync(candidate));
    if (!found) return null;
    try {
        return fs.readFileSync(found, 'utf-8');
    } catch {
        return null;
    }
}

/**
 * Resolves Kafka SSL CA certificate PEM contents from inline env text or well-known PEM file paths.
 */
function resolveCaCertificateContent(input) {
    const raw = input || env.kafka.caCert || env.kafka.caPath;
    if (!raw) {
        return readFirstExistingFile(buildFallbackCertPaths());
    }

    let trimmed = raw.trim();
    if (trimmed.includes('\\n')) {
        trimmed = trimmed.replace(/\\n/g, '\n');
    }

    if (trimmed.includes('BEGIN CERTIFICATE')) {
        return trimmed;
    }

    const candidatePaths = [
        path.resolve(trimmed),
        path.resolve(env.rootDir, trimmed),
        path.resolve(env.rootDir, path.basename(trimmed)),
        ...buildFallbackCertPaths(),
    ];
    return readFirstExistingFile(candidatePaths);
}

let kafkaConsumer = null;

if (env.kafka.broker) {
    const brokers = env.kafka.broker
        .split(',')
        .map((broker) => broker.trim().replace(/^kafka:\/\//, ''));

    const caCertContent = resolveCaCertificateContent(env.kafka.caCert || env.kafka.caPath);
    const sslConfig = caCertContent ? { ca: [caCertContent] } : true;

    const kafkaInstance = new Kafka({
        clientId: 'api-server-log-consumer',
        brokers,
        ssl: sslConfig,
        ...(env.kafka.username && env.kafka.password
            ? {
                  sasl: {
                      mechanism: env.kafka.saslMechanism,
                      username: env.kafka.username,
                      password: env.kafka.password,
                  },
              }
            : {}),
    });

    kafkaConsumer = kafkaInstance.consumer({ groupId: 'api-server-logs-consumer' });
}

/**
 * Returns the KafkaJS consumer singleton, or null when KAFKA_BROKER is unset.
 */
function getKafkaConsumer() {
    return kafkaConsumer;
}

/**
 * Disconnects the Kafka consumer gracefully on server shutdown.
 */
async function disconnectKafkaConsumer() {
    if (kafkaConsumer) {
        await kafkaConsumer.disconnect();
    }
}

module.exports = {
    getKafkaConsumer,
    disconnectKafkaConsumer,
    resolveCaCertificateContent,
};
