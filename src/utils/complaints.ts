import type {
  ComplaintRecord,
  ComplaintStatus,
  ComplaintSubmissionInput,
  PublicMapComplaint,
} from '../types/complaint.ts';
import { AUTHORITY_UNITS, COMPLAINT_STATUSES } from '../types/complaint.ts';

export interface ValidationResult {
  valid: boolean;
  errors: Partial<Record<keyof ComplaintSubmissionInput, string>>;
}

export interface ComplaintMetrics {
  total: number;
  pending: number;
  inProgress: number;
  resolved: number;
  resolvedPercentage: number;
}

export interface StatusChartDatum {
  key: 'pending' | 'inProgress' | 'resolved';
  label: string;
  count: number;
  fill: string;
}

export interface NearbyComplaintItem extends PublicMapComplaint {
  distanceKm: number;
}

export interface CategoryVisualStyle {
  color: string;
  label: string;
}

export function getCategoryVisualStyle(complaintType: string): CategoryVisualStyle {
  switch (complaintType) {
    case 'No Water Supply':
      return { color: '#DC2626', label: 'Water Shortage / No Supply' };
    case 'Pipeline Leakage':
      return { color: '#0284C7', label: 'Pipeline Leakage' };
    case 'Low Water Pressure':
      return { color: '#D97706', label: 'Low Water Pressure' };
    case 'Irregular Water Supply':
      return { color: '#6D28D9', label: 'Irregular Water Supply' };
    case 'Contaminated Water':
      return { color: '#0D9488', label: 'Contaminated Water' };
    default:
      return { color: '#475569', label: complaintType || 'Other Issue' };
  }
}

export function validateComplaintInput(input: ComplaintSubmissionInput): ValidationResult {
  const errors: Partial<Record<keyof ComplaintSubmissionInput, string>> = {};

  const name = (input.resident_name || '').trim();
  const phone = (input.phone || '').trim();
  const village = (input.village || '').trim();
  const complaintType = (input.complaint_type || '').trim();
  const description = (input.description || '').trim();

  if (name.length < 2 || name.length > 120) {
    errors.resident_name = 'Enter resident full name (2 to 120 characters).';
  }

  const digits = phone.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) {
    errors.phone = 'Enter a valid contact phone number (7 to 15 digits).';
  }

  if (village.length < 2 || village.length > 120) {
    errors.village = 'Enter village or ward name (2 to 120 characters).';
  }

  if (!complaintType) {
    errors.complaint_type = 'Select a complaint category.';
  }

  if (description.length < 10 || description.length > 2000) {
    errors.description = 'Describe the water issue in at least 10 characters.';
  }

  if (
    input.latitude !== undefined &&
    input.latitude !== null &&
    (Number.isNaN(input.latitude) || input.latitude < -90 || input.latitude > 90)
  ) {
    errors.latitude = 'Latitude must be between -90 and 90.';
  }

  if (
    input.longitude !== undefined &&
    input.longitude !== null &&
    (Number.isNaN(input.longitude) || input.longitude < -180 || input.longitude > 180)
  ) {
    errors.longitude = 'Longitude must be between -180 and 180.';
  }

  if (input.translated_description && input.translated_description.trim().length > 0 && !input.translation_confirmed) {
    errors.translation_confirmed =
      'Please review and confirm the translated English complaint before submitting.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function generateComplaintNumber(date = new Date(), randomSuffix?: number): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  const num =
    typeof randomSuffix === 'number'
      ? Math.abs(Math.floor(randomSuffix)) % 10000
      : Math.floor(1000 + Math.random() * 9000);
  const code = String(num).padStart(4, '0');
  return `GW-${year}${month}${day}-${code}`;
}

export function maskPhoneNumber(phone: string): string {
  const cleaned = (phone || '').trim();
  if (cleaned.length <= 4) {
    return '****';
  }
  const visible = cleaned.slice(-4);
  const maskedLen = Math.max(cleaned.length - 4, 4);
  return `${'*'.repeat(maskedLen)}${visible}`;
}

export function computeComplaintMetrics(complaints: ComplaintRecord[]): ComplaintMetrics {
  let pending = 0;
  let inProgress = 0;
  let resolved = 0;

  for (const item of complaints) {
    const status = item.status;
    if (status === 'Submitted' || status === 'Under Review') {
      pending += 1;
    } else if (status === 'Assigned' || status === 'In Progress') {
      inProgress += 1;
    } else if (status === 'Resolved' || status === 'Closed') {
      resolved += 1;
    }
  }

  const total = complaints.length;
  const resolvedPercentage = total === 0 ? 0 : Math.round((resolved / total) * 100);

  return {
    total,
    pending,
    inProgress,
    resolved,
    resolvedPercentage,
  };
}

export function getStatusChartData(complaints: ComplaintRecord[]): StatusChartDatum[] {
  const metrics = computeComplaintMetrics(complaints);
  return [
    { key: 'pending', label: 'Pending', count: metrics.pending, fill: '#D97706' },
    { key: 'inProgress', label: 'In Progress', count: metrics.inProgress, fill: '#0284C7' },
    { key: 'resolved', label: 'Resolved', count: metrics.resolved, fill: '#16A34A' },
  ];
}

