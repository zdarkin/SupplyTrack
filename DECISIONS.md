# SupplyTrack Shared Decision Log

Use this file as shared team memory across workstations. Whenever a collaborator and their AI agree on an architectural, terminology, schema, or manuscript convention change, append a short dated entry here and push it to GitHub.

---

## 2026-12-06: Shared AI Memory & Workflow A for Manuscript Collaboration
- **Decision:** Adopted Workflow A (native Google Doc + `gdocs` targeted edits) for collaborative manuscript editing to support both manual team edits and AI edits without overwriting `.docx` binaries.
- **Shared AI Context:** Moved `humanizer` skill into `.agents/skills/humanizer/` and added `.agents/rules/manuscript-conventions.md` with a Canonical Acronym First-Mention Ledger locking Chapter 1 as the single definition site for recurring acronyms.
- **Status (Completed):** Converted `SupplyTrack - Paper.docx` to native Google Doc `SupplyTrack - Paper` (File ID: `1I0KXXrCj8owMioMajDXDMoueX-jmlMxCB44uhBR8Ckw`) in `CAPSTONE 1`, and updated `AGENTS.md` to reference it.
- **UI System Decision:** Adopted `shadcn/ui` and `shadcn/ui` Blocks on top of Next.js 14 and Tailwind CSS. Figma prototype reference: `https://www.figma.com/design/uNcn0w8ZHcGiEwBeb1HxsP/SupplyTrack-Prototype?node-id=0-1`. Student mobile screens need light cleanup; CSR Custodian (Admin) desktop screens require a full redesign to eliminate generic AI dashboard patterns.

## 2026-12-06 (Update 2): Auto-Sync Hook, Palette Separation & Figma v2 Screens
- **Auto-Sync Collaboration:** Added `.agents/hooks.json` (`SessionStart` running `git -C .. pull --ff-only --autostash`) and `TEAM_SETUP.md` so collaborators do not need to run `git pull` manually before sessions.
- **Palette Separation:** Preserved minimalist monochrome zinc/slate (`#18181B`, `#27272A`, `#52525B`, `#F4F4F5`, `#FFFFFF`) exclusively for the thesis manuscript and figures. Defined the live web app UI palette in `.agents/rules/ui-design.md` using `shadcn/ui` neutral zinc/slate surfaces with HTU Clinical Blue (`#006CA7` / `#0070A8` / `#005C8A`) derived from the Student mobile screens.
- **Figma v2 Design Inspiration:** Added a new Figma page `"v2: Admin Overhaul & Clinical Instructor (shadcn/ui)"` containing 8 redesigned CSR Custodian desktop screens and 3 Clinical Instructor mobile screens as visual inspiration (not a 100% pixel-locked spec) for implementation.

## 2026-12-06 (Update 3): Throttled PreInvocation Sync & Chapter Ownership
- **Throttled Auto-Sync:** Switched `.agents/hooks.json` from `SessionStart` to a `PreInvocation` hook with a 180-second cooldown stamp (`.git/.agy-last-sync`) so resumed chats also stay synced without slowing down multi-step turns.
- **Chapter Ownership:** Updated `.agents/rules/manuscript-conventions.md` assignments to Chapter 1: Guache, Chapter 2: Wong, Chapter 3: Akalani.

## 2026-12-07: Step 0 Web App Foundation & Canonical sync_audit_logs Schema
- **Web App Scaffold:** Initialized `web/` with Next.js 14 (App Router, TypeScript, Tailwind CSS v3), `shadcn/ui` using HTU Clinical Blue (`#006CA7`) and cool-gray canvas (`#DCDFE4`) theme tokens, Drizzle ORM (`mysql2` + `drizzle-kit`), and shared Zod validation schemas.
- **Canonical `sync_audit_logs` Schema:** Locked `sync_audit_logs` to the 6 columns defined in `AGENTS.md` and Figure 3.8 ERD (`id`, `admin_id`, `client_mutation_id`, `action_type`, `processed_at`, `sync_status`) and removed `payload_json` from the live Google Doc `SupplyTrack - Paper` and local manuscript caches.
- **Separated Curriculum Vitae & Excluded Front-Matter Lists:** Removed the Table of Contents and Lists (Tables/Figures/Appendices) from `SupplyTrack - Paper` until the paper is complete, and moved the proponents' Curriculum Vitae into a standalone native Google Doc `Curriculum Vitae` (`1Mv_TvCHgID9vrwin7CQvVuPOCys1UelHN4HYEAjznc8`) in `CAPSTONE 1`.

