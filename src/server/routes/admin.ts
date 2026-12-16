import crypto from 'node:crypto';
import { Router } from 'express';
import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  approvalRequests,
  auditLogs,
  courses,
  departments,
  notifications,
  rolePermissions,
  systemSettings,
  users,
} from '../../db/schema.ts';
import {
  getClientIp,
  requireAuth,
  requireCsrf,
  requireRoles,
  type AuthRequest,
} from '../../middleware/auth.ts';
import { logAudit, USER_ROLES } from '../rbac.ts';
import { hashPassword, sanitizeText } from '../security.ts';

const router = Router();

const createUserSchema = z.object({
  email: z.string().email().max(200),
  name: z.string().min(2).max(120),
  role: z.enum(USER_ROLES),
  departmentId: z.number().int().positive().nullable().optional(),
  password: z.string().min(8).max(128),
  isActive: z.boolean().optional(),
});

const updateUserSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  role: z.enum(USER_ROLES).optional(),
  departmentId: z.number().int().positive().nullable().optional(),
  isActive: z.boolean().optional(),
});

router.get(
  '/users',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'PRINCIPAL'),
  async (req: AuthRequest, res) => {
    try {
      const rows = await db
        .select({
          id: users.id,
          email: users.email,
          name: users.name,
          role: users.role,
          departmentId: users.departmentId,
          isActive: users.isActive,
          mfaEnabled: users.mfaEnabled,
          mustChangePassword: users.mustChangePassword,
          lastLoginAt: users.lastLoginAt,
          createdAt: users.createdAt,
        })
        .from(users)
        .orderBy(desc(users.createdAt));

      res.json({ users: rows });
    } catch (err) {
      console.error('List users error:', err);
      res.status(500).json({ error: 'Failed to load users' });
    }
  },
);

router.post(
  '/users',
  requireAuth,
  requireCsrf,
  requireRoles('SUPER_ADMIN'),
  async (req: AuthRequest, res) => {
    try {
      const parsed = createUserSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid user payload' });
        return;
      }

      const email = parsed.data.email.toLowerCase().trim();
      const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
      if (existing[0]) {
        res.status(409).json({ error: 'Email already registered' });
        return;
      }

      const passwordHash = await hashPassword(parsed.data.password);
      const [created] = await db
        .insert(users)
        .values({
          uid: `local:${crypto.randomUUID()}`,
          email,
          name: sanitizeText(parsed.data.name),
          role: parsed.data.role,
          departmentId: parsed.data.departmentId ?? null,
          passwordHash,
          mustChangePassword: true,
          isActive: parsed.data.isActive ?? true,
        })
        .returning({
          id: users.id,
          email: users.email,
          name: users.name,
          role: users.role,
          departmentId: users.departmentId,
          isActive: users.isActive,
          createdAt: users.createdAt,
        });

      await logAudit({
        actorUserId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'USER_CREATED',
        resourceType: 'USER',
        resourceId: created.id,
        details: `Role: ${created.role}`,
        ipAddress: getClientIp(req),
      });

      res.status(201).json({ user: created });
    } catch (err) {
      console.error('Create user error:', err);
      res.status(500).json({ error: 'Failed to create user' });
    }
  },
);

router.patch(
  '/users/:id',
  requireAuth,
  requireCsrf,
  requireRoles('SUPER_ADMIN'),
  async (req: AuthRequest, res) => {
    try {
      const targetId = Number(req.params.id);
      if (!Number.isInteger(targetId) || targetId <= 0) {
        res.status(400).json({ error: 'Invalid user ID' });
        return;
      }
      const parsed = updateUserSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid update payload' });
        return;
      }

      const updates: Record<string, unknown> = { updatedAt: new Date() };
      if (parsed.data.name !== undefined) updates.name = sanitizeText(parsed.data.name);
      if (parsed.data.role !== undefined) updates.role = parsed.data.role;
      if (parsed.data.departmentId !== undefined) updates.departmentId = parsed.data.departmentId;
      if (parsed.data.isActive !== undefined) updates.isActive = parsed.data.isActive;

      const [updated] = await db
        .update(users)
        .set(updates)
        .where(eq(users.id, targetId))
        .returning({
          id: users.id,
          email: users.email,
          name: users.name,
          role: users.role,
          departmentId: users.departmentId,
          isActive: users.isActive,
        });

      if (!updated) {
        res.status(404).json({ error: 'User not found' });
        return;
      }

      await logAudit({
        actorUserId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'USER_UPDATED',
        resourceType: 'USER',
        resourceId: targetId,
        details: JSON.stringify(updates),
        ipAddress: getClientIp(req),
      });

      res.json({ user: updated });
    } catch (err) {
      console.error('Update user error:', err);
      res.status(500).json({ error: 'Failed to update user' });
    }
  },
);