export function filterComplaints(
  complaints: ComplaintRecord[],
  options: {
    search?: string;
    status?: string;
    village?: string;
    category?: string;
    authority?: string;
  },
): ComplaintRecord[] {
  const searchTerm = (options.search || '').trim().toLowerCase();
  const statusFilter = (options.status || 'All').trim();
  const villageFilter = (options.village || 'All').trim();
  const categoryFilter = (options.category || 'All').trim();
  const authorityFilter = (options.authority || 'All').trim();

  return complaints.filter((item) => {
    if (statusFilter !== 'All' && item.status !== statusFilter) {
      return false;
    }
    if (villageFilter !== 'All' && item.village !== villageFilter) {
      return false;
    }
    if (categoryFilter !== 'All' && item.complaint_type !== categoryFilter) {
      return false;
    }
    if (authorityFilter !== 'All') {
      const normalizedUnit = item.assigned_authority || 'Unassigned';
      if (normalizedUnit !== authorityFilter) {
        return false;
      }
    }
    if (!searchTerm) {
      return true;
    }
    return (
      item.complaint_number.toLowerCase().includes(searchTerm) ||
      item.resident_name.toLowerCase().includes(searchTerm) ||
      item.village.toLowerCase().includes(searchTerm) ||
      item.complaint_type.toLowerCase().includes(searchTerm) ||
      (item.assigned_authority || '').toLowerCase().includes(searchTerm) ||
      (item.address || '').toLowerCase().includes(searchTerm)
    );
  });
}

export interface AuthorityWorkloadRow {
  unit: string;
  total: number;
  pending: number;
  inProgress: number;
  resolved: number;
  resolvedPercentage: number;
}

export function computeAuthorityWorkloads(
  complaints: ComplaintRecord[],
): AuthorityWorkloadRow[] {
  const bucketMap = new Map<string, ComplaintRecord[]>();
  for (const unit of AUTHORITY_UNITS) {
    bucketMap.set(unit, []);
  }
  for (const record of complaints) {
    const unit = (record.assigned_authority || '').trim() || 'Unassigned';
    const existing = bucketMap.get(unit);
    if (existing) {
      existing.push(record);
    } else {
      bucketMap.set(unit, [record]);
    }
  }

  return Array.from(bucketMap.entries()).map(([unit, rows]) => {
    const metrics = computeComplaintMetrics(rows);
    return {
      unit,
      total: metrics.total,
      pending: metrics.pending,
      inProgress: metrics.inProgress,
      resolved: metrics.resolved,
      resolvedPercentage: metrics.resolvedPercentage,
    };
  });
}

export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const formulaSafe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(formulaSafe)) {
    return `"${formulaSafe.replace(/"/g, '""')}"`;
  }
  return formulaSafe;
}

export function buildComplaintsCsv(complaints: ComplaintRecord[]): string {
  const headers = [
    'complaint_number',
    'created_at',
    'resident_name',
    'phone',
    'village',
    'complaint_type',
    'status',
    'assigned_authority',
    'input_method',
    'original_language',
    'description',
    'voice_transcript',
    'address',
    'latitude',
    'longitude',
  ];

  const lines = [headers.join(',')];
  for (const row of complaints) {
    lines.push(
      [
        row.complaint_number,
        row.created_at,
        row.resident_name,
        row.phone,
        row.village,
        row.complaint_type,
        row.status,
        row.assigned_authority || 'Unassigned',
        row.input_method || 'text',
        row.original_language || 'English',
        row.description,
        row.voice_transcript || '',
        row.address || '',
        row.latitude ?? '',
        row.longitude ?? '',
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }
  return lines.join('\r\n');
}

export function calculateDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const earthRadiusKm = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(earthRadiusKm * c * 100) / 100;
}

export function findNearbyComplaints(
  items: PublicMapComplaint[],
  centerLat: number,
  centerLng: number,
  maxRadiusKm: number,
): NearbyComplaintItem[] {
  return items
    .map((item) => ({
      ...item,
      distanceKm: calculateDistanceKm(centerLat, centerLng, item.latitude, item.longitude),
    }))
    .filter((item) => item.distanceKm <= maxRadiusKm)
    .sort((a, b) => a.distanceKm - b.distanceKm);
}

export function toPublicMapComplaint(record: ComplaintRecord): PublicMapComplaint | null {
  if (typeof record.latitude !== 'number' || typeof record.longitude !== 'number') {
    return null;
  }
  return {
    id: record.id,
    complaint_number: record.complaint_number,
    village: record.village,
    complaint_type: record.complaint_type,
    status: record.status,
    assigned_authority: record.assigned_authority,
    latitude: record.latitude,
    longitude: record.longitude,
    address: record.address,
    created_at: record.created_at,
  };
}

export function getStatusStepIndex(status: string): number {
  const normalized = status === 'Closed' ? 'Resolved' : status;
  const steps: ComplaintStatus[] = ['Submitted', 'Under Review', 'Assigned', 'In Progress', 'Resolved'];
  const idx = steps.indexOf(normalized as ComplaintStatus);
  return idx === -1 ? 0 : idx;
}

export function isValidComplaintStatus(status: string): status is ComplaintStatus {
  return (COMPLAINT_STATUSES as readonly string[]).includes(status);
}

export function validateSupabaseUrlFormat(rawUrl: string): {
  valid: boolean;
  reason?: string;
} {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    return { valid: false, reason: 'SUPABASE_URL is empty.' };
  }
  if (trimmed.startsWith('sb_publishable_') || trimmed.startsWith('sb_secret_')) {
    return {
      valid: false,
      reason:
        'A Supabase key (sb_publishable_...) was supplied instead of the Project API URL (https://<project-ref>.supabase.co).',
    };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { valid: false, reason: 'SUPABASE_URL must start with https://.' };
    }
    return { valid: true };
  } catch {
    return {
      valid: false,
      reason: 'SUPABASE_URL is not a valid URL (expected https://<project-ref>.supabase.co).',
    };
  }
}
