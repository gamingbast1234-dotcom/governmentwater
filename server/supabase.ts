import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  ComplaintRecord,
  ComplaintSubmissionInput,
  DatabaseConnectionStatus,
  PublicMapComplaint,
  TrackedComplaint,
} from '../src/types/complaint.ts';
import {
  generateComplaintNumber,
  maskPhoneNumber,
  toPublicMapComplaint,
  validateSupabaseUrlFormat,
} from '../src/utils/complaints.ts';
import { isGeminiConfigured } from './gemini.ts';

function readEnvConfig() {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const publishableKey = (
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    ''
  ).trim();
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  return { url, publishableKey, serviceRoleKey };
}

function getServerClient(preferServiceRole = true): {
  client: SupabaseClient | null;
  mode: 'supabase' | 'preview';
  configMessage: string;
} {
  const { url, publishableKey, serviceRoleKey } = readEnvConfig();
  const urlCheck = validateSupabaseUrlFormat(url);

  if (!url) {
    return {
      client: null,
      mode: 'preview',
      configMessage:
        'SUPABASE_URL is not configured in environment secrets. Running in local preview store.',
    };
  }

  if (!urlCheck.valid) {
    return {
      client: null,
      mode: 'preview',
      configMessage: urlCheck.reason || 'Invalid SUPABASE_URL format.',
    };
  }

  const keyToUse = preferServiceRole ? serviceRoleKey || publishableKey : publishableKey || serviceRoleKey;

  if (!keyToUse) {
    return {
      client: null,
      mode: 'preview',
      configMessage:
        'Neither SUPABASE_SERVICE_ROLE_KEY nor SUPABASE_PUBLISHABLE_KEY is configured.',
    };
  }

  const client = createClient(url, keyToUse, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  return {
    client,
    mode: 'supabase',
    configMessage: 'Supabase client initialized from environment variables.',
  };
}

const COMPLAINT_SELECT_COLUMNS =
  'id, complaint_number, resident_name, phone, village, complaint_type, description, status, assigned_authority, created_at, latitude, longitude, address, voice_transcript, translated_description, original_language, input_method';

// Local preview store used ONLY when SUPABASE_URL / keys are not configured yet.
const previewComplaints: ComplaintRecord[] = [
  {
    id: 'preview-1',
    complaint_number: 'GW-20261126-4108',
    resident_name: 'Lakshmi Narayanan',
    phone: '9845012345',
    village: 'Sundarpur',
    complaint_type: 'No Water Supply',
    description:
      'Morning overhead tank release did not reach Ward 3 east lane for the past 48 hours.',
    status: 'In Progress',
    assigned_authority: 'Block A Field Engineering Unit',
    created_at: '2026-11-26T07:45:00.000Z',
    latitude: 26.8482,
    longitude: 80.9467,
    address: 'Ward 3 East Lane, Sundarpur',
    voice_transcript: 'सुंदरपुर वार्ड 3 में दो दिन से सुबह का पानी नहीं आ रहा है।',
    translated_description:
      'Morning overhead tank release did not reach Ward 3 east lane for the past 48 hours.',
    original_language: 'Hindi',
    input_method: 'voice',
  },
  {
    id: 'preview-2',
    complaint_number: 'GW-20261126-2914',
    resident_name: 'Harish Chandra',
    phone: '9711223344',
    village: 'Kishanpur',
    complaint_type: 'Pipeline Leakage',
    description:
      'Visible underground joint leak near the panchayat primary school causing low tail-end pressure.',
    status: 'Assigned',
    assigned_authority: 'Block B Pipeline Maintenance Team',
    created_at: '2026-11-26T11:20:00.000Z',
    latitude: 26.8615,
    longitude: 80.9592,
    address: 'Panchayat Primary School Road, Kishanpur',
    voice_transcript: null,
    translated_description: null,
    original_language: 'English',
    input_method: 'text',
  },
  {
    id: 'preview-3',
    complaint_number: 'GW-20261125-7731',
    resident_name: 'Savita Devi',
    phone: '9898765432',
    village: 'Rampur',
    complaint_type: 'Low Water Pressure',
    description:
      'Severely reduced pressure at Ward 1 standposts during evening distribution hours.',
    status: 'Under Review',
    assigned_authority: 'District Water Quality Lab',
    created_at: '2026-11-25T15:10:00.000Z',
    latitude: 26.8371,
    longitude: 80.9314,
    address: 'Community Standpost #4, Rampur',
    voice_transcript: 'Rampur standpost par shaam ko pani ka pressure bahut kam aa raha hai',
    translated_description:
      'Severely reduced pressure at Ward 1 standposts during evening distribution hours.',
    original_language: 'Hinglish',
    input_method: 'voice',
  },
  {
    id: 'preview-4',
    complaint_number: 'GW-20261124-5520',
    resident_name: 'Mahesh Yadav',
    phone: '9922110099',
    village: 'Nandgaon',
    complaint_type: 'Irregular Water Supply',
    description:
      'Supply schedule shifts daily without notice; tanker backup needed near market square.',
    status: 'Resolved',
    assigned_authority: 'Rural Borewell & Handpump Cell',
    created_at: '2026-11-24T09:05:00.000Z',
    latitude: 26.8548,
    longitude: 80.9225,
    address: 'Market Square, Nandgaon',
    voice_transcript: null,
    translated_description: null,
    original_language: 'English',
    input_method: 'text',
  },
];

export async function testSupabaseConnection(): Promise<DatabaseConnectionStatus> {
  const { url, publishableKey, serviceRoleKey } = readEnvConfig();
  const urlCheck = validateSupabaseUrlFormat(url);
  const checkedAt = new Date().toISOString();
  const geminiConfigured = isGeminiConfigured();

  if (!urlCheck.valid || (!publishableKey && !serviceRoleKey)) {
    return {
      connected: false,
      mode: 'preview',
      table: 'public.complaints',
      urlConfigured: url.length > 0,
      urlValid: urlCheck.valid,
      publishableKeyConfigured: publishableKey.length > 0,
      serviceRoleConfigured: serviceRoleKey.length > 0,
      rlsSafeClientReady: urlCheck.valid && publishableKey.length > 0,
      geminiConfigured,
      latencyMs: null,
      rowCount: previewComplaints.length,
      message: !urlCheck.valid
        ? urlCheck.reason || 'SUPABASE_URL is missing or invalid.'
        : 'Add SUPABASE_PUBLISHABLE_KEY and SUPABASE_SERVICE_ROLE_KEY in Secrets to test live connectivity.',
      checkedAt,
    };
  }

  const { client } = getServerClient(true);
  if (!client) {
    return {
      connected: false,
      mode: 'preview',
      table: 'public.complaints',
      urlConfigured: true,
      urlValid: urlCheck.valid,
      publishableKeyConfigured: publishableKey.length > 0,
      serviceRoleConfigured: serviceRoleKey.length > 0,
      rlsSafeClientReady: urlCheck.valid && publishableKey.length > 0,
      geminiConfigured,
      latencyMs: null,
      rowCount: null,
      message: 'Failed to construct Supabase client.',
      checkedAt,
    };
  }

  const start = Date.now();
  const { count, error } = await client
    .from('complaints')
    .select('id', { count: 'exact', head: true });
  const latencyMs = Date.now() - start;

  if (error) {
    return {
      connected: false,
      mode: 'supabase',
      table: 'public.complaints',
      urlConfigured: true,
      urlValid: true,
      publishableKeyConfigured: publishableKey.length > 0,
      serviceRoleConfigured: serviceRoleKey.length > 0,
      rlsSafeClientReady: publishableKey.length > 0,
      geminiConfigured,
      latencyMs,
      rowCount: null,
      message: `Supabase query error on public.complaints: ${error.message}`,
      checkedAt,
    };
  }

  return {
    connected: true,
    mode: 'supabase',
    table: 'public.complaints',
    urlConfigured: true,
    urlValid: true,
    publishableKeyConfigured: publishableKey.length > 0,
    serviceRoleConfigured: serviceRoleKey.length > 0,
    rlsSafeClientReady: publishableKey.length > 0,
    geminiConfigured,
    latencyMs,
    rowCount: count ?? 0,
    message: `Connected to Supabase public.complaints (${count ?? 0} records accessible).`,
    checkedAt,
  };
}

export async function createComplaint(
  input: ComplaintSubmissionInput,
): Promise<{ complaint: ComplaintRecord; mode: 'supabase' | 'preview' }> {
  const complaintNumber = generateComplaintNumber();
  const { client, mode } = getServerClient(false);

  const normalizedRecord = {
    complaint_number: complaintNumber,
    resident_name: input.resident_name.trim(),
    phone: input.phone.trim(),
    village: input.village.trim(),
    complaint_type: input.complaint_type.trim(),
    description: input.description.trim(),
    status: 'Submitted',
    assigned_authority: 'Unassigned',
    latitude: typeof input.latitude === 'number' ? input.latitude : null,
    longitude: typeof input.longitude === 'number' ? input.longitude : null,
    address: input.address ? input.address.trim() : null,
    voice_transcript: input.voice_transcript ? input.voice_transcript.trim() : null,
    translated_description: input.translated_description
      ? input.translated_description.trim()
      : null,
    original_language: input.original_language ? input.original_language.trim() : 'English',
    input_method: input.input_method === 'voice' ? 'voice' : 'text',
  };

  if (mode === 'preview' || !client) {
    const newRecord: ComplaintRecord = {
      id: `preview-${Date.now()}`,
      ...normalizedRecord,
      created_at: new Date().toISOString(),
    };
    previewComplaints.unshift(newRecord);
    return { complaint: newRecord, mode: 'preview' };
  }

  const { data, error } = await client
    .from('complaints')
    .insert(normalizedRecord)
    .select(COMPLAINT_SELECT_COLUMNS)
    .single();

  if (error) {
    const serviceClientResult = getServerClient(true);
    if (serviceClientResult.client && serviceClientResult.client !== client) {
      const retry = await serviceClientResult.client
        .from('complaints')
        .select(COMPLAINT_SELECT_COLUMNS)
        .eq('complaint_number', complaintNumber)
        .maybeSingle();
      if (retry.data) {
        return { complaint: retry.data as ComplaintRecord, mode: 'supabase' };
      }
    }
    throw new Error(error.message);
  }

  return { complaint: data as ComplaintRecord, mode: 'supabase' };
}

export async function trackComplaintByNumber(
  complaintNumber: string,
): Promise<{ complaint: TrackedComplaint | null; mode: 'supabase' | 'preview' }> {
  const normalized = complaintNumber.trim().toUpperCase();
  const { client, mode } = getServerClient(true);

  if (mode === 'preview' || !client) {
    const match = previewComplaints.find(
      (c) => c.complaint_number.toUpperCase() === normalized,
    );
    if (!match) {
      return { complaint: null, mode: 'preview' };
    }
    return {
      mode: 'preview',
      complaint: {
        id: match.id,
        complaint_number: match.complaint_number,
        resident_name: match.resident_name,
        masked_phone: maskPhoneNumber(match.phone),
        village: match.village,
        complaint_type: match.complaint_type,
        description: match.description,
        status: match.status,
        assigned_authority: match.assigned_authority,
        created_at: match.created_at,
        latitude: match.latitude,
        longitude: match.longitude,
        address: match.address,
        voice_transcript: match.voice_transcript,
        translated_description: match.translated_description,
        original_language: match.original_language,
        input_method: match.input_method,
      },
    };
  }

  const { data, error } = await client
    .from('complaints')
    .select(COMPLAINT_SELECT_COLUMNS)
    .ilike('complaint_number', normalized)
    .limit(1)
    .maybeSingle();

  if (error) {
    const rpcRes = await client.rpc('track_complaint', {
      p_complaint_number: normalized,
    });
    if (rpcRes.error) {
      throw new Error(error.message);
    }
    const row = Array.isArray(rpcRes.data) ? rpcRes.data[0] : rpcRes.data;
    if (!row) {
      return { complaint: null, mode: 'supabase' };
    }
    return {
      mode: 'supabase',
      complaint: {
        id: String(row.id),
        complaint_number: row.complaint_number,
        resident_name: row.resident_name,
        masked_phone: row.masked_phone || '****',
        village: row.village,
        complaint_type: row.complaint_type,
        description: row.description,
        status: row.status,
        assigned_authority: row.assigned_authority,
        created_at: row.created_at,
        latitude: row.latitude ?? null,
        longitude: row.longitude ?? null,
        address: row.address ?? null,
        voice_transcript: row.voice_transcript ?? null,
        translated_description: row.translated_description ?? null,
        original_language: row.original_language ?? null,
        input_method: row.input_method ?? null,
      },
    };
  }

  if (!data) {
    return { complaint: null, mode: 'supabase' };
  }

  return {
    mode: 'supabase',
    complaint: {
      id: String(data.id),
      complaint_number: data.complaint_number,
      resident_name: data.resident_name,
      masked_phone: maskPhoneNumber(data.phone || ''),
      village: data.village,
      complaint_type: data.complaint_type,
      description: data.description,
      status: data.status,
      assigned_authority: data.assigned_authority,
      created_at: data.created_at,
      latitude: data.latitude ?? null,
      longitude: data.longitude ?? null,
      address: data.address ?? null,
      voice_transcript: data.voice_transcript ?? null,
      translated_description: data.translated_description ?? null,
      original_language: data.original_language ?? null,
      input_method: data.input_method ?? null,
    },
  };
}

// Public-safe map listing: NEVER includes phone or resident_name
export async function listPublicMapComplaints(): Promise<{
  complaints: PublicMapComplaint[];
  mode: 'supabase' | 'preview';
}> {
  const { client, mode } = getServerClient(true);

  if (mode === 'preview' || !client) {
    const items = previewComplaints
      .map(toPublicMapComplaint)
      .filter((item): item is PublicMapComplaint => item !== null)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    return { complaints: items, mode: 'preview' };
  }

  const rpcRes = await client.rpc('get_public_complaint_map');
  if (!rpcRes.error && Array.isArray(rpcRes.data)) {
    return {
      complaints: rpcRes.data.map((row) => ({
        id: String(row.id),
        complaint_number: row.complaint_number,
        village: row.village,
        complaint_type: row.complaint_type,
        status: row.status,
        assigned_authority: row.assigned_authority ?? null,
        latitude: Number(row.latitude),
        longitude: Number(row.longitude),
        address: row.address ?? null,
        created_at: row.created_at,
      })),
      mode: 'supabase',
    };
  }

  // Fallback to explicit non-PII column projection when service_role is configured
  const { data, error } = await client
    .from('complaints')
    .select(
      'id, complaint_number, village, complaint_type, status, assigned_authority, latitude, longitude, address, created_at',
    )
    .not('latitude', 'is', null)
    .not('longitude', 'is', null)
    .order('created_at', { ascending: false })
    .limit(500);

  if (error) {
    throw new Error(error.message);
  }

  return {
    complaints: (data || []).map((row) => ({
      id: String(row.id),
      complaint_number: row.complaint_number,
      village: row.village,
      complaint_type: row.complaint_type,
      status: row.status,
      assigned_authority: row.assigned_authority ?? null,
      latitude: Number(row.latitude),
      longitude: Number(row.longitude),
      address: row.address ?? null,
      created_at: row.created_at,
    })),
    mode: 'supabase',
  };
}

export async function listAllComplaints(): Promise<{
  complaints: ComplaintRecord[];
  mode: 'supabase' | 'preview';
}> {
  const { client, mode } = getServerClient(true);

  if (mode === 'preview' || !client) {
    return {
      complaints: [...previewComplaints].sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
      ),
      mode: 'preview',
    };
  }

  const { data, error } = await client
    .from('complaints')
    .select(COMPLAINT_SELECT_COLUMNS)
    .order('created_at', { ascending: false })
    .limit(500);

  if (error) {
    throw new Error(error.message);
  }

  return {
    complaints: (data || []).map((row) => ({
      ...row,
      id: String(row.id),
    })) as ComplaintRecord[],
    mode: 'supabase',
  };
}

