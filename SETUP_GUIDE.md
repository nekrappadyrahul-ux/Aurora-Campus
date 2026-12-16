# Setup & Deployment Guide — Aurora Campus ERP

## Local Development
1. Install dependencies: `npm install`
2. Configure `.env` from `.env.example` with PostgreSQL credentials (`SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`, `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD`).
3. Push database schema: `npm run db:push`
4. Start the full-stack server on port 3000: `npm run dev`
5. Open the app and complete the one-time **"Initialize Workspace"** form on the sign-in page to seed institutional data and set the demo password for all 7 roles (`superadmin@aurora.edu`, `principal@aurora.edu`, `hod.cse@aurora.edu`, `faculty.sharma@aurora.edu`, `student.aarav@aurora.edu`, `librarian@aurora.edu`, `accountant@aurora.edu`), or sign in directly via Google SSO.

## Testing & Verification
- Run unit, security, and UI tests: `npm test`
- Run TypeScript check: `npm run lint`
- Build frontend bundle: `npm run build`

## Production Deployment
- Build frontend: `npm run build`
- Start Node.js server: `NODE_ENV=production npm start` (runs `tsx server.ts` serving `dist/` and `/api/*`).
- Set `ALLOWED_ORIGINS`, `PAYMENT_WEBHOOK_SECRET`, and `INITIAL_ADMIN_EMAIL` in production secrets.
- Database backups: Super Admins can export sanitized institutional snapshots via `/api/admin/backup-export` or use Cloud SQL automated daily backups (`pg_dump`).
