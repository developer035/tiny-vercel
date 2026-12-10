const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const env = require('./env');
const { ANSI } = require('./logger');

let initialized = false;
let cachedPublicKey = null;

function resolvePublicKeyPem() {
    const inlineKey = (env.encryption.publicKey || process.env.ENCRYPTION_PUBLIC_KEY || '').trim();
    if (inlineKey) {
        const normalized = inlineKey.replace(/\\n/g, '\n');
        if (normalized.includes('BEGIN') && normalized.includes('PUBLIC KEY')) {
            return normalized;
        }
    }

    const rawPath = (env.encryption.publicKeyPath || process.env.ENCRYPTION_PUBLIC_KEY_PATH || '').trim();
    if (!rawPath) {
        return null;
    }

    const candidates = [path.resolve(rawPath), path.resolve(env.rootDir, rawPath)];
    const found = candidates.find((candidate) => fs.existsSync(candidate));
    if (!found) {
        console.warn(`${ANSI.yellow}⚠ Encryption public key file not found: ${rawPath}${ANSI.reset}`);
        return null;
    }

    return fs.readFileSync(found, 'utf8');
}

function loadPublicKey() {
    if (initialized) {
        return cachedPublicKey;
    }
    initialized = true;

    try {
        const pem = resolvePublicKeyPem();
        if (!pem) {
            console.warn(
                `${ANSI.yellow}⚠ ENCRYPTION_PUBLIC_KEY_PATH is not configured. Saving SECURE environment variables will return 503.${ANSI.reset}`
            );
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
    getPublicKey,
    isEncryptionConfigured,
    resetEncryptionKeyCache,
};
