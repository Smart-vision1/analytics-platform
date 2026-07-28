# Analytics — Sales Intelligence Platform

A sales analytics platform for organizations selling across many physical locations and online channels at once. It ingests raw sales exports, automatically classifies each transaction into a product/category, and turns that into live revenue dashboards, target tracking, and cohort analysis — without anyone manually reconciling spreadsheets every month.

## The problem it solves

Sales data for a multi-location, multi-product business usually lives in disconnected exports — one per CRM report, reconciled by hand into a "real" number nobody fully trusts. That reconciliation is slow, breaks quietly when a product name or centre name changes upstream, and gives leadership stale numbers by the time they see them. This platform automates the pipeline: raw rows land in a staging table, a rule-based engine resolves each one to a product/category (learning new rules over time instead of hardcoding them), and the result feeds dashboards, leaderboards, and target-vs-actual tracking that stay current automatically. It cuts what used to be a multi-day manual reporting cycle down to a same-day, self-service one — and gives an auditable trail for every row that couldn't be auto-classified, instead of silently dropping it.

## Tech stack

- **Frontend:** React 18, Vite, Tailwind CSS, Recharts
- **Backend:** Supabase (PostgreSQL + Edge Functions for privileged admin operations)
- **Data ingestion:** Google Sheets API / Google Apps Script
- **Auth:** Microsoft Entra ID (Azure AD) via MSAL
- **Deploy:** Vercel

## Architecture overview

- **Ingestion** — a Google Apps Script tool dumps raw sales rows from a source spreadsheet into a Postgres staging table, doing no processing of its own (so a bad run is always safely re-runnable).
- **Categorization engine** — a SQL function matches staged rows against an admin-maintained table of keyword rules (single- or two-keyword matches, ranked by confirmation count) to resolve each row's product/category. Rows that don't match anything land in an exception queue for manual resolution instead of being silently miscategorized.
- **Reporting layer** — processed rows feed revenue dashboards, a centre leaderboard, product-mix and growth-tracking charts, cohort analysis, and a target-vs-actual view, all filterable by financial year, centre, and channel (offline/online).
- **Admin tooling** — dedicated tabs for exception resolution, EMI/installment data sync, and sale reassignment, backed by Supabase Edge Functions so privileged writes never go through the client-side anon key.
- **Data diagnostics** — a phase-gated verification page checks live totals against known-good reference numbers, catching silent data drift before it reaches a dashboard.

## My role

I designed the categorization engine as a data-driven rule system (admin-configurable keyword rules ranked by confirmation count) rather than hardcoded product logic, specifically so the taxonomy could evolve without a code change every time a product name shifted. I also designed the exception-resolution workflow, the phase-gated data-diagnostic framework used to verify pipeline correctness against known-good totals, and the admin tooling surface (EMI sync, sale reassignment). Implementation was AI-assisted (scaffolding, boilerplate, verification passes), but the data model, the categorization approach, and every reconciliation/edge-case rule were decisions I made and verified against real data behavior.

## Screenshots

_Add sanitized screenshots here._

## Setup

```bash
npm install
cp .env.example .env   # fill in your own Google Sheets, Azure AD, and Supabase values
npm run dev
```

`.env.example` lists every variable required: a Google Sheets API key + Sheet ID for data import, an Azure AD App Registration (client ID + tenant ID) for Microsoft sign-in, and a Supabase project (URL + anon key).

Database setup scripts live in `database/` — run `SUPABASE_SETUP.sql` first, then `PIPELINE_SETUP.sql` and `apply_category_rules.sql` in your Supabase SQL editor. The Google Apps Script loader is in `scripts/GoogleAppsScript.js` — see `docs/HOW_TO_INTEGRATE.md` for the data shape it expects.
