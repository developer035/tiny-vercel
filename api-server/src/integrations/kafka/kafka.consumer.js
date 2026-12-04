const env = require('../../config/env');
const { ANSI } = require('../../config/logger');
const { getKafkaConsumer } = require('./kafka.client');

/**
 * Connects to the configured Kafka topic and streams batches of parsed JSON log messages
 * to the supplied handler callback.
 */
async function startKafkaConsumer(onLogMessage) {
    const kafkaConsumer = getKafkaConsumer();
    if (!kafkaConsumer) {
        console.warn(`${ANSI.yellow}⚠ KAFKA_BROKER not set. Kafka consumer is disabled.${ANSI.reset}`);
        return;
    }

    try {
        await kafkaConsumer.connect();
        console.log(`${ANSI.green}✔${ANSI.reset} Kafka consumer connected`);

        await kafkaConsumer.subscribe({ topics: [env.kafka.topic], fromBeginning: true });
        console.log(`${ANSI.cyan}ℹ${ANSI.reset} Kafka consumer subscribed to topic: ${env.kafka.topic}`);

        await kafkaConsumer.run({
            eachBatch: async ({ batch, heartbeat, commitOffsetsIfNecessary, resolveOffset }) => {
                const messages = batch.messages;
                console.log(`${ANSI.gray}[Kafka]${ANSI.reset} Received ${messages.length} messages`);

                for (const message of messages) {
                    if (!message.value) continue;

                    let parsed;
                    try {
                        parsed = JSON.parse(message.value.toString());
                    } catch {
                        console.warn(`${ANSI.yellow}⚠ Skipping non-JSON Kafka message${ANSI.reset}`);
                        resolveOffset(message.offset);
                        continue;
                    }

                    await onLogMessage(parsed);

                    resolveOffset(message.offset);
                    await commitOffsetsIfNecessary(message.offset);
                    await heartbeat();
                }
            },
        });
    } catch (err) {
        console.error(`${ANSI.red}✖ Failed to start Kafka consumer:${ANSI.reset}`, err.message);
    }
}

module.exports = {
    startKafkaConsumer,
};
