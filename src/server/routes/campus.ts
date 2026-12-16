import crypto from 'node:crypto';
import { Router } from 'express';
import { desc, eq, or } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  courses,
  departments,
  faculty,
  feeInvoices,
  feePayments,
  feeStructures,
  libraryBooks,
  libraryTransactions,
  notifications,
  semesterResults,
  students,
  users,
} from '../../db/schema.ts';
import {
  getClientIp,
  requireAuth,
  requireCsrf,
  requireRoles,
  type AuthRequest,
} from '../../middleware/auth.ts';
import { calculateLibraryFine } from '../academic-math.ts';
import { logAudit } from '../rbac.ts';
import { sanitizeText, signPaymentPayload, verifyPaymentSignature } from '../security.ts';

const router = Router();

// --- Fees & Finance ---
router.get(
  '/finance',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'PRINCIPAL', 'ACCOUNTANT', 'STUDENT'),
  async (req: AuthRequest, res) => {
    try {
      const user = req.authUser!;
      const [structures, invoices, payments] = await Promise.all([
        db
          .select({
            id: feeStructures.id,
            courseId: feeStructures.courseId,
            courseName: courses.name,
            semesterNumber: feeStructures.semesterNumber,
            tuitionFee: feeStructures.tuitionFee,
            labFee: feeStructures.labFee,
            libraryFee: feeStructures.libraryFee,
            examFee: feeStructures.examFee,
            miscFee: feeStructures.miscFee,
            totalAmount: feeStructures.totalAmount,
            dueDate: feeStructures.dueDate,
          })
          .from(feeStructures)
          .innerJoin(courses, eq(feeStructures.courseId, courses.id)),
        db
          .select({
            id: feeInvoices.id,
            invoiceNumber: feeInvoices.invoiceNumber,
            studentId: feeInvoices.studentId,
            studentCode: students.studentCode,
            studentName: users.name,
            departmentCode: departments.code,
            totalAmount: feeInvoices.totalAmount,
            paidAmount: feeInvoices.paidAmount,
            balanceAmount: feeInvoices.balanceAmount,
            status: feeInvoices.status,
            dueDate: feeInvoices.dueDate,
          })
          .from(feeInvoices)
          .innerJoin(students, eq(feeInvoices.studentId, students.id))
          .innerJoin(users, eq(students.userId, users.id))
          .innerJoin(departments, eq(students.departmentId, departments.id)),
        db
          .select({
            id: feePayments.id,
            receiptNumber: feePayments.receiptNumber,
            invoiceId: feePayments.invoiceId,
            studentId: feePayments.studentId,
            studentCode: students.studentCode,
            studentName: users.name,
            amount: feePayments.amount,
            paymentMethod: feePayments.paymentMethod,
            transactionRef: feePayments.transactionRef,
            verificationStatus: feePayments.verificationStatus,
            signatureValid: feePayments.signatureValid,
            paidAt: feePayments.paidAt,
          })
          .from(feePayments)
          .innerJoin(students, eq(feePayments.studentId, students.id))
          .innerJoin(users, eq(students.userId, users.id))
          .orderBy(desc(feePayments.paidAt)),
      ]);

      let scopedInvoices = invoices;
      let scopedPayments = payments;
      if (user.role === 'STUDENT') {
        const [stu] = await db.select().from(students).where(eq(students.userId, user.id)).limit(1);
        scopedInvoices = stu ? invoices.filter((i) => i.studentId === stu.id) : [];
        scopedPayments = stu ? payments.filter((p) => p.studentId === stu.id) : [];
      }

      res.json({ structures, invoices: scopedInvoices, payments: scopedPayments });
    } catch (err) {
      console.error('Finance load failed:', err);
      res.status(500).json({ error: 'Failed to load financial records' });
    }
  },
);