## 2026-12-07 (Update 2): Web App Slices 1 to 3, SHA-1 Migration & Production Hosting
- **Implemented Web App Slices 1 to 3 (`web/`):**
  - **Slice 1 (`8f653d3`):** Implemented session authentication (`bcrypt` + signed cookies), role middleware, and CSR Custodian master data CRUD (inventory, academic terms, clinical procedures, and Clinical Instructor accounts).
  - **Slice 2 (`0b87608`):** Implemented term-aware student and Clinical Instructor online reservations, two-tier CI/CSR approval with remarks, and notifications.
  - **Slice 3 (`b873916`, `60a0aaa`):** Implemented counter borrower-QR checkout, walk-in borrower releases, return condition inspection, clearance holds with overdue freeze opt-out, and accessibility polish.
- **GitHub SHA-256 to SHA-1 Migration:** Migrated `zdarkin/SupplyTrack` from SHA-256 to standard SHA-1 object format (preserving all 13 commits) because Vercel's build container cloner rejects SHA-256 repositories. Collaborators who cloned the earlier SHA-256 repository must re-clone once.
- **Production Hosting & Managed Database:** Linked `web/` to Vercel project `supplytrack` (Root Directory: `web`, Deployment Protection disabled for open user testing), live at `https://supplytrack-kappa.vercel.app`, backed by TiDB Cloud MySQL with `DATABASE_URL` and `SESSION_SECRET` configured as encrypted Vercel environment variables.
- **UX Microcopy & Display Rules:** Added Section 5 ("UX Microcopy and Display Rules") to `.agents/rules/ui-design.md` banning backend jargon, raw schema keys, unformatted booleans/enums/nulls/timestamps, and raw HTTP error codes in the UI, and standardizing SupplyTrack domain vocabulary from the thesis.
- **Slice 4 (Stock Data Analysis & Reporting):** Implemented Simple Exponential Smoothing (SES) shortage forecasting combined with upcoming 7-day reservations (`web/src/lib/analytics.ts`), peak borrowing hours/days distributions, equipment demand ranking (most borrowed vs. idle), wear-and-tear damage rate and calibration tracking, daily operational briefings, CSV export (`/api/admin/analytics/export`), and a printable Dean procurement report (`/admin/analytics`). Added `web/src/db/seed-analytics.ts` for realistic historical borrowing data.
- **Slice 5 (Offline Administrative PWA):** Added PWA manifest (`web/public/manifest.json`), Service Worker (`web/public/sw.js`), 6-store IndexedDB `SupplyTrack_Offline_DB` client engine (`web/src/lib/offline-db.ts`), offline snapshot & FIFO idempotent sync APIs (`/api/admin/offline/snapshot`, `/api/admin/sync`) writing to the canonical 6-column `sync_audit_logs` table, automatic reconnection sync (`OfflineSyncProvider`), offline counter checkout & return inspection fallbacks, and the `/admin/sync` dashboard.
- **SES Calibration & Production Readiness Polish:** Extracted SES math into `web/src/lib/ses.ts` with default `α = 0.30` and unit tests (`web/src/lib/ses.test.ts`), switched inventory photo uploads to `@vercel/blob` when `BLOB_READ_WRITE_TOKEN` is configured (with safe local fallback), and added Resend email delivery support (`RESEND_API_KEY` / `EMAIL_FROM`) in `web/src/lib/notifications.ts`.
- **Git Branching & Vercel Preview Workflow (`dev` vs. `main`):** Reconnected `zdarkin/SupplyTrack` on Vercel (`supplytrack`, `prj_LLIr5arTcuiWFKM46llwapM76vCn`) and disabled `enableAffectedProjectsDeployments` so GitHub pushes auto-deploy reliably. Created the `dev` branch for all active development and Vercel Preview deployments (`https://supplytrack-git-dev-supply-track.vercel.app`), reserving `main` strictly for approved Production releases via Pull Request.
