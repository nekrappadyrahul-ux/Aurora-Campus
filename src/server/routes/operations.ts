import { Router } from 'express';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  assessments,
  assignments,
  assignmentSubmissions,
  attendance,
  attendanceCorrections,
  faculty,
  marks,
  notifications,
  sections,
  semesterResults,
  semesters,
  students,
  subjects,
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
import {
  calculateAttendanceStats,
  calculateGrade,
  calculateSgpa,
  DEFAULT_GRADING_RULES,
  type GradingRule,
} from '../academic-math.ts';
import { logAudit } from '../rbac.ts';
import { sanitizeText } from '../security.ts';

const router = Router();

async function getGradingRules(): Promise<GradingRule[]> {
  const [row] = await db
    .select()
    .from(systemSettings)
    .where(eq(systemSettings.key, 'grading_rules_json'))
    .limit(1);
  if (!row) return DEFAULT_GRADING_RULES;
  try {
    const parsed = JSON.parse(row.value);
    return Array.isArray(parsed) ? parsed : DEFAULT_GRADING_RULES;
  } catch {
    return DEFAULT_GRADING_RULES;
  }
}

// --- Attendance & Correction Requests ---
router.get('/attendance', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const rows = await db
      .select({
        id: attendance.id,
        studentId: attendance.studentId,
        studentCode: students.studentCode,
        studentName: users.name,
        departmentId: students.departmentId,
        subjectId: attendance.subjectId,
        subjectCode: subjects.code,
        subjectName: subjects.name,
        sectionId: attendance.sectionId,
        date: attendance.date,
        status: attendance.status,
        remarks: attendance.remarks,
      })
      .from(attendance)
      .innerJoin(students, eq(attendance.studentId, students.id))
      .innerJoin(users, eq(students.userId, users.id))
      .innerJoin(subjects, eq(attendance.subjectId, subjects.id))
      .orderBy(desc(attendance.date));

    let scoped = rows;
    if (user.role === 'STUDENT') {
      const [stu] = await db.select().from(students).where(eq(students.userId, user.id)).limit(1);
      scoped = stu ? rows.filter((r) => r.studentId === stu.id) : [];
    } else if (user.role === 'HOD' || user.role === 'FACULTY') {
      scoped = rows.filter((r) => r.departmentId === user.departmentId);
    }

    // Group subject-wise percentage summary
    const grouped: Record<
      string,
      {
        studentId: number;
        studentCode: string;
        studentName: string;
        subjectId: number;
        subjectCode: string;
        subjectName: string;
        records: Array<{ status: string }>;
      }
    > = {};
    for (const r of scoped) {
      const key = `${r.studentId}-${r.subjectId}`;
      if (!grouped[key]) {
        grouped[key] = {
          studentId: r.studentId,
          studentCode: r.studentCode,
          studentName: r.studentName,
          subjectId: r.subjectId,
          subjectCode: r.subjectCode,
          subjectName: r.subjectName,
          records: [],
        };
      }
      grouped[key].records.push({ status: r.status });
    }

    const summary = Object.values(grouped).map((g) => ({
      studentId: g.studentId,
      studentCode: g.studentCode,
      studentName: g.studentName,
      subjectId: g.subjectId,
      subjectCode: g.subjectCode,
      subjectName: g.subjectName,
      ...calculateAttendanceStats(g.records, 75),
    }));

    const corrections = await db
      .select({
        id: attendanceCorrections.id,
        attendanceId: attendanceCorrections.attendanceId,
        studentId: attendanceCorrections.studentId,
        studentName: users.name,
        requestedStatus: attendanceCorrections.requestedStatus,
        reason: attendanceCorrections.reason,
        status: attendanceCorrections.status,
        createdAt: attendanceCorrections.createdAt,
      })
      .from(attendanceCorrections)
      .innerJoin(students, eq(attendanceCorrections.studentId, students.id))
      .innerJoin(users, eq(students.userId, users.id))
      .orderBy(desc(attendanceCorrections.createdAt));

    res.json({ records: scoped, summary, corrections });
  } catch (err) {
    console.error('Attendance fetch failed:', err);
    res.status(500).json({ error: 'Failed to load attendance data' });
  }
});

