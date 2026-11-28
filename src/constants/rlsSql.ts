export const RLS_POLICIES_SQL = `-- GovernmentWater: Non-destructive Schema Extension & Row Level Security (RLS)
-- Safe to run on your existing public.complaints table (never drops or recreates the table).

ALTER TABLE public.complaints ADD COLUMN IF NOT EXISTS latitude double precision;
ALTER TABLE public.complaints ADD COLUMN IF NOT EXISTS longitude double precision;
ALTER TABLE public.complaints ADD COLUMN IF NOT EXISTS address text;
ALTER TABLE public.complaints ADD COLUMN IF NOT EXISTS voice_transcript text;
ALTER TABLE public.complaints ADD COLUMN IF NOT EXISTS translated_description text;
ALTER TABLE public.complaints ADD COLUMN IF NOT EXISTS original_language text;
ALTER TABLE public.complaints ADD COLUMN IF NOT EXISTS input_method text DEFAULT 'text';

ALTER TABLE public.complaints ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public complaint submission" ON public.complaints;
DROP POLICY IF EXISTS "Allow authenticated authority read" ON public.complaints;
DROP POLICY IF EXISTS "Allow authenticated authority update" ON public.complaints;

CREATE POLICY "Allow public complaint submission"
ON public.complaints
FOR INSERT
TO anon, authenticated
WITH CHECK (
  status = 'Submitted'
  AND (assigned_authority IS NULL OR assigned_authority = 'Unassigned')
  AND char_length(trim(resident_name)) >= 2
  AND char_length(trim(phone)) >= 7
  AND char_length(trim(village)) >= 2
  AND char_length(trim(description)) >= 10
);

CREATE POLICY "Allow authenticated authority read"
ON public.complaints
FOR SELECT
TO authenticated
USING (true);

CREATE POLICY "Allow authenticated authority update"
ON public.complaints
FOR UPDATE
TO authenticated
USING (true)
WITH CHECK (
  status IN ('Submitted', 'Under Review', 'Assigned', 'In Progress', 'Resolved', 'Closed')
);

CREATE OR REPLACE FUNCTION public.track_complaint(p_complaint_number text)
RETURNS TABLE (
  id text,
  complaint_number text,
  resident_name text,
  masked_phone text,
  village text,
  complaint_type text,
  description text,
  status text,
  assigned_authority text,
  created_at timestamptz,
  latitude double precision,
  longitude double precision,
  address text,
  voice_transcript text,
  translated_description text,
  original_language text,
  input_method text
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    c.id::text,
    c.complaint_number,
    c.resident_name,
    CASE
      WHEN length(c.phone) >= 4 THEN repeat('*', greatest(length(c.phone) - 4, 2)) || right(c.phone, 4)
      ELSE '****'
    END AS masked_phone,
    c.village,
    c.complaint_type,
    c.description,
    c.status,
    c.assigned_authority,
    c.created_at,
    c.latitude,
    c.longitude,
    c.address,
    c.voice_transcript,
    c.translated_description,
    c.original_language,
    c.input_method
  FROM public.complaints c
  WHERE upper(trim(c.complaint_number)) = upper(trim(p_complaint_number))
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.track_complaint(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.track_complaint(text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_public_complaint_map()
RETURNS TABLE (
  id text,
  complaint_number text,
  village text,
  complaint_type text,
  status text,
  assigned_authority text,
  latitude double precision,
  longitude double precision,
  address text,
  created_at timestamptz
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    c.id::text,
    c.complaint_number,
    c.village,
    c.complaint_type,
    c.status,
    c.assigned_authority,
    c.latitude,
    c.longitude,
    c.address,
    c.created_at
  FROM public.complaints c
  WHERE c.latitude IS NOT NULL AND c.longitude IS NOT NULL
  ORDER BY c.created_at DESC
  LIMIT 500;
$$;

REVOKE ALL ON FUNCTION public.get_public_complaint_map() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_complaint_map() TO anon, authenticated;`;
