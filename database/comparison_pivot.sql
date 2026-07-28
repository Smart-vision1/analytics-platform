CREATE OR REPLACE FUNCTION public.get_comparison_data(
  p_fy_left text,
  p_fy_right text,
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
  fy_left_revenue numeric,
  fy_left_admissions bigint,
  fy_left_arpu numeric,
  fy_right_revenue numeric,
  fy_right_admissions bigint,
  fy_right_arpu numeric
) AS $$
BEGIN
  RETURN QUERY
  SELECT
    s.centre_name,
    s.product,
    s.category,
    COALESCE(SUM(CASE WHEN s.fy = p_fy_left THEN s.revenue END), 0) as fy_left_revenue,
    COALESCE(COUNT(CASE WHEN s.fy = p_fy_left AND s.is_admission = true THEN 1 END), 0) as fy_left_admissions,
    CASE
      WHEN COUNT(CASE WHEN s.fy = p_fy_left AND s.is_admission = true THEN 1 END) > 0
      THEN SUM(CASE WHEN s.fy = p_fy_left THEN s.revenue END)::numeric /
           COUNT(CASE WHEN s.fy = p_fy_left AND s.is_admission = true THEN 1 END)
      ELSE 0
    END as fy_left_arpu,
    COALESCE(SUM(CASE WHEN s.fy = p_fy_right THEN s.revenue END), 0) as fy_right_revenue,
    COALESCE(COUNT(CASE WHEN s.fy = p_fy_right AND s.is_admission = true THEN 1 END), 0) as fy_right_admissions,
    CASE
      WHEN COUNT(CASE WHEN s.fy = p_fy_right AND s.is_admission = true THEN 1 END) > 0
      THEN SUM(CASE WHEN s.fy = p_fy_right THEN s.revenue END)::numeric /
           COUNT(CASE WHEN s.fy = p_fy_right AND s.is_admission = true THEN 1 END)
      ELSE 0
    END as fy_right_arpu
  FROM public.sales s
  WHERE s.fy IN (p_fy_left, p_fy_right)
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
