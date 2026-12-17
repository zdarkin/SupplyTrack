# AGENTS.md — SupplyTrack Project Context & AI Instructions

## 0. Rule of Precedence & Contradiction Alert Protocol
- **Architectural Precedence:** The specifications defined in this document (`AGENTS.md`) represent the agreed-upon system architecture and take precedence during development, design, and planning.
- **Manuscript Source of Truth (Google Drive, Workflow A):** To support real-time manual and AI collaboration, the primary manuscript is the native Google Doc `SupplyTrack - Paper` (File ID: `1I0KXXrCj8owMioMajDXDMoueX-jmlMxCB44uhBR8Ckw`, `https://docs.google.com/document/d/1I0KXXrCj8owMioMajDXDMoueX-jmlMxCB44uhBR8Ckw/edit`) inside Google Drive folder **CAPSTONE 1** (`https://drive.google.com/drive/folders/1RmAV4LPv6gjSDtUqac0FJN1iRp5vpOmf`). Always edit this live native Google Doc in-place using targeted `gdocs` skill operations (`replace-text`, `insert-text`, comments) rather than downloading a `.docx` binary and re-uploading the whole file, which overwrites teammates' concurrent edits. Local `./SupplyTrack - FINAL.docx`, `./SupplyTrack - Paper.docx`, and `./Prompt/SupplyTrack.md` are read-only caches only.
- **Shared AI Memory & Team Sync:** Shared rules, skills, lifecycle hooks, and decisions live in Git under `AGENTS.md`, `.agents/rules/manuscript-conventions.md`, `.agents/rules/ui-design.md`, `.agents/skills/`, `.agents/hooks.json`, and `DECISIONS.md`. The throttled `PreInvocation` hook in `.agents/hooks.json` automatically pulls updates (at most once every 3 minutes) in both new and resumed chats so collaborators do not need to run `git pull` manually every session (see `TEAM_SETUP.md`). Log any new architectural or manuscript conventions in `DECISIONS.md` and push to GitHub.
- **Git Branching & Vercel Environments (`dev` vs. `main`):** Active development happens exclusively on the `dev` branch (or short-lived feature branches merged into `dev`), which automatically deploys to Vercel **Preview** (`https://supplytrack-git-dev-supply-track.vercel.app`). Never commit or push work-in-progress changes directly to `main`. The `main` branch is reserved strictly for approved **Production** releases merged via Pull Request after testing on `dev`.
- **Contradiction Alert Protocol:** If any discrepancy or contradiction arises between these architectural instructions and the contents written in the Google Drive manuscript (mirrored locally as `SupplyTrack - FINAL.docx`) or `Prompt/SupplyTrack.md` (for example, equipment QR code tags vs. borrower-only QR codes, database engine differences, or framework details), the AI **must explicitly notify the user** of the conflict in chat and ask for confirmation before proceeding, allowing the user to decide on resolution.
- **Targeted Manuscript Inspection (Default):** Always inspect only the target section, table, figure, or paragraph range rather than reading, converting, or dumping the entire manuscript. Prefer `gdocs` targeted reads/edits on the live Google Doc, and export to `.docx` or `.pdf` only for adviser reviews, defense printing, or final archival.

---

## 1. Project Overview & Institutional Context
- **Project Title:** SUPPLYTRACK: A Web App Digital Logbook with Stock Data Analysis for Nursing Department Central Supply Room Equipment
- **Institution:** Holy Trinity University (HTU), College of Nursing and Health Sciences (CNHS), Puerto Princesa City, Palawan, Philippines
- **Authors / Researchers:** Akalani, Mohammad Radzmer J. | Guache, Casseophea B. | Wong, Elamae P. (BS Information Technology, 2026)
- **Primary Manuscript (Ultimate Source of Truth):** Native Google Doc `SupplyTrack - Paper` on Google Drive in **CAPSTONE 1** (`https://drive.google.com/drive/folders/1RmAV4LPv6gjSDtUqac0FJN1iRp5vpOmf`, File ID: `1I0KXXrCj8owMioMajDXDMoueX-jmlMxCB44uhBR8Ckw`, `https://docs.google.com/document/d/1I0KXXrCj8owMioMajDXDMoueX-jmlMxCB44uhBR8Ckw/edit`). Local `./SupplyTrack - FINAL.docx`, `./SupplyTrack - Paper.docx`, and `./Prompt/SupplyTrack.md` are read-only caches only and may lag behind collaborative Drive edits. The proponents' Curriculum Vitae is maintained in the separate native Google Doc `Curriculum Vitae` (`https://docs.google.com/document/d/1Mv_TvCHgID9vrwin7CQvVuPOCys1UelHN4HYEAjznc8/edit`) in **CAPSTONE 1**.
- **UI Prototype & Design Reference:** Figma file `SupplyTrack-Prototype` (`https://www.figma.com/design/uNcn0w8ZHcGiEwBeb1HxsP/SupplyTrack-Prototype?node-id=0-1`), built with `shadcn/ui` and `shadcn/ui` Blocks.
- **Figures & Visual Media:** Located in `./Prompt/media/` and `./Diagrams/`

