# Kush Dental — UI Changes & Edited Files Log

**Generated:** 2026-11-30  
**Scope:** Public Website UI/Mobile Polish, Staff Portal UI/Dropdown/Hover Fixes, Scroll & Performance Optimizations

---

## 1. Public Website — Hero, Header & Initial Load Experience

### Files Edited
- `frontend/index.html`
- `frontend/src/components/ui/PageLoader.tsx`
- `frontend/src/components/hero/Hero.tsx`
- `frontend/src/components/layout/Header.tsx`
- `frontend/src/components/portal/PatientProfileMenu.tsx`

### UI & Performance Changes
- **Immediate Hero & Header Paint:** Removed `isLoaded` / `opacity: 0` fade-in delays from `Hero.tsx` (clinic background, diagonal backdrop, doctor cutout, `<h1>` headline, CTA, review pill, and 3 stat cards) and `Header.tsx` (`y: -30, opacity: 0` entry), so above-the-fold content renders immediately at `opacity: 1`.
- **Hero Layout & Copy:** Updated `Hero.tsx` with a single-line `SEND INQUIRY` button (`whitespace-nowrap`), concise subtitle, and compact 3-column stat cards (`15+ Yrs Exp.`, `12k+ Smiles`, `100% Gentle Care`).
- **Header Alignment:** Centered the desktop navigation pill using balanced `lg:flex-1` left and right containers and standardized right-side control heights (`h-10`) across `Header.tsx` and `PatientProfileMenu.tsx`.
- **Preloader & Asset Preload:** Added `<link rel="preload" as="image" type="image/webp" href="/images/doctor-hero.webp" fetchpriority="high">` in `frontend/index.html`, set `window.KUSH_LOADER_MIN_DURATION_MS = 0` (fixing the `0 || 1500` fallback), removed the `250ms` hold delay, and scoped `PageLoader.tsx` auth gating to `/staff` and `/book` only so public pages render immediately.

---

## 2. Public Website — Homepage Sections & Visual Assets

### Files Edited / Added
- `frontend/src/pages/Home.tsx`
- `frontend/src/components/about/AboutSection.tsx`
- `frontend/src/components/why/WhyClinic.tsx`
- `frontend/src/components/solutions/ClinicalSolutions.tsx`
- `frontend/src/components/treatments/TreatmentCollection.tsx`
- `frontend/src/components/precision/PrecisionSection.tsx`
- `frontend/src/components/transformations/BeforeAfterSlider.tsx`
- `frontend/public/images/transformations/case2-after.webp` *(replaced)*
- `frontend/public/images/transformations/case4-before.webp` *(added)*
- `frontend/public/images/transformations/case4-after.webp` *(added)*
- `frontend/src/components/journal/JournalInsights.tsx`
- `frontend/src/components/appointment/AppointmentForm.tsx`
- `frontend/src/components/appointment/InteractiveClinicMap.tsx`
- `frontend/src/components/appointment/FinalCTA.tsx`

### UI & Layout Changes
- **Homepage Code-Splitting:** Converted below-the-fold sections in `Home.tsx` (`WhyClinic` through `FinalCTA`) to `React.lazy` chunks, with lower-half sections (`BeforeAfterSlider` through `FinalCTA`) deferred via `IntersectionObserver` (`rootMargin: '900px 0px'`) and eager hash support (`/#contact`).
- **About & Why Clinic:** Compacted mobile feature cards into horizontal layouts (`AboutSection.tsx`), updated `WhyClinic.tsx` to `grid-cols-2 lg:grid-cols-12` with bottom-aligned pills (`mt-auto`) and concise copy.
- **Clinical Solutions & Treatments:** Switched `ClinicalSolutions.tsx` to `service.desc`, compacted mobile media (`h-40 sm:h-auto sm:aspect-[16/10]`) with 2 tags on mobile, and changed `TreatmentCollection.tsx` expanded panel width from `max-w-3xl` to `w-full`.
- **Precision Section:** Updated to `grid-cols-2 lg:grid-cols-4`, shortened copy, and refined the assurance banner.
- **Smile Transformations:** Added a 4th case (`case4-before.webp`, `case4-after.webp`), replaced `case2-after.webp` (`1024x1024` WebP), and updated `BeforeAfterSlider.tsx` to `grid-cols-2 xl:grid-cols-4` with `justify-start h-full`.
- **Journal Insights:** Compacted the lead card, added a horizontal snap-scroll mobile carousel for secondary/filtered posts, and centered the bottom archive banner.
- **Appointment Form, Map & Final CTA:** Organized Email/Phone and Contact/Email into 2-column mobile rows, shortened consent labels, set mobile map height to `min-h-[220px]`, removed the overlapping top-left pin badge in `InteractiveClinicMap.tsx`, shortened button label to `Get Directions`, and compacted mobile `FinalCTA.tsx` buttons.

