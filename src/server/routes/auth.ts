import crypto from 'node:crypto';
import { Router } from 'express';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import { faculty, sessions, students, users } from '../../db/schema.ts';
import { adminAuth } from '../../lib/firebase-admin.ts';
import {
  clearSessionCookie,
  getClientIp,
  requireAuth,
  requireCsrf,
  setSessionCookie,
  type AuthRequest,
} from '../../middleware/auth.ts';
import { logAudit, ROLE_PERMISSIONS, type UserRole } from '../rbac.ts';
import {
  generateCsrfToken,
  generateSessionToken,
  generateTotpSecret,
  hashPassword,
  hashSessionToken,
  verifyPassword,
  verifyTotpCode,
} from '../security.ts';
import { DEMO_ACCOUNTS, isDemoBootstrapped, seedUniversityData } from '../seed.ts';

const router = Router();
const SESSION_TTL_MS = 1000 * 60 * 60 * 8; // 8 hours
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;

const loginSchema = z.object({
  email: z.string().email().max(200),
  password: z.string().min(1).max(200),
  totpCode: z.string().optional(),
});

const bootstrapSchema = z.object({
  password: z.string().min(8, 'Demo password must be at least 8 characters').max(128),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).max(128),
});

async function createSessionForUser(userId: number, ipAddress: string, userAgent: string) {
  const rawToken = generateSessionToken();
  const tokenHash = hashSessionToken(rawToken);
  const csrfToken = generateCsrfToken();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await db.insert(sessions).values({
    tokenHash,
    userId,
    csrfToken,
    ipAddress,
    userAgent: userAgent.slice(0, 300),
    expiresAt,
  });

  return { rawToken, csrfToken, expiresAt };
}

router.get('/bootstrap-status', async (_req, res) => {
  try {
    const bootstrapped = await isDemoBootstrapped();
    res.json({
      bootstrapped,
      demoAccounts: bootstrapped ? DEMO_ACCOUNTS.map(({ email, name, role }) => ({ email, name, role })) : [],
    });
  } catch (err) {
    console.error('Bootstrap status failed:', err);
    res.status(500).json({ error: 'Unable to check workspace initialization status' });
  }
});

router.post('/bootstrap-demo', async (req, res) => {
  try {
    const parsed = bootstrapSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid password' });
      return;
    }
    const already = await isDemoBootstrapped();
    if (already) {
      res.status(409).json({ error: 'Demo workspace has already been initialized.' });
      return;
    }

    await seedUniversityData(parsed.data.password);
    await logAudit({
      action: 'WORKSPACE_BOOTSTRAPPED',
      resourceType: 'SYSTEM',
      details: 'Institutional demo accounts and academic dataset initialized',
      ipAddress: getClientIp(req),
    });

    res.status(201).json({
      bootstrapped: true,
      demoAccounts: DEMO_ACCOUNTS.map(({ email, name, role }) => ({ email, name, role })),
    });
  } catch (err) {
    console.error('Bootstrap failed:', err);
    res.status(500).json({ error: 'Failed to initialize institutional demo data' });
  }
});