---

## 2. Core System Architecture & Roles

### System Actors (3 Roles)
1. **CSR Custodian / Staff (Administrator):** Handles counter checkouts/returns by scanning borrower (Nursing Student or Clinical Instructor) on-screen QR codes, selecting equipment (by clinical procedure bundle or individual item lookup), performing final review (approve or decline with optional remarks) on CI-endorsed student requests and CI class requests, managing the system-wide Active Academic Term and curriculum procedure mappings, creating/verifying Clinical Instructor accounts, managing master inventory and condition ledgers, managing clearance freezes, and reviewing stock data analytics. Equipped with an offline Progressive Web App (PWA) using IndexedDB.
2. **Clinical Instructor (Faculty End-User):** Interacts with the web app online to submit equipment reservation requests on behalf of their class sections (which route directly to the CSR Custodian, while walk-in releases remain available at the desk), receive in-app and email notifications when selected on a student request, approve or decline student requests with optional remarks prior to CSR Custodian review, monitor class/student borrowings, and display a personal on-screen identity QR code when claiming class equipment at the counter.
3. **Nursing Student (End-User / Borrower):** Levels I to IV. Interacts with the web app online to browse catalog availability, view clinical procedures filtered by default to their current year level and the active trimester (sorted by year level, with a filter option allowing anyone, including irregular students, to view and request procedures from other year levels), reserve equipment via Clinical Procedures or ad-hoc individual items, select their Clinical Instructor when submitting a request, track two-tier approval statuses and optional CI/custodian remarks, display a personal on-screen identity QR code for desk scanning, and monitor borrowed equipment due dates and clearance standing.
*(Note: There is NO separate "System Admin" role. The `walk_in_borrowers` registry is retained for walk-in releases to faculty without web accounts and non-nursing borrowers).*

### Clinical Procedure Bundling Engine
- **Term-Aware Procedure Bundles:** Nursing laboratory practice centers on standard clinical procedures (e.g., Vital Signs Taking, Foley Catheterization, Surgical Wound Dressing, Administration of Intravenous Fluid, Bed Bath, Medication Administration) tagged by `target_year_level` and `target_trimester` against a custodian-managed Active Academic Term (`academic_terms`). By default, students see only procedures matching their current year level and active trimester, sorted by year level, while a filter lets anyone (including irregular students) view and request procedures from other year levels. Selecting a procedure automatically populates the standard equipment checklist prescribed by CNHS curriculum (such as the 11-item kit for Administration of Intravenous Fluid).
- **Two-Tier Request Approval & Notifications:** Student requests notify the student-selected Clinical Instructor (`Pending CI Review`) to approve or decline with optional remarks before forwarding to the CSR Custodian (`Pending CSR Review`) for final approval or decline with optional remarks (with CSR Custodian override capability when direct administrative intervention on `Pending CI Review` or `CI Declined` requests is required). Clinical Instructor class requests skip CI review and enter `Pending CSR Review` directly.
- **Ad-Hoc Individual Borrowing:** Students and Clinical Instructors can still borrow individual equipment items outside or in addition to procedure bundles for flexible laboratory practice.
- **Data Ingestion:** Master clinical procedure lists, year-level/trimester mappings, and apparatus mappings will be uploaded when active system development begins.
- **Manuscript Note:** Both the term-aware procedure visibility and the Clinical Instructor / two-tier approval workflow are incorporated into the primary manuscript on Google Drive (`SupplyTrack - Paper.docx`) and mirrored in `./SupplyTrack - FINAL.docx` and `./Prompt/SupplyTrack.md`.

