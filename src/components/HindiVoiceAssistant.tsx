import { Languages, Mic, MicOff, Sparkles, Square } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionInstanceLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface HindiVoiceAssistantProps {
  transcript: string;
  onChangeTranscript: (text: string) => void;
  onTranslated: (result: {
    voiceTranscript: string;
    englishTranslation: string;
    detectedLanguage: string;
    suggestedCategory: string;
    confidenceNote: string;
    inputMethod: 'voice' | 'text';
  }) => void;
  suggestedCategory: string | null;
  confidenceNote: string | null;
  detectedLanguage: string | null;
  translationConfirmed: boolean;
  onToggleConfirmed: (confirmed: boolean) => void;
  hasTranslation: boolean;
  confirmationError?: string;
}

type MicPermissionState = 'prompt' | 'granted' | 'denied' | 'unsupported';

const SAMPLE_HINDI_PHRASES = [
  'हमारे गांव सुंदरपुर के वार्ड 4 में दो दिन से पीने का पानी नहीं आ रहा है।',
  'Primary school road par main pipeline toot gayi hai aur pani beh raha hai.',
];

export function HindiVoiceAssistant({
  transcript,
  onChangeTranscript,
  onTranslated,
  suggestedCategory,
  confidenceNote,
  detectedLanguage,
  translationConfirmed,
  onToggleConfirmed,
  hasTranslation,
  confirmationError,
}: HindiVoiceAssistantProps) {
  const [speechLang, setSpeechLang] = useState<'hi-IN' | 'en-IN'>('hi-IN');
  const [permissionState, setPermissionState] = useState<MicPermissionState>('prompt');
  const [recording, setRecording] = useState(false);
  const [recordingStatus, setRecordingStatus] = useState<string>(
    'Ready — click the microphone to speak in Hindi or Hinglish, or type below.',
  );
  const [translating, setTranslating] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [usedVoiceInput, setUsedVoiceInput] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstanceLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstanceLike;
    };
    const hasSpeech = Boolean(win.SpeechRecognition || win.webkitSpeechRecognition);
    const hasMedia = typeof navigator.mediaDevices?.getUserMedia === 'function';

    if (!hasSpeech && !hasMedia) {
      setPermissionState('unsupported');
      setRecordingStatus(
        'Microphone speech capture is unavailable in this browser. Type Hindi or Hinglish text below.',
      );
      return;
    }

    if (navigator.permissions && navigator.permissions.query) {
      navigator.permissions
        .query({ name: 'microphone' as PermissionName })
        .then((result) => {
          if (result.state === 'granted' || result.state === 'denied' || result.state === 'prompt') {
            setPermissionState(result.state);
          }
        })
        .catch(() => {
          // Ignore browsers without microphone permission query support
        });
    }

    return () => {
      recognitionRef.current?.stop();
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  useEffect(() => {
    if (
      !transcript &&
      !hasTranslation &&
      !recording &&
      !translating &&
      permissionState !== 'unsupported' &&
      permissionState !== 'denied'
    ) {
      setUsedVoiceInput(false);
      setAiError(null);
      setRecordingStatus(
        'Ready — click the microphone to speak in Hindi or Hinglish, or type below.',
      );
    }
  }, [transcript, hasTranslation, recording, translating, permissionState]);

  const handleTranslate = async (
    textToTranslate: string,
    inputMethod: 'voice' | 'text',
  ) => {
    const cleaned = textToTranslate.trim();
    if (cleaned.length < 3) {
      setAiError('Speak or enter a Hindi or Hinglish complaint before translating.');
      return;
    }

    setTranslating(true);
    setAiError(null);
    setRecordingStatus('Translating and categorizing with Gemini AI...');

    try {
      const response = await fetch('/api/ai/translate-complaint', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transcript: cleaned,
          languageHint: speechLang === 'hi-IN' ? 'Hindi / Hinglish' : 'Hinglish / Indian English',
        }),
      });

      const payload = (await response.json()) as {
        englishTranslation?: string;
        detectedLanguage?: string;
        suggestedCategory?: string;
        confidenceNote?: string;
        error?: string;
      };

      if (!response.ok || !payload.englishTranslation) {
        setAiError(payload.error || 'Unable to translate complaint with Gemini AI.');
        setRecordingStatus('Translation failed. Review the error or enter English directly.');
        return;
      }

      onTranslated({
        voiceTranscript: cleaned,
        englishTranslation: payload.englishTranslation,
        detectedLanguage: payload.detectedLanguage || 'Hindi',
        suggestedCategory: payload.suggestedCategory || 'No Water Supply',
        confidenceNote: payload.confidenceNote || '',
        inputMethod,
      });
      setRecordingStatus('Translation ready. Edit if needed and confirm below.');
    } catch {
      setAiError('Network error while calling Gemini translation service.');
      setRecordingStatus('Translation request failed.');
    } finally {
      setTranslating(false);
    }
  };

  const stopRecording = () => {
    if (recognitionRef.current) {
      recognitionRef.current.stop();
      recognitionRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setRecording(false);
  };

  const startMediaRecorderFallback = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      setPermissionState('granted');
      setUsedVoiceInput(true);
      audioChunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size === 0) {
          setRecordingStatus('No audio recorded. Please try again or type below.');
          return;
        }
        setTranslating(true);
        setRecordingStatus('Transcribing Hindi audio with Gemini...');
        setAiError(null);
        try {
          const buffer = await blob.arrayBuffer();
          const bytes = new Uint8Array(buffer);
          let binary = '';
          for (let i = 0; i < bytes.length; i += 1) {
            binary += String.fromCharCode(bytes[i]);
          }
          const base64Audio = btoa(binary);
          const res = await fetch('/api/ai/transcribe-complaint', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              audioBase64: base64Audio,
              mimeType: blob.type || 'audio/webm',
            }),
          });
          const data = (await res.json()) as {
            transcript?: string;
            englishTranslation?: string;
            detectedLanguage?: string;
            suggestedCategory?: string;
            confidenceNote?: string;
            error?: string;
          };
          if (!res.ok || !data.transcript || !data.englishTranslation) {
            setAiError(data.error || 'Audio transcription failed.');
            setRecordingStatus('Transcription failed. Use text input fallback below.');
            return;
          }
          onChangeTranscript(data.transcript);
          onTranslated({
            voiceTranscript: data.transcript,
            englishTranslation: data.englishTranslation,
            detectedLanguage: data.detectedLanguage || 'Hindi',
            suggestedCategory: data.suggestedCategory || 'No Water Supply',
            confidenceNote: data.confidenceNote || '',
            inputMethod: 'voice',
          });
          setRecordingStatus('Voice transcribed and translated. Confirm below before submitting.');
        } catch {
          setAiError('Failed to send audio for transcription.');
          setRecordingStatus('Transcription failed. Use text fallback below.');
        } finally {
          setTranslating(false);
        }
      };

      recorder.start();
      setRecording(true);
      setRecordingStatus('Recording Hindi/Hinglish audio... Click Stop when finished.');
    } catch {
      setPermissionState('denied');
      setRecording(false);
      setRecordingStatus('Microphone permission denied — use the Hindi/Hinglish text fallback below.');
    }
  };

  const handleToggleMicrophone = async () => {
    if (recording) {
      stopRecording();
      return;
    }

    setAiError(null);
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstanceLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstanceLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRec) {
      if (typeof navigator.mediaDevices?.getUserMedia === 'function') {
        await startMediaRecorderFallback();
      } else {
        setPermissionState('unsupported');
        setRecordingStatus('Speech API unavailable — type Hindi or Hinglish text below.');
      }
      return;
    }

    try {
      if (typeof navigator.mediaDevices?.getUserMedia === 'function') {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((t) => t.stop());
      }
      setPermissionState('granted');
    } catch {
      setPermissionState('denied');
      setRecordingStatus(
        'Microphone permission denied — type Hindi or Hinglish text in the box below.',
      );
      return;
    }

    const recognition = new SpeechRec();
    recognition.lang = speechLang;
    recognition.continuous = true;
    recognition.interimResults = true;
    recognitionRef.current = recognition;

    let finalAccumulated = transcript ? `${transcript.trim()} ` : '';

    recognition.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const item = event.results[i];
        if (item.isFinal) {
          finalAccumulated += `${item[0].transcript} `;
        } else {
          interim += item[0].transcript;
        }
      }
      onChangeTranscript(`${finalAccumulated}${interim}`.trim());
    };

    recognition.onerror = (event) => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setPermissionState('denied');
        setRecordingStatus(
          'Microphone permission denied — type Hindi or Hinglish text in the box below.',
        );
      } else {
        setRecordingStatus(`Speech recognition stopped (${event.error}). Edit text or retry.`);
      }
      setRecording(false);
    };

    recognition.onend = () => {
      setRecording(false);
      setRecordingStatus('Speech captured. Click Translate with Gemini AI to convert to English.');
    };

    setUsedVoiceInput(true);
    setRecording(true);
    setRecordingStatus(
      `Listening (${speechLang === 'hi-IN' ? 'Hindi & Hinglish' : 'Hinglish / Indian English'})...`,
    );
    recognition.start();
  };

  return (
    <div
      data-testid="hindi-voice-assistant"
      className="space-y-4 rounded-md border border-slate-200 bg-slate-50/70 p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Languages className="h-4 w-4 text-sky-700" aria-hidden="true" />
            <span>Hindi / Hinglish Voice &amp; AI Translation</span>
          </h3>
          <p className="mt-0.5 text-xs text-slate-600" aria-live="polite" data-testid="mic-status-text">
            Mic Permission: <span className="font-medium capitalize">{permissionState}</span> ·{' '}
            {recordingStatus}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Speech recognition language"
            value={speechLang}
            onChange={(e) => setSpeechLang(e.target.value as 'hi-IN' | 'en-IN')}
            disabled={recording}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-sky-700 focus:outline-none"
          >
            <option value="hi-IN">Hindi + Hinglish (hi-IN)</option>
            <option value="en-IN">Hinglish (en-IN)</option>
          </select>

          <button
            type="button"
            onClick={() => void handleToggleMicrophone()}
            disabled={translating}
            data-testid="voice-mic-button"
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              recording
                ? 'bg-red-700 text-white hover:bg-red-800'
                : permissionState === 'denied'
                  ? 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  : 'bg-sky-800 text-white hover:bg-sky-900'
            }`}
          >
            {recording ? (
              <>
                <Square className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Stop Listening</span>
              </>
            ) : permissionState === 'denied' ? (
              <>
                <MicOff className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Retry Microphone</span>
              </>
            ) : (
              <>
                <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Speak in Hindi</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Original Hindi / Hinglish Transcript (or Text Fallback) */}
      <div>
        <label
          htmlFor="hindi-voice-transcript"
          className="block text-xs font-medium text-slate-800"
        >
          Original Hindi / Hinglish Transcript (Voice or Text Fallback)
        </label>
        <textarea
          id="hindi-voice-transcript"
          rows={2}
          value={transcript}
          onChange={(e) => onChangeTranscript(e.target.value)}
          placeholder="उदाहरण: हमारे वार्ड 4 में दो दिन से पानी नहीं आ रहा है / Ward 4 me pipeline leak hai"
          className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-700 focus:outline-none"
        />

        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
            <span>Try phrase:</span>
            {SAMPLE_HINDI_PHRASES.map((phrase, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => onChangeTranscript(phrase)}
                className="rounded border border-slate-200 bg-white px-2 py-0.5 text-xs text-slate-700 hover:border-sky-300 hover:text-sky-900"
              >
                {idx === 0 ? 'Hindi sample' : 'Hinglish sample'}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() =>
              void handleTranslate(transcript, usedVoiceInput ? 'voice' : 'text')
            }
            disabled={translating || transcript.trim().length < 3}
            data-testid="translate-gemini-button"
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-sky-800 bg-white px-3.5 py-1.5 text-xs font-semibold text-sky-900 hover:bg-sky-50 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {translating ? 'Translating...' : 'Translate & Suggest Category'}
            </span>
          </button>
        </div>
      </div>

      {aiError && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
        >
          {aiError}
        </div>
      )}

      {hasTranslation && (
        <div
          data-testid="ai-translation-review"
          className="space-y-3 rounded-md border border-sky-200 bg-white p-3.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-900">
              AI Translation &amp; Category Suggestion Applied
            </span>
            <span className="text-slate-600">
              Detected: <span className="font-medium">{detectedLanguage || 'Hindi'}</span>
              {suggestedCategory ? ` · Suggested: ${suggestedCategory}` : ''}
            </span>
          </div>

          {confidenceNote && (
            <p className="text-xs text-slate-600">{confidenceNote}</p>
          )}

          <label className="flex items-start gap-2.5 text-xs text-slate-800">
            <input
              type="checkbox"
              checked={translationConfirmed}
              onChange={(e) => onToggleConfirmed(e.target.checked)}
              data-testid="confirm-translation-checkbox"
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-sky-800 focus:ring-sky-700"
            />
            <span>
              I have reviewed the English translation below (and edited it if needed) and confirm
              it accurately represents my complaint.
            </span>
          </label>

          {confirmationError && (
            <p className="text-xs font-medium text-red-700">{confirmationError}</p>
          )}
        </div>
      )}
    </div>
  );
}
