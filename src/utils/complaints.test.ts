import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildComplaintsCsv,
  calculateDistanceKm,
  computeAuthorityWorkloads,
  computeComplaintMetrics,
  escapeCsvCell,
  filterComplaints,
  findNearbyComplaints,
  generateComplaintNumber,
  getCategoryVisualStyle,
  getStatusChartData,
  getStatusStepIndex,
  isValidComplaintStatus,
  maskPhoneNumber,
  toPublicMapComplaint,
  validateComplaintInput,
  validateSupabaseUrlFormat,
} from './complaints.ts';
import type { ComplaintRecord, PublicMapComplaint } from '../types/complaint.ts';

const sampleList: ComplaintRecord[] = [
  {
    id: '1',
    complaint_number: 'GW-20261127-1001',
    resident_name: 'Asha Devi',
    phone: '9876543210',
    village: 'Rampur',
    complaint_type: 'No Water Supply',
    description: 'No overhead tank supply since 3 days in Ward 4.',
    status: 'Submitted',
    assigned_authority: 'Unassigned',
    created_at: '2026-11-27T08:00:00Z',
    latitude: 26.8467,
    longitude: 80.9462,
    address: 'Ward 4, Rampur',
    voice_transcript: null,
    translated_description: null,
    original_language: null,
    input_method: 'text',
  },
  {
    id: '2',
    complaint_number: 'GW-20261127-1002',
    resident_name: 'Ramesh Kumar',
    phone: '9812345678',
    village: 'Kishanpur',
    complaint_type: 'Pipeline Leakage',
    description: 'Main line valve leaking near primary school road.',
    status: 'In Progress',
    assigned_authority: 'Block A Field Engineering Unit',
    created_at: '2026-11-26T10:30:00Z',
    latitude: 26.862,
    longitude: 80.958,
    address: 'Primary School Road, Kishanpur',
    voice_transcript: 'Primary school road par pipe leak hai',
    translated_description: 'Main line valve leaking near primary school road.',
    original_language: 'Hinglish',
    input_method: 'voice',
  },
  {
    id: '3',
    complaint_number: 'GW-20261125-1003',
    resident_name: 'Meena Patel',
    phone: '9988776655',
    village: 'Rampur',
    complaint_type: 'Contaminated Water',
    description: 'Turbid water reported at eastern standpost.',
    status: 'Resolved',
    assigned_authority: 'District Water Quality Lab',
    created_at: '2026-11-25T14:15:00Z',
    latitude: null,
    longitude: null,
    address: null,
    voice_transcript: null,
    translated_description: null,
    original_language: null,
    input_method: 'text',
  },
];

test('validateComplaintInput rejects empty fields, requires translation confirmation, and accepts valid complaint', () => {
  const invalid = validateComplaintInput({
    resident_name: 'A',
    phone: '123',
    village: '',
    complaint_type: '',
    description: 'short',
  });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.resident_name);
  assert.ok(invalid.errors.phone);
  assert.ok(invalid.errors.village);
  assert.ok(invalid.errors.complaint_type);
  assert.ok(invalid.errors.description);

  const unconfirmedVoice = validateComplaintInput({
    resident_name: 'Suresh Verma',
    phone: '+91 98765 43210',
    village: 'Madhavpur',
    complaint_type: 'Pipeline Leakage',
    description: 'Main distribution pipe burst near community well.',
    translated_description: 'Main distribution pipe burst near community well.',
    translation_confirmed: false,
  });
  assert.equal(unconfirmedVoice.valid, false);
  assert.ok(unconfirmedVoice.errors.translation_confirmed);

  const valid = validateComplaintInput({
    resident_name: 'Suresh Verma',
    phone: '+91 98765 43210',
    village: 'Madhavpur',
    complaint_type: 'Pipeline Leakage',
    description: 'Main distribution pipe burst near community well.',
    translated_description: 'Main distribution pipe burst near community well.',
    translation_confirmed: true,
  });
  assert.equal(valid.valid, true);
  assert.deepEqual(valid.errors, {});
});

test('generateComplaintNumber formats deterministic tracking identifier', () => {
  const d = new Date('2026-11-27T12:00:00Z');
  assert.equal(generateComplaintNumber(d, 42), 'GW-20261127-0042');
});

test('maskPhoneNumber preserves only last 4 characters', () => {
  assert.equal(maskPhoneNumber('9876543210'), '******3210');
  assert.equal(maskPhoneNumber('123'), '****');
});

