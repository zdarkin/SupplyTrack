---
name: ux-qa
description: >-
  Run a full or targeted SupplyTrack UX, accessibility, selector-searchability,
  information-density, microcopy, and offline PWA QA audit across CSR Custodian,
  Clinical Instructor, and Nursing Student portals using Chrome DevTools MCP
  and .agents/rules/ui-design.md.
---

# SupplyTrack UX QA Agent Runbook

Use this skill to run a repeatable UX, UI, accessibility, and workflow QA audit on SupplyTrack (`web/`).

## Core Principles

1. **Searchable Selectors by Default:** Every dynamic selector (equipment, clinical procedures, instructors, walk-ins, analytics apparatus) must support live search/type-ahead. Short fixed lists (2 to 5 static options such as Year Level, Trimester, or Lookback presets) do not need search.
2. **Low-Cognitive-Load Selection Cards:** When users choose a bundle or apparatus, display 1 to 2 high-signal fields (such as Name and Availability or Item Count). Keep secondary codes, descriptions, or breakdowns inside detail drawers or conditional warning states.
3. **Design System & Domain Fidelity:** Enforce `.agents/rules/ui-design.md` (HTU Clinical Blue `#006CA7` / `#0070A8` / `#005C8A`, `#DCDFE4` canvas, `tabular-nums`, zero `"loan"` terminology, zero backend jargon, zero em/en dashes, WCAG AA contrast >= 4.5:1, and mobile tap targets >= 44px).
4. **Isolated Multi-Role Browser Contexts:** Always open separate `isolatedContext` tabs (`public`, `csr`, `student`, `ci`) in Chrome DevTools MCP so `SESSION_COOKIE_NAME` cookies never overwrite each other.

## 6-Move Audit Procedure

### Move 0: Preflight & Static Code Scan
1. Run `npm run typecheck` and `npm test` in `web/`.
2. Start `npm run dev` (or target the Vercel `dev` preview URL).
3. Scan `web/src/app/**` and `web/src/components/**` for:
   - Unsearchable dynamic `<select>` controls or unsearchable long item lists.
   - Option rows or cards displaying 3+ competing metadata fields.
   - Banned `"loan"` wording, raw enum/schema strings, em/en dashes, broken Tailwind classes, missing `tabular-nums`, unnamed icon buttons, or missing empty/loading/error states.

### Move 1: Public Entry & Auth Portals (`isolatedContext: "public"`)
- Routes: `/` (`1440x900`), `/login` (`390x844`), `/signup` (`390x844`), `/admin/login` (`1440x900`).
- Run `lighthouse_audit` (accessibility), `list_console_messages(types: ["issue", "error"])`, keyboard `Tab` focus checks, `.st-field :user-invalid` checks, and cross-portal auth boundary checks.

### Move 2: CSR Custodian Shell, Terms & Inventory (`isolatedContext: "csr"`)
- Sign in as `CSR-2026-001` (`SupplyTrack2026!`).
- Check `/admin` at `1440x900`, `1024x768` (verify rightmost Status and Actions columns are not clipped), and `390x844` (mobile sidebar trigger).
- Inspect `/admin/terms-procedures` (verify active term dates cover today and active trimester matches seeded procedures) and `/admin/inventory` (ledger filters, SKU `tabular-nums`, and Add/Edit sheet focus).

### Move 3: Nursing Student Mobile Journey (`isolatedContext: "student"`, `390x844`)
- Sign in as `BSN-26-0101` (`SupplyTrack2026!`).
- Run mobile `lighthouse_audit`, verify bottom nav clearance, tap target sizes (`>= 44px`), empty search states, bundle/item card density, Booking Sheet fit (zero horizontal clipping), and submit one test reservation.

### Move 4: Clinical Instructor Mobile Journey (`isolatedContext: "ci"`, `390x844` & `768x1024`)
- Sign in as `CI-2026-001` (`SupplyTrack2026!`).
- Inspect `NotificationBell`, Endorsement Sheet fit and button labels, endorse the test reservation, and audit `Class Request` (both Procedure Bundle and Individual Items searchability).

### Move 5: CSR Counter Operations, Analytics & Offline PWA (`isolatedContext: "csr"`, `1440x900`)
- `/admin/reservations`: Approve the test reservation and verify stock check copy.
- `/admin/checkout`: Test tampered QR rejection copy (`SUPPLYTRACK:USER:BSN-26-0101:invalidtamperedhex`), verify bundle and apparatus searchable selectors, and complete checkout.
- `/admin/returns`: Verify embedded `QrScannerPanel`, inspect return condition grid fit, and complete the return to restore inventory cleanly.
- `/admin/analytics`: Verify searchable apparatus selector, SES controls, Recharts rendering, and `print:hidden` sidebar spacer for the Dean Procurement Report.
- `/admin/sync`: Inspect `SupplyTrack_Offline_DB` 6 IndexedDB stores, toggle `emulate(networkConditions: "Offline")`, confirm offline badge and zero console errors, then restore Online.

### Move 6: Triage & Report
- Classify findings into P0 (Blocker), P1 (Major UX/WCAG), P2 (Design/Microcopy), and P3 (Polish) with exact `file:line` references and screenshots.
