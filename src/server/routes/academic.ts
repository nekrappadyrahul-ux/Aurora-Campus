import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Router } from 'express';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  academicYears,
  classrooms,
  courses,
  departments,
  documents,
  faculty,
  facultySubjects,
  sections,
  semesters,
  students,
  subjects,
  timetables,
  users,
} from '../../db/schema.ts';
import {
  getClientIp,
  requireAuth,
  requireCsrf,
  requireRoles,
  type AuthRequest,
} from '../../middleware/auth.ts';
import { detectTimetableConflict } from '../academic-math.ts';
import { logAudit } from '../rbac.ts';
import { hashPassword, safeUploadPath, sanitizeText, validateSafeUpload } from '../security.ts';

const router = Router();
const UPLOAD_DIR = path.resolve(process.cwd(), 'storage', 'uploads');

// --- Institutional Structure Catalog ---
router.get('/structure', requireAuth, async (req: AuthRequest, res) => {
  try {
    const [depts, courseList, years, semList, secList, subjList, roomList] = await Promise.all([
      db.select().from(departments),
      db.select().from(courses),
      db.select().from(academicYears),
      db.select().from(semesters),
      db.select().from(sections),
      db.select().from(subjects),
      db.select().from(classrooms),
    ]);
    res.json({
      departments: depts,
      courses: courseList,
      academicYears: years,
      semesters: semList,
      sections: secList,
      subjects: subjList,
      classrooms: roomList,
    });
  } catch (err) {
    console.error('Structure load failed:', err);
    res.status(500).json({ error: 'Failed to load academic structure' });
  }
});

router.post(
  '/departments',
  requireAuth,
  requireCsrf,
  requireRoles('SUPER_ADMIN'),
  async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        code: z.string().min(2).max(16),
        name: z.string().min(3).max(120),
        building: z.string().min(2).max(100),
        establishedYear: z.number().int().min(1900).max(2100).optional(),
        description: z.string().max(500).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid department' });
        return;
      }

      const [created] = await db
        .insert(departments)
        .values({
          code: parsed.data.code.toUpperCase().trim(),
          name: sanitizeText(parsed.data.name),
          building: sanitizeText(parsed.data.building),
          establishedYear: parsed.data.establishedYear ?? 2026,
          description: parsed.data.description ? sanitizeText(parsed.data.description) : null,
        })
        .returning();

      await logAudit({
        actorUserId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'DEPARTMENT_CREATED',
        resourceType: 'DEPARTMENT',
        resourceId: created.id,
        ipAddress: getClientIp(req),
      });
      res.status(201).json({ department: created });
    } catch (err) {
      console.error('Create department error:', err);
      res.status(500).json({ error: 'Failed to create department' });
    }
  },
);

router.post(
  '/courses',
  requireAuth,
  requireCsrf,
  requireRoles('SUPER_ADMIN'),
  async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        code: z.string().min(2).max(20),
        name: z.string().min(3).max(140),
        departmentId: z.number().int().positive(),
        durationYears: z.number().int().min(1).max(6),
        totalSemesters: z.number().int().min(2).max(12),
        degreeType: z.string().min(2).max(30),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid course details' });
        return;
      }
      const [created] = await db
        .insert(courses)
        .values({
          code: parsed.data.code.toUpperCase().trim(),
          name: sanitizeText(parsed.data.name),
          departmentId: parsed.data.departmentId,
          durationYears: parsed.data.durationYears,
          totalSemesters: parsed.data.totalSemesters,
          degreeType: sanitizeText(parsed.data.degreeType),
        })
        .returning();
      res.status(201).json({ course: created });
    } catch (err) {
      console.error('Create course error:', err);
      res.status(500).json({ error: 'Failed to create course' });
    }
  },
);