router.post(
  '/attendance/mark',
  requireAuth,
  requireCsrf,
  requireRoles('SUPER_ADMIN', 'HOD', 'FACULTY'),
  async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        subjectId: z.number().int().positive(),
        sectionId: z.number().int().positive(),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        entries: z
          .array(
            z.object({
              studentId: z.number().int().positive(),
              status: z.enum(['PRESENT', 'ABSENT', 'LATE', 'EXCUSED']),
              remarks: z.string().max(200).optional(),
            }),
          )
          .min(1),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid attendance payload' });
        return;
      }

      const [fac] = await db.select().from(faculty).where(eq(faculty.userId, req.authUser!.id)).limit(1);
      const [fallbackFac] = fac ? [fac] : await db.select().from(faculty).limit(1);
      if (!fallbackFac) {
        res.status(400).json({ error: 'No faculty record available to mark attendance' });
        return;
      }

      const [subj] = await db.select().from(subjects).where(eq(subjects.id, parsed.data.subjectId)).limit(1);
      if (!subj) {
        res.status(404).json({ error: 'Subject not found' });
        return;
      }
      if (
        (req.authUser!.role === 'HOD' || req.authUser!.role === 'FACULTY') &&
        subj.departmentId !== req.authUser!.departmentId
      ) {
        res.status(403).json({ error: 'Forbidden: Subject belongs to another department' });
        return;
      }

      await db.transaction(async (tx) => {
        for (const entry of parsed.data.entries) {
          await tx
            .insert(attendance)
            .values({
              studentId: entry.studentId,
              subjectId: parsed.data.subjectId,
              facultyId: fallbackFac.id,
              sectionId: parsed.data.sectionId,
              date: parsed.data.date,
              status: entry.status,
              remarks: entry.remarks ? sanitizeText(entry.remarks) : null,
              markedByUserId: req.authUser!.id,
              updatedAt: new Date(),
            })
            .onConflictDoUpdate({
              target: [attendance.studentId, attendance.subjectId, attendance.date],
              set: {
                status: entry.status,
                remarks: entry.remarks ? sanitizeText(entry.remarks) : null,
                markedByUserId: req.authUser!.id,
                updatedAt: new Date(),
              },
            });
        }
      });

      res.status(201).json({ ok: true, markedCount: parsed.data.entries.length });
    } catch (err) {
      console.error('Mark attendance failed:', err);
      res.status(500).json({ error: 'Failed to record attendance' });
    }
  },
);

router.post('/attendance/corrections', requireAuth, requireCsrf, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      attendanceId: z.number().int().positive(),
      requestedStatus: z.enum(['PRESENT', 'LATE', 'EXCUSED']),
      reason: z.string().min(5).max(400),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid correction request' });
      return;
    }

    const [att] = await db
      .select()
      .from(attendance)
      .where(eq(attendance.id, parsed.data.attendanceId))
      .limit(1);
    if (!att) {
      res.status(404).json({ error: 'Attendance record not found' });
      return;
    }

    if (req.authUser!.role === 'STUDENT') {
      const [stu] = await db.select().from(students).where(eq(students.userId, req.authUser!.id)).limit(1);
      if (!stu || stu.id !== att.studentId) {
        res.status(403).json({ error: 'Forbidden: Cannot request correction for another student' });
        return;
      }
    }

    const [created] = await db
      .insert(attendanceCorrections)
      .values({
        attendanceId: att.id,
        studentId: att.studentId,
        requestedByUserId: req.authUser!.id,
        requestedStatus: parsed.data.requestedStatus,
        reason: sanitizeText(parsed.data.reason),
        status: 'PENDING',
      })
      .returning();

    res.status(201).json({ correction: created });
  } catch (err) {
    console.error('Correction request failed:', err);
    res.status(500).json({ error: 'Failed to submit attendance correction' });
  }
});

router.patch(
  '/attendance/corrections/:id',
  requireAuth,
  requireCsrf,
  requireRoles('SUPER_ADMIN', 'HOD', 'FACULTY'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const decision = req.body?.status === 'APPROVED' ? 'APPROVED' : 'REJECTED';

      const [corr] = await db
        .select()
        .from(attendanceCorrections)
        .where(eq(attendanceCorrections.id, id))
        .limit(1);
      if (!corr) {
        res.status(404).json({ error: 'Correction request not found' });
        return;
      }

      await db.transaction(async (tx) => {
        await tx
          .update(attendanceCorrections)
          .set({ status: decision, reviewedByUserId: req.authUser!.id, reviewedAt: new Date() })
          .where(eq(attendanceCorrections.id, id));
        if (decision === 'APPROVED') {
          await tx
            .update(attendance)
            .set({ status: corr.requestedStatus, updatedAt: new Date() })
            .where(eq(attendance.id, corr.attendanceId));
        }
      });

      res.json({ ok: true, status: decision });
    } catch (err) {
      console.error('Correction review failed:', err);
      res.status(500).json({ error: 'Failed to process correction request' });
    }
  },
);

