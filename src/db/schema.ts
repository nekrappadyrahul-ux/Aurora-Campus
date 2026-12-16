import {
  boolean,
  doublePrecision,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// 1. Users, Roles & Sessions
export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(), // Firebase Auth UID or local:<uuid>
    email: text('email').notNull().unique(),
    name: text('name').notNull(),
    role: text('role').notNull().default('STUDENT'), // SUPER_ADMIN, PRINCIPAL, HOD, FACULTY, STUDENT, LIBRARY_ADMIN, ACCOUNTANT
    passwordHash: text('password_hash'),
    mfaSecret: text('mfa_secret'),
    mfaEnabled: boolean('mfa_enabled').notNull().default(false),
    mustChangePassword: boolean('must_change_password').notNull().default(false),
    failedLoginAttempts: integer('failed_login_attempts').notNull().default(0),
    lockedUntil: timestamp('locked_until'),
    isActive: boolean('is_active').notNull().default(true),
    departmentId: integer('department_id'),
    avatarUrl: text('avatar_url'),
    lastLoginAt: timestamp('last_login_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('idx_users_role').on(table.role)],
);

export const rolePermissions = pgTable(
  'role_permissions',
  {
    id: serial('id').primaryKey(),
    role: text('role').notNull(),
    permission: text('permission').notNull(),
    description: text('description').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('uq_role_perm').on(table.role, table.permission)],
);

export const sessions = pgTable(
  'sessions',
  {
    id: serial('id').primaryKey(),
    tokenHash: text('token_hash').notNull().unique(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    csrfToken: text('csrf_token').notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    expiresAt: timestamp('expires_at').notNull(),
    revokedAt: timestamp('revoked_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_sessions_user').on(table.userId)],
);

export const systemSettings = pgTable('system_settings', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  value: text('value').notNull(),
  category: text('category').notNull().default('GENERAL'),
  updatedByUserId: integer('updated_by_user_id').references(() => users.id),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 2. Academic Structure: Departments, Courses, Academic Years, Semesters, Sections, Subjects
export const departments = pgTable('departments', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  hodUserId: integer('hod_user_id').references(() => users.id),
  building: text('building').notNull(),
  establishedYear: integer('established_year').notNull().default(2015),
  description: text('description'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const courses = pgTable('courses', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  departmentId: integer('department_id')
    .references(() => departments.id, { onDelete: 'cascade' })
    .notNull(),
  durationYears: integer('duration_years').notNull().default(4),
  totalSemesters: integer('total_semesters').notNull().default(8),
  degreeType: text('degree_type').notNull().default('B.Tech'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const academicYears = pgTable('academic_years', {
  id: serial('id').primaryKey(),
  label: text('label').notNull().unique(), // e.g., 2026-27
  startDate: text('start_date').notNull(),
  endDate: text('end_date').notNull(),
  isCurrent: boolean('is_current').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const semesters = pgTable('semesters', {
  id: serial('id').primaryKey(),
  courseId: integer('course_id')
    .references(() => courses.id, { onDelete: 'cascade' })
    .notNull(),
  academicYearId: integer('academic_year_id')
    .references(() => academicYears.id)
    .notNull(),
  number: integer('number').notNull(),
  name: text('name').notNull(),
  isActive: boolean('is_active').notNull().default(true),
});

export const sections = pgTable('sections', {
  id: serial('id').primaryKey(),
  semesterId: integer('semester_id')
    .references(() => semesters.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(), // e.g. A, B
  capacity: integer('capacity').notNull().default(60),
  roomDefault: text('room_default'),
});

export const subjects = pgTable('subjects', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  departmentId: integer('department_id')
    .references(() => departments.id, { onDelete: 'cascade' })
    .notNull(),
  semesterId: integer('semester_id')
    .references(() => semesters.id, { onDelete: 'cascade' })
    .notNull(),
  credits: integer('credits').notNull().default(4),
  subjectType: text('subject_type').notNull().default('CORE'), // CORE, ELECTIVE, LAB
  maxInternalMarks: integer('max_internal_marks').notNull().default(40),
  maxExternalMarks: integer('max_external_marks').notNull().default(60),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 3. Students & Faculty
export const students = pgTable(
  'students',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull()
      .unique(),
    studentCode: text('student_code').notNull().unique(),
    departmentId: integer('department_id')
      .references(() => departments.id)
      .notNull(),
    courseId: integer('course_id')
      .references(() => courses.id)
      .notNull(),
    semesterId: integer('semester_id')
      .references(() => semesters.id)
      .notNull(),
    sectionId: integer('section_id')
      .references(() => sections.id)
      .notNull(),
    admissionDate: text('admission_date').notNull(),
    batchYear: integer('batch_year').notNull(),
    phone: text('phone'),
    address: text('address'),
    guardianName: text('guardian_name'),
    guardianPhone: text('guardian_phone'),
    status: text('status').notNull().default('ACTIVE'), // ACTIVE, PROBATION, GRADUATED, SUSPENDED
    cgpa: doublePrecision('cgpa').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_students_dept').on(table.departmentId)],
);

export const faculty = pgTable(
  'faculty',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull()
      .unique(),
    employeeCode: text('employee_code').notNull().unique(),
    departmentId: integer('department_id')
      .references(() => departments.id)
      .notNull(),
    designation: text('designation').notNull(),
    qualification: text('qualification').notNull(),
    specialization: text('specialization'),
    phone: text('phone'),
    officeRoom: text('office_room'),
    maxWeeklyHours: integer('max_weekly_hours').notNull().default(18),
    joiningDate: text('joining_date').notNull(),
    status: text('status').notNull().default('ACTIVE'), // ACTIVE, ON_LEAVE, INACTIVE
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_faculty_dept').on(table.departmentId)],
);

export const facultySubjects = pgTable(
  'faculty_subjects',
  {
    id: serial('id').primaryKey(),
    facultyId: integer('faculty_id')
      .references(() => faculty.id, { onDelete: 'cascade' })
      .notNull(),
    subjectId: integer('subject_id')
      .references(() => subjects.id, { onDelete: 'cascade' })
      .notNull(),
    sectionId: integer('section_id')
      .references(() => sections.id, { onDelete: 'cascade' })
      .notNull(),
    academicYearId: integer('academic_year_id')
      .references(() => academicYears.id)
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('uq_faculty_subj_sec').on(table.subjectId, table.sectionId, table.academicYearId)],
);

// 4. Classrooms & Timetables
export const classrooms = pgTable('classrooms', {
  id: serial('id').primaryKey(),
  roomNumber: text('room_number').notNull().unique(),
  building: text('building').notNull(),
  capacity: integer('capacity').notNull().default(60),
  roomType: text('room_type').notNull().default('LECTURE'), // LECTURE, LAB, SEMINAR
  hasProjector: boolean('has_projector').notNull().default(true),
});

export const timetables = pgTable(
  'timetables',
  {
    id: serial('id').primaryKey(),
    sectionId: integer('section_id')
      .references(() => sections.id, { onDelete: 'cascade' })
      .notNull(),
    subjectId: integer('subject_id')
      .references(() => subjects.id, { onDelete: 'cascade' })
      .notNull(),
    facultyId: integer('faculty_id')
      .references(() => faculty.id, { onDelete: 'cascade' })
      .notNull(),
    classroomId: integer('classroom_id')
      .references(() => classrooms.id)
      .notNull(),
    dayOfWeek: text('day_of_week').notNull(), // MON, TUE, WED, THU, FRI, SAT
    startTime: text('start_time').notNull(), // HH:MM
    endTime: text('end_time').notNull(), // HH:MM
    slotType: text('slot_type').notNull().default('LECTURE'), // LECTURE, LAB, EXAM
    examDate: text('exam_date'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_timetable_day').on(table.dayOfWeek, table.startTime)],
);

// 5. Attendance & Correction Workflow
export const attendance = pgTable(
  'attendance',
  {
    id: serial('id').primaryKey(),
    studentId: integer('student_id')
      .references(() => students.id, { onDelete: 'cascade' })
      .notNull(),
    subjectId: integer('subject_id')
      .references(() => subjects.id, { onDelete: 'cascade' })
      .notNull(),
    facultyId: integer('faculty_id')
      .references(() => faculty.id)
      .notNull(),
    sectionId: integer('section_id')
      .references(() => sections.id)
      .notNull(),
    date: text('date').notNull(), // YYYY-MM-DD
    status: text('status').notNull(), // PRESENT, ABSENT, LATE, EXCUSED
    remarks: text('remarks'),
    markedByUserId: integer('marked_by_user_id')
      .references(() => users.id)
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_attendance_student_subj_date').on(table.studentId, table.subjectId, table.date),
    index('idx_attendance_date').on(table.date),
  ],
);

export const attendanceCorrections = pgTable('attendance_corrections', {
  id: serial('id').primaryKey(),
  attendanceId: integer('attendance_id')
    .references(() => attendance.id, { onDelete: 'cascade' })
    .notNull(),
  studentId: integer('student_id')
    .references(() => students.id, { onDelete: 'cascade' })
    .notNull(),
  requestedByUserId: integer('requested_by_user_id')
    .references(() => users.id)
    .notNull(),
  requestedStatus: text('requested_status').notNull(),
  reason: text('reason').notNull(),
  status: text('status').notNull().default('PENDING'), // PENDING, APPROVED, REJECTED
  reviewedByUserId: integer('reviewed_by_user_id').references(() => users.id),
  reviewedAt: timestamp('reviewed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 6. Assessments, Marks & Semester Results
export const assessments = pgTable('assessments', {
  id: serial('id').primaryKey(),
  subjectId: integer('subject_id')
    .references(() => subjects.id, { onDelete: 'cascade' })
    .notNull(),
  sectionId: integer('section_id')
    .references(() => sections.id)
    .notNull(),
  title: text('title').notNull(),
  assessmentType: text('assessment_type').notNull(), // INTERNAL_1, INTERNAL_2, MIDTERM, FINAL, PRACTICAL
  maxMarks: integer('max_marks').notNull(),
  weightagePercent: integer('weightage_percent').notNull().default(20),
  examDate: text('exam_date').notNull(),
  createdByUserId: integer('created_by_user_id')
    .references(() => users.id)
    .notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const marks = pgTable(
  'marks',
  {
    id: serial('id').primaryKey(),
    assessmentId: integer('assessment_id')
      .references(() => assessments.id, { onDelete: 'cascade' })
      .notNull(),
    studentId: integer('student_id')
      .references(() => students.id, { onDelete: 'cascade' })
      .notNull(),
    obtainedMarks: doublePrecision('obtained_marks').notNull(),
    remarks: text('remarks'),
    enteredByUserId: integer('entered_by_user_id')
      .references(() => users.id)
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('uq_marks_assess_student').on(table.assessmentId, table.studentId)],
);

export const semesterResults = pgTable(
  'semester_results',
  {
    id: serial('id').primaryKey(),
    studentId: integer('student_id')
      .references(() => students.id, { onDelete: 'cascade' })
      .notNull(),
    semesterId: integer('semester_id')
      .references(() => semesters.id, { onDelete: 'cascade' })
      .notNull(),
    sgpa: doublePrecision('sgpa').notNull(),
    cgpa: doublePrecision('cgpa').notNull(),
    totalCredits: integer('total_credits').notNull(),
    earnedCredits: integer('earned_credits').notNull(),
    status: text('status').notNull().default('DRAFT'), // DRAFT, HOD_APPROVED, PUBLISHED
    approvedByUserId: integer('approved_by_user_id').references(() => users.id),
    publishedAt: timestamp('published_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('uq_result_student_sem').on(table.studentId, table.semesterId)],
);

// 7. Assignments & Submissions
export const assignments = pgTable('assignments', {
  id: serial('id').primaryKey(),
  subjectId: integer('subject_id')
    .references(() => subjects.id, { onDelete: 'cascade' })
    .notNull(),
  sectionId: integer('section_id')
    .references(() => sections.id)
    .notNull(),
  facultyId: integer('faculty_id')
    .references(() => faculty.id)
    .notNull(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  dueDate: text('due_date').notNull(),
  maxScore: integer('max_score').notNull().default(100),
  attachmentName: text('attachment_name'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const assignmentSubmissions = pgTable(
  'assignment_submissions',
  {
    id: serial('id').primaryKey(),
    assignmentId: integer('assignment_id')
      .references(() => assignments.id, { onDelete: 'cascade' })
      .notNull(),
    studentId: integer('student_id')
      .references(() => students.id, { onDelete: 'cascade' })
      .notNull(),
    submissionText: text('submission_text').notNull(),
    attachmentName: text('attachment_name'),
    submittedAt: timestamp('submitted_at').defaultNow().notNull(),
    score: doublePrecision('score'),
    feedback: text('feedback'),
    status: text('status').notNull().default('SUBMITTED'), // SUBMITTED, GRADED, LATE
    gradedByUserId: integer('graded_by_user_id').references(() => users.id),
    gradedAt: timestamp('graded_at'),
  },
  (table) => [uniqueIndex('uq_submission_assign_student').on(table.assignmentId, table.studentId)],
);

// 8. Fees & Finance
export const feeStructures = pgTable('fee_structures', {
  id: serial('id').primaryKey(),
  courseId: integer('course_id')
    .references(() => courses.id, { onDelete: 'cascade' })
    .notNull(),
  semesterNumber: integer('semester_number').notNull(),
  academicYearId: integer('academic_year_id')
    .references(() => academicYears.id)
    .notNull(),
  tuitionFee: integer('tuition_fee').notNull(),
  labFee: integer('lab_fee').notNull().default(0),
  libraryFee: integer('library_fee').notNull().default(0),
  examFee: integer('exam_fee').notNull().default(0),
  miscFee: integer('misc_fee').notNull().default(0),
  totalAmount: integer('total_amount').notNull(),
  dueDate: text('due_date').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const feeInvoices = pgTable('fee_invoices', {
  id: serial('id').primaryKey(),
  invoiceNumber: text('invoice_number').notNull().unique(),
  studentId: integer('student_id')
    .references(() => students.id, { onDelete: 'cascade' })
    .notNull(),
  feeStructureId: integer('fee_structure_id')
    .references(() => feeStructures.id)
    .notNull(),
  totalAmount: integer('total_amount').notNull(),
  paidAmount: integer('paid_amount').notNull().default(0),
  balanceAmount: integer('balance_amount').notNull(),
  status: text('status').notNull().default('PENDING'), // PENDING, PARTIAL, PAID, OVERDUE
  dueDate: text('due_date').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const feePayments = pgTable('fee_payments', {
  id: serial('id').primaryKey(),
  receiptNumber: text('receipt_number').notNull().unique(),
  invoiceId: integer('invoice_id')
    .references(() => feeInvoices.id, { onDelete: 'cascade' })
    .notNull(),
  studentId: integer('student_id')
    .references(() => students.id, { onDelete: 'cascade' })
    .notNull(),
  amount: integer('amount').notNull(),
  paymentMethod: text('payment_method').notNull(), // CARD, UPI, BANK_TRANSFER, CASH, GATEWAY
  transactionRef: text('transaction_ref').notNull().unique(),
  verificationStatus: text('verification_status').notNull().default('VERIFIED'), // VERIFIED, PENDING, FAILED
  signatureValid: boolean('signature_valid').notNull().default(true),
  collectedByUserId: integer('collected_by_user_id').references(() => users.id),
  paidAt: timestamp('paid_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 9. Library Management
export const libraryBooks = pgTable('library_books', {
  id: serial('id').primaryKey(),
  isbn: text('isbn').notNull().unique(),
  title: text('title').notNull(),
  author: text('author').notNull(),
  publisher: text('publisher').notNull(),
  category: text('category').notNull(),
  edition: text('edition').notNull().default('1st'),
  shelfLocation: text('shelf_location').notNull(),
  totalCopies: integer('total_copies').notNull().default(1),
  availableCopies: integer('available_copies').notNull().default(1),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const libraryTransactions = pgTable('library_transactions', {
  id: serial('id').primaryKey(),
  bookId: integer('book_id')
    .references(() => libraryBooks.id, { onDelete: 'cascade' })
    .notNull(),
  studentId: integer('student_id')
    .references(() => students.id, { onDelete: 'cascade' })
    .notNull(),
  issuedByUserId: integer('issued_by_user_id')
    .references(() => users.id)
    .notNull(),
  issueDate: text('issue_date').notNull(),
  dueDate: text('due_date').notNull(),
  returnDate: text('return_date'),
  status: text('status').notNull().default('ISSUED'), // ISSUED, RETURNED, OVERDUE
  fineAmount: integer('fine_amount').notNull().default(0),
  finePaid: boolean('fine_paid').notNull().default(false),
  remarks: text('remarks'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 10. Notifications, Approvals, Documents & Audit Logs
export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  recipientUserId: integer('recipient_user_id').references(() => users.id, { onDelete: 'cascade' }),
  targetRole: text('target_role'), // null = specific user, 'ALL' or role name
  departmentId: integer('department_id').references(() => departments.id),
  title: text('title').notNull(),
  message: text('message').notNull(),
  category: text('category').notNull().default('ANNOUNCEMENT'), // ANNOUNCEMENT, ATTENDANCE, EXAM, ASSIGNMENT, FEE, LIBRARY, SYSTEM
  isRead: boolean('is_read').notNull().default(false),
  createdByUserId: integer('created_by_user_id')
    .references(() => users.id)
    .notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const approvalRequests = pgTable('approval_requests', {
  id: serial('id').primaryKey(),
  requestType: text('request_type').notNull(), // RESULT_PUBLICATION, BUDGET, CURRICULUM, ATTENDANCE_POLICY, GENERAL
  departmentId: integer('department_id').references(() => departments.id),
  title: text('title').notNull(),
  description: text('description').notNull(),
  payloadJson: text('payload_json'),
  requestedByUserId: integer('requested_by_user_id')
    .references(() => users.id)
    .notNull(),
  status: text('status').notNull().default('PENDING'), // PENDING, HOD_APPROVED, APPROVED, REJECTED
  reviewedByUserId: integer('reviewed_by_user_id').references(() => users.id),
  reviewNote: text('review_note'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const documents = pgTable('documents', {
  id: serial('id').primaryKey(),
  ownerUserId: integer('owner_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  studentId: integer('student_id').references(() => students.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  docType: text('doc_type').notNull(), // TRANSCRIPT, ID_CARD, CERTIFICATE, SYLLABUS, ASSIGNMENT, OTHER
  originalFilename: text('original_filename').notNull(),
  storedFilename: text('stored_filename').notNull(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  sha256Hash: text('sha256_hash').notNull(),
  verificationStatus: text('verification_status').notNull().default('PENDING'), // PENDING, VERIFIED, REJECTED
  verifiedByUserId: integer('verified_by_user_id').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    actorUserId: integer('actor_user_id').references(() => users.id),
    actorEmail: text('actor_email'),
    actorRole: text('actor_role'),
    action: text('action').notNull(),
    resourceType: text('resource_type').notNull(),
    resourceId: text('resource_id'),
    details: text('details'),
    ipAddress: text('ip_address'),
    status: text('status').notNull().default('SUCCESS'), // SUCCESS, DENIED, FAILURE
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_audit_created').on(table.createdAt)],
);