router.post(
  '/finance/structures',
  requireAuth,
  requireCsrf,
  requireRoles('SUPER_ADMIN', 'ACCOUNTANT'),
  async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        courseId: z.number().int().positive(),
        semesterNumber: z.number().int().min(1).max(10),
        academicYearId: z.number().int().positive(),
        tuitionFee: z.number().int().min(0),
        labFee: z.number().int().min(0).default(0),
        libraryFee: z.number().int().min(0).default(0),
        examFee: z.number().int().min(0).default(0),
        miscFee: z.number().int().min(0).default(0),
        dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid fee structure payload' });
        return;
      }

      const totalAmount =
        parsed.data.tuitionFee +
        parsed.data.labFee +
        parsed.data.libraryFee +
        parsed.data.examFee +
        parsed.data.miscFee;

      const [created] = await db
        .insert(feeStructures)
        .values({ ...parsed.data, totalAmount })
        .returning();
      res.status(201).json({ structure: created });
    } catch (err) {
      console.error('Create fee structure failed:', err);
      res.status(500).json({ error: 'Failed to create fee structure' });
    }
  },
);

router.post(
  '/finance/payments',
  requireAuth,
  requireCsrf,
  requireRoles('SUPER_ADMIN', 'ACCOUNTANT'),
  async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        invoiceId: z.number().int().positive(),
        amount: z.number().int().positive(),
        paymentMethod: z.enum(['CARD', 'UPI', 'BANK_TRANSFER', 'CASH', 'GATEWAY']),
        transactionRef: z.string().min(4).max(100),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid payment parameters' });
        return;
      }

      // Replay check on transactionRef
      const dupRef = await db
        .select({ id: feePayments.id })
        .from(feePayments)
        .where(eq(feePayments.transactionRef, parsed.data.transactionRef))
        .limit(1);
      if (dupRef[0]) {
        res.status(409).json({ error: 'Duplicate transaction reference rejected (replay protection).' });
        return;
      }

      const [invoice] = await db
        .select()
        .from(feeInvoices)
        .where(eq(feeInvoices.id, parsed.data.invoiceId))
        .limit(1);
      if (!invoice) {
        res.status(404).json({ error: 'Invoice not found' });
        return;
      }
      if (parsed.data.amount > invoice.balanceAmount) {
        res.status(400).json({ error: `Payment exceeds remaining balance (${invoice.balanceAmount}).` });
        return;
      }

      const payloadToSign = `${invoice.id}:${parsed.data.transactionRef}:${parsed.data.amount}`;
      const signature = signPaymentPayload(payloadToSign);
      const signatureValid = verifyPaymentSignature(payloadToSign, signature);
      if (!signatureValid) {
        res.status(400).json({ error: 'Payment verification signature failed' });
        return;
      }

      const receiptNumber = `RCPT-${new Date().getFullYear()}-${crypto.randomInt(1000, 9999)}`;

      const payment = await db.transaction(async (tx) => {
        const [pmt] = await tx
          .insert(feePayments)
          .values({
            receiptNumber,
            invoiceId: invoice.id,
            studentId: invoice.studentId,
            amount: parsed.data.amount,
            paymentMethod: parsed.data.paymentMethod,
            transactionRef: sanitizeText(parsed.data.transactionRef),
            verificationStatus: 'VERIFIED',
            signatureValid: true,
            collectedByUserId: req.authUser!.id,
          })
          .returning();

        const newPaid = invoice.paidAmount + parsed.data.amount;
        const newBalance = invoice.totalAmount - newPaid;
        const nextStatus = newBalance <= 0 ? 'PAID' : 'PARTIAL';

        await tx
          .update(feeInvoices)
          .set({ paidAmount: newPaid, balanceAmount: newBalance, status: nextStatus })
          .where(eq(feeInvoices.id, invoice.id));

        return pmt;
      });

      await logAudit({
        actorUserId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'FEE_PAYMENT_VERIFIED',
        resourceType: 'FEE_PAYMENT',
        resourceId: payment.receiptNumber,
        details: `Amount: ${payment.amount}`,
        ipAddress: getClientIp(req),
      });

      res.status(201).json({ payment });
    } catch (err) {
      console.error('Record payment failed:', err);
      res.status(500).json({ error: 'Failed to verify and record fee payment' });
    }
  },
);