---

## 3. Public Subpages — Services, About & Blog

### Files Edited
- `frontend/src/components/services/ServicesGrid.tsx`
- `frontend/src/components/services/ServicesApproach.tsx`
- `frontend/src/pages/ServiceDetail.tsx`
- `frontend/src/components/about/AboutStandard.tsx`
- `frontend/src/components/about/AboutGallery.tsx`
- `frontend/src/components/journal/BlogList.tsx`
- `frontend/src/components/journal/EditorialStandards.tsx`

### UI & Layout Changes
- **Services & Detail Pages:** Uniform 2-column mobile grid with `object-[center_35%]` framing and side-by-side action buttons (`ServicesGrid.tsx`, `ServicesApproach.tsx`), plus swipeable Related Treatments with `items-stretch` on `ServiceDetail.tsx`.
- **About Page:** Compacted Featured Certificate, added a swipeable 3-card row, centered credential badges, positioned modal `X` top-right with dark counter pill and 2-column date/credential layout (`AboutStandard.tsx`), and updated `AboutGallery.tsx` with wrapped filter pills and a 1 featured + 2-up swipeable mobile row.
- **Blog Archive & Standards:** Implemented horizontal swipeable mobile blog cards with `/images/blog/blog1.webp` `onError` fallback (removing negative `-mx-4` overflow) in `BlogList.tsx` and horizontal mobile rows in `EditorialStandards.tsx`.

---

## 4. Staff Portal — Layout, Dropdowns, Contrast & Hover States

### Files Edited / Added
- `frontend/src/components/layout/PortalLayout.tsx`
- `frontend/src/pages/staff/Dashboard.tsx`
- `frontend/src/components/layout/GlobalSearch.tsx`
- `frontend/src/components/layout/ProfileDropdown.tsx`
- `frontend/src/components/ui/PortalSelect.tsx` *(added)*
- `frontend/src/pages/staff/appointments/AppointmentForm.tsx`
- `frontend/src/components/journal/AIGenerationModal.tsx`
- `frontend/src/components/journal/RichTextEditor.tsx`
- `frontend/src/pages/staff/BlogList.tsx`
- `frontend/src/index.css`

### UI & Layout Changes
- **Portal Shell & Scroll Containment:** Fixed mobile staff header alignment, locked viewport shell (`h-screen h-dvh overflow-hidden`) with `data-lenis-prevent` on `<main>` and `<nav>` in `PortalLayout.tsx`, and refined `Dashboard.tsx` scroll behavior.
- **Search & Profile Dropdown:** Excluded `.global-search-input` from `.portal-neumorphic input` rules in `index.css` and `GlobalSearch.tsx`, and fixed the divider and inline chevron alignment in `ProfileDropdown.tsx`.
- **Custom Portal Dropdowns & Editor Contrast:** Created `PortalSelect.tsx` to replace native `<select>` menus across `appointments/AppointmentForm.tsx` and `AIGenerationModal.tsx`; fixed `Format Text` button and keyword chip contrast in `AIGenerationModal.tsx` and `RichTextEditor.tsx` (and restored the missing `ChevronDown` import).
- **Blog Status Filter Tabs (`BlogList.tsx` & `index.css`):**
  - Replaced the pale yellow inactive hover state (`#FAF3E0` bg, `#E5AD16` border, translucent yellow badge) with a crisp white lift (`#FFFFFF`), warm stone border (`#C4B29C`), subtle shadow (`0 2px 8px rgba(20, 21, 24, 0.06)`), `#141518` label text, and `#E5DDD0` count badge.
  - Added `pt-1.5 pb-3 px-1.5 -mx-1.5` to the `overflow-x-auto` tablist container in `frontend/src/pages/staff/BlogList.tsx` so the 4px gold focus ring (`ring-offset-2` + `ring-2`) is never clipped at the top or sides.

---

## 5. Scroll & Reflow Stability

### Files Edited
- `frontend/src/hooks/useGsap.ts`
- `frontend/src/components/ui/SmoothScroll.tsx`

### Changes
- **Scroll Flicker & Forced Reflow Fix (`useGsap.ts`):** Pre-hides only below-the-fold `.reveal-up` / `.img-reveal-anim` / `.line-draw` elements using `gsap.to` instead of `fromTo`, and batches all `getBoundingClientRect()` DOM reads inside `requestAnimationFrame` before performing any GSAP DOM writes.
- **ResizeObserver Debounce (`SmoothScroll.tsx`):** Debounced `document.body` `ResizeObserver` callbacks (`160ms` + `requestAnimationFrame`) and skipped unchanged/initial height observations to prevent forced reflow storms during image and section hydration.
