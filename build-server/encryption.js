const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const ALGORITHM = "rsa-oaep-aes-256-gcm";

let initialized = false;
let cachedPrivateKey = null;

function resolvePrivateKeyPem() {
    const inlineKey = (process.env.ENCRYPTION_PRIVATE_KEY || "").trim();
    if (inlineKey) {
        const normalized = inlineKey.replace(/\\n/g, "\n");
        if (normalized.includes("BEGIN") && normalized.includes("PRIVATE KEY")) {
            return normalized;
        }
    }

    const rawPath = (process.env.ENCRYPTION_PRIVATE_KEY_PATH || "").trim();
    if (!rawPath) {
        return null;
    }

    const candidates = [path.resolve(rawPath), path.resolve(__dirname, rawPath)];
    const found = candidates.find((candidate) => fs.existsSync(candidate));
    if (!found) {
        console.warn(`⚠ Encryption private key not found: ${rawPath}`);
        return null;
    }

    return fs.readFileSync(found, "utf8");
}

function getPrivateKey() {
    if (initialized) {
        return cachedPrivateKey;
    }
    initialized = true;

    try {
        const pem = resolvePrivateKeyPem();
        if (!pem) {
            console.warn("⚠ ENCRYPTION_PRIVATE_KEY_PATH is not configured; encrypted SECURE env vars cannot be decrypted.");
            return null;
        }
        cachedPrivateKey = crypto.createPrivateKey(pem);
        console.log("✔ Encryption private key loaded successfully");
    } catch (err) {
        console.warn(`⚠ Failed to load encryption private key: ${err.message}`);
        cachedPrivateKey = null;
    }

    return cachedPrivateKey;
}

/**
 * Unwraps the RSA-OAEP encrypted 32-byte dataKey and decrypts the AES-256-GCM ciphertext.
 */
function decryptVariableValue(envelope) {
    if (!envelope || typeof envelope !== "object") {
        throw new Error("Invalid encrypted variable envelope");
    }
    if (envelope.alg && envelope.alg !== ALGORITHM) {
        throw new Error(`Unsupported encryption algorithm: ${envelope.alg}`);
    }

    const { encryptedKey, iv, authTag, ciphertext } = envelope;
    if (!encryptedKey || !iv || !authTag || ciphertext === undefined) {
        throw new Error("Incomplete encrypted variable envelope fields");
    }

    const privateKey = getPrivateKey();
    if (!privateKey) {
        throw new Error("Encryption private key is not configured on build-server (ENCRYPTION_PRIVATE_KEY_PATH missing)");
    }

    const dataKey = crypto.privateDecrypt(
        {
            key: privateKey,
            padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
            oaepHash: "sha256",
        },
        Buffer.from(encryptedKey, "base64")
    );

    try {
        const decipher = crypto.createDecipheriv(
            "aes-256-gcm",
            dataKey,
            Buffer.from(iv, "base64")
        );
        decipher.setAuthTag(Buffer.from(authTag, "base64"));

        const decrypted = Buffer.concat([
            decipher.update(Buffer.from(ciphertext, "base64")),
            decipher.final(),
        ]);
        return decrypted.toString("utf8");
    } finally {
        dataKey.fill(0);
    }
}

/**
 * Decrypts a map of `{ [KEY]: encryptedEnvelope }` inside build-server memory.
 */
function decryptSecureEnvMap(secureEnvelopes = {}) {
    const entries = Object.entries(secureEnvelopes || {});
    const resolved = {};

    for (const [key, envelope] of entries) {
        resolved[key] = decryptVariableValue(envelope);
    }

    return resolved;
}

function resetEncryptionPrivateKeyCache() {
    initialized = false;
    cachedPrivateKey = null;
}

module.exports = {
    ALGORITHM,
    getPrivateKey,
    decryptVariableValue,
    decryptSecureEnvMap,
    resetEncryptionPrivateKeyCache,
};