export async function updateComplaintById(
  id: string,
  updates: { status?: string; assigned_authority?: string },
): Promise<{ complaint: ComplaintRecord; mode: 'supabase' | 'preview' }> {
  const { client, mode } = getServerClient(true);

  if (mode === 'preview' || !client) {
    const idx = previewComplaints.findIndex((item) => item.id === id);
    if (idx === -1) {
      throw new Error('Complaint record not found.');
    }
    const existing = previewComplaints[idx];
    const updated: ComplaintRecord = {
      ...existing,
      status: updates.status ?? existing.status,
      assigned_authority:
        updates.assigned_authority !== undefined
          ? updates.assigned_authority
          : existing.assigned_authority,
    };
    previewComplaints[idx] = updated;
    return { complaint: updated, mode: 'preview' };
  }

  const payload: Record<string, string> = {};
  if (updates.status !== undefined) {
    payload.status = updates.status;
  }
  if (updates.assigned_authority !== undefined) {
    payload.assigned_authority = updates.assigned_authority;
  }

  const { data, error } = await client
    .from('complaints')
    .update(payload)
    .eq('id', id)
    .select(COMPLAINT_SELECT_COLUMNS)
    .single();

  if (error) {
    throw new Error(error.message);
  }

  return {
    complaint: { ...data, id: String(data.id) } as ComplaintRecord,
    mode: 'supabase',
  };
}

