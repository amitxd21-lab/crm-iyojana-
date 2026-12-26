import crypto from 'node:crypto';

const EPHEMERAL_VAULT_KEY = crypto.randomBytes(32);

function resolveVaultKey(): Buffer {
  const configured = process.env.INSURANCE_VAULT_KEY;
  if (configured && configured.trim().length > 0) {
    return crypto.createHash('sha256').update(configured, 'utf8').digest();
  }
  return EPHEMERAL_VAULT_KEY;
}

export function encryptSensitiveField(plaintext: string): string {
  if (!plaintext) return '';
  const iv = crypto.randomBytes(12);
  const key = resolveVaultKey();
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptSensitiveField(payload: string, fallbackMasked = ''): string {
  if (!payload || !payload.startsWith('v1:')) return fallbackMasked || payload || '';
  const parts = payload.split(':');
  if (parts.length !== 4) return fallbackMasked;
  try {
    const [, ivB64, tagB64, dataB64] = parts;
    const key = resolveVaultKey();
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(ivB64, 'base64')
    );
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataB64, 'base64')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    // Graceful fallback if an ephemeral runtime key rotated across restart
    return fallbackMasked;
  }
}