router.post('/login', async (req, res) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid email and password are required.' });
      return;
    }

    const email = parsed.data.email.toLowerCase().trim();
    const ip = getClientIp(req);
    const [userRow] = await db.select().from(users).where(eq(users.email, email)).limit(1);

    if (!userRow) {
      await logAudit({
        actorEmail: email,
        action: 'LOGIN_FAILED',
        resourceType: 'AUTH',
        details: 'Unknown email',
        ipAddress: ip,
        status: 'FAILURE',
      });
      res.status(401).json({ error: 'Invalid credentials.' });
      return;
    }

    if (!userRow.isActive) {
      res.status(403).json({ error: 'Account is deactivated. Contact Super Admin.' });
      return;
    }

    if (userRow.lockedUntil && userRow.lockedUntil > new Date()) {
      const waitMins = Math.ceil((userRow.lockedUntil.getTime() - Date.now()) / 60000);
      res.status(423).json({
        error: `Account temporarily locked due to repeated failed attempts. Retry in ${waitMins} minute(s).`,
      });
      return;
    }

    const passwordOk = await verifyPassword(parsed.data.password, userRow.passwordHash);
    if (!passwordOk) {
      const attempts = userRow.failedLoginAttempts + 1;
      const shouldLock = attempts >= MAX_FAILED_ATTEMPTS;
      await db
        .update(users)
        .set({
          failedLoginAttempts: attempts,
          lockedUntil: shouldLock ? new Date(Date.now() + LOCKOUT_MINUTES * 60_000) : null,
          updatedAt: new Date(),
        })
        .where(eq(users.id, userRow.id));

      await logAudit({
        actorUserId: userRow.id,
        actorEmail: userRow.email,
        actorRole: userRow.role,
        action: shouldLock ? 'ACCOUNT_LOCKED' : 'LOGIN_FAILED',
        resourceType: 'AUTH',
        details: `Attempt ${attempts}/${MAX_FAILED_ATTEMPTS}`,
        ipAddress: ip,
        status: 'FAILURE',
      });
      res.status(401).json({ error: 'Invalid credentials.' });
      return;
    }

    if (userRow.mfaEnabled && userRow.mfaSecret) {
      if (!parsed.data.totpCode) {
        res.status(200).json({ mfaRequired: true });
        return;
      }
      if (!verifyTotpCode(userRow.mfaSecret, parsed.data.totpCode)) {
        await logAudit({
          actorUserId: userRow.id,
          actorEmail: userRow.email,
          actorRole: userRow.role,
          action: 'MFA_FAILED',
          resourceType: 'AUTH',
          ipAddress: ip,
          status: 'FAILURE',
        });
        res.status(401).json({ error: 'Invalid 2FA verification code.' });
        return;
      }
    }

    await db
      .update(users)
      .set({
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(users.id, userRow.id));

    const { rawToken, csrfToken } = await createSessionForUser(
      userRow.id,
      ip,
      req.headers['user-agent'] || '',
    );
    setSessionCookie(res, rawToken, SESSION_TTL_MS);

    await logAudit({
      actorUserId: userRow.id,
      actorEmail: userRow.email,
      actorRole: userRow.role,
      action: 'LOGIN_SUCCESS',
      resourceType: 'AUTH',
      ipAddress: ip,
      status: 'SUCCESS',
    });

    res.json({
      csrfToken,
      user: {
        id: userRow.id,
        email: userRow.email,
        name: userRow.name,
        role: userRow.role,
        departmentId: userRow.departmentId,
        mfaEnabled: userRow.mfaEnabled,
        mustChangePassword: userRow.mustChangePassword,
        permissions: ROLE_PERMISSIONS[userRow.role as UserRole] ?? [],
      },
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Authentication service error' });
  }
});

router.post('/firebase-session', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Missing Firebase ID token' });
      return;
    }
    const idToken = authHeader.slice('Bearer '.length).trim();
    const decoded = await adminAuth.verifyIdToken(idToken);
    const email = (decoded.email ?? `${decoded.uid}@firebase.local`).toLowerCase();
    const displayName = decoded.name ?? email.split('@')[0];

    let [userRow] = await db.select().from(users).where(eq(users.uid, decoded.uid)).limit(1);
    if (!userRow) {
      const [byEmail] = await db.select().from(users).where(eq(users.email, email)).limit(1);
      if (byEmail) {
        [userRow] = await db
          .update(users)
          .set({ uid: decoded.uid, lastLoginAt: new Date(), updatedAt: new Date() })
          .where(eq(users.id, byEmail.id))
          .returning();
      } else {
        const adminEmail = process.env['INITIAL_ADMIN_EMAIL']?.toLowerCase();
        const existingSuper = await db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.role, 'SUPER_ADMIN'))
          .limit(1);
        const role: UserRole =
          (adminEmail && email === adminEmail) || existingSuper.length === 0 ? 'SUPER_ADMIN' : 'STUDENT';
        [userRow] = await db
          .insert(users)
          .values({
            uid: decoded.uid,
            email,
            name: displayName,
            role,
            isActive: true,
            lastLoginAt: new Date(),
          })
          .onConflictDoUpdate({
            target: users.uid,
            set: { email, lastLoginAt: new Date(), updatedAt: new Date() },
          })
          .returning();
      }
    }

    if (!userRow.isActive) {
      res.status(403).json({ error: 'Account is disabled' });
      return;
    }

    const ip = getClientIp(req);
    const { rawToken, csrfToken } = await createSessionForUser(
      userRow.id,
      ip,
      req.headers['user-agent'] || '',
    );
    setSessionCookie(res, rawToken, SESSION_TTL_MS);

    await logAudit({
      actorUserId: userRow.id,
      actorEmail: userRow.email,
      actorRole: userRow.role,
      action: 'FIREBASE_SSO_LOGIN',
      resourceType: 'AUTH',
      ipAddress: ip,
    });

    res.json({
      csrfToken,
      user: {
        id: userRow.id,
        email: userRow.email,
        name: userRow.name,
        role: userRow.role,
        departmentId: userRow.departmentId,
        mfaEnabled: userRow.mfaEnabled,
        mustChangePassword: userRow.mustChangePassword,
        permissions: ROLE_PERMISSIONS[userRow.role as UserRole] ?? [],
      },
    });
  } catch (err) {
    console.error('Firebase session exchange failed:', err);
    res.status(401).json({ error: 'Invalid Firebase authentication token' });
  }
});

