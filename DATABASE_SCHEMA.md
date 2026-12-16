# Database Schema — Aurora Campus ERP (PostgreSQL + Drizzle ORM)

> Note: Cloud SQL in AI Studio uses PostgreSQL with Drizzle ORM (`src/db/schema.ts`).

## Core Tables (31 Tables in `public` Schema)
1. **Identity & Access**: `users`, `role_permissions`, `sessions`, `system_settings`, `audit_logs`
2. **Academic Hierarchy**: `departments`, `courses`, `academic_years`, `semesters`, `sections`, `subjects`, `classrooms`
3. **People & Workload**: `students`, `faculty`, `faculty_subjects`
4. **Scheduling**: `timetables`
5. **Attendance**: `attendance`, `attendance_corrections`
6. **Examinations**: `assessments`, `marks`, `semester_results`
7. **Coursework**: `assignments`, `assignment_submissions`
8. **Finance**: `fee_structures`, `fee_invoices`, `fee_payments`
9. **Library**: `library_books`, `library_transactions`
10. **Communication & Workflows**: `notifications`, `approval_requests`, `documents`

## Key Constraints & Indexes
- Unique indexes on `users.uid`, `users.email`, `students.student_code`, `faculty.employee_code`, `subjects.code`, `attendance(student_id, subject_id, date)`, `marks(assessment_id, student_id)`, `semester_results(student_id, semester_id)`, `fee_payments.transaction_ref`.
- Foreign keys cascade on dependent deletes and enforce referential integrity across departments, courses, students, and financial ledgers.
