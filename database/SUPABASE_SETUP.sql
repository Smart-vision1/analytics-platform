-- ═══════════════════════════════════════════════════════════════
-- Analytics — Supabase table setup
-- Run this in your Supabase SQL editor
-- ═══════════════════════════════════════════════════════════════

-- ── 1. centres (master list) ─────────────────────────────────
CREATE TABLE IF NOT EXISTS public.centres (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name         text NOT NULL UNIQUE,
  centre_type  text NOT NULL CHECK (centre_type IN ('COCO','FOFO','Online')),
  city_group   text,                          -- e.g. 'Meridian', 'Coastal', 'Crestview'
  is_active    boolean NOT NULL DEFAULT true,
  is_new       boolean NOT NULL DEFAULT false, -- distinguishes new vs established centres
  created_at   timestamptz DEFAULT now()
);

-- Seed from existing hardcoded list
INSERT INTO public.centres (name, centre_type, city_group, is_new) VALUES
  ('Rivermont',                      'FOFO', NULL,        false),
  ('Lakeview',                 'COCO', NULL,        false),
  ('Brookhaven',                  'FOFO', NULL,        false),
  ('Crestview (North)',      'COCO', 'Crestview', false),
  ('Crestview (West)',   'COCO', 'Crestview', false),
  ('Crestview (East)',     'COCO', 'Crestview', false),
  ('Fairview',                    'FOFO', NULL,        false),
  ('Northgate',                    'COCO', NULL,        false),
  ('Eastwood',                'COCO', NULL,        false),
  ('Hillside',                  'FOFO', NULL,        false),
  ('Meridian Central',                  'FOFO', 'Meridian',     false),
  ('Meridian Westgate',              'FOFO', 'Meridian',     false),
  ('Meridian Parkside',            'FOFO', 'Meridian',     false),
  ('Meridian Northfield',           'FOFO', 'Meridian',     false),
  ('Meridian Southgate',            'FOFO', 'Meridian',     false),
  ('Elmwood',                 'FOFO', NULL,        false),
  ('Oakridge',                 'FOFO', NULL,        false),
  ('Pinehill',                   'FOFO', NULL,        false),
  ('Cedarville',                     'FOFO', NULL,        false),
  ('Silverlake',                 'COCO', NULL,        false),
  ('Ashford',                    'COCO', NULL,        false),
  ('Redwood',                  'FOFO', NULL,        false),
  ('Amberfield',                    'COCO', NULL,        false),
  ('Thornwood',                    'FOFO', NULL,        false),
  ('Duskridge',                   'FOFO', NULL,        false),
  ('Ironbridge',                    'FOFO', NULL,        false),
  ('Havenport',                   'COCO', NULL,        false),
  ('Willowmere',                   'COCO', NULL,        false),
  ('Coastal Harbor',            'FOFO', 'Coastal',    false),
  ('Coastal Westpoint',           'FOFO', 'Coastal',    false),
  ('Coastal Midtown',              'FOFO', 'Coastal',    false),
  ('Coastal Bayview',            'FOFO', 'Coastal',    false),
  ('Coastal Eastside',              'FOFO', 'Coastal',    false),
  ('Fernvale',                    'FOFO', NULL,        false),
  ('Parkgate',                     'FOFO', NULL,        false),
  ('Rosewood',                     'FOFO', NULL,        false),
  ('Sundale',                 'FOFO', NULL,        false),
  ('Maplewood',                      'FOFO', NULL,        false),
  ('Stonebridge',                    'FOFO', NULL,        false),
  ('Windermere',                    'FOFO', NULL,        false),
  ('Clearwater',                    'FOFO', NULL,        false),
  ('Palmgrove',                'FOFO', NULL,        false),
  ('Ashgrove',                  'FOFO', NULL,        false)
ON CONFLICT (name) DO NOTHING;

-- ── 2. centre_products (which products each centre runs) ─────
CREATE TABLE IF NOT EXISTS public.centre_products (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  centre_name text NOT NULL REFERENCES public.centres(name) ON DELETE CASCADE,
  product     text NOT NULL CHECK (product IN ('Product A','Product B','Product C','Product D')),
  is_active   boolean NOT NULL DEFAULT true,
  UNIQUE(centre_name, product)
);

-- ── 3. Enable Row Level Security ─────────────────────────────
ALTER TABLE public.centres         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.centre_products ENABLE ROW LEVEL SECURITY;

-- Allow all authenticated reads (app uses anon key, so allow public read)
CREATE POLICY "Allow public read centres"
  ON public.centres FOR SELECT USING (true);

CREATE POLICY "Allow public read centre_products"
  ON public.centre_products FOR SELECT USING (true);

-- Writes only via service role (admin API calls in future)
-- For now allow all writes since RLS on targets table already set
CREATE POLICY "Allow all write centres"
  ON public.centres FOR ALL USING (true);

CREATE POLICY "Allow all write centre_products"
  ON public.centre_products FOR ALL USING (true);

-- ── 4. Make sure targets and app_users are readable ──────────
-- (Run if not already done)
ALTER TABLE public.targets          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.target_change_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_users        ENABLE ROW LEVEL SECURITY;

CREATE POLICY IF NOT EXISTS "Public read targets"
  ON public.targets FOR SELECT USING (true);

CREATE POLICY IF NOT EXISTS "Public write targets"
  ON public.targets FOR ALL USING (true);

CREATE POLICY IF NOT EXISTS "Public read change log"
  ON public.target_change_log FOR SELECT USING (true);

CREATE POLICY IF NOT EXISTS "Public write change log"
  ON public.target_change_log FOR INSERT USING (true);

CREATE POLICY IF NOT EXISTS "Public read app_users"
  ON public.app_users FOR SELECT USING (true);

-- ── 5. Add updated_at to targets if not present ───────────────
ALTER TABLE public.targets
  ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();

-- ── 6. Verify ─────────────────────────────────────────────────
SELECT 'centres' as tbl, count(*) FROM public.centres
UNION ALL
SELECT 'app_users', count(*) FROM public.app_users
UNION ALL
SELECT 'targets', count(*) FROM public.targets;