// --- Library Management ---
router.get('/library', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const [books, txRows] = await Promise.all([
      db.select().from(libraryBooks).orderBy(libraryBooks.title),
      db
        .select({
          id: libraryTransactions.id,
          bookId: libraryTransactions.bookId,
          bookTitle: libraryBooks.title,
          isbn: libraryBooks.isbn,
          studentId: libraryTransactions.studentId,
          studentCode: students.studentCode,
          studentName: users.name,
          issueDate: libraryTransactions.issueDate,
          dueDate: libraryTransactions.dueDate,
          returnDate: libraryTransactions.returnDate,
          status: libraryTransactions.status,
          fineAmount: libraryTransactions.fineAmount,
          finePaid: libraryTransactions.finePaid,
        })
        .from(libraryTransactions)
        .innerJoin(libraryBooks, eq(libraryTransactions.bookId, libraryBooks.id))
        .innerJoin(students, eq(libraryTransactions.studentId, students.id))
        .innerJoin(users, eq(students.userId, users.id))
        .orderBy(desc(libraryTransactions.createdAt)),
    ]);

    let scopedTx = txRows;
    if (user.role === 'STUDENT') {
      const [stu] = await db.select().from(students).where(eq(students.userId, user.id)).limit(1);
      scopedTx = stu ? txRows.filter((t) => t.studentId === stu.id) : [];
    }

    res.json({ books, transactions: scopedTx });
  } catch (err) {
    console.error('Library load failed:', err);
    res.status(500).json({ error: 'Failed to load library records' });
  }
});

router.post(
  '/library/books',
  requireAuth,
  requireCsrf,
  requireRoles('SUPER_ADMIN', 'LIBRARY_ADMIN'),
  async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        isbn: z.string().min(5).max(30),
        title: z.string().min(2).max(200),
        author: z.string().min(2).max(160),
        publisher: z.string().min(2).max(140),
        category: z.string().min(2).max(80),
        edition: z.string().max(30).default('1st'),
        shelfLocation: z.string().min(1).max(40),
        totalCopies: z.number().int().min(1).max(500),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid book details' });
        return;
      }

      const [book] = await db
        .insert(libraryBooks)
        .values({
          isbn: sanitizeText(parsed.data.isbn),
          title: sanitizeText(parsed.data.title),
          author: sanitizeText(parsed.data.author),
          publisher: sanitizeText(parsed.data.publisher),
          category: sanitizeText(parsed.data.category),
          edition: sanitizeText(parsed.data.edition),
          shelfLocation: sanitizeText(parsed.data.shelfLocation),
          totalCopies: parsed.data.totalCopies,
          availableCopies: parsed.data.totalCopies,
        })
        .returning();

      res.status(201).json({ book });
    } catch (err) {
      console.error('Add book failed:', err);
      res.status(500).json({ error: 'Failed to add book to catalog' });
    }
  },
);

router.post(
  '/library/issue',
  requireAuth,
  requireCsrf,
  requireRoles('SUPER_ADMIN', 'LIBRARY_ADMIN'),
  async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        bookId: z.number().int().positive(),
        studentId: z.number().int().positive(),
        dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid issue parameters' });
        return;
      }

      const [book] = await db
        .select()
        .from(libraryBooks)
        .where(eq(libraryBooks.id, parsed.data.bookId))
        .limit(1);
      if (!book) {
        res.status(404).json({ error: 'Book not found' });
        return;
      }
      if (book.availableCopies <= 0) {
        res.status(409).json({ error: 'No copies currently available for issue.' });
        return;
      }

      const txRecord = await db.transaction(async (tx) => {
        await tx
          .update(libraryBooks)
          .set({ availableCopies: book.availableCopies - 1 })
          .where(eq(libraryBooks.id, book.id));

        const [issued] = await tx
          .insert(libraryTransactions)
          .values({
            bookId: book.id,
            studentId: parsed.data.studentId,
            issuedByUserId: req.authUser!.id,
            issueDate: new Date().toISOString().slice(0, 10),
            dueDate: parsed.data.dueDate,
            status: 'ISSUED',
            fineAmount: 0,
            finePaid: false,
          })
          .returning();
        return issued;
      });

      res.status(201).json({ transaction: txRecord });
    } catch (err) {
      console.error('Book issue failed:', err);
      res.status(500).json({ error: 'Failed to issue book' });
    }
  },
);

