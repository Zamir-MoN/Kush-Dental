# Kush Dental — Roles, Permissions & Access Control Matrix

**Evidentiary Status:** `VERIFIED`  
**Target Root:** `docs/project-context/ROLES_AND_PERMISSIONS.md`  
**Last Updated:** October 27, 2026  
**Auditor:** Antigravity AI Engineering & Security Specialist  

---

## 1. System Role Inventory and Authentication Planes

The Kush Dental security architecture operates across two distinct, strictly separated authentication planes: the **Internal Staff Plane** and the **Patient Portal Plane**, alongside public unauthenticated guest forms:

```mermaid
graph TD
    subgraph "Public Unauthenticated Plane (/)"
        PublicGuest["Public Visitor<br/>Submits /book, /urgent-visit forms<br/>Turnstile protected, no credentials, no sessions"]
    end

    subgraph "Patient Portal Plane (/portal)"
        PatientAccount["Patient Family Account (FamilyAccount)<br/>Activated by staff via clinic intake; no public self-registration<br/>Auth: Argon2id password or verified Google Sign-In<br/>Token: type='PATIENT_PORTAL', sub=familyAccountId, patientId=activeProfile<br/>Endpoints: /api/v1/patient-portal/*<br/>Explicitly rejected on internal staff/doctor APIs"]
        PatientProfiles["Family Patient Profiles (Patient)<br/>Multiple patient members per FamilyAccount<br/>Profile switching via /switch-profile/{patient_id}<br/>Strict per-profile notification & record isolation"]
    end

    subgraph "Internal Authenticated Staff Portal (/staff)"
        Staff["Role.STAFF (Front-Desk / Reception)<br/>Intake, triage, scheduling, family registration, portal activation<br/>Prohibited from clinical completion & user admin"]
        Doctor["Role.DOCTOR (Dental Surgeon / Administrative Superuser)<br/>Full clinical authority, notes, status transitions<br/>Blog & AI publishing, User administration"]
        Admin["Role.ADMIN (Hard-Retired Architectural Role)<br/>Exists in DB enum only<br/>Login & creation permanently blocked"]
    end

    PatientAccount --> PatientProfiles
```

### Detailed Role Profiles

#### 1. `Role.DOCTOR` (Dental Surgeon & Administrator)
- **Account Creation:** Provisioned either via initial database seeding (`app/db/seed.py`) or created by an existing Doctor at `/staff/users`.
- **Authentication:** Supported via email/password (Argon2id) or Google Sign-In (when email matches `SEED_DOCTOR_EMAIL`).
- **Post-Login Destination:** `/staff/dashboard`.
- **Scope of Authority:** The effective superuser of the application. Full access to all clinical records, consultation notes, appointment status transitions (`COMPLETED`, `NO_SHOW`), treatment modifications, educational blog authoring and AI generation via DXGen, and internal staff user management.

#### 2. `Role.STAFF` (Reception & Front-Desk Coordinator)
- **Account Creation:** Provisioned by a Doctor via `/staff/users` (`POST /api/v1/users` with `role='STAFF'`) or initial seed.
- **Authentication:** Supported via email/password (Argon2id) or Google Sign-In (when email matches `SEED_STAFF_EMAIL`).
- **Post-Login Destination:** `/staff/dashboard`.
- **Scope of Authority:** Operational receptionist duties: viewing metric cards, triaging emergency visits, managing inbound leads, scheduling and rescheduling appointments, registering patients with family grouping, activating patient portal accounts, and logging communication notes. Prohibited from clinical treatment alterations, visit completions, blog management, and user administration.

