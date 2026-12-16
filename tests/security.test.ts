import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../server.ts';
import {
  generateTotpCode,
  generateTotpSecret,
  hashPassword,
  safeUploadPath,
  sanitizeText,
  signPaymentPayload,
  validateSafeUpload,
  verifyPassword,
  verifyPaymentSignature,
  verifyTotpCode,
} from '../src/server/security.ts';

describe('Cybersecurity Controls & API Authorization', () => {
  it('hashes and verifies passwords with scrypt and unique salts', async () => {
    const h1 = await hashPassword('Aurora#Strong99');
    const h2 = await hashPassword('Aurora#Strong99');
    expect(h1).not.toBe(h2);
    expect(await verifyPassword('Aurora#Strong99', h1)).toBe(true);
    expect(await verifyPassword('WrongPass', h1)).toBe(false);
  });

  it('generates and verifies RFC 6238 TOTP MFA codes', () => {
    const secret = generateTotpSecret();
    const code = generateTotpCode(secret);
    expect(verifyTotpCode(secret, code)).toBe(true);
    expect(verifyTotpCode(secret, '000000')).toBe(false);
  });

  it('validates HMAC payment signatures and rejects tampering', () => {
    const payload = '101:TXN-999:50000';
    const sig = signPaymentPayload(payload);
    expect(verifyPaymentSignature(payload, sig)).toBe(true);
    expect(verifyPaymentSignature('101:TXN-999:1', sig)).toBe(false);
  });

  it('rejects disguised executable uploads via magic-byte inspection', () => {
    const fakePdf = Buffer.from('MZ\x90\x00ThisIsAnExe');
    const result = validateSafeUpload('transcript.pdf', 'application/pdf', fakePdf);
    expect(result.ok).toBe(false);

    const realPdf = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj');
    const okResult = validateSafeUpload('transcript.pdf', 'application/pdf', realPdf);
    expect(okResult.ok).toBe(true);
  });

  it('sanitizes XSS angle brackets and prevents path traversal', () => {
    expect(sanitizeText('<script>alert(1)</script>')).toBe('&lt;script&gt;alert(1)&lt;/script&gt;');
    const resolved = safeUploadPath('/tmp/aurora_uploads', '../../etc/passwd');
    expect(resolved).toBe('/tmp/aurora_uploads/passwd');
  });

  it('blocks unauthenticated access to protected API routes', async () => {
    const app = createApp();
    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);

    const studentsRes = await request(app).get('/api/students');
    expect(studentsRes.status).toBe(401);

    const usersRes = await request(app).get('/api/admin/users');
    expect(usersRes.status).toBe(401);

    const financeRes = await request(app).get('/api/finance');
    expect(financeRes.status).toBe(401);
  });
});
