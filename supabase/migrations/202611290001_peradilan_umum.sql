BEGIN;

ALTER TYPE public.jw_audit_category_v1 ADD VALUE IF NOT EXISTS 'peradilan_umum';

DROP FUNCTION IF EXISTS public.jw_record_audit_v1(TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, JSONB, TEXT);

CREATE FUNCTION public.jw_record_audit_v1(
  p_domain TEXT,
  p_site_name TEXT,
  p_category TEXT,
  p_strategy TEXT,
  p_methodology TEXT,
  p_total_score NUMERIC,
  p_grade TEXT,
  p_pillar_scores JSONB,
  p_findings_summary TEXT
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $fn$
DECLARE
  v_audited_at timestamptz;
  current_ranking public.jw_rankings_v1%ROWTYPE;
BEGIN
  IF p_domain IS NULL OR p_domain !~ '^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$' THEN
    RAISE EXCEPTION 'Invalid domain' USING ERRCODE = '22023';
  END IF;
  IF p_category IS NULL OR p_category NOT IN ('umum', 'peradilan_agama', 'peradilan_umum') THEN
    RAISE EXCEPTION 'Invalid category' USING ERRCODE = '22023';
  END IF;
  IF p_strategy IS DISTINCT FROM 'MOBILE' THEN
    RAISE EXCEPTION 'Invalid strategy' USING ERRCODE = '22023';
  END IF;
  IF p_methodology IS DISTINCT FROM 'juru-score-v2' THEN
    RAISE EXCEPTION 'Invalid methodology' USING ERRCODE = '22023';
  END IF;
  IF p_total_score IS NULL OR NOT (p_total_score BETWEEN 0 AND 100) THEN
    RAISE EXCEPTION 'Invalid score' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(p_pillar_scores) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Invalid pillar scores' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_domain || ':' || p_category, 0));

  v_audited_at := pg_catalog.clock_timestamp();

  SELECT * INTO current_ranking
  FROM public.jw_rankings_v1
  WHERE domain = p_domain
    AND category = p_category::public.jw_audit_category_v1
    AND strategy = p_strategy
    AND methodology = p_methodology;

  IF FOUND THEN
    UPDATE public.jw_rankings_v1
    SET site_name = p_site_name,
        total_score = p_total_score,
        score_delta = p_total_score - current_ranking.total_score,
        grade = p_grade,
        audit_count = current_ranking.audit_count + 1,
        pillar_scores = p_pillar_scores,
        findings_summary = p_findings_summary,
        last_audited_at = v_audited_at
    WHERE domain = p_domain
      AND category = p_category::public.jw_audit_category_v1
      AND strategy = p_strategy
      AND methodology = p_methodology;
  ELSE
    INSERT INTO public.jw_rankings_v1 (
      domain, site_name, category, strategy, methodology, total_score, grade, pillar_scores, findings_summary, last_audited_at
    ) VALUES (
      p_domain, p_site_name, p_category::public.jw_audit_category_v1, p_strategy, p_methodology, p_total_score, p_grade, p_pillar_scores, p_findings_summary, v_audited_at
    );
  END IF;

  INSERT INTO public.jw_audit_history_v1 (
    domain, site_name, category, strategy, methodology, total_score, grade, pillar_scores, findings_summary, audited_at
  ) VALUES (
    p_domain, p_site_name, p_category::public.jw_audit_category_v1, p_strategy, p_methodology, p_total_score, p_grade, p_pillar_scores, p_findings_summary, v_audited_at
  );
END;
$fn$;

REVOKE ALL ON FUNCTION public.jw_record_audit_v1(TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, JSONB, TEXT) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.jw_record_audit_v1(TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, JSONB, TEXT) TO service_role;

COMMIT;
