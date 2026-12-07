# SupplyTrack

**SupplyTrack: A Web App Digital Logbook with Stock Data Analysis for Nursing Department Central Supply Room Equipment**

Developed for the Holy Trinity University (HTU) College of Nursing and Health Sciences (CNHS) Central Supply Room (CSR) in Puerto Princesa City, Palawan, Philippines.

## Authors

- Mohammad Radzmer J. Akalani
- Casseophea B. Guache
- Elamae P. Wong

BS Information Technology, Holy Trinity University (2026)

## System Roles & Core Features

1. **CSR Custodian (Administrator):** Scans borrower on-screen QR passes at the counter, releases equipment by clinical procedure bundle or individual item, inspects returned apparatus conditions (`Available`, `Good`, `Minor Wear`, `Under Calibration`, `Damaged`, `Lost`, `Consumed`), manages the Active Academic Term and curriculum procedure mappings, manages Clinical Instructor accounts and borrower clearance freezes, reviews stock data analytics, and operates offline using the administrative Progressive Web App (PWA).
2. **Clinical Instructor (Faculty End-User):** Submits direct class equipment reservations (routed straight to CSR review), receives in-app and email alerts for student requests, approves or declines student reservations with optional remarks, monitors class borrowings and review histories, and displays an HMAC-signed personal or approved-reservation QR pass at the counter.
3. **Nursing Student (Borrower, Levels I to IV):** Browses clinical procedures filtered by default to their year level and active trimester (with a cross-level filter for irregular students), submits procedure bundle or ad-hoc equipment requests to their chosen Clinical Instructor, tracks two-tier approval statuses and remarks, monitors active borrowings and clearance standing, and displays an HMAC-signed personal or approved-reservation QR pass.

## Key Capabilities

- **Borrower-Only HMAC-Signed QR Passes:** Identity (`SUPPLYTRACK:USER:<id>:<hmac>`) and approved-reservation (`SUPPLYTRACK:RES:<id>:<user_id>:<hmac>`) QR passes are minted on the server and verified both online and offline against cached snapshot tokens. Medical equipment carries no physical QR stickers.
- **Clinical Procedure Bundling & Two-Tier Approval:** Curriculum-mapped procedure kits populate standard apparatus checklists and route student requests through Clinical Instructor review before CSR Custodian approval.
- **Stock Data Analytics & Deficit Forecasting:** Combines Simple Exponential Smoothing (SES, `0.1 <= alpha <= 0.9`, default `0.3`, across `30/60/90`-day windows on unscheduled borrowings) with upcoming reservations (`Deficit = max(0, Scheduled Demand(t+1) + y_hat(t+1) - available_quantity)`), equipment demand ranking with turnover ratios, combined checkout/return peak operational windows, wear-and-tear damage and calibration tracking, and exportable Dean procurement reports.
- **Offline Administrative PWA:** Caches static assets and visited `/admin` shells via `web/public/sw.js` while managing 6 IndexedDB stores (`SupplyTrack_Offline_DB`) and a chronological FIFO mutation queue with inline 401 re-authentication and `Conflict Flagged` ("Needs Review") audit logging.

## Tech Stack

- **Application:** Next.js 14 (App Router), React 18, TypeScript, Tailwind CSS, shadcn/ui (Radix UI), Lucide React, Recharts, Sonner
- **Database & ORM:** MySQL (`mysql2`), Drizzle ORM (`drizzle-orm`, `drizzle-kit`) across 13 normalized 3NF tables
- **Auth, Validation & Media:** `bcryptjs`, HMAC-SHA256 session and QR tokens, Zod, `qrcode`, `jsqr`, HTML5 Canvas image compression, Vercel Blob (`@vercel/blob`)
- **Email & Scheduling:** Resend / webhook transactional email and Vercel Cron (`web/vercel.json`)
- **Hosting:** Vercel (`main` for Production, `dev` for Preview)

## Repository Layout

- `web/`: Next.js 14 web application, Drizzle MySQL schema and migrations, API routes, PWA assets, and unit tests
- `Diagrams/`: Monochrome thesis diagrams (HTML, SVG, and PNG)
- `AGENTS.md`, `DECISIONS.md`, `TEAM_SETUP.md`: Project architecture, decision log, and collaboration setup

## Local Setup (`web/`)

```bash
cd web
cp .env.example .env.local
npm install
npm run db:migrate
npm run db:seed
npm run dev
```

See [web/README.md](web/README.md) for environment variables, analytics seeding, unit tests (`npm test`), linting (`npm run lint`), typechecking (`npm run typecheck`), and production build (`npm run build`) instructions.
