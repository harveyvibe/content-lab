import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { isCloudMode, requireVaultSecretForCloud } from '../config/runtime.js';
import { ensureDbReady } from '../db/client.js';
import { settings } from '../db/schema.js';

const VAULT_LOCAL_SEED_KEY = 'vault_local_master_seed';

export function hashApiKey(rawKey: string): string {
  return crypto.createHash('sha256').update(rawKey.trim()).digest('hex');
}

export function generateGatewayApiKey(): {
  id: string;
  rawKey: string;
  keyPrefix: string;
  keyHash: string;
} {
  const id = `key_${crypto.randomBytes(8).toString('hex')}`;
  const secretPart = crypto.randomBytes(20).toString('hex');
  const rawKey = `clab_live_${secretPart}`;
  const keyPrefix = rawKey.slice(0, 16);
  const keyHash = hashApiKey(rawKey);
  return { id, rawKey, keyPrefix, keyHash };
}

export async function resolveVaultMasterKey(): Promise<Buffer> {
  if (isCloudMode()) {
    const cloudSecret = requireVaultSecretForCloud();
    return crypto.createHash('sha256').update(cloudSecret).digest();
  }

  const envSecret = process.env.CONTENT_LAB_VAULT_SECRET?.trim();
  if (envSecret) {
    return crypto.createHash('sha256').update(envSecret).digest();
  }

  const db = await ensureDbReady();
  const rows = await db
    .select()
    .from(settings)
    .where(eq(settings.key, VAULT_LOCAL_SEED_KEY))
    .limit(1);

  let seed = rows[0]?.value?.trim();
  if (!seed) {
    seed = crypto.randomBytes(32).toString('hex');
    const now = new Date().toISOString();
    await db
      .insert(settings)
      .values({ key: VAULT_LOCAL_SEED_KEY, value: seed, updatedAt: now })
      .onConflictDoNothing();

    const reread = await db
      .select()
      .from(settings)
      .where(eq(settings.key, VAULT_LOCAL_SEED_KEY))
      .limit(1);
    seed = reread[0]?.value?.trim() || seed;
  }

  return crypto.createHash('sha256').update(seed).digest();
}

export function encryptVaultSecret(
  plaintext: string,
  masterKey: Buffer,
): { encryptedSecret: string; iv: string; authTag: string } {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', masterKey, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return {
    encryptedSecret: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
  };
}

export function decryptVaultSecret(
  payload: { encryptedSecret: string; iv: string; authTag: string },
  masterKey: Buffer,
): string {
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    masterKey,
    Buffer.from(payload.iv, 'base64'),
  );
  decipher.setAuthTag(Buffer.from(payload.authTag, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(payload.encryptedSecret, 'base64')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

export function verifyHmacSha256Signature(
  rawBody: string,
  signatureHeader: string | null | undefined,
  secret: string,
): boolean {
  if (!signatureHeader || !secret) return false;
  const trimmedHeader = signatureHeader.trim();
  const normalizedHex = trimmedHeader.includes('=')
    ? (trimmedHeader.split('=').pop() ?? '').trim()
    : trimmedHeader;
  if (!/^[a-fA-F0-9]{64}$/.test(normalizedHex)) {
    return false;
  }

  const expectedHex = crypto
    .createHmac('sha256', secret)
    .update(rawBody, 'utf8')
    .digest('hex');

  const sigBuf = Buffer.from(normalizedHex.toLowerCase(), 'hex');
  const expBuf = Buffer.from(expectedHex.toLowerCase(), 'hex');
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}
