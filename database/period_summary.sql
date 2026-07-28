CREATE OR REPLACE FUNCTION public.get_period_summary(
  p_fy text,
  p_centres text[] DEFAULT NULL,
  p_products text[] DEFAULT NULL,
  p_categories text[] DEFAULT NULL,
  p_months text[] DEFAULT NULL,
  p_days int[] DEFAULT NULL,
  p_modes text[] DEFAULT NULL
)
RETURNS TABLE(
  centre_name text,
  product text,
  category text,
  revenue numeric,
  admissions bigint
) AS $$
BEGIN
  RETURN QUERY
  SELECT
    s.centre_name,
    s.product,
    s.category,
    COALESCE(SUM(s.revenue), 0) as revenue,
    COUNT(CASE WHEN s.is_admission = true THEN 1 END) as admissions
  FROM public.sales s
  WHERE s.fy = p_fy
    AND (p_centres IS NULL OR s.centre_name = ANY(p_centres))
    AND (p_products IS NULL OR s.product = ANY(p_products))
    AND (p_categories IS NULL OR s.category = ANY(p_categories))
    AND (p_months IS NULL OR s.month_name = ANY(p_months))
    AND (p_days IS NULL OR EXTRACT(DAY FROM s.sale_date)::int = ANY(p_days))
    AND (p_modes IS NULL OR s.mode = ANY(p_modes))
  GROUP BY s.centre_name, s.product, s.category
  ORDER BY s.centre_name, s.product, s.category;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
