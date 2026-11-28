-- GovernmentWater: Non-destructive Schema Extension & Row Level Security (RLS)
-- IMPORTANT: This script NEVER drops or recreates public.complaints.
-- Run this in the Supabase SQL Editor for your existing public.complaints table.

-- 1. Add location & Hindi voice metadata columns safely if they do not exist yet
ALTER TABLE public.complaints ADD COLUMN IF NOT EXISTS latitude double precision;
ALTER TABLE public.complaints ADD COLUMN IF NOT EXISTS longitude double precision;
ALTER TABLE public.complaints ADD COLUMN IF NOT EXISTS address text;
ALTER TABLE public.complaints ADD COLUMN IF NOT EXISTS voice_transcript text;
ALTER TABLE public.complaints ADD COLUMN IF NOT EXISTS translated_description text;
ALTER TABLE public.complaints ADD COLUMN IF NOT EXISTS original_language text;
ALTER TABLE public.complaints ADD COLUMN IF NOT EXISTS input_method text DEFAULT 'text';

-- 2. Enable Row Level Security on the existing table
ALTER TABLE public.complaints ENABLE ROW LEVEL SECURITY;

-- 3. Clean up any prior policy definitions with the same names (idempotent)
DROP POLICY IF EXISTS "Allow public complaint submission" ON public.complaints;
DROP POLICY IF EXISTS "Allow authenticated authority read" ON public.complaints;
DROP POLICY IF EXISTS "Allow authenticated authority update" ON public.complaints;

-- 4. Allow residents (anon or authenticated) to submit new complaints ONLY in initial state.
-- Prevents callers from forging pre-resolved statuses or assigning authorities on insert.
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

-- 5. Allow authenticated authority users to read all complaints in the dashboard.
-- Anonymous users cannot bulk-scan resident PII (phone/names).
CREATE POLICY "Allow authenticated authority read"
ON public.complaints
FOR SELECT
TO authenticated
USING (true);

-- 6. Allow authenticated authority users to update complaint status and assigned_authority.
CREATE POLICY "Allow authenticated authority update"
ON public.complaints
FOR UPDATE
TO authenticated
USING (true)
WITH CHECK (
  status IN ('Submitted', 'Under Review', 'Assigned', 'In Progress', 'Resolved', 'Closed')
);

-- 7. Secure public complaint tracking RPC (SECURITY DEFINER)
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

-- 8. Secure public complaint map RPC (SECURITY DEFINER)
-- Exposes ONLY authorized map coordinates and issue metadata. Never exposes phone or resident_name.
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
GRANT EXECUTE ON FUNCTION public.get_public_complaint_map() TO anon, authenticated;
