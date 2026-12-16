import crypto from 'node:crypto';
import path from 'node:path';

const SCRYPT_KEYLEN = 64;
const SCRYPT_COST = 16384;
const SCRYPT_BLOCK_SIZE = 8;
const SCRYPT_PARALLEL = 1;

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(
      password,
      salt,
      SCRYPT_KEYLEN,
      { N: SCRYPT_COST, r: SCRYPT_BLOCK_SIZE, p: SCRYPT_PARALLEL },
      (err, key) => (err ? reject(err) : resolve(key)),
    );
  });
  return `scrypt:${salt}:${derived.toString('hex')}`;
}

export async function verifyPassword(password: string, storedHash: string | null): Promise<boolean> {
  if (!storedHash || !storedHash.startsWith('scrypt:')) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 3) return false;
  const [, salt, hexHash] = parts;
  if (!salt || !hexHash) return false;
  const expected = Buffer.from(hexHash, 'hex');
  const actual = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(
      password,
      salt,
      SCRYPT_KEYLEN,
      { N: SCRYPT_COST, r: SCRYPT_BLOCK_SIZE, p: SCRYPT_PARALLEL },
      (err, key) => (err ? reject(err) : resolve(key)),
    );
  });
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function generateCsrfToken(): string {
  return crypto.randomBytes(24).toString('base64url');
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function generateTotpSecret(): string {
  const bytes = crypto.randomBytes(20);
  let output = '';
  let bits = 0;
  let value = 0;
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function base32Decode(input: string): Buffer {
  const clean = input.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of clean) {
    const idx = BASE32_ALPHABET.indexOf(char);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpCode(secret: string, timeStepOffset = 0): string {
  const key = base32Decode(secret);
  const counter = Math.floor(Date.now() / 1000 / 30) + timeStepOffset;
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', key).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, '0');
}

export function verifyTotpCode(secret: string, code: string): boolean {
  const cleanCode = code.trim();
  if (!/^\d{6}$/.test(cleanCode)) return false;
  for (const offset of [-1, 0, 1]) {
    const candidate = generateTotpCode(secret, offset);
    if (crypto.timingSafeEqual(Buffer.from(candidate), Buffer.from(cleanCode))) {
      return true;
    }
  }
  return false;
}

let runtimePaymentSecret: string | null = null;
export function getPaymentWebhookSecret(): string {
  if (process.env['PAYMENT_WEBHOOK_SECRET']) return process.env['PAYMENT_WEBHOOK_SECRET'];
  if (!runtimePaymentSecret) {
    runtimePaymentSecret = crypto.randomBytes(32).toString('hex');
  }
  return runtimePaymentSecret;
}

export function signPaymentPayload(payload: string): string {
  return crypto.createHmac('sha256', getPaymentWebhookSecret()).update(payload).digest('hex');
}

export function verifyPaymentSignature(payload: string, signature: string): boolean {
  if (!signature) return false;
  const expected = signPaymentPayload(payload);
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(signature, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function sanitizeText(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[<>]/g, (c) => (c === '<' ? '&lt;' : '&gt;'))
    .trim();
}

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.png', '.jpg', '.jpeg', '.txt', '.csv']);
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'text/plain',
  'text/csv',
]);
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

export function validateSafeUpload(
  originalFilename: string,
  mimeType: string,
  buffer: Buffer,
): { ok: true; ext: string; sha256: string } | { ok: false; error: string } {
  if (buffer.length === 0) return { ok: false, error: 'Uploaded file is empty.' };
  if (buffer.length > MAX_UPLOAD_BYTES) return { ok: false, error: 'File exceeds 5MB upload limit.' };

  const baseName = path.basename(originalFilename);
  const ext = path.extname(baseName).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return { ok: false, error: 'Unsupported file extension. Allowed: PDF, PNG, JPG, TXT, CSV.' };
  }
  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    return { ok: false, error: 'Unsupported MIME type.' };
  }

  // Magic-byte signature verification
  if (ext === '.pdf' && !buffer.subarray(0, 4).equals(Buffer.from('%PDF'))) {
    return { ok: false, error: 'File content does not match PDF signature.' };
  }
  if (ext === '.png' && !buffer.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) {
    return { ok: false, error: 'File content does not match PNG signature.' };
  }
  if (
    (ext === '.jpg' || ext === '.jpeg') &&
    !(buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff)
  ) {
    return { ok: false, error: 'File content does not match JPEG signature.' };
  }
  if ((ext === '.txt' || ext === '.csv') && buffer.includes(0x00)) {
    return { ok: false, error: 'Binary null bytes detected in text upload.' };
  }

  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  return { ok: true, ext, sha256 };
}

export function safeUploadPath(uploadDir: string, storedFilename: string): string {
  const baseDir = path.resolve(uploadDir);
  const resolved = path.resolve(baseDir, path.basename(storedFilename));
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new Error('Invalid upload file path');
  }
  return resolved;
}