router.post(
  '/subjects',
  requireAuth,
  requireCsrf,
  requireRoles('SUPER_ADMIN', 'HOD'),
  async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        code: z.string().min(2).max(20),
        name: z.string().min(3).max(140),
        departmentId: z.number().int().positive(),
        semesterId: z.number().int().positive(),
        credits: z.number().int().min(1).max(10),
        subjectType: z.enum(['CORE', 'ELECTIVE', 'LAB']),
        maxInternalMarks: z.number().int().min(0).max(100).default(40),
        maxExternalMarks: z.number().int().min(0).max(100).default(60),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid subject payload' });
        return;
      }
      if (req.authUser!.role === 'HOD' && parsed.data.departmentId !== req.authUser!.departmentId) {
        res.status(403).json({ error: 'Forbidden: HOD can only add subjects in their department' });
        return;
      }
      const [created] = await db
        .insert(subjects)
        .values({
          code: parsed.data.code.toUpperCase().trim(),
          name: sanitizeText(parsed.data.name),
          departmentId: parsed.data.departmentId,
          semesterId: parsed.data.semesterId,
          credits: parsed.data.credits,
          subjectType: parsed.data.subjectType,
          maxInternalMarks: parsed.data.maxInternalMarks,
          maxExternalMarks: parsed.data.maxExternalMarks,
        })
        .returning();
      res.status(201).json({ subject: created });
    } catch (err) {
      console.error('Create subject error:', err);
      res.status(500).json({ error: 'Failed to create subject' });
    }
  },
);

// --- Students (Strict RBAC & Department/Self Isolation) ---
router.get('/students', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const rows = await db
      .select({
        id: students.id,
        userId: students.userId,
        studentCode: students.studentCode,
        name: users.name,
        email: users.email,
        departmentId: students.departmentId,
        departmentCode: departments.code,
        departmentName: departments.name,
        courseId: students.courseId,
        courseName: courses.name,
        semesterId: students.semesterId,
        semesterName: semesters.name,
        sectionId: students.sectionId,
        sectionName: sections.name,
        admissionDate: students.admissionDate,
        batchYear: students.batchYear,
        phone: students.phone,
        guardianName: students.guardianName,
        status: students.status,
        cgpa: students.cgpa,
      })
      .from(students)
      .innerJoin(users, eq(students.userId, users.id))
      .innerJoin(departments, eq(students.departmentId, departments.id))
      .innerJoin(courses, eq(students.courseId, courses.id))
      .innerJoin(semesters, eq(students.semesterId, semesters.id))
      .innerJoin(sections, eq(students.sectionId, sections.id))
      .orderBy(students.studentCode);

    let scoped = rows;
    if (user.role === 'STUDENT') {
      scoped = rows.filter((r) => r.userId === user.id);
    } else if (user.role === 'HOD' || user.role === 'FACULTY') {
      scoped = rows.filter((r) => r.departmentId === user.departmentId);
    }

    res.json({ students: scoped });
  } catch (err) {
    console.error('List students error:', err);
    res.status(500).json({ error: 'Failed to load students' });
  }
});

router.post(
  '/students',
  requireAuth,
  requireCsrf,
  requireRoles('SUPER_ADMIN', 'HOD'),
  async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        name: z.string().min(2).max(120),
        email: z.string().email().max(200),
        password: z.string().min(8).max(128),
        departmentId: z.number().int().positive(),
        courseId: z.number().int().positive(),
        semesterId: z.number().int().positive(),
        sectionId: z.number().int().positive(),
        batchYear: z.number().int().min(2000).max(2050),
        phone: z.string().max(30).optional(),
        guardianName: z.string().max(120).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid student registration' });
        return;
      }

      if (req.authUser!.role === 'HOD' && parsed.data.departmentId !== req.authUser!.departmentId) {
        res.status(403).json({ error: 'Forbidden: HOD can only admit students in their department' });
        return;
      }

      const email = parsed.data.email.toLowerCase().trim();
      const exists = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
      if (exists[0]) {
        res.status(409).json({ error: 'Email already registered' });
        return;
      }

      const passwordHash = await hashPassword(parsed.data.password);
      const [dept] = await db
        .select()
        .from(departments)
        .where(eq(departments.id, parsed.data.departmentId))
        .limit(1);
      const deptCode = dept?.code || 'GEN';
      const studentCode = `AUR${String(parsed.data.batchYear).slice(-2)}${deptCode.slice(0, 2)}${crypto.randomInt(100, 999)}`;

      const createdStudent = await db.transaction(async (tx) => {
        const [newUser] = await tx
          .insert(users)
          .values({
            uid: `local:${crypto.randomUUID()}`,
            email,
            name: sanitizeText(parsed.data.name),
            role: 'STUDENT',
            departmentId: parsed.data.departmentId,
            passwordHash,
            mustChangePassword: true,
            isActive: true,
          })
          .returning();

        const [stu] = await tx
          .insert(students)
          .values({
            userId: newUser.id,
            studentCode,
            departmentId: parsed.data.departmentId,
            courseId: parsed.data.courseId,
            semesterId: parsed.data.semesterId,
            sectionId: parsed.data.sectionId,
            admissionDate: new Date().toISOString().slice(0, 10),
            batchYear: parsed.data.batchYear,
            phone: parsed.data.phone ? sanitizeText(parsed.data.phone) : null,
            guardianName: parsed.data.guardianName ? sanitizeText(parsed.data.guardianName) : null,
            status: 'ACTIVE',
            cgpa: 0,
          })
          .returning();
        return stu;
      });

      await logAudit({
        actorUserId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'STUDENT_ADMITTED',
        resourceType: 'STUDENT',
        resourceId: createdStudent.studentCode,
        ipAddress: getClientIp(req),
      });

      res.status(201).json({ student: createdStudent });
    } catch (err) {
      console.error('Student admission failed:', err);
      res.status(500).json({ error: 'Failed to register student' });
    }
  },
);