export async function bulkUpdateComplaints(
  ids: string[],
  updates: { status?: string; assigned_authority?: string },
): Promise<{ complaints: ComplaintRecord[]; count: number; mode: 'supabase' | 'preview' }> {
  const uniqueIds = Array.from(new Set(ids.map((id) => id.trim()).filter(Boolean)));
  if (uniqueIds.length === 0) {
    throw new Error('Select at least one complaint to update.');
  }

  const { client, mode } = getServerClient(true);

  if (mode === 'preview' || !client) {
    const idSet = new Set(uniqueIds);
    const updatedRows: ComplaintRecord[] = [];
    for (let i = 0; i < previewComplaints.length; i += 1) {
      const existing = previewComplaints[i];
      if (!idSet.has(existing.id)) continue;
      const updated: ComplaintRecord = {
        ...existing,
        status: updates.status ?? existing.status,
        assigned_authority:
          updates.assigned_authority !== undefined
            ? updates.assigned_authority
            : existing.assigned_authority,
      };
      previewComplaints[i] = updated;
      updatedRows.push(updated);
    }
    return {
      complaints: updatedRows,
      count: updatedRows.length,
      mode: 'preview',
    };
  }

  const payload: Record<string, string> = {};
  if (updates.status !== undefined) {
    payload.status = updates.status;
  }
  if (updates.assigned_authority !== undefined) {
    payload.assigned_authority = updates.assigned_authority;
  }

  const { data, error } = await client
    .from('complaints')
    .update(payload)
    .in('id', uniqueIds)
    .select(COMPLAINT_SELECT_COLUMNS);

  if (error) {
    throw new Error(error.message);
  }

  const rows = (data || []).map((row) => ({
    ...row,
    id: String(row.id),
  })) as ComplaintRecord[];

  return {
    complaints: rows,
    count: rows.length,
    mode: 'supabase',
  };
}

