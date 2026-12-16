import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { sessions, users } from '../db/schema.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import { hashSessionToken } from '../server/security.ts';
import { logAudit, type UserRole } from '../server/rbac.ts';

export const SESSION_COOKIE_NAME = 'erp_session';

export interface AuthenticatedUser {
  id: number;
  uid: string;
  email: string;
  name: string;
  role: UserRole;
  departmentId: number | null;
  mfaEnabled: boolean;
  mustChangePassword: boolean;
  isActive: boolean;
}

export interface AuthRequest extends Request {
  authUser?: AuthenticatedUser;
  sessionRecord?: { id: number; csrfToken: string };
  authSource?: 'cookie' | 'bearer';
}

export function setSessionCookie(res: Response, rawToken: string, maxAgeMs: number): void {
  const maxAgeSec = Math.floor(maxAgeMs / 1000);
  res.append(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}; Path=/; Max-Age=${maxAgeSec}; HttpOnly; Secure; SameSite=None; Partitioned`,
  );
}

export function clearSessionCookie(res: Response): void {
  res.append(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`,
  );
}

export function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || 'unknown';
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const idToken = authHeader.slice('Bearer '.length).trim();
      if (!idToken) {
        res.status(401).json({ error: 'Unauthorized: Empty bearer token' });
        return;
      }

      const decoded = await adminAuth.verifyIdToken(idToken);
      const email = (decoded.email ?? `${decoded.uid}@firebase.local`).toLowerCase();
      const displayName = decoded.name ?? email.split('@')[0];

      // Check existing user by uid or email
      const existingByUid = await db.select().from(users).where(eq(users.uid, decoded.uid)).limit(1);
      let userRow = existingByUid[0];

      if (!userRow) {
        const existingByEmail = await db.select().from(users).where(eq(users.email, email)).limit(1);
        if (existingByEmail[0]) {
          const updated = await db
            .update(users)
            .set({ uid: decoded.uid, lastLoginAt: new Date(), updatedAt: new Date() })
            .where(eq(users.id, existingByEmail[0].id))
            .returning();
          userRow = updated[0];
        } else {
          const adminEmail = process.env['INITIAL_ADMIN_EMAIL']?.toLowerCase();
          const anySuperAdmin = await db
            .select({ id: users.id })
            .from(users)
            .where(eq(users.role, 'SUPER_ADMIN'))
            .limit(1);
          const assignedRole: UserRole =
            (adminEmail && email === adminEmail) || anySuperAdmin.length === 0
              ? 'SUPER_ADMIN'
              : 'STUDENT';

          const inserted = await db
            .insert(users)
            .values({
              uid: decoded.uid,
              email,
              name: displayName,
              role: assignedRole,
              isActive: true,
              lastLoginAt: new Date(),
            })
            .onConflictDoUpdate({
              target: users.uid,
              set: { email, lastLoginAt: new Date(), updatedAt: new Date() },
            })
            .returning();
          userRow = inserted[0];
        }
      }

      if (!userRow || !userRow.isActive) {
        res.status(403).json({ error: 'Account is disabled. Contact administrator.' });
        return;
      }

      req.authUser = {
        id: userRow.id,
        uid: userRow.uid,
        email: userRow.email,
        name: userRow.name,
        role: userRow.role as UserRole,
        departmentId: userRow.departmentId,
        mfaEnabled: userRow.mfaEnabled,
        mustChangePassword: userRow.mustChangePassword,
        isActive: userRow.isActive,
      };
      req.authSource = 'bearer';
      next();
      return;
    }

    // Cookie-based server session
    const rawCookieToken = req.cookies?.[SESSION_COOKIE_NAME];
    if (!rawCookieToken || typeof rawCookieToken !== 'string') {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const tokenHash = hashSessionToken(rawCookieToken);
    const now = new Date();
    const rows = await db
      .select({
        sessionId: sessions.id,
        csrfToken: sessions.csrfToken,
        userId: users.id,
        uid: users.uid,
        email: users.email,
        name: users.name,
        role: users.role,
        departmentId: users.departmentId,
        mfaEnabled: users.mfaEnabled,
        mustChangePassword: users.mustChangePassword,
        isActive: users.isActive,
      })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .where(
        and(
          eq(sessions.tokenHash, tokenHash),
          isNull(sessions.revokedAt),
          gt(sessions.expiresAt, now),
        ),
      )
      .limit(1);

    const match = rows[0];
    if (!match) {
      clearSessionCookie(res);
      res.status(401).json({ error: 'Session expired or invalid' });
      return;
    }
    if (!match.isActive) {
      res.status(403).json({ error: 'Account is disabled' });
      return;
    }

    req.authUser = {
      id: match.userId,
      uid: match.uid,
      email: match.email,
      name: match.name,
      role: match.role as UserRole,
      departmentId: match.departmentId,
      mfaEnabled: match.mfaEnabled,
      mustChangePassword: match.mustChangePassword,
      isActive: match.isActive,
    };
    req.sessionRecord = { id: match.sessionId, csrfToken: match.csrfToken };
    req.authSource = 'cookie';
    next();
  } catch (err) {
    console.error('Authentication check failed:', err);
    res.status(401).json({ error: 'Unauthorized' });
  }
};

export const requireCsrf = (req: AuthRequest, res: Response, next: NextFunction): void => {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    next();
    return;
  }

  // Origin check against Host / X-Forwarded-Host when Origin header is present
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost !== host) {
        res.status(403).json({ error: 'CSRF validation failed: Origin mismatch' });
        return;
      }
    } catch {
      res.status(403).json({ error: 'CSRF validation failed: Invalid origin' });
      return;
    }
  }

  if (req.authSource === 'cookie' && req.sessionRecord) {
    const headerToken = req.headers['x-csrf-token'];
    if (typeof headerToken !== 'string' || headerToken.length !== req.sessionRecord.csrfToken.length) {
      res.status(403).json({ error: 'CSRF validation failed: Missing or invalid token' });
      return;
    }
    const valid = crypto.timingSafeEqual(
      Buffer.from(headerToken, 'utf8'),
      Buffer.from(req.sessionRecord.csrfToken, 'utf8'),
    );
    if (!valid) {
      res.status(403).json({ error: 'CSRF validation failed: Token mismatch' });
      return;
    }
  }

  next();
};

export function requireRoles(...allowedRoles: UserRole[]) {
  return async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    if (!allowedRoles.includes(req.authUser.role)) {
      await logAudit({
        actorUserId: req.authUser.id,
        actorEmail: req.authUser.email,
        actorRole: req.authUser.role,
        action: 'ACCESS_DENIED',
        resourceType: 'ROUTE',
        resourceId: req.originalUrl,
        details: `Required roles: ${allowedRoles.join(', ')}`,
        ipAddress: getClientIp(req),
        status: 'DENIED',
      });
      res.status(403).json({ error: 'Forbidden: Insufficient role permissions' });
      return;
    }
    next();
  };
}
