const crypto = require('node:crypto');
const env = require('./env');
const { ANSI } = require('./logger');
const { readEnvVar, resolvePathOrEnvValue } = require('../shared/utils/env-secret');

let initialized = false;
let cachedPublicKey = null;

function resolvePublicKeyPem() {
    const keyPath = readEnvVar('ENCRYPTION_PUBLIC_KEY_PATH', env.encryption.publicKeyPath);
    const inlineKey = readEnvVar('ENCRYPTION_PUBLIC_KEY', env.encryption.publicKey);

    return resolvePathOrEnvValue({
        pathValue: keyPath,
        inlineValue: inlineKey,
        rootDir: env.rootDir,
        label: 'Encryption public key',
    });
}

function loadPublicKey() {
    if (initialized) {
        return cachedPublicKey;
    }
    initialized = true;

    try {
        const keyPath = readEnvVar('ENCRYPTION_PUBLIC_KEY_PATH', env.encryption.publicKeyPath).trim();
        const inlineKey = readEnvVar('ENCRYPTION_PUBLIC_KEY', env.encryption.publicKey).trim();

        if (!keyPath && !inlineKey) {
            console.warn(
                `${ANSI.yellow}⚠ Neither ENCRYPTION_PUBLIC_KEY_PATH nor ENCRYPTION_PUBLIC_KEY is configured. Saving SECURE environment variables will return 503.${ANSI.reset}`
            );
            return null;
        }

        const pem = resolvePublicKeyPem();
        if (!pem) {
            return null;
        }
        cachedPublicKey = crypto.createPublicKey(pem);
        console.log(`${ANSI.green}✔${ANSI.reset} Encryption public key loaded successfully`);
    } catch (err) {
        console.warn(`${ANSI.yellow}⚠ Failed to load encryption public key: ${err.message}${ANSI.reset}`);
        cachedPublicKey = null;
    }

    return cachedPublicKey;
}

// Perform non-fatal boot initialization to surface configuration warnings early
loadPublicKey();

function getPublicKey() {
    return initialized ? cachedPublicKey : loadPublicKey();
}

function isEncryptionConfigured() {
    return Boolean(getPublicKey());
}

function resetEncryptionKeyCache() {
    initialized = false;
    cachedPublicKey = null;
}

module.exports = {
    resolvePublicKeyPem,
    getPublicKey,
    isEncryptionConfigured,
    resetEncryptionKeyCache,
};