router.post(
  '/library/return/:id',
  requireAuth,
  requireCsrf,
  requireRoles('SUPER_ADMIN', 'LIBRARY_ADMIN'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const [txn] = await db
        .select()
        .from(libraryTransactions)
        .where(eq(libraryTransactions.id, id))
        .limit(1);
      if (!txn) {
        res.status(404).json({ error: 'Borrowing record not found' });
        return;
      }
      if (txn.status === 'RETURNED') {
        res.status(400).json({ error: 'Book already returned' });
        return;
      }

      const todayStr = new Date().toISOString().slice(0, 10);
      const { fineAmount } = calculateLibraryFine(txn.dueDate, todayStr, 10);

      const updated = await db.transaction(async (tx) => {
        const [book] = await tx
          .select()
          .from(libraryBooks)
          .where(eq(libraryBooks.id, txn.bookId))
          .limit(1);
        if (book) {
          await tx
            .update(libraryBooks)
            .set({ availableCopies: Math.min(book.totalCopies, book.availableCopies + 1) })
            .where(eq(libraryBooks.id, book.id));
        }
        const [ret] = await tx
          .update(libraryTransactions)
          .set({
            returnDate: todayStr,
            status: 'RETURNED',
            fineAmount,
            finePaid: fineAmount === 0 ? true : Boolean(req.body?.finePaid),
          })
          .where(eq(libraryTransactions.id, id))
          .returning();
        return ret;
      });

      res.json({ transaction: updated });
    } catch (err) {
      console.error('Return book failed:', err);
      res.status(500).json({ error: 'Failed to process book return' });
    }
  },
);

// --- Notifications & Announcements ---
router.get('/notifications', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const rows = await db
      .select()
      .from(notifications)
      .where(
        or(
          eq(notifications.recipientUserId, user.id),
          eq(notifications.targetRole, 'ALL'),
          eq(notifications.targetRole, user.role),
        ),
      )
      .orderBy(desc(notifications.createdAt))
      .limit(50);

    res.json({ notifications: rows });
  } catch (err) {
    console.error('Load notifications failed:', err);
    res.status(500).json({ error: 'Failed to load notifications' });
  }
});

router.post(
  '/notifications',
  requireAuth,
  requireCsrf,
  requireRoles('SUPER_ADMIN', 'PRINCIPAL', 'HOD', 'FACULTY', 'LIBRARY_ADMIN', 'ACCOUNTANT'),
  async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        title: z.string().min(3).max(160),
        message: z.string().min(5).max(1500),
        targetRole: z.string().min(2).max(40).default('ALL'),
        category: z
          .enum(['ANNOUNCEMENT', 'ATTENDANCE', 'EXAM', 'ASSIGNMENT', 'FEE', 'LIBRARY', 'SYSTEM'])
          .default('ANNOUNCEMENT'),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid announcement parameters' });
        return;
      }

      const [created] = await db
        .insert(notifications)
        .values({
          targetRole: parsed.data.targetRole,
          departmentId: req.authUser!.departmentId,
          title: sanitizeText(parsed.data.title),
          message: sanitizeText(parsed.data.message),
          category: parsed.data.category,
          createdByUserId: req.authUser!.id,
        })
        .returning();

      res.status(201).json({ notification: created });
    } catch (err) {
      console.error('Create notification failed:', err);
      res.status(500).json({ error: 'Failed to publish announcement' });
    }
  },
);

router.patch('/notifications/:id/read', requireAuth, requireCsrf, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const [updated] = await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.id, id))
      .returning();
    res.json({ notification: updated ?? null });
  } catch (err) {
    console.error('Mark read failed:', err);
    res.status(500).json({ error: 'Failed to mark notification read' });
  }
});