router.patch(
  '/students/:id',
  requireAuth,
  requireCsrf,
  requireRoles('SUPER_ADMIN', 'HOD'),
  async (req: AuthRequest, res) => {
    try {
      const studentId = Number(req.params.id);
      const schema = z.object({
        status: z.enum(['ACTIVE', 'PROBATION', 'GRADUATED', 'SUSPENDED']).optional(),
        sectionId: z.number().int().positive().optional(),
        semesterId: z.number().int().positive().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid student update' });
        return;
      }

      const [existing] = await db.select().from(students).where(eq(students.id, studentId)).limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Student not found' });
        return;
      }
      if (req.authUser!.role === 'HOD' && existing.departmentId !== req.authUser!.departmentId) {
        res.status(403).json({ error: 'Forbidden: Cross-department modification denied' });
        return;
      }

      const [updated] = await db
        .update(students)
        .set(parsed.data)
        .where(eq(students.id, studentId))
        .returning();
      res.json({ student: updated });
    } catch (err) {
      console.error('Update student failed:', err);
      res.status(500).json({ error: 'Failed to update student' });
    }
  },
);

// --- Faculty & Workload Allocation ---
router.get('/faculty', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const rows = await db
      .select({
        id: faculty.id,
        userId: faculty.userId,
        employeeCode: faculty.employeeCode,
        name: users.name,
        email: users.email,
        departmentId: faculty.departmentId,
        departmentCode: departments.code,
        departmentName: departments.name,
        designation: faculty.designation,
        qualification: faculty.qualification,
        specialization: faculty.specialization,
        officeRoom: faculty.officeRoom,
        maxWeeklyHours: faculty.maxWeeklyHours,
        status: faculty.status,
      })
      .from(faculty)
      .innerJoin(users, eq(faculty.userId, users.id))
      .innerJoin(departments, eq(faculty.departmentId, departments.id));

    const allocations = await db
      .select({
        id: facultySubjects.id,
        facultyId: facultySubjects.facultyId,
        subjectId: facultySubjects.subjectId,
        subjectCode: subjects.code,
        subjectName: subjects.name,
        sectionId: facultySubjects.sectionId,
        sectionName: sections.name,
      })
      .from(facultySubjects)
      .innerJoin(subjects, eq(facultySubjects.subjectId, subjects.id))
      .innerJoin(sections, eq(facultySubjects.sectionId, sections.id));

    const scoped =
      user.role === 'HOD'
        ? rows.filter((f) => f.departmentId === user.departmentId)
        : user.role === 'FACULTY'
          ? rows.filter((f) => f.userId === user.id)
          : rows;

    res.json({ faculty: scoped, allocations });
  } catch (err) {
    console.error('List faculty error:', err);
    res.status(500).json({ error: 'Failed to load faculty' });
  }
});

