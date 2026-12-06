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
| `--primary-muted-text` | `#8EC5EA` | Subtitle text inside `#006CA7` mobile headers |
| `--surface-canvas` | `#F8FAFC` / `#F4F4F5` | Desktop main workspace background; mobile sheet background (`#DCDFE4` or `#F4F4F5`) |
| `--surface-sidebar` | `#FAFAFA` | Light collapsible CSR desktop sidebar |
| `--surface-card` | `#FFFFFF` | Cards, tables, sheets, bottom navigation |
| `--border` | `#E4E4E7` / `#E5E7EB` | 1px subtle hairlines on cards, tables, and sidebars (prefer 1px borders over heavy drop shadows) |
| `--text-primary` | `#18181B` | Primary headings, table cell text, equipment names |
| `--text-muted` | `#3F4756` / `#52525B` | Secondary descriptions, column headers, counts |
| Status: Warning / Pending CI | `#FEF3C7` bg / `#92400E` text | `Pending CI Review`, `Due soon`, `Offline / Queued` |
| Status: Pending CSR / Info | `#E7F2F8` bg / `#005C8A` text | `Pending CSR Review`, direct CI class requests |
| Status: Confirmed / Good | `#DCFCE7` bg / `#166534` text | `Confirmed`, `In Stock`, `Available`, `Online` |
| Status: Overdue / Hold | `#FEE2E2` bg / `#991B1B` text | `Overdue`, `Clearance Freeze`, `Damaged`, `Deficit Alert` |

## 2. Typography & Numerical Alignment
- **Mobile Student & CI Headers:** `Merriweather` Bold (`32px` greeting on Home, `20px` on sub-pages) paired with the circular HTU seal.
- **Desktop CSR & Mobile Body:** `Inter` (`14px` base, `12px`/`13px` dense table cells). Apply `tabular-nums` (`font-variant-numeric: tabular-nums`) on all stock counts, SKU codes, timestamps, and SES forecasts.

## 3. Anti-Slop Rules & `shadcn/ui` Architecture
- **Figma as Inspiration, Not a 100% Pixel Lock:** Use the Figma `v2` frames as structural inspiration and adapt cleanly to real `shadcn/ui` primitives (`Sidebar`, `Table`, `Sheet`, `Tabs`, `Badge`, `Command`, `Dialog`) when coding.
- **CSR Custodian Desktop Layout:**
  - Use a light collapsible `shadcn/ui` `sidebar-07` shell (`#FAFAFA`, 1px `#E4E4E7` border) instead of heavy dark-navy sidebars or competing bright-blue banners.
  - Replace floating 4-card KPI grids on operational views with a single inline hairline-divided metric strip.
  - Keep charts strictly inside the **Stock Data Analytics & SES Deficit Forecasting** view.
  - Use slide-over `Sheet` drawers for inspecting reservations, return condition items, and equipment details without losing table context.
  - Every table must support loading, empty, and error states, and never clip rightmost status columns.
- **Mobile Roles (Nursing Student & Clinical Instructor):**
  - Keep thumb-friendly single-column cards, clear status badges, and a 5-tab white bottom bar.
  - Clinical Instructor shares the Student mobile shell (`Pending CI Review` endorsement queue, class-section reservation form, and personal counter QR).
- **Domain Fidelity:**
  - Never use "loan", "loaned", or "loaning". Always use "borrow", "borrowed", and "borrowing" (e.g., `#BR-0418`, `Active Borrowings`, `Borrowing ID`).
  - Always use real HTU CNHS procedures and apparatus names (never generic lorem ipsum or SaaS demo labels).
