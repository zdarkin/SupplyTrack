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