router.post(
  '/faculty',
  requireAuth,
  requireCsrf,
  requireRoles('SUPER_ADMIN', 'HOD'),
  async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        name: z.string().min(2).max(120),
        email: z.string().email().max(200),
        password: z.string().min(8).max(128),
        departmentId: z.number().int().positive(),
        designation: z.string().min(2).max(100),
        qualification: z.string().min(2).max(120),
        specialization: z.string().max(120).optional(),
        officeRoom: z.string().max(30).optional(),
        maxWeeklyHours: z.number().int().min(4).max(30).default(18),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid faculty payload' });
        return;
      }
      if (req.authUser!.role === 'HOD' && parsed.data.departmentId !== req.authUser!.departmentId) {
        res.status(403).json({ error: 'Forbidden: Cross-department faculty creation denied' });
        return;
      }

      const email = parsed.data.email.toLowerCase().trim();
      const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
      if (existing[0]) {
        res.status(409).json({ error: 'Email already exists' });
        return;
      }

      const passwordHash = await hashPassword(parsed.data.password);
      const employeeCode = `FAC-${new Date().getFullYear()}-${crypto.randomInt(100, 999)}`;

      const created = await db.transaction(async (tx) => {
        const [u] = await tx
          .insert(users)
          .values({
            uid: `local:${crypto.randomUUID()}`,
            email,
            name: sanitizeText(parsed.data.name),
            role: 'FACULTY',
            departmentId: parsed.data.departmentId,
            passwordHash,
            mustChangePassword: true,
            isActive: true,
          })
          .returning();
        const [f] = await tx
          .insert(faculty)
          .values({
            userId: u.id,
            employeeCode,
            departmentId: parsed.data.departmentId,
            designation: sanitizeText(parsed.data.designation),
            qualification: sanitizeText(parsed.data.qualification),
            specialization: parsed.data.specialization ? sanitizeText(parsed.data.specialization) : null,
            officeRoom: parsed.data.officeRoom ? sanitizeText(parsed.data.officeRoom) : null,
            maxWeeklyHours: parsed.data.maxWeeklyHours,
            joiningDate: new Date().toISOString().slice(0, 10),
            status: 'ACTIVE',
          })
          .returning();
        return f;
      });

      res.status(201).json({ faculty: created });
    } catch (err) {
      console.error('Create faculty error:', err);
      res.status(500).json({ error: 'Failed to create faculty member' });
    }
  },
);

router.post(
  '/faculty/assign-subject',
  requireAuth,
  requireCsrf,
  requireRoles('SUPER_ADMIN', 'HOD'),
  async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        facultyId: z.number().int().positive(),
        subjectId: z.number().int().positive(),
        sectionId: z.number().int().positive(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid allocation parameters' });
        return;
      }

      const [fac] = await db.select().from(faculty).where(eq(faculty.id, parsed.data.facultyId)).limit(1);
      if (!fac) {
        res.status(404).json({ error: 'Faculty not found' });
        return;
      }
      if (req.authUser!.role === 'HOD' && fac.departmentId !== req.authUser!.departmentId) {
        res.status(403).json({ error: 'Forbidden: Faculty belongs to another department' });
        return;
      }

      const [ay] = await db.select().from(academicYears).where(eq(academicYears.isCurrent, true)).limit(1);
      if (!ay) {
        res.status(400).json({ error: 'No active academic year found' });
        return;
      }

      const [allocation] = await db
        .insert(facultySubjects)
        .values({
          facultyId: parsed.data.facultyId,
          subjectId: parsed.data.subjectId,
          sectionId: parsed.data.sectionId,
          academicYearId: ay.id,
        })
        .onConflictDoUpdate({
          target: [facultySubjects.subjectId, facultySubjects.sectionId, facultySubjects.academicYearId],
          set: { facultyId: parsed.data.facultyId },
        })
        .returning();

      res.status(201).json({ allocation });
    } catch (err) {
      console.error('Assign subject failed:', err);
      res.status(500).json({ error: 'Failed to assign subject' });
    }
  },
);