### Technology Stack & Data Model (13-Table 3NF MySQL & Offline IndexedDB)
- **Frontend / Application Framework:** Next.js 14 (React) with Tailwind CSS (PWA-optimized)
- **Deployment & Hosting:** Vercel Cloud Platform (Edge Network CDN delivery with Node.js Serverless API Functions)
- **Database:** MySQL relational database (access control managed at the application layer via authentication and role middleware; PostgreSQL and database-level RLS are not used). The normalized 13-table 3NF schema comprises:
  1. `roles` (`id`, `role_name`)
  2. `users` (`id`, `role_id`, `id_number`, `full_name`, `email`, `year_level`, `department`, `password_hash`, `status`)
  3. `academic_terms` (`id`, `school_year`, `trimester`, `start_date`, `end_date`, `is_active`, `reservation_intake_open`, `operating_hours_start`, `operating_hours_end`)
  4. `clinical_procedures` (`id`, `procedure_name`, `description`, `target_year_level`, `target_trimester`)
  5. `procedure_equipment` (`id`, `procedure_id`, `item_id`, `standard_quantity`)
  6. `inventory_items` (`id`, `sku_code`, `item_name`, `category`, `is_disposable`, `total_quantity`, `available_quantity`, `min_stock_threshold`, `condition_status`, `calibration_due_at`, `image_url`)
  7. `reservations` (`id`, `request_type`, `requester_id`, `instructor_id`, `approved_by_id`, `term_id`, `procedure_id`, `class_section`, `status`, `ci_remarks`, `ci_reviewed_at`, `csr_remarks`, `csr_reviewed_at`, `reserved_date`, `time_slot`, `created_at`)
  8. `reservation_items` (`id`, `reservation_id`, `item_id`, `quantity`)
  9. `borrowing_transactions` (`id`, `reservation_id`, `borrower_id`, `walk_in_borrower_id`, `processed_by_id`, `procedure_id`, `status`, `borrowed_at`, `due_at`, `returned_at`)
  10. `borrowing_items` (`id`, `borrowing_id`, `item_id`, `quantity`, `return_condition`, `damaged_quantity`, `condition_notes`)
  11. `sync_audit_logs` (`id`, `admin_id`, `client_mutation_id`, `action_type`, `processed_at`, `sync_status`)
  12. `walk_in_borrowers` (`id`, `id_number`, `full_name`, `borrower_type`, `department`, `contact_number`, `status`)
  13. `notifications` (`id`, `user_id`, `reservation_id`, `notification_type`, `channel`, `message`, `is_read`, `created_at`)
- **ORM, Validation & Email:** Drizzle ORM (`drizzle-orm`, `drizzle-kit`) with `mysql2`, Zod schema validation, Vercel Blob (`@vercel/blob` via `BLOB_READ_WRITE_TOKEN`, with `public/uploads/inventory/` as local fallback only), Resend/webhook transactional email (`RESEND_API_KEY`, `EMAIL_WEBHOOK_URL`), and Vercel Cron (`web/vercel.json` for `/api/cron/morning-briefing`, `/api/cron/overdue-alerts`, `/api/cron/eod-summary` secured by `CRON_SECRET`)
- **Authentication:** `bcryptjs` password hashing + HMAC-SHA256 signed session cookies (`SESSION_SECRET`, cleared via `/api/auth/clear-session` on deactivated accounts)
- **Offline Administrative Architecture:** Progressive Web App (PWA) with `public/sw.js` static/shell caching and client-side React IndexedDB storage (`SupplyTrack_Offline_DB` with stores `cached_inventory`, `cached_procedures`, `cached_users`, `cached_reservations`, `cached_active_borrowings`, and `offline_mutation_queue`), supporting offline checkouts and returns with a chronological FIFO mutation queue, inline 401 re-authentication, and transactional `Conflict Flagged` ("Needs Review") logging on collision
- **QR Code Engine:** Server-minted HMAC-SHA256 signed rotating Personal Identity QR (`SUPPLYTRACK:USER:<id_number>:<cycle_nonce>:<hmac>`, where `<cycle_nonce>` rotates deterministically from `I<N>` before release to `R<N+1>.<active_borrowing_ids>` upon confirmed counter equipment release, and resets to `I<N+1>` upon confirmed return) verified online (`QR_HMAC_SECRET` / `SESSION_SECRET`) and offline against cached snapshot tokens with single-scan consumption protection. Medical equipment items do not have physical QR code tags.
- **Image Optimization:** Client-side HTML5 Canvas compression (~100 KB WebP/JPEG)

### Core Project Differentiator: Stock Data Analysis
SupplyTrack is **not** just a basic inventory/logging tool. The system features a specialized **Stock Data Analytics & Decision-Support Engine** combining **Simple Exponential Smoothing (SES)** for predictive shortage forecasting with **SQL descriptive aggregation** for operational reporting:
- Shortage and deficit forecasting using **Simple Exponential Smoothing (SES)** ($\hat{y}_{t+1} = \alpha y_t + (1 - \alpha)\hat{y}_t$, `0.1 <= alpha <= 0.9`, default `0.3`, across `30/60/90`-day lookback presets, with $y_t$ filtered strictly to unscheduled borrowings where `reservation_id IS NULL`) combined additively with upcoming `reservations` (`Deficit = max(0, Scheduled Demand(t+1) + y_hat(t+1) - available_quantity)`) to predict shortfalls before clinical return demonstrations and exam weeks
- Automated daily operational reports (end-of-day reconciliation summaries, daily overdue digests, morning reservation briefings) via SQL aggregation and Vercel Cron
- Peak borrowing hours and days analysis (`COUNT` combining `borrowed_at` and `returned_at` grouped by day of week and hour)
- Equipment demand ranking (most borrowed apparatus vs. idle/underutilized items via `SUM` and `turnover_ratio`)
- Apparatus wear-and-tear and damage frequency tracking (damage rate ratio and calibration lifecycles)
- Exportable summary reports to justify departmental budget and equipment procurement requests to the Dean

