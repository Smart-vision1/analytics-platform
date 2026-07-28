CREATE OR REPLACE FUNCTION public.apply_category_rules()
RETURNS TABLE(updated_count integer) AS $$
DECLARE
  rule RECORD;
  cnt integer := 0;
  rule_cnt integer := 0;
BEGIN
  FOR rule IN
    SELECT keyword_1, keyword_2, category
    FROM public.course_category_rules
    WHERE expires_at IS NULL OR expires_at > NOW()
    ORDER BY
      CASE WHEN keyword_2 IS NOT NULL THEN 0 ELSE 1 END,
      confirm_count DESC
  LOOP
    IF rule.keyword_2 IS NOT NULL THEN
      -- Two-keyword match: both must appear in course_name
      UPDATE public.sales
      SET category = rule.category,
          is_admission = (
            SELECT category_type = 'Classroom'
            FROM public.categories
            WHERE name = rule.category
            LIMIT 1
          )
      WHERE category IS NULL
        AND course_name IS NOT NULL
        AND LOWER(course_name) LIKE '%' || rule.keyword_1 || '%'
        AND LOWER(course_name) LIKE '%' || rule.keyword_2 || '%';
    ELSE
      -- Single-keyword match
      UPDATE public.sales
      SET category = rule.category,
          is_admission = (
            SELECT category_type = 'Classroom'
            FROM public.categories
            WHERE name = rule.category
            LIMIT 1
          )
      WHERE category IS NULL
        AND course_name IS NOT NULL
        AND LOWER(course_name) LIKE '%' || rule.keyword_1 || '%';
    END IF;

    GET DIAGNOSTICS rule_cnt = ROW_COUNT;
    cnt := cnt + rule_cnt;
  END LOOP;

  RETURN QUERY SELECT cnt;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger logic to auto-apply rules on raw upload inserts
CREATE OR REPLACE FUNCTION public.trigger_apply_rules()
RETURNS trigger AS $$
BEGIN
  PERFORM public.apply_category_rules();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS after_raw_upload_apply_rules ON public.raw_uploads;

CREATE TRIGGER after_raw_upload_apply_rules
  AFTER INSERT ON public.raw_uploads
  FOR EACH ROW
  EXECUTE FUNCTION public.trigger_apply_rules();