#### 3. `Role.ADMIN` (Hard-Retired Architectural Role)
- **Status:** **RETIRED / UNSUPPORTED.**
- **Rationale:** During early architectural review, superuser administrative privileges were unified into `Role.DOCTOR` to reflect real-world clinical governance.
- **Enforcement:**
  - Login attempts for accounts with `role='ADMIN'` are explicitly trapped in [`auth_service.py#L23-L26`](file:///e:/proejcts/ssh%20dev/Kush-Dental-main/python_backend/app/services/auth_service.py#L23-L26) and rejected with HTTP `401 Unauthorized` (`ADMIN_LOGIN_UNSUPPORTED`).
  - User creation (`UserCreate` schema) and modification (`UserUpdate` schema) reject `'ADMIN'` as a permitted role.

#### 4. Patient Portal Accounts (`FamilyAccount` & `Patient` Profiles)
- **Status:** **ACTIVE DEDICATED AUTHENTICATION PLANE.**
- **Account Provisioning & Activation:** Patients cannot register publicly. Accounts are provisioned and activated exclusively by authorized staff or doctors during clinic intake or via `POST /api/v1/patient-portal/activate`.
- **Authentication:** Authenticated through `/portal/login` via either:
  1. Primary email & Argon2id password hash (`POST /api/v1/patient-portal/auth/login`).
  2. Google Sign-In (`POST /api/v1/patient-portal/auth/google`), requiring a cryptographically verified Google ID token whose verified email matches a pre-activated `FamilyAccount`.
- **Token Format & Cryptographic Separation:** Patient tokens carry claims `{"sub": "<familyAccountId>", "patientId": "<patientId>", "type": "PATIENT_PORTAL"}`. Staff authentication dependencies (`get_current_user`) explicitly reject tokens containing `type: "PATIENT_PORTAL"`. Similarly, patient dependencies (`get_current_patient_account`) explicitly reject staff/doctor tokens lacking `type: "PATIENT_PORTAL"`.
- **Family Membership & Profile Switching:** A single `FamilyAccount` can encompass multiple associated `Patient` records (e.g. self, spouse, dependents). Patients can switch their active context using `POST /api/v1/patient-portal/switch-profile/{patient_id}`, which validates ownership before issuing an updated JWT scoped to that profile.
- **Scope of Authority:** Restricted strictly to `/portal/*` and `/api/v1/patient-portal/*`. Can only read demographic details, past/upcoming appointments, and notifications associated with verified family members. All attempts to read or mutate records belonging to other families are rejected with HTTP 403/404.

#### 5. Public Visitors (External Unauthenticated Plane)
- **Status:** Unauthenticated public form submissions (`/book`, `/urgent-visit`).
- **Interaction:** Protected by Cloudflare Turnstile CAPTCHA, honeypot inputs, and IP rate limiting. Submissions are converted into `Lead`, `Contact`, and `OutboxEvent` records for internal staff triage. No session or system credentials are issued.

---

## 2. Role-Versus-Capability Matrix

The following matrix documents authorization across all functional capabilities of Kush Dental:

| Subsystem / Action | Public Visitor | Patient Portal Account | Staff (`Role.STAFF`) | Doctor (`Role.DOCTOR`) | Enforcement Layer & Evidence |
|:---|:---:|:---:|:---:|:---:|:---|
| **View Landing & Marketing Pages** | Allowed | Allowed | Allowed | Allowed | Public Routes ([`App.tsx#L147-L159`](file:///e:/proejcts/ssh%20dev/Kush-Dental-main/frontend/src/App.tsx#L147-L159)) |
| **Submit Public Booking Request** | Allowed (Turnstile) | Allowed | Allowed | Allowed | `POST /api/v1/public/bookings` |
| **Submit Urgent Triage Visit** | Allowed (Turnstile) | Allowed | Allowed | Allowed | `POST /api/v1/public/urgent-visits` |
| **Read Public Blog Articles** | Allowed | Allowed | Allowed | Allowed | `GET /api/v1/blog`, `GET /api/v1/blog/{slug}` |
| **Access Patient Portal (`/portal`)** | **Denied** (Redirect) | **Allowed** | **Denied** (Staff Plane) | **Denied** (Staff Plane) | `PortalProtectedRoute` & `get_current_patient_account` |
| **View Own Family Appointments** | **Denied** | **Allowed** (Family Only) | Allowed (Clinic-wide) | Allowed (Clinic-wide) | `GET /api/v1/patient-portal/appointments` |
| **Switch Active Family Profile** | **Denied** | **Allowed** (Verified) | N/A | N/A | `POST /api/v1/patient-portal/switch-profile/{id}` |
| **View Own Profile Notifications** | **Denied** | **Allowed** (Active Profile) | Allowed (Clinic-wide) | Allowed (Clinic-wide) | `GET /api/v1/patient-portal/notifications` |
| **Access Staff Portal (`/staff`)** | **Denied** (Redirect) | **PROHIBITED (401)** | Allowed | Allowed | `ProtectedRoute allowedRoles={['DOCTOR', 'STAFF']}` & `get_current_user` |
| **View Dashboard Metrics** | **Denied** | **PROHIBITED (401)** | Allowed (Clinic-wide) | Allowed (Clinic-wide) | `GET /api/v1/dashboard/metrics` |
| **Search Clinic Data (Cmd+K)** | **Denied** | **PROHIBITED (401)** | Allowed | Allowed | `GET /api/v1/search` |
| **View Inbound Leads & Triage Queue** | **Denied** | **PROHIBITED (401)** | Allowed | Allowed | `GET /api/v1/leads`, `GET /api/v1/contacts` |
| **Qualify Lead (Positive/Negative)** | **Denied** | **PROHIBITED (401)** | Allowed | Allowed | `PATCH /api/v1/leads/{id}` |
| **Create / Reschedule Appointment** | **Denied** | **PROHIBITED (401)** | Allowed | Allowed | `POST /api/v1/appointments`, `PATCH /api/v1/appointments/{id}` |
| **Modify Clinical Treatment Description**| **Denied** | **PROHIBITED (401)** | **PROHIBITED (403)** | Allowed | Backend Check: [`appointments.py#L97-L98`](file:///e:/proejcts/ssh%20dev/Kush-Dental-main/python_backend/app/api/v1/appointments.py#L97-L98) |
| **Mark Appointment COMPLETED** | **Denied** | **PROHIBITED (401)** | **PROHIBITED (403)** | Allowed | Backend Check: [`appointments.py#L166-L169`](file:///e:/proejcts/ssh%20dev/Kush-Dental-main/python_backend/app/api/v1/appointments.py#L166-L169) |
| **Mark Appointment NO_SHOW** | **Denied** | **PROHIBITED (401)** | **PROHIBITED (403)** | Allowed | Backend Check: [`appointments.py#L166-L169`](file:///e:/proejcts/ssh%20dev/Kush-Dental-main/python_backend/app/api/v1/appointments.py#L166-L169) |
| **Add Internal Appointment Note** | **Denied** | **PROHIBITED (401)** | Allowed (Staff note) | Allowed (Doctor note) | `POST /api/v1/appointments/{id}/notes` |
| **Convert Guest Booking to Patient** | **Denied** | **PROHIBITED (401)** | Allowed | Allowed | `POST /api/v1/appointments/{id}/convert` |
| **Create Patient & Family Group** | **Denied** | **PROHIBITED (401)** | Allowed | Allowed | `POST /api/v1/patients` |
| **Edit Patient Demographics** | **Denied** | **PROHIBITED (401)** | Allowed | Allowed | `PATCH /api/v1/patients/{id}` |
| **Activate Patient Portal Account** | **Denied** | **PROHIBITED (401)** | Allowed | Allowed | `POST /api/v1/patient-portal/activate` |
| **Access User Management (`/staff/users`)**| **Denied** | **PROHIBITED (401)** | **PROHIBITED (403)** | Allowed | `require_roles([Role.DOCTOR])` in [`users.py#L24`](file:///e:/proejcts/ssh%20dev/Kush-Dental-main/python_backend/app/api/v1/users.py#L24) |
| **Create Doctor or Staff Account** | **Denied** | **PROHIBITED (401)** | **PROHIBITED (403)** | Allowed | `POST /api/v1/users` (DOCTOR only) |
| **Author / Edit Blog Articles** | **Denied** | **PROHIBITED (401)** | **PROHIBITED (403)** | Allowed | `require_roles([Role.DOCTOR])` in [`blog.py#L52`](file:///e:/proejcts/ssh%20dev/Kush-Dental-main/python_backend/app/api/v1/blog.py#L52) |
| **Generate Blog Post via DXGen AI** | **Denied** | **PROHIBITED (401)** | **PROHIBITED (403)** | Allowed | `POST /api/v1/dxgen/generate` (DOCTOR only) |
| **Upload Blog Cover Images** | **Denied** | **PROHIBITED (401)** | **PROHIBITED (403)** | Allowed | `POST /api/v1/media/upload` (DOCTOR only) |
| **Execute Manual Record Deletions** | **Denied** | **PROHIBITED (401)** | **PROHIBITED (403)** | Gated behind flag | Requires `ENABLE_MANUAL_DELETE=true` |

---

## 3. Negative Authorization & Edge Case Handling

The system strictly adheres to the principle of "fail closed" across all negative authorization scenarios:

1. **Unauthenticated Access to `/staff/*` or `/portal/*`:**
   - Staff routes: Evaluated by `ProtectedRoute.tsx`. If no valid `accessToken` exists in memory and background token refresh fails, the user is redirected to `/staff/login`.
   - Portal routes: Evaluated by `PortalProtectedRoute.tsx`. If no valid `patient_access_token` exists, the user is redirected to `/portal/login`.
2. **Cross-Plane Token Rejection:**
   - **Patient Token on Staff Endpoints:** Handled in [`python_backend/app/api/dependencies.py`](file:///e:/proejcts/ssh%20dev/Kush-Dental-main/python_backend/app/api/dependencies.py). The `get_current_user` dependency detects tokens containing `type: "PATIENT_PORTAL"` and immediately rejects them with HTTP `401 Unauthorized` before performing any database query or user lookup.
   - **Staff Token on Patient Portal:** Handled in [`python_backend/app/api/patient_dependencies.py`](file:///e:/proejcts/ssh%20dev/Kush-Dental-main/python_backend/app/api/patient_dependencies.py). The `get_current_patient_account` dependency requires `type == "PATIENT_PORTAL"`. Staff tokens lack this claim and are rejected with HTTP `401 Unauthorized`.
3. **BOLA/IDOR Protection Across Family Accounts:**
   - Patient A cannot view or manipulate Patient B's data by substituting IDs in query parameters or request bodies.
   - Profile switching (`POST /api/v1/patient-portal/switch-profile/{patient_id}`) verifies that the requested `patient_id` belongs to the authenticated `FamilyAccount`. Cross-family switching attempts are rejected with HTTP `403 Forbidden`.
   - Notification retrieval strictly scopes results to the active profile's `patientId` associated with the verified account.
4. **Staff Attempting to Access `/staff/users` or `/staff/blog`:**
   - Frontend: `ProtectedRoute allowedRoles={['DOCTOR']}` intercepts the route and redirects to `/staff/dashboard`.
   - Backend: If a compromised or malicious client bypasses the frontend and directly issues `GET /api/v1/users`, `require_roles([Role.DOCTOR])` rejects the call with HTTP `403 Forbidden` (`{"detail": "Not enough permissions"}`).
5. **Staff Attempting to Mark Appointment `COMPLETED`:**
   - Handled in [`python_backend/app/api/v1/appointments.py#L166-L169`](file:///e:/proejcts/ssh%20dev/Kush-Dental-main/python_backend/app/api/v1/appointments.py#L166-L169). The backend checks `current_user.role == Role.STAFF` and explicitly raises HTTP `403 Forbidden` ("Staff cannot transition to COMPLETED or NO_SHOW").
6. **Staff Attempting to Modify Clinical Treatment:**
   - Handled in [`python_backend/app/api/v1/appointments.py#L97-L98`](file:///e:/proejcts/ssh%20dev/Kush-Dental-main/python_backend/app/api/v1/appointments.py#L97-L98). If `apt_update.treatment is not None`, the backend raises HTTP `403 Forbidden` ("Staff cannot modify treatment").
7. **Google Authentication Security (Staff vs Patient):**
   - **Staff Google Login:** [`auth_service.py`](file:///e:/proejcts/ssh%20dev/Kush-Dental-main/python_backend/app/services/auth_service.py) checks verified Google email against `SEED_STAFF_EMAIL` and `SEED_DOCTOR_EMAIL`. Unauthorized emails are rejected with HTTP `403 Forbidden`.
   - **Patient Google Login:** [`patient_portal_service.py`](file:///e:/proejcts/ssh%20dev/Kush-Dental-main/python_backend/app/services/patient_portal_service.py) verifies the Google ID token and checks if an existing, activated `FamilyAccount` matches the verified email. Unactivated or unregistered Google accounts are rejected with HTTP `403 Forbidden`. No public self-registration is permitted.
8. **Deactivated or Soft-Deleted Account:**
   - Staff/Doctor: If a user has `deletedAt IS NOT NULL`, both password and Google authentication reject the attempt with HTTP `403 Forbidden` ("Account is deactivated").
   - Patient: If `FamilyAccount.isActive == False`, login and session verification return HTTP `401 Unauthorized` ("Account not found or deactivated").
9. **Role & Claim Tampering Protection:**
   - Role claims in staff tokens and account/patient claims in patient tokens are cryptographically signed using `JWT_SECRET` with HMAC-SHA256. Client requests cannot tamper with claims without invalidating the cryptographic signature.

---

## 4. Permission Enforcement Mechanics

```mermaid
sequenceDiagram
    autonumber
    actor StaffUser as Staff User (Role.STAFF)
    participant Client as React SPA (apiClient)
    participant Dep as require_roles([DOCTOR])
    participant Endpoint as User Admin Endpoint (/api/v1/users)

    StaffUser->>Client: Attempt navigation or API call to /api/v1/users
    Client->>Endpoint: GET /api/v1/users (Authorization: Bearer <staff_jwt>)
    Endpoint->>Dep: Execute Dependency Check
    Note over Dep: Current User Role = STAFF<br/>Required Roles = [DOCTOR]
    Dep->>Dep: Log Security Warning ("Failed authorization attempt")
    Dep-->>Client: HTTP 403 Forbidden ("Not enough permissions")
    Client-->>StaffUser: Display Error Banner / Toast
```