test('computeComplaintMetrics aggregates statuses and resolved percentage accurately', () => {
  const metrics = computeComplaintMetrics(sampleList);
  assert.deepEqual(metrics, {
    total: 3,
    pending: 1,
    inProgress: 1,
    resolved: 1,
    resolvedPercentage: 33,
  });

  const emptyMetrics = computeComplaintMetrics([]);
  assert.deepEqual(emptyMetrics, {
    total: 0,
    pending: 0,
    inProgress: 0,
    resolved: 0,
    resolvedPercentage: 0,
  });
});

test('getStatusChartData returns ordered status buckets for Recharts', () => {
  const chartData = getStatusChartData(sampleList);
  assert.equal(chartData.length, 3);
  assert.deepEqual(
    chartData.map((d) => ({ label: d.label, count: d.count })),
    [
      { label: 'Pending', count: 1 },
      { label: 'In Progress', count: 1 },
      { label: 'Resolved', count: 1 },
    ],
  );
});

test('filterComplaints filters by status, village, and search query', () => {
  assert.equal(filterComplaints(sampleList, { status: 'Submitted' }).length, 1);
  assert.equal(filterComplaints(sampleList, { village: 'Rampur' }).length, 2);
  assert.equal(filterComplaints(sampleList, { search: '1002' })[0].resident_name, 'Ramesh Kumar');
});

test('Haversine distance and nearby complaint search work accurately without PII', () => {
  const dist = calculateDistanceKm(26.8467, 80.9462, 26.862, 80.958);
  assert.ok(dist > 1.5 && dist < 3.0);

  const mapItems = sampleList
    .map(toPublicMapComplaint)
    .filter((item): item is PublicMapComplaint => item !== null);
  assert.equal(mapItems.length, 2);
  // Ensure PII fields are completely absent from public map DTO
  assert.equal('phone' in mapItems[0], false);
  assert.equal('resident_name' in mapItems[0], false);

  const nearby = findNearbyComplaints(mapItems, 26.8467, 80.9462, 5);
  assert.equal(nearby.length, 2);
  assert.equal(nearby[0].complaint_number, 'GW-20261127-1001');
  assert.equal(nearby[0].distanceKm, 0);
});

test('category colors map distinctly for water shortage, leakage, low pressure, and irregular supply', () => {
  const colors = [
    getCategoryVisualStyle('No Water Supply').color,
    getCategoryVisualStyle('Pipeline Leakage').color,
    getCategoryVisualStyle('Low Water Pressure').color,
    getCategoryVisualStyle('Irregular Water Supply').color,
  ];
  assert.equal(new Set(colors).size, 4);
});

test('status helpers validate statuses and map timeline steps', () => {
  assert.equal(isValidComplaintStatus('In Progress'), true);
  assert.equal(isValidComplaintStatus('Arbitrary'), false);
  assert.equal(getStatusStepIndex('Submitted'), 0);
  assert.equal(getStatusStepIndex('In Progress'), 3);
  assert.equal(getStatusStepIndex('Closed'), 4);
});

test('validateSupabaseUrlFormat detects publishable key pasted as URL', () => {
  const keyAsUrl = validateSupabaseUrlFormat('sb_publishable_Nh0VhqcziorLbGo5UwFcVg_XsJ1sXM1');
  assert.equal(keyAsUrl.valid, false);
  assert.match(keyAsUrl.reason || '', /publishable/i);

  const validUrl = validateSupabaseUrlFormat('https://xyzcompany.supabase.co');
  assert.equal(validUrl.valid, true);
});

test('computeAuthorityWorkloads aggregates counts per field unit and filterComplaints filters by category/authority', () => {
  const workloads = computeAuthorityWorkloads(sampleList);
  const unassigned = workloads.find((w) => w.unit === 'Unassigned');
  const blockA = workloads.find((w) => w.unit === 'Block A Field Engineering Unit');
  const qualityLab = workloads.find((w) => w.unit === 'District Water Quality Lab');

  assert.equal(unassigned?.pending, 1);
  assert.equal(blockA?.inProgress, 1);
  assert.equal(qualityLab?.resolved, 1);

  assert.equal(
    filterComplaints(sampleList, { category: 'Pipeline Leakage' }).length,
    1,
  );
  assert.equal(
    filterComplaints(sampleList, { authority: 'Unassigned' }).length,
    1,
  );
});

test('buildComplaintsCsv escapes quotes and neutralizes spreadsheet formula injection', () => {
  assert.equal(escapeCsvCell('=CMD("calc")'), '"\'=CMD(""calc"")"');
  assert.equal(escapeCsvCell('+1234'), "'+1234");
  const csv = buildComplaintsCsv(sampleList);
  const lines = csv.split('\r\n');
  assert.equal(lines.length, 4);
  assert.match(lines[0], /^complaint_number,created_at,resident_name/);
  assert.match(lines[2], /GW-20261127-1002/);
});

