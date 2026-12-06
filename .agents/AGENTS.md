# Project Rules for Kush Dental Clinic

## 1. Project Architecture Rules
- **Actual Stack:** Frontend is React 19 + Vite + TypeScript + TailwindCSS + Framer Motion. There is currently no backend framework.
- **Frontend/Backend Boundaries:** The frontend currently relies on static data (`src/data/index.ts`). A clear REST API boundary must be established.
- **API Conventions:** Future backend must expose a RESTful JSON API under `/api/v1`.
- **Database Conventions:** PostgreSQL with an ORM (Prisma or Drizzle) is recommended for relational data (users, appointments, treatments).
- **Service/Repository Patterns:** Backend should separate route controllers from business logic (services).
- **Validation Patterns:** Zod should be used for end-to-end type safety and runtime validation.
- **Error Handling:** Standardized JSON error responses (e.g., `{ error: { code, message, details } }`).
- **Configuration Management:** All application configuration must be accessed through the centralized validated configuration layer. Direct `process.env` access outside the configuration module is prohibited.
- **Secrets Management:** Never hardcode secrets, credentials, tokens, private keys, or production infrastructure credentials. NEVER commit `.env` to source control.

## 2. Production Safety Rules
- **Read-Only Audit:** ALWAYS inspect the existing implementation before making changes. Do not invent endpoints if the frontend does not need them.
- **Preserve Changes:** Preserve all existing working-tree changes and UI polish. Do not rewrite frontend components just because you'd do it differently.
- **No Destructive DB Operations:** `prisma db push`, `prisma migrate reset`, and DROP/TRUNCATE are strictly forbidden in production.
- **Test Before Deployment:** Run build `npm run build` and tests before any deployment step.
- **No Blind Upgrades:** Do not upgrade dependencies without inspecting the changelog.

## 3. Security Rules
- **Least Privilege:** Enforce strict RBAC (Patient, Doctor, Staff, Admin).
- **Authentication:** Use robust session management or secure, HttpOnly JWTs.
- **Input Validation:** All user input must be sanitized and validated server-side.
- **Rate Limiting:** Protect login, booking, and contact endpoints against brute force.

## 4. Patient Data Rules
- **Data Minimization:** Only request and store patient information strictly necessary for care and booking.
- **Secure Storage & Transmission:** Patient records and PII must be encrypted at rest and in transit.
- **Auditability:** All access and modification to patient records MUST be logged.
- **Least-Privilege Access:** Doctors can only see their patients; staff have tailored access.

## 5. Database Rules
- **Migrations:** Use explicit migration files (e.g., Prisma migrations) instead of destructive schema syncs.
- **Referential Integrity:** Enforce foreign keys.
- **Soft Deletion:** Use `deletedAt` for important records (appointments, patients, doctors) to preserve history.

## 6. API Rules
- **Pagination & Filtering:** Apply pagination limits to all list endpoints.
- **Idempotency:** Payment or critical state-changing operations must be idempotent.

## 7. Testing Rules
- **Unit & Integration:** Critical business logic (booking conflicts, authorization) must have test coverage.
- **API Tests:** Ensure RBAC boundaries are strictly enforced.

## 8. Documentation Rules
- **Architecture Decisions:** Document all significant technical decisions (ADRs).

## 9. Permanent Direct VPS Deployment Workflow
- **Target VPS:** SSH alias `singlecore`
- **Production Directory:** `/home/ubuntu/dev/Kush-Dental-main`
- **Production Domain:** `https://kushdental.in`
- **Standing Authorization:** For all Kush Dental updates, bug fixes, UI changes, features, security fixes, and maintenance tasks, implement the requested change and deploy directly to the production VPS without stopping after local or staging verification, and without seeking separate approval for routine scoped tasks.
- **Default Workflow Lifecycle:**
  1. **Inspect:** Inspect relevant source code and Git working tree; preserve unrelated work.
  2. **Implement:** Make only the required changes.
  3. **Test:** Run automated tests (pytest, vitest), type checks (`tsc -b`), and production builds (`npm run build`).
  4. **Back Up:** Back up affected production files to `/home/ubuntu/backups/...` before replacing them. Back up the PostgreSQL database (`pg_dump`) whenever changes could affect database data or schema.
  5. **Transfer:** Transfer verified files to `/home/ubuntu/dev/Kush-Dental-main` via SSH/SCP.
  6. **Build & Reload:** Run production build if frontend changed (`npm run build`); reload only affected services (`pm2 reload kush-dental-frontend` / `pm2 reload kush-dental-backend`).
  7. **Verify:** Verify production health, deployed asset checksums or API behavior live on `https://kushdental.in`.
  8. **Report:** Provide summary of changes, modified files, test/build results, deployment status, verification evidence, backup location, and any limitations.
- **Production Safety Constraints:**
  - Never overwrite production `.env` files with local or staging configuration.
  - Never copy `node_modules`, local secrets, test databases, or staging configuration into production.
  - Never run destructive database commands (`DROP`, `TRUNCATE`, `migrate reset`, `db push`) in production.
  - Do not deploy changes that fail essential automated tests or TypeScript build.
  - Never ask the user to manually test the local browser UI; use automated tests and production-side verification.
  - If deployment fails, preserve state, diagnose, and roll back safely. Never claim a feature is deployed until live production verification succeeds.

## 10. Strict File-Transfer Rule — Kush Dental Production
- **Minimal, Targeted Deployments:** The core principle is that deployments must be surgical, changing only what is necessary and leaving everything else completely untouched.
- **Rules of Transfer:**
  1. **Identify:** Identify every changed file using Git diff/status and inspect its purpose before touching the network.
  2. **Transfer Scope:** Transfer ONLY:
     - Files modified for the requested task.
     - Additional files strictly required for that change to work.
     - Required build artifacts, migrations, or configuration changes, only when applicable.
     - **If a file is not required for the requested change, DO NOT TRANSFER IT.**
  3. **Path Accuracy:** Place every file in its exact corresponding directory on the production VPS.
  4. **No Bulk Overwrites:** NEVER upload or overwrite the entire project directory.
  5. **Forbidden Transfers:** NEVER transfer unrelated files, `.env`/secrets, `node_modules`, caches (`__pycache__`, `.pytest_cache`), local settings, test fixtures, or unrelated uncommitted changes.
  6. **Frontend Changes:** Transfer only the necessary source files and/or required production build artifacts. Follow the existing production build procedure.
  7. **Backend Changes:** Transfer only the relevant backend files and required dependencies or migration files. Do not replace unrelated modules.
  8. **Pre-Transfer Comparison & Backup:** Compare the local changes against production and back up the specific production files that will be overwritten before executing the transfer.
  9. **Shared File Preservation:** If a shared file must change, inspect its impact and preserve unrelated modifications.
  10. **Targeted Verification:** After deployment, verify the affected functionality, production health, and deployed artifacts live.

