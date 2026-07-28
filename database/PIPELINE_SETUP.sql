-- ═══════════════════════════════════════════════════════════════════════
-- Analytics — FY 26-27 Data Pipeline Setup
-- Run this ONCE in the Supabase SQL Editor before running the Apps Script
-- Safe to re-run: all statements use IF NOT EXISTS / IF NOT EXISTS
-- ═══════════════════════════════════════════════════════════════════════

-- ── 1. Extend the sales table with pipeline columns ──────────────────────

ALTER TABLE public.sales
  ADD COLUMN IF NOT EXISTS package_id              text,
  ADD COLUMN IF NOT EXISTS is_admission            boolean         DEFAULT false,
  ADD COLUMN IF NOT EXISTS source_tag              varchar         DEFAULT 'historical',
  ADD COLUMN IF NOT EXISTS raw_upload_id           uuid,
  ADD COLUMN IF NOT EXISTS is_overridden           boolean         DEFAULT false,
  ADD COLUMN IF NOT EXISTS counsellor_email        text,
  ADD COLUMN IF NOT EXISTS student_user_id         text,
  ADD COLUMN IF NOT EXISTS student_name            text,
  ADD COLUMN IF NOT EXISTS course_name             text,
  ADD COLUMN IF NOT EXISTS total_amount_received   numeric(15,2),
  ADD COLUMN IF NOT EXISTS city_group              text;

-- Unique index on package_id for deduplication on re-upload.
-- Partial index so existing NULLs (historical rows) are allowed.
CREATE UNIQUE INDEX IF NOT EXISTS sales_package_id_unique
  ON public.sales (package_id)
  WHERE package_id IS NOT NULL;

-- ── 2. raw_uploads: one row per upload batch (audit trail) ──────────────

CREATE TABLE IF NOT EXISTS public.raw_uploads (
  id           uuid       PRIMARY KEY DEFAULT gen_random_uuid(),
  uploaded_by  text       NOT NULL,
  uploaded_at  timestamptz            DEFAULT now(),
  sheet_name   text,
  fy           varchar,
  row_count    integer    DEFAULT 0,
  inserted     integer    DEFAULT 0,
  skipped      integer    DEFAULT 0,
  issues       integer    DEFAULT 0,
  status       text       DEFAULT 'complete'
                CHECK (status IN ('complete', 'partial', 'error')),
  notes        text
);

-- ── 3. category_review_queue: rows with unmapped Offering Type ───────────

CREATE TABLE IF NOT EXISTS public.category_review_queue (
  id                 uuid       PRIMARY KEY DEFAULT gen_random_uuid(),
  raw_upload_id      uuid       REFERENCES public.raw_uploads(id) ON DELETE SET NULL,
  package_id         text,
  sale_date          date,
  student_name       text,
  student_user_id    text,
  product            text,
  course_name        text,
  raw_offering_type  text,       -- raw value from Column N that we couldn't match
  suggested_category text,       -- category chosen by admin when resolving
  resolved_by        text,
  resolved_at        timestamptz,
  status             text        DEFAULT 'pending'
                CHECK (status IN ('pending', 'resolved', 'dismissed')),
  row_data           jsonb,      -- full raw row snapshot for admin reference
  created_at         timestamptz DEFAULT now()
);

-- ── 4. RLS policies ──────────────────────────────────────────────────────

ALTER TABLE public.raw_uploads           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.category_review_queue ENABLE ROW LEVEL SECURITY;

-- raw_uploads
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Public read raw_uploads' AND tablename = 'raw_uploads') THEN
    CREATE POLICY "Public read raw_uploads" ON public.raw_uploads FOR SELECT USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Public write raw_uploads' AND tablename = 'raw_uploads') THEN
    CREATE POLICY "Public write raw_uploads" ON public.raw_uploads FOR ALL USING (true);
  END IF;
END $$;

-- category_review_queue
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Public read category_review_queue' AND tablename = 'category_review_queue') THEN
    CREATE POLICY "Public read category_review_queue" ON public.category_review_queue FOR SELECT USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Public write category_review_queue' AND tablename = 'category_review_queue') THEN
    CREATE POLICY "Public write category_review_queue" ON public.category_review_queue FOR ALL USING (true);
  END IF;
END $$;

-- ── 5. Verify ─────────────────────────────────────────────────────────────

SELECT 'raw_uploads'           AS tbl, count(*) FROM public.raw_uploads
UNION ALL
SELECT 'category_review_queue',         count(*) FROM public.category_review_queue
UNION ALL
SELECT 'sales (package_id col exists)', count(*) FROM public.sales WHERE package_id IS NOT NULL;