---

## 3. Research Methodology & Statistical Treatment

- **Research Design:** Descriptive-Developmental Research Design
- **Software Quality Framework:** ISO/IEC 25010:2023 (Functional Suitability, Reliability, Interaction Capability [formerly Usability], Performance Efficiency) using a 5-point Likert scale
- **Sampling:** Purposive Sampling for CSR Custodian; Purposive Sampling (Total Enumeration) for Clinical Instructors; Stratified Random Sampling for Nursing Students (Levels I to IV)
- **Ethical Compliance:** Republic Act No. 10173 (Data Privacy Act of 2012) — informed consent, voluntary participation, strict data confidentiality, aggregate reporting
- **Statistical Measures:**
  1. *Frequency and Percentage Distribution* (across the three user groups)
  2. *Weighted Mean* (interpreting ISO/IEC 25010 dimensions using 5-point Likert intervals)
  3. *Standard Deviation* (measuring consensus among evaluator ratings)

---

## 4. Design & Output Conventions

- **Manuscript & Figures Palette (Paper Only):** Minimalist monochrome design (zinc/slate palette: `#18181B`, `#27272A`, `#52525B`, `#F4F4F5`, `#FFFFFF`), reserved strictly for the thesis manuscript, diagrams, and academic figures.
- **Web Application UI Palette (System Interface):** Built around `shadcn/ui` neutral zinc/slate surfaces (`#FFFFFF`, `#F8FAFC`, `#F4F4F5`, `#E4E4E7` 1px borders, `#18181B` foreground, `#3F4756` / `#52525B` muted text) with **HTU Clinical Blue** (`#006CA7` primary header/brand, `#0070A8` primary action button, `#005C8A` active/link accent, `#E7F2F8` / `#EDF4F8` soft tint, derived from the Student mobile screens) as `--primary`, plus semantic status badges (amber `#FEF3C7`/`#92400E` for Pending CI Review / due soon, blue `#E7F2F8`/`#005C8A` for Pending CSR Review, emerald `#DCFCE7`/`#166534` for confirmed/available, red `#FEE2E2`/`#991B1B` for overdue/clearance freeze). See `.agents/rules/ui-design.md`. The Figma prototype serves as visual inspiration rather than a 100% pixel-locked spec when UI coding begins.
- **Diagram Formats:** Provide Mermaid code alongside interactive HTML viewers.
- **Document Generation:** When generating Word files, produce `.docx` files using Python (`python-docx`) with Times New Roman typography, 1-inch margins, and formal table borders.
- **Tone:** Formal academic computing tone adhering to Holy Trinity University thesis standards.
- **Terminology Convention:** Always use **"borrow" / "borrowed" / "borrowing"** instead of **"loan"**, and strictly use **"reusable"** and **"disposable"** instead of **"consumable"** or **"non-consumable"** across all manuscript prose, UI copy, diagrams, code labels, and documentation.
- **Permanent Humanizer Rule:** The `humanizer` skill (`.agents/skills/humanizer/SKILL.md`) is **permanently active** for this project across all workstations. All newly written or edited manuscript prose, thesis sections, and project documentation must follow its anti-AI-tell guidelines (zero em/en dashes or `--` prose dashes, direct active verbs instead of copula avoidance, no puffed-up significance or promotional phrasing, varied sentence rhythm, no tailing `-ing` clauses, no diff-anchored phrasing, and strict preservation of source facts, citations, numbers, and SQL identifiers).
- **Define-Once Convention:** Follow the Canonical Acronym First-Mention Ledger in `.agents/rules/manuscript-conventions.md`. Define each institution, department, technical acronym, standard, and role qualifier only once on its first mention in Chapter 1 (e.g., `Holy Trinity University (HTU)`, `College of Nursing and Health Sciences (CNHS)`, `Central Supply Room (CSR)`, `CSR Custodian (Administrator)`, `Clinical Instructor (CI)`, `Progressive Web App (PWA)`, `Simple Exponential Smoothing (SES)`), and use only the short form on all subsequent mentions across Chapters 1 through 5. Preserve full formal names only on the Title Page, APA References, Curriculum Vitae, and direct titles of cited works or tables where formally required.
