# SupplyTrack Web Application

SupplyTrack is a web-based digital logbook and stock data analysis platform for the Holy Trinity University (HTU) College of Nursing and Health Sciences (CNHS) Central Supply Room (CSR).

## Stack

- **Framework:** Next.js 14 (App Router), React 18, TypeScript, Tailwind CSS
- **UI & Charts:** shadcn/ui (Radix UI), Lucide React, Recharts, Sonner
- **Database & ORM:** MySQL (`mysql2`) with Drizzle ORM (`drizzle-orm`, `drizzle-kit`)
- **Validation & Security:** Zod, `bcryptjs`, HMAC-SHA256 session and QR tokens
- **QR & Media:** `qrcode`, `jsqr`, HTML5 Canvas image compression, Vercel Blob (`@vercel/blob`)
- **Offline PWA:** Service Worker (`public/sw.js`) and IndexedDB (`SupplyTrack_Offline_DB`)

## Environment Setup

Copy `.env.example` to `.env.local` (or `.env`) and configure:

- `DATABASE_URL`: MySQL connection string
- `SESSION_SECRET`: 32-byte hex secret for HMAC session cookies (16+ characters required in production)
- `QR_HMAC_SECRET`: Optional dedicated secret for HMAC-signed borrower QR tokens (falls back to `SESSION_SECRET`)
- `CRON_SECRET`: Bearer secret used by Vercel Cron to authenticate `/api/cron/*` routes
- `BLOB_READ_WRITE_TOKEN`: Vercel Blob token for persistent production apparatus images (local development falls back to `public/uploads/inventory/`)
- `RESEND_API_KEY` / `EMAIL_WEBHOOK_URL`: Optional transactional email delivery settings

## Database Migrations & Seeds

```bash
npm run db:generate
npm run db:migrate
npm run db:seed
npm run db:seed:analytics
```

## Development, Testing & Build

```bash
npm run dev
npm run typecheck
npm run lint
npm test
npm run build
```

## Scheduled Cron Endpoints (`vercel.json`)

- `GET /api/cron/morning-briefing`: Daily morning reservation briefing for CSR Custodians
- `GET /api/cron/overdue-alerts`: Daily overdue borrowing check and clearance freeze alerts
- `GET /api/cron/eod-summary`: Daily end-of-day counter reconciliation summary
