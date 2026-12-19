# SupplyTrack UI Design & Anti-Slop Rules

This rule governs all web application UI implementation in Next.js 14 + Tailwind CSS + `shadcn/ui`.

## 1. Palette Separation (Paper vs. Live System)
- **Paper & Academic Figures:** Strictly minimalist monochrome zinc/slate (`#18181B`, `#27272A`, `#52525B`, `#F4F4F5`, `#FFFFFF`). Never mix app colors into thesis diagrams or figures.
- **Live Web Application:** Neutral `shadcn/ui` zinc/slate surfaces paired with **HTU Clinical Blue** (derived from the Student mobile screens) as the `--primary` brand accent.

### Exact System Color Tokens
| Token Role | Hex | Usage |
| :--- | :--- | :--- |
| `--primary` (Brand Header / Focus) | `#006CA7` | Student/CI top header, active focus rings, primary brand links |
| `--primary-action` | `#0070A8` | Primary CTA buttons (`Reserve equipment`, `Confirm & Release`, `Approve`) |
| `--primary-deep` | `#005C8A` | Active tab labels, timestamps, high-contrast link text |
| `--primary-tint` | `#E7F2F8` / `#EDF4F8` | Active nav pill fill, icon container tint, soft info banner |
| `--primary-muted-text` | `#D6EEFA` | Subtitle text inside `#006CA7` headers (passes WCAG AA 4.5:1 contrast) |
| `--surface-canvas` | `#DCDFE4` | Desktop main workspace background and mobile content sheet (matching `Admin 0` and Student Home) |
| `--surface-sidebar` | `#006CA7` | HTU Clinical Blue CSR desktop sidebar (`#FFFFFF` active nav pill, `#E0F2FE` / `#8EC5EA` labels, `#005A8C` footer card) |
| `--surface-card` | `#FFFFFF` | Cards, tables, sheets, topbar, bottom navigation |
| `--border` | `#CBD5E1` / `#E2E8F0` | 1px subtle hairlines on cards, tables, and topbars |
| `--text-primary` | `#18181B` | Primary headings, table cell text, equipment names |
| `--text-muted` | `#3F4756` / `#52525B` | Secondary descriptions, column headers, counts |
| Status: Pending Review / Appealed (Amber) | `#FEF9C3` bg / `#854D0E` text | `Pending` (CSR Review), `Appealed`, `Calibration`, `Queued`, `Offline` |
| Status: Waiting / Intermediate (Orange) | `#FFEDD5` bg / `#C2410C` text | `Waiting` (on CI), `Pending` (CI Review) |
| Status: Active / Ongoing (Blue) | `#E7F2F8` bg / `#005C8A` text | `Active`, `Borrowed`, `All`, `Saved`, `Total`, `Units` |
| Status: Approved / Clear (Green) | `#DCFCE7` bg / `#166534` text | `Approved`, `Returned`, `Endorsed`, `Synced`, `Online`, zero-issue counts |
| Status: Declined / Alert / Frozen (Red) | `#FEE2E2` bg / `#B91C1C` text | `Declined`, `Overdue`, `Damaged`, `Frozen`, `Low`, `Holds`, `Shortages` |

## 2. Typography & Numerical Alignment
- **Mobile Student & CI Headers:** `Merriweather` Bold (`32px` greeting on Home, `20px` on sub-pages) paired with the circular HTU seal.
- **Desktop CSR & Mobile Body:** `Inter` (`14px` base, `12px`/`13px` dense table cells). Apply `tabular-nums` (`font-variant-numeric: tabular-nums`) on all stock counts, SKU codes, timestamps, and SES forecasts.

## 3. Anti-Slop Rules & `shadcn/ui` Architecture
- **Figma as Inspiration, Not a 100% Pixel Lock:** Use the Figma `v2` frames as structural inspiration and adapt cleanly to real `shadcn/ui` primitives (`Sidebar`, `Table`, `Sheet`, `Tabs`, `Badge`, `Command`, `Dialog`) when coding.
- **CSR Custodian Desktop Layout:**
  - Use a collapsible `shadcn/ui` `sidebar-07` shell styled in **HTU Clinical Blue (`#006CA7`)** matching `Admin 0` Login/Sign Up (`#FFFFFF` active nav pill, `#E0F2FE` / `#8EC5EA` nav text, `#005A8C` bottom user card) paired with a `#DCDFE4` cool-gray canvas and `#FFFFFF` rounded cards (`1px solid #CBD5E1`) instead of washed-out white-on-white surfaces.
  - Replace floating 4-card KPI grids on operational views with a single inline hairline-divided metric strip.
  - Keep charts strictly inside the **Stock Data Analytics & SES Deficit Forecasting** view.
  - Use slide-over `Sheet` drawers for inspecting reservations, return condition items, and equipment details without losing table context.
  - Every table must support loading, empty, and error states, and never clip rightmost status columns.