// --- Analytics & CSV/JSON Exports ---
router.get('/analytics/overview', requireAuth, async (req: AuthRequest, res) => {
  try {
    const [depts, stuList, facList, invList, bookList, resList] = await Promise.all([
      db.select().from(departments),
      db.select().from(students),
      db.select().from(faculty),
      db.select().from(feeInvoices),
      db.select().from(libraryBooks),
      db.select().from(semesterResults),
    ]);

    const user = req.authUser!;
    const scopedStudents =
      user.role === 'HOD' || user.role === 'FACULTY'
        ? stuList.filter((s) => s.departmentId === user.departmentId)
        : user.role === 'STUDENT'
          ? stuList.filter((s) => s.userId === user.id)
          : stuList;

    const departmentMetrics = depts.map((d) => {
      const dStudents = stuList.filter((s) => s.departmentId === d.id);
      const dFaculty = facList.filter((f) => f.departmentId === d.id);
      const avgCgpa =
        dStudents.length > 0
          ? Math.round((dStudents.reduce((acc, s) => acc + s.cgpa, 0) / dStudents.length) * 100) / 100
          : 0;
      return {
        code: d.code,
        name: d.name,
        students: dStudents.length,
        faculty: dFaculty.length,
        avgCgpa,
      };
    });

    const totalBilled = invList.reduce((sum, i) => sum + i.totalAmount, 0);
    const totalCollected = invList.reduce((sum, i) => sum + i.paidAmount, 0);
    const totalPending = invList.reduce((sum, i) => sum + i.balanceAmount, 0);

    const totalBooks = bookList.reduce((sum, b) => sum + b.totalCopies, 0);
    const availableBooks = bookList.reduce((sum, b) => sum + b.availableCopies, 0);

    res.json({
      kpis: {
        totalStudents: scopedStudents.length,
        totalFaculty: facList.length,
        totalDepartments: depts.length,
        avgInstitutionCgpa:
          scopedStudents.length > 0
            ? Math.round(
                (scopedStudents.reduce((acc, s) => acc + s.cgpa, 0) / scopedStudents.length) * 100,
              ) / 100
            : 0,
        totalBilled,
        totalCollected,
        totalPending,
        totalBooks,
        availableBooks,
        publishedResultsCount: resList.filter((r) => r.status === 'PUBLISHED').length,
      },
      departmentMetrics,
    });
  } catch (err) {
    console.error('Analytics overview failed:', err);
    res.status(500).json({ error: 'Failed to compute analytics' });
  }
});

router.get('/analytics/export', requireAuth, async (req: AuthRequest, res) => {
  try {
    const reportType = String(req.query.type || 'students');
    const format = String(req.query.format || 'csv');
    const user = req.authUser!;

    let rows: Array<Record<string, unknown>> = [];
    if (reportType === 'students') {
      if (!['SUPER_ADMIN', 'PRINCIPAL', 'HOD', 'FACULTY'].includes(user.role)) {
        res.status(403).json({ error: 'Forbidden export type for your role' });
        return;
      }
      const list = await db
        .select({
          studentCode: students.studentCode,
          name: users.name,
          email: users.email,
          departmentId: students.departmentId,
          batchYear: students.batchYear,
          cgpa: students.cgpa,
          status: students.status,
        })
        .from(students)
        .innerJoin(users, eq(students.userId, users.id));
      rows = user.role === 'HOD' ? list.filter((s) => s.departmentId === user.departmentId) : list;
    } else if (reportType === 'finance') {
      if (!['SUPER_ADMIN', 'PRINCIPAL', 'ACCOUNTANT'].includes(user.role)) {
        res.status(403).json({ error: 'Forbidden export type for your role' });
        return;
      }
      rows = await db
        .select({
          invoiceNumber: feeInvoices.invoiceNumber,
          studentCode: students.studentCode,
          studentName: users.name,
          totalAmount: feeInvoices.totalAmount,
          paidAmount: feeInvoices.paidAmount,
          balanceAmount: feeInvoices.balanceAmount,
          status: feeInvoices.status,
          dueDate: feeInvoices.dueDate,
        })
        .from(feeInvoices)
        .innerJoin(students, eq(feeInvoices.studentId, students.id))
        .innerJoin(users, eq(students.userId, users.id));
    } else if (reportType === 'library') {
      if (!['SUPER_ADMIN', 'PRINCIPAL', 'LIBRARY_ADMIN'].includes(user.role)) {
        res.status(403).json({ error: 'Forbidden export type for your role' });
        return;
      }
      rows = await db.select().from(libraryBooks);
    } else {
      res.status(400).json({ error: 'Unsupported report export type' });
      return;
    }

    if (format === 'json') {
      res.json({ reportType, exportedAt: new Date().toISOString(), rows });
      return;
    }

    const headers = rows.length > 0 ? Object.keys(rows[0]) : ['empty'];
    const csvEscape = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csvLines = [
      headers.join(','),
      ...rows.map((r) => headers.map((h) => csvEscape(r[h])).join(',')),
    ];

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="aurora_${reportType}_report.csv"`);
    res.send(csvLines.join('\n'));
  } catch (err) {
    console.error('Export failed:', err);
    res.status(500).json({ error: 'Failed to generate export' });
  }
});

export default router;