router.get(
  '/permissions',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'PRINCIPAL'),
  async (_req, res) => {
    try {
      const rows = await db.select().from(rolePermissions);
      res.json({ permissions: rows });
    } catch (err) {
      console.error('Permissions list failed:', err);
      res.status(500).json({ error: 'Failed to load permissions' });
    }
  },
);

router.get('/settings', requireAuth, async (_req, res) => {
  try {
    const rows = await db.select().from(systemSettings);
    const filtered = rows.filter((r) => r.key !== 'demo_bootstrap_claimed');
    res.json({ settings: filtered });
  } catch (err) {
    console.error('Settings list failed:', err);
    res.status(500).json({ error: 'Failed to load settings' });
  }
});

router.put(
  '/settings',
  requireAuth,
  requireCsrf,
  requireRoles('SUPER_ADMIN'),
  async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        key: z.string().min(2).max(80),
        value: z.string().min(1).max(4000),
        category: z.string().min(2).max(50).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid setting payload' });
        return;
      }
      if (parsed.data.key === 'demo_bootstrap_claimed') {
        res.status(403).json({ error: 'Protected internal setting' });
        return;
      }

      const [updated] = await db
        .insert(systemSettings)
        .values({
          key: parsed.data.key,
          value: parsed.data.value,
          category: parsed.data.category ?? 'GENERAL',
          updatedByUserId: req.authUser!.id,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: systemSettings.key,
          set: {
            value: parsed.data.value,
            updatedByUserId: req.authUser!.id,
            updatedAt: new Date(),
          },
        })
        .returning();

      await logAudit({
        actorUserId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'SETTING_UPDATED',
        resourceType: 'SYSTEM_SETTING',
        resourceId: parsed.data.key,
        ipAddress: getClientIp(req),
      });

      res.json({ setting: updated });
    } catch (err) {
      console.error('Setting update error:', err);
      res.status(500).json({ error: 'Failed to update setting' });
    }
  },
);

router.get(
  '/audit-logs',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'PRINCIPAL'),
  async (req, res) => {
    try {
      const limit = Math.min(Number(req.query.limit) || 100, 300);
      const rows = await db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(limit);
      res.json({ logs: rows });
    } catch (err) {
      console.error('Audit logs failed:', err);
      res.status(500).json({ error: 'Failed to load audit logs' });
    }
  },
);

router.get(
  '/backup-export',
  requireAuth,
  requireRoles('SUPER_ADMIN'),
  async (req: AuthRequest, res) => {
    try {
      const [depts, courseList, settings] = await Promise.all([
        db.select().from(departments),
        db.select().from(courses),
        db.select().from(systemSettings),
      ]);

      await logAudit({
        actorUserId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'BACKUP_EXPORTED',
        resourceType: 'DATABASE',
        ipAddress: getClientIp(req),
      });

      res.json({
        exportedAt: new Date().toISOString(),
        institution: settings.find((s) => s.key === 'institution_name')?.value ?? 'Aurora ERP',
        departments: depts,
        courses: courseList,
        settings: settings.filter((s) => s.key !== 'demo_bootstrap_claimed'),
      });
    } catch (err) {
      console.error('Backup export failed:', err);
      res.status(500).json({ error: 'Backup export failed' });
    }
  },
);

