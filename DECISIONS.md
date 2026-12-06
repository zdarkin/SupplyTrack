# SupplyTrack Shared Decision Log

Use this file as shared team memory across workstations. Whenever a collaborator and their AI agree on an architectural, terminology, schema, or manuscript convention change, append a short dated entry here and push it to GitHub.

---

## 2026-12-06: Shared AI Memory & Workflow A for Manuscript Collaboration
- **Decision:** Adopted Workflow A (native Google Doc + `gdocs` targeted edits) for collaborative manuscript editing to support both manual team edits and AI edits without overwriting `.docx` binaries.
- **Shared AI Context:** Moved `humanizer` skill into `.agents/skills/humanizer/` and added `.agents/rules/manuscript-conventions.md` with a Canonical Acronym First-Mention Ledger locking Chapter 1 as the single definition site for recurring acronyms.
- **Status (Completed):** Converted `SupplyTrack - Paper.docx` to native Google Doc `SupplyTrack - Paper` (File ID: `1I0KXXrCj8owMioMajDXDMoueX-jmlMxCB44uhBR8Ckw`) in `CAPSTONE 1`, and updated `AGENTS.md` to reference it.
- **UI System Decision:** Adopted `shadcn/ui` and `shadcn/ui` Blocks on top of Next.js 14 and Tailwind CSS. Figma prototype reference: `https://www.figma.com/design/uNcn0w8ZHcGiEwBeb1HxsP/SupplyTrack-Prototype?node-id=0-1`. Student mobile screens need light cleanup; CSR Custodian (Admin) desktop screens require a full redesign to eliminate generic AI dashboard patterns.