- **Mobile Roles (Nursing Student & Clinical Instructor):**
  - Keep thumb-friendly single-column cards, clear status badges, and a 5-tab white bottom bar.
  - Clinical Instructor shares the Student mobile shell (`Pending CI Review` endorsement queue, class-section reservation form, and personal counter QR).
- **Domain Fidelity:**
  - Never use "loan", "loaned", or "loaning". Always use "borrow", "borrowed", and "borrowing" (e.g., `#BR-0418`, `Active Borrowings`, `Borrowing ID`).
  - Strictly use "Reusable" and "Disposable" for item supply types. Never use "Consumable", "Consumables", "Non-Consumable", or "Non-Consumables" in UI labels, filters, badges, categories, or notifications.
  - Always use real HTU CNHS procedures and apparatus names (never generic lorem ipsum or SaaS demo labels).

## 4. Required UI Skill Workflow
- **Before writing React/Tailwind UI:** Load `modern-web-guidance` first to follow current HTML/CSS, accessibility, and DOM best practices.
- **After completing a UI slice:** Verify the running app on `localhost` using `chrome-devtools` (layout, console errors, contrast, and responsive/IndexedDB behavior).

## 5. UX Microcopy and Display Rules

Never expose database, API, or internal code terms in the user interface. Write all visible text for the end user, not the developer.

- **Ban backend jargon:** Do not use words like `Record`, `Entity`, `Payload`, `Object`, `Instance`, `Param`, `Query`, `Fetch`, or `CRUD` in buttons, headers, or alerts.
- **Translate schema names:** Never render raw `snake_case` or `camelCase` keys as labels. Map fields to plain English (example: `created_at` becomes "Date added" and `is_active` becomes "Status").
- **Format raw values before rendering:**
  - Booleans: Use contextual labels like "Active / Inactive" or "Yes / No", never `true` or `false`.
  - Enums: Convert `SCREAMING_SNAKE_CASE` values to sentence case (example: `PENDING_CI_REVIEW` becomes "Pending CI Review" and `UNDER_CALIBRATION` becomes "Under Calibration").
  - Empty values: Show "Not set", "None", or "-", never `null`, `undefined`, or `NaN`.
  - Dates: Format ISO timestamps into readable local dates (example: "Dec 7, 2026" or "2 hours ago").
- **Keep technical errors in the console:** Never show HTTP status codes, raw API responses, or stack traces in alerts. Tell the user what happened and what to do next (example: "Session expired. Sign in again." instead of "401 Unauthorized").
- **Write natural status text:** Use "No items yet" instead of "0 records returned", and "Loading items" instead of "Fetching data".
  - **Semantic Status Styling:** On summary cards, color both the card title text and numeric count with their semantic status color (updating dynamically when counts change), keeping descriptions neutral gray (`#52525B`). On status filter tabs, keep every tab colored with its assigned semantic status color even when unselected; distinguish the active tab with a white pill background, subtle shadow, and bolder text.
  - **Plain Single-Word Labels:** Prefer simple, everyday single-word visible labels across navigation, page titles, buttons, summary cards, filter tabs, and table headers (e.g., `Logbook`, `Checkout`, `Returns`, `Reservations`, `Inventory`, `Terms`, `Analytics`, `Sync`, `Scan QR`, `Holds`, `Inspect`) while keeping internal code identifiers, routes, and database columns intact.
  - **Domain vocabulary:** Use specific SupplyTrack / HTU CNHS Central Supply Room nouns from the thesis instead of generic developer terms:
  - **Roles and people:** `CSR Custodian`, `Clinical Instructor`, `Nursing Student`, `Walk-in Borrower` (not "Admin", "User entity", or "Account record").
  - **Inventory and curriculum:** `Equipment`, `Apparatus`, `Reusable`, `Disposable`, `Disposable Supply`, `Clinical Procedure`, `Procedure Bundle`, `Academic Term`, `Trimester`, `Year Level` (Levels I to IV).
  - **Workflows and states:** `Reservation` / `Request`, `Borrowing` (never "loan"), `Counter Checkout` / `Release`, `Return Inspection`, `Clearance Freeze`, `Pending CI Review`, `Pending CSR Review`, `Approved`, `Declined`, `Returned`, `Overdue`, `Damaged`, `Under Calibration`, `Queued for Sync`.
  - **Analytics and reporting:** `Shortage Forecast`, `Demand Ranking`, `Peak Borrowing Hours`, `Damage Rate`, `Calibration Schedule`, `Procurement Report`.