// --- Timetables & Conflict Detection ---
router.get('/timetables', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select({
        id: timetables.id,
        sectionId: timetables.sectionId,
        sectionName: sections.name,
        subjectId: timetables.subjectId,
        subjectCode: subjects.code,
        subjectName: subjects.name,
        departmentId: subjects.departmentId,
        facultyId: timetables.facultyId,
        facultyName: users.name,
        classroomId: timetables.classroomId,
        roomNumber: classrooms.roomNumber,
        dayOfWeek: timetables.dayOfWeek,
        startTime: timetables.startTime,
        endTime: timetables.endTime,
        slotType: timetables.slotType,
        examDate: timetables.examDate,
      })
      .from(timetables)
      .innerJoin(sections, eq(timetables.sectionId, sections.id))
      .innerJoin(subjects, eq(timetables.subjectId, subjects.id))
      .innerJoin(faculty, eq(timetables.facultyId, faculty.id))
      .innerJoin(users, eq(faculty.userId, users.id))
      .innerJoin(classrooms, eq(timetables.classroomId, classrooms.id));

    const user = req.authUser!;
    let scoped = rows;
    if (user.role === 'STUDENT') {
      const [stu] = await db.select().from(students).where(eq(students.userId, user.id)).limit(1);
      scoped = stu ? rows.filter((r) => r.sectionId === stu.sectionId) : [];
    } else if (user.role === 'FACULTY') {
      const [fac] = await db.select().from(faculty).where(eq(faculty.userId, user.id)).limit(1);
      scoped = fac ? rows.filter((r) => r.facultyId === fac.id) : [];
    } else if (user.role === 'HOD') {
      scoped = rows.filter((r) => r.departmentId === user.departmentId);
    }

    res.json({ timetables: scoped });
  } catch (err) {
    console.error('List timetables failed:', err);
    res.status(500).json({ error: 'Failed to load timetables' });
  }
});

router.post(
  '/timetables',
  requireAuth,
  requireCsrf,
  requireRoles('SUPER_ADMIN', 'HOD', 'FACULTY'),
  async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        sectionId: z.number().int().positive(),
        subjectId: z.number().int().positive(),
        facultyId: z.number().int().positive(),
        classroomId: z.number().int().positive(),
        dayOfWeek: z.enum(['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']),
        startTime: z.string().regex(/^\d{2}:\d{2}$/),
        endTime: z.string().regex(/^\d{2}:\d{2}$/),
        slotType: z.enum(['LECTURE', 'LAB', 'EXAM']).default('LECTURE'),
        examDate: z.string().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid timetable slot parameters' });
        return;
      }

      const existingSlots = await db.select().from(timetables);
      const conflict = detectTimetableConflict(
        existingSlots.filter((s) => s.slotType === parsed.data.slotType),
        parsed.data,
      );
      if (conflict) {
        res.status(409).json({ error: conflict });
        return;
      }

      const [created] = await db.insert(timetables).values(parsed.data).returning();
      res.status(201).json({ slot: created });
    } catch (err) {
      console.error('Create timetable slot failed:', err);
      res.status(500).json({ error: 'Failed to schedule slot' });
    }
  },
);

router.delete(
  '/timetables/:id',
  requireAuth,
  requireCsrf,
  requireRoles('SUPER_ADMIN', 'HOD'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      await db.delete(timetables).where(eq(timetables.id, id));
      res.json({ ok: true });
    } catch (err) {
      console.error('Delete timetable slot failed:', err);
      res.status(500).json({ error: 'Failed to remove timetable slot' });
    }
  },
);

// --- Secure Document Management (Stored outside public static dir) ---
router.get('/documents', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const rows = await db
      .select({
        id: documents.id,
        ownerUserId: documents.ownerUserId,
        ownerName: users.name,
        studentId: documents.studentId,
        title: documents.title,
        docType: documents.docType,
        originalFilename: documents.originalFilename,
        mimeType: documents.mimeType,
        sizeBytes: documents.sizeBytes,
        verificationStatus: documents.verificationStatus,
        createdAt: documents.createdAt,
      })
      .from(documents)
      .innerJoin(users, eq(documents.ownerUserId, users.id))
      .orderBy(desc(documents.createdAt));

    const scoped =
      user.role === 'STUDENT' ? rows.filter((d) => d.ownerUserId === user.id) : rows;
    res.json({ documents: scoped });
  } catch (err) {
    console.error('Documents list error:', err);
    res.status(500).json({ error: 'Failed to load documents' });
  }
});