// --- Examinations, Marks & Semester Results ---
router.get('/exams', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const rules = await getGradingRules();

    const assessmentRows = await db
      .select({
        id: assessments.id,
        subjectId: assessments.subjectId,
        subjectCode: subjects.code,
        subjectName: subjects.name,
        departmentId: subjects.departmentId,
        sectionId: assessments.sectionId,
        sectionName: sections.name,
        title: assessments.title,
        assessmentType: assessments.assessmentType,
        maxMarks: assessments.maxMarks,
        weightagePercent: assessments.weightagePercent,
        examDate: assessments.examDate,
      })
      .from(assessments)
      .innerJoin(subjects, eq(assessments.subjectId, subjects.id))
      .innerJoin(sections, eq(assessments.sectionId, sections.id));

    const markRows = await db
      .select({
        id: marks.id,
        assessmentId: marks.assessmentId,
        assessmentTitle: assessments.title,
        maxMarks: assessments.maxMarks,
        subjectId: assessments.subjectId,
        subjectCode: subjects.code,
        subjectName: subjects.name,
        departmentId: subjects.departmentId,
        studentId: marks.studentId,
        studentCode: students.studentCode,
        studentName: users.name,
        obtainedMarks: marks.obtainedMarks,
        remarks: marks.remarks,
      })
      .from(marks)
      .innerJoin(assessments, eq(marks.assessmentId, assessments.id))
      .innerJoin(subjects, eq(assessments.subjectId, subjects.id))
      .innerJoin(students, eq(marks.studentId, students.id))
      .innerJoin(users, eq(students.userId, users.id));

    const resultRows = await db
      .select({
        id: semesterResults.id,
        studentId: semesterResults.studentId,
        studentCode: students.studentCode,
        studentName: users.name,
        departmentId: students.departmentId,
        semesterId: semesterResults.semesterId,
        semesterName: semesters.name,
        sgpa: semesterResults.sgpa,
        cgpa: semesterResults.cgpa,
        totalCredits: semesterResults.totalCredits,
        earnedCredits: semesterResults.earnedCredits,
        status: semesterResults.status,
        publishedAt: semesterResults.publishedAt,
      })
      .from(semesterResults)
      .innerJoin(students, eq(semesterResults.studentId, students.id))
      .innerJoin(users, eq(students.userId, users.id))
      .innerJoin(semesters, eq(semesterResults.semesterId, semesters.id));

    let scopedMarks = markRows;
    let scopedResults = resultRows;
    if (user.role === 'STUDENT') {
      const [stu] = await db.select().from(students).where(eq(students.userId, user.id)).limit(1);
      scopedMarks = stu ? markRows.filter((m) => m.studentId === stu.id) : [];
      scopedResults = stu
        ? resultRows.filter((r) => r.studentId === stu.id && r.status === 'PUBLISHED')
        : [];
    } else if (user.role === 'HOD' || user.role === 'FACULTY') {
      scopedMarks = markRows.filter((m) => m.departmentId === user.departmentId);
      scopedResults = resultRows.filter((r) => r.departmentId === user.departmentId);
    }

    const enrichedMarks = scopedMarks.map((m) => ({
      ...m,
      ...calculateGrade(m.obtainedMarks, m.maxMarks, rules),
    }));

    res.json({
      assessments: assessmentRows,
      marks: enrichedMarks,
      results: scopedResults,
      gradingRules: rules,
    });
  } catch (err) {
    console.error('Load exams error:', err);
    res.status(500).json({ error: 'Failed to load examination records' });
  }
});

router.post(
  '/exams/assessments',
  requireAuth,
  requireCsrf,
  requireRoles('SUPER_ADMIN', 'HOD', 'FACULTY'),
  async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        subjectId: z.number().int().positive(),
        sectionId: z.number().int().positive(),
        title: z.string().min(3).max(150),
        assessmentType: z.enum(['INTERNAL_1', 'INTERNAL_2', 'MIDTERM', 'FINAL', 'PRACTICAL']),
        maxMarks: z.number().int().min(5).max(200),
        weightagePercent: z.number().int().min(5).max(100),
        examDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid assessment definition' });
        return;
      }
      const [created] = await db
        .insert(assessments)
        .values({
          ...parsed.data,
          title: sanitizeText(parsed.data.title),
          createdByUserId: req.authUser!.id,
        })
        .returning();
      res.status(201).json({ assessment: created });
    } catch (err) {
      console.error('Create assessment failed:', err);
      res.status(500).json({ error: 'Failed to create assessment' });
    }
  },
);