// Approval Workflows (HOD -> Principal -> Super Admin)
router.get(
  '/approvals',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'PRINCIPAL', 'HOD'),
  async (req: AuthRequest, res) => {
    try {
      const rows = await db
        .select({
          id: approvalRequests.id,
          requestType: approvalRequests.requestType,
          departmentId: approvalRequests.departmentId,
          title: approvalRequests.title,
          description: approvalRequests.description,
          status: approvalRequests.status,
          reviewNote: approvalRequests.reviewNote,
          createdAt: approvalRequests.createdAt,
          requesterName: users.name,
        })
        .from(approvalRequests)
        .innerJoin(users, eq(approvalRequests.requestedByUserId, users.id))
        .orderBy(desc(approvalRequests.createdAt));

      const filtered =
        req.authUser!.role === 'HOD'
          ? rows.filter((r) => r.departmentId === req.authUser!.departmentId)
          : rows;

      res.json({ approvals: filtered });
    } catch (err) {
      console.error('List approvals failed:', err);
      res.status(500).json({ error: 'Failed to load approval requests' });
    }
  },
);

router.post(
  '/approvals',
  requireAuth,
  requireCsrf,
  requireRoles('SUPER_ADMIN', 'PRINCIPAL', 'HOD', 'FACULTY'),
  async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        requestType: z.enum(['RESULT_PUBLICATION', 'BUDGET', 'CURRICULUM', 'ATTENDANCE_POLICY', 'GENERAL']),
        title: z.string().min(3).max(200),
        description: z.string().min(5).max(1500),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid approval request payload' });
        return;
      }
      const [created] = await db
        .insert(approvalRequests)
        .values({
          requestType: parsed.data.requestType,
          departmentId: req.authUser!.departmentId,
          title: sanitizeText(parsed.data.title),
          description: sanitizeText(parsed.data.description),
          requestedByUserId: req.authUser!.id,
          status: req.authUser!.role === 'HOD' ? 'HOD_APPROVED' : 'PENDING',
        })
        .returning();

      await db.insert(notifications).values({
        targetRole: 'PRINCIPAL',
        title: `New Approval Request: ${created.title}`,
        message: `${req.authUser!.name} submitted a ${created.requestType} request for review.`,
        category: 'SYSTEM',
        createdByUserId: req.authUser!.id,
      });

      res.status(201).json({ approval: created });
    } catch (err) {
      console.error('Create approval failed:', err);
      res.status(500).json({ error: 'Failed to submit approval request' });
    }
  },
);

router.patch(
  '/approvals/:id',
  requireAuth,
  requireCsrf,
  requireRoles('SUPER_ADMIN', 'PRINCIPAL', 'HOD'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const schema = z.object({
        status: z.enum(['HOD_APPROVED', 'APPROVED', 'REJECTED']),
        reviewNote: z.string().max(500).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid review decision' });
        return;
      }

      const [existing] = await db
        .select()
        .from(approvalRequests)
        .where(eq(approvalRequests.id, id))
        .limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Approval request not found' });
        return;
      }
      if (req.authUser!.role === 'HOD' && existing.departmentId !== req.authUser!.departmentId) {
        res.status(403).json({ error: 'Forbidden: Cross-department approval denied' });
        return;
      }
      if (req.authUser!.role === 'HOD' && parsed.data.status === 'APPROVED') {
        res.status(403).json({ error: 'Only Principal or Super Admin can grant final institutional approval.' });
        return;
      }

      const [updated] = await db
        .update(approvalRequests)
        .set({
          status: parsed.data.status,
          reviewNote: parsed.data.reviewNote ? sanitizeText(parsed.data.reviewNote) : null,
          reviewedByUserId: req.authUser!.id,
          updatedAt: new Date(),
        })
        .where(eq(approvalRequests.id, id))
        .returning();

      await logAudit({
        actorUserId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: `APPROVAL_${parsed.data.status}`,
        resourceType: 'APPROVAL_REQUEST',
        resourceId: id,
        ipAddress: getClientIp(req),
      });

      res.json({ approval: updated });
    } catch (err) {
      console.error('Review approval failed:', err);
      res.status(500).json({ error: 'Failed to update approval status' });
    }
  },
);

export default router;
