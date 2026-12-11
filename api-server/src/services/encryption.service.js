const crypto = require('node:crypto');
const AppError = require('../shared/errors/app-error');
const { getPublicKey } = require('../config/encryption');

const ALGORITHM = 'rsa-oaep-aes-256-gcm';

/**
 * Encrypts a SECURE environment variable value using hybrid envelope encryption:
 * a random 32-byte AES-256-GCM dataKey encrypted by the RSA public key (`public.pem`).
 * Decryption happens exclusively inside build-server where `private.pem` resides.
 */
function encryptVariableValue(plaintext) {
    const publicKey = getPublicKey();
    if (!publicKey) {
        throw new AppError(
            503,
            'Environment encryption public key is not configured on this server (set ENCRYPTION_PUBLIC_KEY_PATH or ENCRYPTION_PUBLIC_KEY)'
        );
    }

    const valueStr = String(plaintext ?? '');
    const dataKey = crypto.randomBytes(32);
    const iv = crypto.randomBytes(12);

    try {
        const cipher = crypto.createCipheriv('aes-256-gcm', dataKey, iv);
        const ciphertext = Buffer.concat([cipher.update(valueStr, 'utf8'), cipher.final()]);
        const authTag = cipher.getAuthTag();

        const encryptedKey = crypto.publicEncrypt(
            {
                key: publicKey,
                padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
                oaepHash: 'sha256',
            },
            dataKey
        );

        return {
            kind: 'SECURE',
            alg: ALGORITHM,
            encryptedKey: encryptedKey.toString('base64'),
            iv: iv.toString('base64'),
            authTag: authTag.toString('base64'),
            ciphertext: ciphertext.toString('base64'),
        };
    } finally {
        dataKey.fill(0);
    }
}

module.exports = {
    ALGORITHM,
    encryptVariableValue,
};