router.post(
  '/exams/marks',
  requireAuth,
  requireCsrf,
  requireRoles('SUPER_ADMIN', 'HOD', 'FACULTY'),
  async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        assessmentId: z.number().int().positive(),
        studentId: z.number().int().positive(),
        obtainedMarks: z.number().min(0),
        remarks: z.string().max(250).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid marks payload' });
        return;
      }

      const [assess] = await db
        .select()
        .from(assessments)
        .where(eq(assessments.id, parsed.data.assessmentId))
        .limit(1);
      if (!assess) {
        res.status(404).json({ error: 'Assessment not found' });
        return;
      }
      if (parsed.data.obtainedMarks > assess.maxMarks) {
        res.status(400).json({ error: `Obtained marks cannot exceed maximum marks (${assess.maxMarks}).` });
        return;
      }

      const [saved] = await db
        .insert(marks)
        .values({
          assessmentId: parsed.data.assessmentId,
          studentId: parsed.data.studentId,
          obtainedMarks: parsed.data.obtainedMarks,
          remarks: parsed.data.remarks ? sanitizeText(parsed.data.remarks) : null,
          enteredByUserId: req.authUser!.id,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [marks.assessmentId, marks.studentId],
          set: {
            obtainedMarks: parsed.data.obtainedMarks,
            remarks: parsed.data.remarks ? sanitizeText(parsed.data.remarks) : null,
            enteredByUserId: req.authUser!.id,
            updatedAt: new Date(),
          },
        })
        .returning();

      res.status(201).json({ mark: saved });
    } catch (err) {
      console.error('Save marks error:', err);
      res.status(500).json({ error: 'Failed to save assessment marks' });
    }
  },
);

router.post(
  '/exams/compute-results',
  requireAuth,
  requireCsrf,
  requireRoles('SUPER_ADMIN', 'PRINCIPAL', 'HOD'),
  async (req: AuthRequest, res) => {
    try {
      const semesterId = Number(req.body?.semesterId);
      if (!Number.isInteger(semesterId) || semesterId <= 0) {
        res.status(400).json({ error: 'Valid semesterId required' });
        return;
      }

      const rules = await getGradingRules();
      const stuList = await db.select().from(students).where(eq(students.semesterId, semesterId));
      const allMarks = await db
        .select({
          studentId: marks.studentId,
          obtainedMarks: marks.obtainedMarks,
          maxMarks: assessments.maxMarks,
          credits: subjects.credits,
        })
        .from(marks)
        .innerJoin(assessments, eq(marks.assessmentId, assessments.id))
        .innerJoin(subjects, eq(assessments.subjectId, subjects.id))
        .where(eq(subjects.semesterId, semesterId));

      const computed: unknown[] = [];
      for (const stu of stuList) {
        if (req.authUser!.role === 'HOD' && stu.departmentId !== req.authUser!.departmentId) continue;
        const stuMarks = allMarks.filter((m) => m.studentId === stu.id);
        if (stuMarks.length === 0) continue;

        const subjectGrades = stuMarks.map((m) => ({
          credits: m.credits,
          gradePoint: calculateGrade(m.obtainedMarks, m.maxMarks, rules).gradePoint,
        }));
        const { sgpa, totalCredits, earnedCredits } = calculateSgpa(subjectGrades);
        const cgpa = stu.cgpa > 0 ? Math.round(((stu.cgpa + sgpa) / 2) * 100) / 100 : sgpa;

        const [resRow] = await db
          .insert(semesterResults)
          .values({
            studentId: stu.id,
            semesterId,
            sgpa,
            cgpa,
            totalCredits,
            earnedCredits,
            status: 'DRAFT',
          })
          .onConflictDoUpdate({
            target: [semesterResults.studentId, semesterResults.semesterId],
            set: { sgpa, cgpa, totalCredits, earnedCredits },
          })
          .returning();

        await db.update(students).set({ cgpa }).where(eq(students.id, stu.id));
        computed.push(resRow);
      }

      res.json({ computedCount: computed.length, results: computed });
    } catch (err) {
      console.error('Compute results error:', err);
      res.status(500).json({ error: 'Failed to compute semester SGPA/CGPA' });
    }
  },
);

