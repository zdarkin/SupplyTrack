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

## 2026-12-07: HTU Thesis Guideline Compliance Overhaul & Separate Curriculum Vitae Doc
- **Single Source of Truth:** Audited and updated live native Google Doc `SupplyTrack - Paper` (`1I0KXXrCj8owMioMajDXDMoueX-jmlMxCB44uhBR8Ckw`) against the 9-page HTU thesis formatting guideline (`//edg.vprace`), overriding only conflicting rules while retaining BSIT software engineering sections, Define-Once ledger, `borrow`/`borrowing` terminology, and Humanizer standards.
- **Rollback Created:** Cloud rollback copy `SupplyTrack - Paper (Rollback 2026-12-07)` (`1fEuDLdGZC96H4W_fU-DL9oZ11rnrYq1PNn5Cek7wrN8`) saved in `CAPSTONE 1`.
- **Key Decisions:** Kept panel-approved 17-word title verbatim (ALL CAPS bold TNR 12 pt) with `April 2027` defense date; applied 1.5" top/left and 1.0" bottom/right margins; excluded Approval Sheet, Abstract, Acknowledgment, TOC, LOT, LOF, and LOA temporarily until finalization; added `CHAPTER 4` and `CHAPTER 5` placeholder headings with hidden opening page numbers; lightly trimmed Ch. 1 Introduction (~1,600w), placed Research Paradigm on a new page with study title, and paired Conceptual + Operational definitions in `Definition of Terms`; restructured Ch. 2 into 4 thematic sections removing all Local/Foreign distinctions; standardized Ch. 3 proposal tense, subsection order, and added instrument validation, timeframe, statistical tool citations, and IPOPHL + briefing/debriefing letters; renumbered tables (`Table 1`–`Table 15`, `Table D1`–`Table D4`) and figures (`Figure 1`–`Figure 9`) with APA captions and horizontal-only non-bold tables; formatted `REFERENCES` single-spaced with hanging indents and `APPENDIX A`–`D` on new pages.
- **Separate Curriculum Vitae Doc:** Moved all 3 proponents' CVs into standalone native Google Doc `Curriculum Vitae` (`1kPmiXLudD1zhqxsH6dULIQUJ09u6PuGyO0pFSfVIMiQ`, `https://docs.google.com/document/d/1kPmiXLudD1zhqxsH6dULIQUJ09u6PuGyO0pFSfVIMiQ/edit`) inside `CAPSTONE 1` with HTU margins, exact 2×2 inch (`144 × 144 pt`) proponent photos, and placeholders for Achievements and Seminars Attended (2023–2026).
- **HTU Guideline PDF Archived in Drive:** Uploaded `PARTS-OF-THESIS-DISSERTATION.pdf` to `CAPSTONE 1` (`1ozTzHAtQPdvDBp6dhO--hzLwG8NUf5os`, `https://drive.google.com/file/d/1ozTzHAtQPdvDBp6dhO--hzLwG8NUf5os/view`), added it to `.gitignore`, and referenced it in `AGENTS.md` and `.agents/rules/manuscript-conventions.md`.

## 2026-12-07 (Update 2): Step 0 Web App Foundation & Canonical sync_audit_logs Schema
- **Web App Scaffold:** Initialized `web/` with Next.js 14 (App Router, TypeScript, Tailwind CSS v3), `shadcn/ui` using HTU Clinical Blue (`#006CA7`) and cool-gray canvas (`#DCDFE4`) theme tokens, Drizzle ORM (`mysql2` + `drizzle-kit`), and shared Zod validation schemas.
- **Canonical `sync_audit_logs` Schema:** Locked `sync_audit_logs` to the 6 columns defined in `AGENTS.md` and Figure 3.8 ERD (`id`, `admin_id`, `client_mutation_id`, `action_type`, `processed_at`, `sync_status`) and removed `payload_json` from the live Google Doc `SupplyTrack - Paper` and local manuscript caches.
