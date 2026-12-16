import { db } from '../db/index.ts';
import { auditLogs } from '../db/schema.ts';

export const USER_ROLES = [
  'SUPER_ADMIN',
  'PRINCIPAL',
  'HOD',
  'FACULTY',
  'STUDENT',
  'LIBRARY_ADMIN',
  'ACCOUNTANT',
] as const;

export type UserRole = (typeof USER_ROLES)[number];

export const ROLE_LABELS: Record<UserRole, string> = {
  SUPER_ADMIN: 'Super Admin',
  PRINCIPAL: 'Principal',
  HOD: 'Head of Department',
  FACULTY: 'Faculty',
  STUDENT: 'Student',
  LIBRARY_ADMIN: 'Library Admin',
  ACCOUNTANT: 'Accountant',
};

export const ROLE_PERMISSIONS: Record<UserRole, string[]> = {
  SUPER_ADMIN: [
    'users:manage',
    'roles:manage',
    'departments:manage',
    'courses:manage',
    'students:manage',
    'faculty:manage',
    'attendance:manage',
    'exams:manage',
    'results:publish',
    'timetable:manage',
    'assignments:manage',
    'finance:manage',
    'library:manage',
    'notifications:send',
    'analytics:view',
    'audit:view',
    'settings:manage',
    'approvals:manage',
    'documents:manage',
  ],
  PRINCIPAL: [
    'departments:view',
    'courses:view',
    'students:view',
    'faculty:view',
    'attendance:view',
    'exams:view',
    'results:publish',
    'timetable:view',
    'notifications:send',
    'analytics:view',
    'approvals:manage',
    'documents:verify',
  ],
  HOD: [
    'departments:view',
    'courses:view',
    'students:manage_dept',
    'faculty:manage_dept',
    'attendance:manage_dept',
    'exams:manage_dept',
    'results:approve_dept',
    'timetable:manage_dept',
    'notifications:send',
    'analytics:view_dept',
    'approvals:manage_dept',
    'documents:verify',
  ],
  FACULTY: [
    'students:view_dept',
    'attendance:mark',
    'exams:enter_marks',
    'timetable:view_self',
    'assignments:manage_self',
    'notifications:send',
    'analytics:view_self',
  ],
  STUDENT: [
    'attendance:view_self',
    'exams:view_self',
    'results:view_self',
    'timetable:view_self',
    'assignments:submit',
    'finance:view_self',
    'library:view_self',
    'documents:manage_self',
  ],
  LIBRARY_ADMIN: [
    'library:manage',
    'students:view_basic',
    'notifications:send',
    'analytics:view_library',
  ],
  ACCOUNTANT: [
    'finance:manage',
    'students:view_basic',
    'notifications:send',
    'analytics:view_finance',
  ],
};

export function hasPermission(role: string, permission: string): boolean {
  const perms = ROLE_PERMISSIONS[role as UserRole];
  if (!perms) return false;
  return perms.includes(permission);
}

export async function logAudit(entry: {
  actorUserId?: number | null;
  actorEmail?: string | null;
  actorRole?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | number | null;
  details?: string;
  ipAddress?: string | null;
  status?: 'SUCCESS' | 'DENIED' | 'FAILURE';
}): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      actorUserId: entry.actorUserId ?? null,
      actorEmail: entry.actorEmail ?? null,
      actorRole: entry.actorRole ?? null,
      action: entry.action,
      resourceType: entry.resourceType,
      resourceId: entry.resourceId !== undefined && entry.resourceId !== null ? String(entry.resourceId) : null,
      details: entry.details ? entry.details.slice(0, 1000) : null,
      ipAddress: entry.ipAddress ?? null,
      status: entry.status ?? 'SUCCESS',
    });
  } catch (err) {
    console.error('Audit log insert failed:', err);
  }
}