router.patch(
  '/exams/results/:id/status',
  requireAuth,
  requireCsrf,
  requireRoles('SUPER_ADMIN', 'PRINCIPAL', 'HOD'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const nextStatus = req.body?.status;
      if (!['HOD_APPROVED', 'PUBLISHED'].includes(nextStatus)) {
        res.status(400).json({ error: 'Invalid result status' });
        return;
      }
      if (nextStatus === 'PUBLISHED' && !['SUPER_ADMIN', 'PRINCIPAL'].includes(req.authUser!.role)) {
        res.status(403).json({ error: 'Only Principal or Super Admin can publish official semester results.' });
        return;
      }

      const [updated] = await db
        .update(semesterResults)
        .set({
          status: nextStatus,
          approvedByUserId: req.authUser!.id,
          publishedAt: nextStatus === 'PUBLISHED' ? new Date() : null,
        })
        .where(eq(semesterResults.id, id))
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Result record not found' });
        return;
      }

      if (nextStatus === 'PUBLISHED') {
        const [stu] = await db.select().from(students).where(eq(students.id, updated.studentId)).limit(1);
        if (stu) {
          await db.insert(notifications).values({
            recipientUserId: stu.userId,
            title: 'Semester Result Published',
            message: `Your official SGPA (${updated.sgpa}) and CGPA (${updated.cgpa}) have been published.`,
            category: 'EXAM',
            createdByUserId: req.authUser!.id,
          });
        }
      }

      await logAudit({
        actorUserId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: `RESULT_${nextStatus}`,
        resourceType: 'SEMESTER_RESULT',
        resourceId: id,
        ipAddress: getClientIp(req),
      });

      res.json({ result: updated });
    } catch (err) {
      console.error('Update result status failed:', err);
      res.status(500).json({ error: 'Failed to update result publication status' });
    }
  },
);

// --- Assignments & Submissions ---
router.get('/assignments', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const assignRows = await db
      .select({
        id: assignments.id,
        subjectId: assignments.subjectId,
        subjectCode: subjects.code,
        subjectName: subjects.name,
        departmentId: subjects.departmentId,
        sectionId: assignments.sectionId,
        sectionName: sections.name,
        facultyId: assignments.facultyId,
        facultyName: users.name,
        title: assignments.title,
        description: assignments.description,
        dueDate: assignments.dueDate,
        maxScore: assignments.maxScore,
        attachmentName: assignments.attachmentName,
        createdAt: assignments.createdAt,
      })
      .from(assignments)
      .innerJoin(subjects, eq(assignments.subjectId, subjects.id))
      .innerJoin(sections, eq(assignments.sectionId, sections.id))
      .innerJoin(faculty, eq(assignments.facultyId, faculty.id))
      .innerJoin(users, eq(faculty.userId, users.id))
      .orderBy(desc(assignments.createdAt));

    const subRows = await db
      .select({
        id: assignmentSubmissions.id,
        assignmentId: assignmentSubmissions.assignmentId,
        studentId: assignmentSubmissions.studentId,
        studentCode: students.studentCode,
        studentName: users.name,
        submissionText: assignmentSubmissions.submissionText,
        attachmentName: assignmentSubmissions.attachmentName,
        submittedAt: assignmentSubmissions.submittedAt,
        score: assignmentSubmissions.score,
        feedback: assignmentSubmissions.feedback,
        status: assignmentSubmissions.status,
      })
      .from(assignmentSubmissions)
      .innerJoin(students, eq(assignmentSubmissions.studentId, students.id))
      .innerJoin(users, eq(students.userId, users.id));

    let scopedAssign = assignRows;
    let scopedSubs = subRows;
    if (user.role === 'STUDENT') {
      const [stu] = await db.select().from(students).where(eq(students.userId, user.id)).limit(1);
      scopedAssign = stu ? assignRows.filter((a) => a.sectionId === stu.sectionId) : [];
      scopedSubs = stu ? subRows.filter((s) => s.studentId === stu.id) : [];
    } else if (user.role === 'HOD' || user.role === 'FACULTY') {
      scopedAssign = assignRows.filter((a) => a.departmentId === user.departmentId);
    }

    res.json({ assignments: scopedAssign, submissions: scopedSubs });
  } catch (err) {
    console.error('List assignments failed:', err);
    res.status(500).json({ error: 'Failed to load assignments' });
  }
});