router.post('/logout', requireAuth, requireCsrf, async (req: AuthRequest, res) => {
  try {
    if (req.sessionRecord) {
      await db
        .update(sessions)
        .set({ revokedAt: new Date() })
        .where(eq(sessions.id, req.sessionRecord.id));
    }
    clearSessionCookie(res);
    await logAudit({
      actorUserId: req.authUser?.id,
      actorEmail: req.authUser?.email,
      actorRole: req.authUser?.role,
      action: 'LOGOUT',
      resourceType: 'AUTH',
      ipAddress: getClientIp(req),
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('Logout error:', err);
    res.status(500).json({ error: 'Failed to close session' });
  }
});

router.get('/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const [studentProfile] = await db
      .select()
      .from(students)
      .where(eq(students.userId, user.id))
      .limit(1);
    const [facultyProfile] = await db
      .select()
      .from(faculty)
      .where(eq(faculty.userId, user.id))
      .limit(1);

    res.json({
      csrfToken: req.sessionRecord?.csrfToken ?? crypto.randomBytes(16).toString('hex'),
      user: {
        ...user,
        permissions: ROLE_PERMISSIONS[user.role] ?? [],
        studentProfile: studentProfile ?? null,
        facultyProfile: facultyProfile ?? null,
      },
    });
  } catch (err) {
    console.error('Me endpoint failed:', err);
    res.status(500).json({ error: 'Failed to load profile' });
  }
});

router.post('/change-password', requireAuth, requireCsrf, async (req: AuthRequest, res) => {
  try {
    const parsed = changePasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'New password must be at least 8 characters.' });
      return;
    }

    const [userRow] = await db.select().from(users).where(eq(users.id, req.authUser!.id)).limit(1);
    if (!userRow) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    if (userRow.passwordHash) {
      const ok = await verifyPassword(parsed.data.currentPassword, userRow.passwordHash);
      if (!ok) {
        res.status(401).json({ error: 'Current password is incorrect.' });
        return;
      }
    }

    const nextHash = await hashPassword(parsed.data.newPassword);
    await db
      .update(users)
      .set({ passwordHash: nextHash, mustChangePassword: false, updatedAt: new Date() })
      .where(eq(users.id, userRow.id));

    await logAudit({
      actorUserId: userRow.id,
      actorEmail: userRow.email,
      actorRole: userRow.role,
      action: 'PASSWORD_CHANGED',
      resourceType: 'AUTH',
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true });
  } catch (err) {
    console.error('Password change error:', err);
    res.status(500).json({ error: 'Failed to update password' });
  }
});

router.post('/mfa/setup', requireAuth, requireCsrf, async (req: AuthRequest, res) => {
  try {
    const secret = generateTotpSecret();
    await db
      .update(users)
      .set({ mfaSecret: secret, updatedAt: new Date() })
      .where(eq(users.id, req.authUser!.id));

    const otpauthUrl = `otpauth://totp/AuroraERP:${encodeURIComponent(req.authUser!.email)}?secret=${secret}&issuer=AuroraCampusERP`;
    res.json({ secret, otpauthUrl });
  } catch (err) {
    console.error('MFA setup failed:', err);
    res.status(500).json({ error: 'Failed to initialize 2FA' });
  }
});

router.post('/mfa/verify', requireAuth, requireCsrf, async (req: AuthRequest, res) => {
  try {
    const code = String(req.body?.code || '');
    const [userRow] = await db.select().from(users).where(eq(users.id, req.authUser!.id)).limit(1);
    if (!userRow?.mfaSecret) {
      res.status(400).json({ error: 'MFA setup not initiated' });
      return;
    }
    if (!verifyTotpCode(userRow.mfaSecret, code)) {
      res.status(400).json({ error: 'Invalid verification code' });
      return;
    }
    await db
      .update(users)
      .set({ mfaEnabled: true, updatedAt: new Date() })
      .where(eq(users.id, userRow.id));
    await logAudit({
      actorUserId: userRow.id,
      actorEmail: userRow.email,
      actorRole: userRow.role,
      action: 'MFA_ENABLED',
      resourceType: 'AUTH',
      ipAddress: getClientIp(req),
    });
    res.json({ mfaEnabled: true });
  } catch (err) {
    console.error('MFA verify failed:', err);
    res.status(500).json({ error: 'Failed to verify 2FA' });
  }
});

export default router;
