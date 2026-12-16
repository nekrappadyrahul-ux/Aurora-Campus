# API Documentation — Aurora Campus ERP

All endpoints (except `/api/health`, `/api/auth/bootstrap-status`, `/api/auth/bootstrap-demo`, `/api/auth/login`, `/api/auth/firebase-session`) require authentication via HttpOnly `erp_session` cookie or Firebase `Authorization: Bearer <idToken>`. All mutating requests require `X-CSRF-Token` and matching `Origin`.

## Authentication (`/api/auth`)
- `GET /api/auth/bootstrap-status` — Check if workspace demo accounts are initialized.
- `POST /api/auth/bootstrap-demo` — One-time atomic seed + password initialization (locks once claimed).
- `POST /api/auth/login` — Email/password + optional 6-digit TOTP login, sets HttpOnly cookie, enforces 5-attempt lockout.
- `POST /api/auth/firebase-session` — Exchanges verified Firebase ID token for HttpOnly session cookie.
- `POST /api/auth/logout` — Revokes active session in PostgreSQL and clears cookie.
- `GET /api/auth/me` — Returns current user, role permissions, profile, and CSRF token.
- `POST /api/auth/change-password` — Updates password using scrypt.
- `POST /api/auth/mfa/setup` & `POST /api/auth/mfa/verify` — Configures RFC 6238 TOTP 2FA.

## Administration (`/api/admin`)
- `GET/POST/PATCH /api/admin/users` — Super Admin user & role management.
- `GET /api/admin/permissions` — Role permission matrix.
- `GET/PUT /api/admin/settings` — Institutional settings & grading scale rules.
- `GET /api/admin/audit-logs` — Security and administrative audit trail.
- `GET /api/admin/backup-export` — Sanitized institutional JSON snapshot.
- `GET/POST/PATCH /api/admin/approvals` — Department & Principal approval workflow.

## Academic & Campus Operations (`/api`)
- `GET /api/structure`, `POST /api/departments`, `POST /api/courses`, `POST /api/subjects`
- `GET/POST/PATCH /api/students` — Student admissions & status (RBAC + department/self isolated).
- `GET/POST /api/faculty`, `POST /api/faculty/assign-subject`
- `GET/POST/DELETE /api/timetables` — Conflict-checked class & exam scheduling.
- `GET /api/attendance`, `POST /api/attendance/mark`, `POST/PATCH /api/attendance/corrections`
- `GET /api/exams`, `POST /api/exams/assessments`, `POST /api/exams/marks`, `POST /api/exams/compute-results`, `PATCH /api/exams/results/:id/status`
- `GET /api/assignments`, `POST /api/assignments`, `POST /api/assignments/:id/submit`, `PATCH /api/assignments/submissions/:id/grade`
- `GET /api/finance`, `POST /api/finance/structures`, `POST /api/finance/payments`
- `GET /api/library`, `POST /api/library/books`, `POST /api/library/issue`, `POST /api/library/return/:id`
- `GET/POST /api/notifications`, `PATCH /api/notifications/:id/read`
- `GET/POST /api/documents`, `PATCH /api/documents/:id/verify`, `GET /api/documents/:id/download`
- `GET /api/analytics/overview`, `GET /api/analytics/export?type=students|finance|library&format=csv|json`
