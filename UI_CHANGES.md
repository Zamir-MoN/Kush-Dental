# UI Changes Summary


---

### 1. Header & Navigation UI
- `frontend/src/components/layout/Header.tsx`
  - Floating navbar styling (`rounded-full` pill geometry).
  - Responsive spacing and mobile alignment.
- `frontend/src/components/ui/StaggeredMenu.tsx`
  - Mobile drawer typography, padding, and text truncation fixes.

---

### 2. Patient Portal & Modals
- `frontend/src/components/portal/PatientNotificationBell.tsx`
  - Notification panel positioning fixed on mobile (`fixed inset-x-3`).
- `frontend/src/components/portal/PatientProfileMenu.tsx`
  - Profile menu positioning fixed on mobile (`fixed inset-x-3`).
- `frontend/src/components/portal/ProfileSelectionModal.tsx`
  - Smooth scrolling fixes inside modal (`custom-scrollbar`, `data-lenis-prevent`).
  - Added background scroll lock (freezes document body and pauses Lenis while modal is open).

---

### 3. Custom Dropdowns & Scrollbars
- `frontend/src/components/ui/CustomSelect.tsx`
  - Custom luxury select dropdown replacing native browser elements.
  - Smooth scrolling with `data-lenis-prevent` and `overscroll-contain`.
- `frontend/src/index.css`
  - Custom sleek scrollbar styles (`.custom-scrollbar`).
  - Removal of default browser scrollbar arrows (`::-webkit-scrollbar-button`).

---

### 4. Staff Portal & Dashboard UI
- `frontend/src/pages/staff/Dashboard.tsx`
  - **Completed** donut ring & legend indicator color changed to blue (`#38BDF8` → `#0284C7`).
  - **Weekly Appointments** chart bars, glow, and tooltip dot changed to light green (`#10B981` → `#34D399`).
- `frontend/src/pages/staff/Users.tsx`
  - Edit User modal theme alignment (removed purple/glowing styles, matched warm ivory palette).
  - Modal layout and dropdown positioning fixes.
- `frontend/src/pages/staff/appointments/AppointmentList.tsx`
  - Integrated `CustomSelect` for status and doctor filter dropdowns.

---

### 5. Marketing & Content Pages
- `frontend/src/components/about/AboutHero.tsx`
  - Mobile redesign of the doctor portrait and clinic facilities gallery.
- `frontend/vite.config.ts`
  - Dev server proxy configuration to prevent "Invalid Origin" issues.

