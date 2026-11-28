import { ArrowRight, Check, Copy } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import {
  COMPLAINT_TYPES,
  type ComplaintInputMethod,
  type ComplaintRecord,
  type ComplaintSubmissionInput,
} from '../types/complaint.ts';
import { validateComplaintInput } from '../utils/complaints.ts';
import { HindiVoiceAssistant } from './HindiVoiceAssistant.tsx';
import { LocationPickerMap } from './LocationPickerMap.tsx';

interface SubmitComplaintViewProps {
  onSubmitted: (complaint: ComplaintRecord) => void;
  onTrackNumber: (complaintNumber: string) => void;
}

const INITIAL_FORM: ComplaintSubmissionInput = {
  resident_name: '',
  phone: '',
  village: '',
  complaint_type: COMPLAINT_TYPES[0],
  description: '',
  latitude: null,
  longitude: null,
  address: '',
  voice_transcript: '',
  translated_description: '',
  original_language: 'English',
  input_method: 'text',
  translation_confirmed: false,
};

export function SubmitComplaintView({
  onSubmitted,
  onTrackNumber,
}: SubmitComplaintViewProps) {
  const [form, setForm] = useState<ComplaintSubmissionInput>(INITIAL_FORM);
  const [suggestedCategory, setSuggestedCategory] = useState<string | null>(null);
  const [confidenceNote, setConfidenceNote] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<keyof ComplaintSubmissionInput, string>>
  >({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<{
    complaint: ComplaintRecord;
    mode: 'supabase' | 'preview';
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const handleChange = <K extends keyof ComplaintSubmissionInput>(
    field: K,
    value: ComplaintSubmissionInput[K],
  ) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (fieldErrors[field]) {
      setFieldErrors((prev) => ({ ...prev, [field]: undefined }));
    }
    if (submitError) {
      setSubmitError(null);
    }
  };

  const handleTranslated = (result: {
    voiceTranscript: string;
    englishTranslation: string;
    detectedLanguage: string;
    suggestedCategory: string;
    confidenceNote: string;
    inputMethod: ComplaintInputMethod;
  }) => {
    setForm((prev) => ({
      ...prev,
      voice_transcript: result.voiceTranscript,
      translated_description: result.englishTranslation,
      description: result.englishTranslation,
      original_language: result.detectedLanguage,
      input_method: result.inputMethod,
      complaint_type: result.suggestedCategory || prev.complaint_type,
      translation_confirmed: false,
    }));
    setSuggestedCategory(result.suggestedCategory);
    setConfidenceNote(result.confidenceNote);
    setFieldErrors((prev) => ({
      ...prev,
      description: undefined,
      complaint_type: undefined,
      translation_confirmed: undefined,
    }));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const validation = validateComplaintInput(form);
    if (!validation.valid) {
      setFieldErrors(validation.errors);
      return;
    }

    setSubmitting(true);
    setSubmitError(null);

    try {
      const response = await fetch('/api/complaints', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const payload = (await response.json()) as {
        complaint?: ComplaintRecord;
        mode?: 'supabase' | 'preview';
        error?: string;
        fields?: Partial<Record<keyof ComplaintSubmissionInput, string>>;
      };

      if (!response.ok || !payload.complaint) {
        if (payload.fields) {
          setFieldErrors(payload.fields);
        }
        setSubmitError(payload.error || 'Unable to register complaint.');
        return;
      }

      setReceipt({
        complaint: payload.complaint,
        mode: payload.mode || 'preview',
      });
      onSubmitted(payload.complaint);
      setForm(INITIAL_FORM);
      setSuggestedCategory(null);
      setConfidenceNote(null);
      setFieldErrors({});
    } catch {
      setSubmitError('Network error while submitting complaint. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyNumber = async () => {
    if (!receipt) return;
    try {
      await navigator.clipboard.writeText(receipt.complaint.complaint_number);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const hasTranslation = Boolean(
    form.translated_description && form.translated_description.trim().length > 0,
  );

  return (
    <section aria-labelledby="submit-heading" className="space-y-8">
      <div className="max-w-2xl space-y-2">
        <p className="text-xs font-medium text-sky-800">
          Public Water Supply &amp; Sanitation Directorate
        </p>
        <h1
          id="submit-heading"
          className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl [text-wrap:balance]"
        >
          Report a Water Supply or Pipeline Grievance
        </h1>
        <p className="text-base leading-relaxed text-slate-600">
          File complaints by text or Hindi/Hinglish voice with automatic English translation,
          pin the exact spot on OpenStreetMap, and receive a tracking reference immediately.
        </p>
      </div>

      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        {/* Left: Structured Submission Form + Voice + Map Pin */}
        <div className="rounded-lg border border-slate-200 bg-white p-6 sm:p-8 lg:col-span-7">
          <h2 className="text-lg font-semibold text-slate-900">
            Resident Complaint Details
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Speak in Hindi or Hinglish for assisted translation, or complete the form directly in English.
          </p>

          {submitError && (
            <div
              role="alert"
              className="mt-5 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              {submitError}
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-5">
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="resident_name"
                  className="block text-sm font-medium text-slate-800"
                >
                  Resident Full Name
                </label>
                <input
                  id="resident_name"
                  name="resident_name"
                  type="text"
                  required
                  value={form.resident_name}
                  onChange={(e) => handleChange('resident_name', e.target.value)}
                  placeholder="e.g., Ramesh Kumar"
                  aria-invalid={Boolean(fieldErrors.resident_name)}
                  aria-describedby={fieldErrors.resident_name ? 'err-resident_name' : undefined}
                  className="mt-1.5 block w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-700 focus:outline-none focus:ring-2 focus:ring-sky-700/20"
                />
                {fieldErrors.resident_name && (
                  <p id="err-resident_name" className="mt-1.5 text-xs text-red-700">
                    {fieldErrors.resident_name}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="phone" className="block text-sm font-medium text-slate-800">
                  Mobile / Contact Phone
                </label>
                <input
                  id="phone"
                  name="phone"
                  type="tel"
                  required
                  value={form.phone}
                  onChange={(e) => handleChange('phone', e.target.value)}
                  placeholder="e.g., 9876543210"
                  aria-invalid={Boolean(fieldErrors.phone)}
                  aria-describedby={fieldErrors.phone ? 'err-phone' : undefined}
                  className="mt-1.5 block w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-sky-700 focus:outline-none focus:ring-2 focus:ring-sky-700/20"
                />
                {fieldErrors.phone && (
                  <p id="err-phone" className="mt-1.5 text-xs text-red-700">
                    {fieldErrors.phone}
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <div>
                <label htmlFor="village" className="block text-sm font-medium text-slate-800">
                  Village / Ward Name
                </label>
                <input
                  id="village"
                  name="village"
                  type="text"
                  required
                  value={form.village}
                  onChange={(e) => handleChange('village', e.target.value)}
                  placeholder="e.g., Sundarpur Ward 4"
                  aria-invalid={Boolean(fieldErrors.village)}
                  aria-describedby={fieldErrors.village ? 'err-village' : undefined}
                  className="mt-1.5 block w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-700 focus:outline-none focus:ring-2 focus:ring-sky-700/20"
                />
                {fieldErrors.village && (
                  <p id="err-village" className="mt-1.5 text-xs text-red-700">
                    {fieldErrors.village}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="complaint_type"
                  className="block text-sm font-medium text-slate-800"
                >
                  Complaint Category
                  {suggestedCategory && (
                    <span className="ml-2 text-xs font-normal text-sky-800">
                      (AI suggested)
                    </span>
                  )}
                </label>
                <select
                  id="complaint_type"
                  name="complaint_type"
                  required
                  value={form.complaint_type}
                  onChange={(e) => handleChange('complaint_type', e.target.value)}
                  aria-invalid={Boolean(fieldErrors.complaint_type)}
                  aria-describedby={fieldErrors.complaint_type ? 'err-complaint_type' : undefined}
                  className="mt-1.5 block w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-sky-700 focus:outline-none focus:ring-2 focus:ring-sky-700/20"
                >
                  {COMPLAINT_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
                {fieldErrors.complaint_type && (
                  <p id="err-complaint_type" className="mt-1.5 text-xs text-red-700">
                    {fieldErrors.complaint_type}
                  </p>
                )}
              </div>
            </div>

            {/* Hindi / Hinglish Voice Input & Gemini AI Translation */}
            <HindiVoiceAssistant
              transcript={form.voice_transcript || ''}
              onChangeTranscript={(text) => handleChange('voice_transcript', text)}
              onTranslated={handleTranslated}
              suggestedCategory={suggestedCategory}
              confidenceNote={confidenceNote}
              detectedLanguage={form.original_language || null}
              translationConfirmed={Boolean(form.translation_confirmed)}
              onToggleConfirmed={(confirmed) =>
                handleChange('translation_confirmed', confirmed)
              }
              hasTranslation={hasTranslation}
              confirmationError={fieldErrors.translation_confirmed}
            />

            <div>
              <label
                htmlFor="description"
                className="block text-sm font-medium text-slate-800"
              >
                {hasTranslation
                  ? 'Translated English Complaint (Editable)'
                  : 'Location Landmark & Problem Description'}
              </label>
              <textarea
                id="description"
                name="description"
                rows={4}
                required
                value={form.description}
                onChange={(e) => handleChange('description', e.target.value)}
                placeholder="Describe exact street or handpump location, duration of disruption, or contamination details."
                aria-invalid={Boolean(fieldErrors.description)}
                aria-describedby={fieldErrors.description ? 'err-description' : undefined}
                className="mt-1.5 block w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-700 focus:outline-none focus:ring-2 focus:ring-sky-700/20"
              />
              {fieldErrors.description && (
                <p id="err-description" className="mt-1.5 text-xs text-red-700">
                  {fieldErrors.description}
                </p>
              )}
            </div>

            {/* Leaflet OpenStreetMap Location Pin Picker */}
            <LocationPickerMap
              latitude={form.latitude ?? null}
              longitude={form.longitude ?? null}
              address={form.address || ''}
              onChangeLocation={({ latitude, longitude, address, villageHint }) => {
                setForm((prev) => ({
                  ...prev,
                  latitude,
                  longitude,
                  address,
                  village: !prev.village.trim() && villageHint ? villageHint : prev.village,
                }));
              }}
            />

            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-4">
              <p className="text-xs text-slate-500">
                Initial status is automatically recorded as Submitted.
              </p>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-[42px] items-center justify-center rounded-md bg-sky-800 px-5 py-2.5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-sky-900 disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                {submitting ? 'Submitting...' : 'Submit Complaint'}
              </button>
            </div>
          </form>
        </div>

        {/* Right: Confirmation Receipt OR Service Standards */}
        <div className="space-y-6 lg:col-span-5">
          {receipt ? (
            <div
              data-testid="complaint-receipt"
              className="rounded-lg border border-emerald-200 bg-white p-6"
            >
              <p className="text-xs font-semibold text-emerald-700">
                Complaint Registered
              </p>
              <h2 className="mt-1 text-xl font-bold text-slate-900">
                Tracking Reference Issued
              </h2>
              <p className="mt-2 text-sm text-slate-600">
                Save your complaint number below to check field assignment and resolution progress.
              </p>

              <div className="mt-5 flex items-center justify-between gap-3 rounded-md border border-slate-200 bg-slate-50 px-4 py-3">
                <span
                  data-testid="receipt-complaint-number"
                  className="font-mono text-lg font-semibold tracking-tight text-slate-900 tabular-nums"
                >
                  {receipt.complaint.complaint_number}
                </span>
                <button
                  type="button"
                  onClick={handleCopyNumber}
                  aria-label="Copy complaint number"
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>

              <dl className="mt-5 divide-y divide-slate-100 text-sm">
                <div className="flex justify-between py-2.5">
                  <dt className="text-slate-500">Village</dt>
                  <dd className="font-medium text-slate-900">{receipt.complaint.village}</dd>
                </div>
                <div className="flex justify-between py-2.5">
                  <dt className="text-slate-500">Category</dt>
                  <dd className="font-medium text-slate-900">
                    {receipt.complaint.complaint_type}
                  </dd>
                </div>
                <div className="flex justify-between py-2.5">
                  <dt className="text-slate-500">Input Method</dt>
                  <dd className="font-medium capitalize text-slate-900">
                    {receipt.complaint.input_method || 'text'}
                    {receipt.complaint.original_language
                      ? ` (${receipt.complaint.original_language})`
                      : ''}
                  </dd>
                </div>
                {receipt.complaint.latitude !== null && receipt.complaint.longitude !== null && (
                  <div className="flex justify-between gap-4 py-2.5">
                    <dt className="text-slate-500">Pinned Location</dt>
                    <dd className="text-right font-mono text-xs text-slate-900 tabular-nums">
                      {receipt.complaint.latitude.toFixed(4)},{' '}
                      {receipt.complaint.longitude.toFixed(4)}
                    </dd>
                  </div>
                )}
                <div className="flex justify-between py-2.5">
                  <dt className="text-slate-500">Storage</dt>
                  <dd className="font-medium text-slate-700">
                    {receipt.mode === 'supabase' ? 'Supabase public.complaints' : 'Preview Store'}
                  </dd>
                </div>
              </dl>

              <button
                type="button"
                onClick={() => onTrackNumber(receipt.complaint.complaint_number)}
                className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-md bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-slate-800"
              >
                <span>Track This Complaint</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <div className="rounded-lg border border-slate-200 bg-white p-6">
              <h2 className="text-base font-semibold text-slate-900">
                Service Resolution Standards
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Target response windows enforced by the Rural &amp; Municipal Water Authority.
              </p>

              <dl className="mt-5 divide-y divide-slate-100 text-sm">
                <div className="py-3">
                  <dt className="font-medium text-slate-900">
                    01. Hindi &amp; Hinglish Voice Support
                  </dt>
                  <dd className="mt-0.5 text-slate-600">
                    Speak naturally in Hindi or Hinglish. Gemini AI translates and suggests the
                    issue category for your confirmation before submission.
                  </dd>
                </div>
                <div className="py-3">
                  <dt className="font-medium text-slate-900">
                    02. Pinpoint OpenStreetMap Location
                  </dt>
                  <dd className="mt-0.5 text-slate-600">
                    Drop a pin or share optional GPS coordinates so maintenance crews locate
                    leaks and dry standposts rapidly.
                  </dd>
                </div>
                <div className="py-3">
                  <dt className="font-medium text-slate-900">
                    03. Main Pipeline Burst &amp; No Water Supply
                  </dt>
                  <dd className="mt-0.5 text-slate-600">
                    Block field engineering inspection within 24 hours of submission.
                  </dd>
                </div>
                <div className="py-3">
                  <dt className="font-medium text-slate-900">
                    04. Privacy &amp; Row Level Protection
                  </dt>
                  <dd className="mt-0.5 text-slate-600">
                    Resident contact numbers are masked on public tracking and excluded from
                    all public complaint maps.
                  </dd>
                </div>
              </dl>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
