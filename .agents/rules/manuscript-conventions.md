# SupplyTrack Manuscript Collaboration & Style Rules (Workflow A)

This rule applies to every researcher and AI agent editing or reviewing the SupplyTrack thesis manuscript.

## 1. Collaborative Editing Protocol (Workflow A: Native Google Doc)
- **Use targeted `gdocs` edits only:** Edit the live native Google Doc in Google Drive using targeted `gdocs` commands (`replace-text`, `insert-text`, comments/suggestions) rather than downloading a `.docx` binary, modifying it locally with `python-docx`, and re-uploading the whole file. Re-uploading a `.docx` binary overwrites teammates' concurrent manual and AI edits.
- **Keep `.docx` export for final submission only:** Export the native Google Doc to `.docx` or `.pdf` only when preparing a snapshot for adviser review, defense printing, or archival.
- **Respect section ownership:** Before editing a chapter owned by another collaborator, notify the team or leave a Google Docs comment instead of overwriting their active draft.
  - Assigned chapter ownership (update in `DECISIONS.md` as needed):
    - Chapter 1: Guache
    - Chapter 2: Wong
    - Chapter 3: Akalani
    - Chapters 4 and 5: Assign per subsection in `DECISIONS.md` before drafting.
- **Sync shared context:** `.agents/hooks.json` runs a throttled `PreInvocation` auto-sync (at most once every 3 minutes) in both new and resumed Antigravity chats so everyone stays on the latest `AGENTS.md`, `.agents/rules/`, `.agents/skills/`, and `DECISIONS.md` without manual `git pull`.

## 2. Canonical Acronym First-Mention Ledger (Define-Once Convention)
To stop AIs editing later chapters from re-expanding acronyms already defined earlier in the paper, **Chapter 1** is the single definition site for all recurring terms below.

- **In Chapter 1:** Define each term once on its first body-text mention using the exact format in the table, then use only the short form for the rest of Chapter 1.
- **In Chapters 2 through 5:** NEVER re-expand any term in this ledger. Always write the short form only.
- **Allowed exceptions for full formal names:** Title Page, Approval Sheet, Table of Contents, List of Tables/Figures, APA References, Curriculum Vitae, and direct titles of cited works or formal table titles where required by HTU thesis guidelines.

| First-Mention Form (Chapter 1 Only) | Required Short Form (Rest of Paper) |
| :--- | :--- |
| Holy Trinity University (HTU) | HTU |
| College of Nursing and Health Sciences (CNHS) | CNHS |
| Central Supply Room (CSR) | CSR |
| CSR Custodian (Administrator) | CSR Custodian or Custodian |
| Clinical Instructor (CI) | CI or Clinical Instructor |
| Progressive Web App (PWA) | PWA |
| Simple Exponential Smoothing (SES) | SES |
| Third Normal Form (3NF) | 3NF |
| First-In, First-Out (FIFO) | FIFO |
| Quick Response (QR) | QR |
| Republic Act No. 10173 (Data Privacy Act of 2012) | RA 10173 or Data Privacy Act of 2012 |
| ISO/IEC 25010:2023 | ISO/IEC 25010:2023 |

*(If a new recurring acronym is introduced in Chapter 2 or later, add it to this table, commit it to Git, and push so all teammates' agents follow the same rule.)*

## 3. Terminology & Humanizer Standards
- **Borrowing terminology:** Always use "borrow", "borrowed", and "borrowing". Never use "loan", "loaned", or "loaning" in prose, tables, diagrams, or UI copy.
- **Permanent humanizer check:** Load and apply `.agents/skills/humanizer/SKILL.md` on all newly written or edited manuscript prose. Never use em dashes, en dashes, or double-hyphen prose dashes (`--`), avoid AI filler phrases and copula avoidance ("serves as", "stands as"), and preserve all source facts, citations, statistics, and SQL identifiers exactly.

## 4. Official HTU Thesis Guideline Reference
- **Source Document:** `PARTS-OF-THESIS-DISSERTATION.pdf` (stored in `CAPSTONE 1` Google Drive folder, File ID: `1ozTzHAtQPdvDBp6dhO--hzLwG8NUf5os`, `https://drive.google.com/file/d/1ozTzHAtQPdvDBp6dhO--hzLwG8NUf5os/view`) serves as the single source of truth for manuscript formatting and structure, overriding conflicting conventions only where a conflict exists.
- **Key Structural & Content Rules:**
  - **Title Page:** Margins 1.5" top/left and 1.0" bottom/right; ALL CAPS bold 12 pt TNR title (panel-approved 17-word title retained); sentence-case non-bold nature of research; ALL CAPS bold `FIRST M. SURNAME` authors in alphabetical order; non-bold defense month and year (`April 2027`).
  - **Chapter 1:** Narrative Introduction; `Research Paradigm` (`Figure 1`) on a new page with the study title; `Scope and Delimitations` with explicit timeframe; `Definition of Terms` pairing Conceptual and Operational definitions alphabetically.
  - **Chapter 2:** Thematic organization aligned with Title and SOP keywords, 5-year citation recency, paraphrased gists (~20% share), and **zero** `Local`/`Foreign` headings or matrix distinctions.
  - **Chapter 3:** Standardized subsection titles and order (`Research Design`, `System Development Methodology`, `Research Locale`, `Population and Sampling`, `Research Instrumentation` with validation/reliability, `Data Gathering Procedures` with timeframe, `Statistical Treatment` with tool citations, `Ethical Considerations` with IPOPHL RA 8293 and Consent/Briefing/Debriefing letters), followed by IT Software Engineering Requirements.
  - **Tables, Figures, References & Appendices:** Consecutive Hindu Arabic numbering (`Table 1`–`15`, `Figure 1`–`9`, `Table D1`–`D4`); 2-line left-blocked non-bold APA table titles above horizontal-only non-bold tables; left-blocked `*Figure N* Title` below figures; single-spaced hanging-indent `REFERENCES`; new-page `APPENDIX A`–`D` headers; standalone `Curriculum Vitae` Google Doc (`1kPmiXLudD1zhqxsH6dULIQUJ09u6PuGyO0pFSfVIMiQ`).
