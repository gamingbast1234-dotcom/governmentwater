import { GoogleGenAI, Type } from '@google/genai';
import { COMPLAINT_TYPES } from '../src/types/complaint.ts';

export interface TranslatedComplaintResult {
  englishTranslation: string;
  detectedLanguage: string;
  suggestedCategory: string;
  confidenceNote: string;
}

export function isGeminiConfigured(): boolean {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  return key.length > 0 && key !== 'MY_GEMINI_API_KEY';
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured in Settings > Secrets. Add GEMINI_API_KEY to use AI translation.',
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export async function translateAndClassifyComplaint(
  transcript: string,
  languageHint?: string,
): Promise<TranslatedComplaintResult> {
  const cleaned = transcript.trim();
  if (cleaned.length < 3) {
    throw new Error('Provide at least a few words of Hindi, Hinglish, or English text to translate.');
  }

  const ai = getGeminiClient();
  const allowedCategories = COMPLAINT_TYPES.join(', ');

  const prompt = [
    'Translate the following resident water complaint from Hindi or Hinglish (code-mixed Hindi-English in Latin or Devanagari script) into clear, accurate, formal English suitable for a municipal water department ticket.',
    `Language hint from speech recognizer: ${languageHint || 'Hindi / Hinglish'}.`,
    `Classify the complaint into EXACTLY ONE of these categories: ${allowedCategories}.`,
    'Do not invent facts, addresses, or phone numbers not stated by the resident. Do not set any resolution priority or status.',
    `Resident transcript: """${cleaned}"""`,
  ].join('\n');

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction:
        'You are a precise civic translation and complaint categorization assistant for a public water supply portal. Always return valid JSON matching the requested schema.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          englishTranslation: {
            type: Type.STRING,
            description: 'Accurate, clear English translation of the resident water grievance.',
          },
          detectedLanguage: {
            type: Type.STRING,
            description: 'Detected language: Hindi, Hinglish, or English.',
          },
          suggestedCategory: {
            type: Type.STRING,
            description: `Must be one of: ${allowedCategories}`,
          },
          confidenceNote: {
            type: Type.STRING,
            description: 'One concise sentence explaining why this category fits.',
          },
        },
        required: [
          'englishTranslation',
          'detectedLanguage',
          'suggestedCategory',
          'confidenceNote',
        ],
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('Gemini returned an empty translation response.');
  }

  let parsed: Partial<TranslatedComplaintResult>;
  try {
    parsed = JSON.parse(rawText) as Partial<TranslatedComplaintResult>;
  } catch {
    throw new Error('Failed to parse structured translation response from Gemini.');
  }

  const matchedCategory =
    COMPLAINT_TYPES.find(
      (cat) => cat.toLowerCase() === (parsed.suggestedCategory || '').trim().toLowerCase(),
    ) || COMPLAINT_TYPES[0];

  return {
    englishTranslation: (parsed.englishTranslation || cleaned).trim(),
    detectedLanguage: (parsed.detectedLanguage || 'Hindi').trim(),
    suggestedCategory: matchedCategory,
    confidenceNote: (parsed.confidenceNote || 'Categorized from complaint description.').trim(),
  };
}

export async function transcribeAudioComplaint(
  base64Audio: string,
  mimeType: string,
): Promise<{ transcript: string } & TranslatedComplaintResult> {
  const ai = getGeminiClient();
  const safeMime = mimeType.split(';')[0].trim() || 'audio/webm';

  const transcribeRes = await ai.models.generateContent({
    model: 'gemini-3.5-transcribe',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: safeMime,
            data: base64Audio,
          },
        },
        {
          text: 'Transcribe this spoken water supply complaint accurately in its original Hindi or Hinglish words. Return only the spoken transcript text.',
        },
      ],
    },
  });

  const transcript = (transcribeRes.text ?? '').trim();
  if (!transcript) {
    throw new Error('No speech could be transcribed from the audio recording.');
  }

  const translated = await translateAndClassifyComplaint(transcript, 'Hindi / Hinglish audio');
  return {
    transcript,
    ...translated,
  };
}
