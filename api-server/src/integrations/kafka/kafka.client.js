const path = require('path');
const { Kafka } = require('kafkajs');
const env = require('../../config/env');
const {
    isPemContent,
    normalizePemContent,
    readEnvVar,
    resolveExistingFilePath,
    resolvePathOrEnvValue,
} = require('../../shared/utils/env-secret');
const fs = require('fs');

const CERT_FILENAMES = ['kafca_ca.pem', 'Kafka_Ca.pem', 'kafka.pem'];

function buildFallbackCertPaths() {
    const buildServerDir = path.resolve(env.rootDir, '..', 'build-server');
    return [
        ...CERT_FILENAMES.map((name) => path.resolve(env.rootDir, name)),
        ...CERT_FILENAMES.map((name) => path.resolve(buildServerDir, name)),
    ];
}

/**
 * Resolves Kafka SSL CA certificate PEM contents.
 * When no explicit input is passed, prefers KAFKA_CA_PATH if provided,
 * otherwise takes the inline value from KAFKA_CA_CERT / KAFKA_CA_CONTENT / KAFKA_CA_PEM,
 * falling back to well-known local PEM files only when neither is configured.
 */
function resolveCaCertificateContent(input) {
    if (input !== undefined && input !== null && String(input).trim() !== '') {
        const rawInput = String(input).trim();
        if (isPemContent(rawInput)) {
            return normalizePemContent(rawInput);
        }
        const resolved = resolveExistingFilePath(rawInput, env.rootDir, [
            path.resolve(env.rootDir, path.basename(rawInput)),
            ...buildFallbackCertPaths(),
        ]);
        return resolved ? fs.readFileSync(resolved, 'utf8') : null;
    }

    const caPath = readEnvVar('KAFKA_CA_PATH', env.kafka.caPath);
    const caCert =
        readEnvVar('KAFKA_CA_CERT', env.kafka.caCert) ||
        readEnvVar('KAFKA_CA_CONTENT') ||
        readEnvVar('KAFKA_CA_PEM');

    const extraPathCandidates = caPath.trim()
        ? [path.resolve(env.rootDir, path.basename(caPath.trim()))]
        : [];

    return resolvePathOrEnvValue({
        pathValue: caPath,
        inlineValue: caCert,
        rootDir: env.rootDir,
        extraPathCandidates,
        fallbackPaths: buildFallbackCertPaths(),
        label: 'Kafka CA certificate',
    });
}

let kafkaConsumer = null;

if (env.kafka.broker) {
    const brokers = env.kafka.broker
        .split(',')
        .map((broker) => broker.trim().replace(/^kafka:\/\//, ''));

    const caCertContent = resolveCaCertificateContent();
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