router.post(
  '/assignments',
  requireAuth,
  requireCsrf,
  requireRoles('SUPER_ADMIN', 'HOD', 'FACULTY'),
  async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        subjectId: z.number().int().positive(),
        sectionId: z.number().int().positive(),
        title: z.string().min(3).max(160),
        description: z.string().min(5).max(2000),
        dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        maxScore: z.number().int().min(5).max(500).default(100),
        attachmentName: z.string().max(150).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid assignment parameters' });
        return;
      }

      const [fac] = await db.select().from(faculty).where(eq(faculty.userId, req.authUser!.id)).limit(1);
      const [fallbackFac] = fac ? [fac] : await db.select().from(faculty).limit(1);
      if (!fallbackFac) {
        res.status(400).json({ error: 'No faculty profile found' });
        return;
      }

      const [created] = await db
        .insert(assignments)
        .values({
          subjectId: parsed.data.subjectId,
          sectionId: parsed.data.sectionId,
          facultyId: fallbackFac.id,
          title: sanitizeText(parsed.data.title),
          description: sanitizeText(parsed.data.description),
          dueDate: parsed.data.dueDate,
          maxScore: parsed.data.maxScore,
          attachmentName: parsed.data.attachmentName ? sanitizeText(parsed.data.attachmentName) : null,
        })
        .returning();

      res.status(201).json({ assignment: created });
    } catch (err) {
      console.error('Create assignment failed:', err);
      res.status(500).json({ error: 'Failed to publish assignment' });
    }
  },
);

router.post(
  '/assignments/:id/submit',
  requireAuth,
  requireCsrf,
  requireRoles('STUDENT'),
  async (req: AuthRequest, res) => {
    try {
      const assignmentId = Number(req.params.id);
      const schema = z.object({
        submissionText: z.string().min(5).max(3000),
        attachmentName: z.string().max(160).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Submission text is required (min 5 chars)' });
        return;
      }

      const [stu] = await db.select().from(students).where(eq(students.userId, req.authUser!.id)).limit(1);
      if (!stu) {
        res.status(404).json({ error: 'Student profile not found' });
        return;
      }

      const [assign] = await db.select().from(assignments).where(eq(assignments.id, assignmentId)).limit(1);
      if (!assign) {
        res.status(404).json({ error: 'Assignment not found' });
        return;
      }
      const isLate = new Date().toISOString().slice(0, 10) > assign.dueDate;

      const [sub] = await db
        .insert(assignmentSubmissions)
        .values({
          assignmentId,
          studentId: stu.id,
          submissionText: sanitizeText(parsed.data.submissionText),
          attachmentName: parsed.data.attachmentName ? sanitizeText(parsed.data.attachmentName) : null,
          status: isLate ? 'LATE' : 'SUBMITTED',
          submittedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [assignmentSubmissions.assignmentId, assignmentSubmissions.studentId],
          set: {
            submissionText: sanitizeText(parsed.data.submissionText),
            attachmentName: parsed.data.attachmentName ? sanitizeText(parsed.data.attachmentName) : null,
            status: isLate ? 'LATE' : 'SUBMITTED',
            submittedAt: new Date(),
          },
        })
        .returning();

      res.status(201).json({ submission: sub });
    } catch (err) {
      console.error('Assignment submit failed:', err);
      res.status(500).json({ error: 'Failed to submit assignment' });
    }
  },
);

router.patch(
  '/assignments/submissions/:id/grade',
  requireAuth,
  requireCsrf,
  requireRoles('SUPER_ADMIN', 'HOD', 'FACULTY'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const schema = z.object({
        score: z.number().min(0).max(500),
        feedback: z.string().max(1000).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid grading payload' });
        return;
      }

      const [updated] = await db
        .update(assignmentSubmissions)
        .set({
          score: parsed.data.score,
          feedback: parsed.data.feedback ? sanitizeText(parsed.data.feedback) : null,
          status: 'GRADED',
          gradedByUserId: req.authUser!.id,
          gradedAt: new Date(),
        })
        .where(and(eq(assignmentSubmissions.id, id)))
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Submission not found' });
        return;
      }
      res.json({ submission: updated });
    } catch (err) {
      console.error('Grade submission error:', err);
      res.status(500).json({ error: 'Failed to grade submission' });
    }
  },
);

export default router;