router.post('/documents', requireAuth, requireCsrf, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      title: z.string().min(2).max(160),
      docType: z.enum(['TRANSCRIPT', 'ID_CARD', 'CERTIFICATE', 'SYLLABUS', 'ASSIGNMENT', 'OTHER']),
      filename: z.string().min(3).max(180),
      mimeType: z.string().min(3).max(100),
      contentBase64: z.string().min(4).max(7_000_000),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid upload payload' });
      return;
    }

    const buffer = Buffer.from(parsed.data.contentBase64, 'base64');
    const validation = validateSafeUpload(parsed.data.filename, parsed.data.mimeType, buffer);
    if (!validation.ok) {
      res.status(400).json({ error: validation.error });
      return;
    }

    await fs.mkdir(UPLOAD_DIR, { recursive: true });
    const storedFilename = `${crypto.randomUUID()}${validation.ext}`;
    const targetPath = safeUploadPath(UPLOAD_DIR, storedFilename);
    await fs.writeFile(targetPath, buffer);

    const [stu] = await db
      .select({ id: students.id })
      .from(students)
      .where(eq(students.userId, req.authUser!.id))
      .limit(1);

    const [doc] = await db
      .insert(documents)
      .values({
        ownerUserId: req.authUser!.id,
        studentId: stu?.id ?? null,
        title: sanitizeText(parsed.data.title),
        docType: parsed.data.docType,
        originalFilename: path.basename(parsed.data.filename),
        storedFilename,
        mimeType: parsed.data.mimeType,
        sizeBytes: buffer.length,
        sha256Hash: validation.sha256,
        verificationStatus: 'PENDING',
      })
      .returning();

    await logAudit({
      actorUserId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      actorRole: req.authUser!.role,
      action: 'DOCUMENT_UPLOADED',
      resourceType: 'DOCUMENT',
      resourceId: doc.id,
      ipAddress: getClientIp(req),
    });

    res.status(201).json({ document: doc });
  } catch (err) {
    console.error('Document upload failed:', err);
    res.status(500).json({ error: 'Failed to store uploaded document' });
  }
});

router.patch(
  '/documents/:id/verify',
  requireAuth,
  requireCsrf,
  requireRoles('SUPER_ADMIN', 'PRINCIPAL', 'HOD'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const status = req.body?.status === 'REJECTED' ? 'REJECTED' : 'VERIFIED';
      const [updated] = await db
        .update(documents)
        .set({ verificationStatus: status, verifiedByUserId: req.authUser!.id })
        .where(eq(documents.id, id))
        .returning();
      if (!updated) {
        res.status(404).json({ error: 'Document not found' });
        return;
      }
      res.json({ document: updated });
    } catch (err) {
      console.error('Verify document failed:', err);
      res.status(500).json({ error: 'Failed to update verification status' });
    }
  },
);

router.get('/documents/:id/download', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const [doc] = await db.select().from(documents).where(eq(documents.id, id)).limit(1);
    if (!doc) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }
    const user = req.authUser!;
    if (
      user.role === 'STUDENT' &&
      doc.ownerUserId !== user.id
    ) {
      res.status(403).json({ error: 'Forbidden: Document access denied' });
      return;
    }
    const targetPath = safeUploadPath(UPLOAD_DIR, doc.storedFilename);
    try {
      const content = await fs.readFile(targetPath);
      res.setHeader('Content-Type', doc.mimeType);
      res.setHeader('Content-Disposition', `attachment; filename="${doc.originalFilename.replace(/[^a-zA-Z0-9._-]/g, '_')}"`);
      res.send(content);
    } catch {
      res.status(404).json({ error: 'Document file not found on secure storage' });
    }
  } catch (err) {
    console.error('Document download error:', err);
    res.status(500).json({ error: 'Download failed' });
  }
});

export default router;
