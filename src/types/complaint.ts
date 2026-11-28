export const COMPLAINT_TYPES = [
  'No Water Supply',
  'Pipeline Leakage',
  'Low Water Pressure',
  'Irregular Water Supply',
  'Contaminated Water',
  'Handpump / Borewell Repair',
  'Meter / Billing Dispute',
] as const;

export type ComplaintType = (typeof COMPLAINT_TYPES)[number];

export const COMPLAINT_STATUSES = [
  'Submitted',
  'Under Review',
  'Assigned',
  'In Progress',
  'Resolved',
  'Closed',
] as const;

export type ComplaintStatus = (typeof COMPLAINT_STATUSES)[number];

export const AUTHORITY_UNITS = [
  'Unassigned',
  'Block A Field Engineering Unit',
  'Block B Pipeline Maintenance Team',
  'District Water Quality Lab',
  'Rural Borewell & Handpump Cell',
  'Municipal Metering & Revenue Office',
] as const;

export type ComplaintInputMethod = 'text' | 'voice';

export interface ComplaintRecord {
  id: string;
  complaint_number: string;
  resident_name: string;
  phone: string;
  village: string;
  complaint_type: string;
  description: string;
  status: string;
  assigned_authority: string | null;
  created_at: string;
  latitude: number | null;
  longitude: number | null;
  address: string | null;
  voice_transcript: string | null;
  translated_description: string | null;
  original_language: string | null;
  input_method: ComplaintInputMethod | string | null;
}

export interface PublicMapComplaint {
  id: string;
  complaint_number: string;
  village: string;
  complaint_type: string;
  status: string;
  assigned_authority: string | null;
  latitude: number;
  longitude: number;
  address: string | null;
  created_at: string;
}

export interface TrackedComplaint {
  id: string;
  complaint_number: string;
  resident_name: string;
  masked_phone: string;
  village: string;
  complaint_type: string;
  description: string;
  status: string;
  assigned_authority: string | null;
  created_at: string;
  latitude: number | null;
  longitude: number | null;
  address: string | null;
  voice_transcript: string | null;
  translated_description: string | null;
  original_language: string | null;
  input_method: string | null;
}

export interface ComplaintSubmissionInput {
  resident_name: string;
  phone: string;
  village: string;
  complaint_type: string;
  description: string;
  latitude?: number | null;
  longitude?: number | null;
  address?: string | null;
  voice_transcript?: string | null;
  translated_description?: string | null;
  original_language?: string | null;
  input_method?: ComplaintInputMethod;
  translation_confirmed?: boolean;
}

export interface DatabaseConnectionStatus {
  connected: boolean;
  mode: 'supabase' | 'preview';
  table: string;
  urlConfigured: boolean;
  urlValid: boolean;
  publishableKeyConfigured: boolean;
  serviceRoleConfigured: boolean;
  rlsSafeClientReady: boolean;
  geminiConfigured?: boolean;
  latencyMs: number | null;
  rowCount: number | null;
  message: string;
  checkedAt: string;
}
