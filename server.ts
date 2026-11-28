import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  authenticatePasscode,
  claimInitialPasscode,
  clearFailedLogins,
  extractBearerToken,
  isEnvPasscodeConfigured,
  isLoginRateLimited,
  isPasscodeInitialized,
  issueAuthoritySession,
  recordFailedLogin,
  requireAuthorityAuth,
  requirePermission,
  revokeAuthorityToken,
  type AuthenticatedRequest,
} from './server/auth.ts';
import {
  transcribeAudioComplaint,
  translateAndClassifyComplaint,
} from './server/gemini.ts';
import {
  bulkUpdateComplaints,
  createComplaint,
  listAllComplaints,
  listPublicMapComplaints,
  testSupabaseConnection,
  trackComplaintByNumber,
  updateComplaintById,
} from './server/supabase.ts';
import {
  isValidComplaintStatus,
  validateComplaintInput,
} from './src/utils/complaints.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '6mb' }));

  // 1. Database & Gemini configuration health endpoint
  app.get('/api/health/db', async (_req, res) => {
    try {
      const status = await testSupabaseConnection();
      res.status(200).json(status);
    } catch (err) {
      res.status(500).json({
        connected: false,
        mode: 'preview',
        table: 'public.complaints',
        message: err instanceof Error ? err.message : 'Database connection check failed.',
        checkedAt: new Date().toISOString(),
      });
    }
  });

  // 2. Authority access status, setup, login, session verification, and logout
  app.get('/api/authority/status', (_req, res) => {
    res.json({
      configured: isPasscodeInitialized(),
      usesEnvPasscode: isEnvPasscodeConfigured(),
    });
  });

  app.post('/api/authority/setup', (req, res) => {
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (passcode.length < 6 || passcode.length > 128) {
      res.status(400).json({ error: 'Passcode must be between 6 and 128 characters.' });
      return;
    }
    const claimed = claimInitialPasscode(passcode);
    if (!claimed) {
      res.status(409).json({ error: 'Authority passcode is already configured.' });
      return;
    }
    const { token, session } = issueAuthoritySession('admin');
    res.status(201).json({
      token,
      role: session.role,
      permissions: session.permissions,
      expiresAt: new Date(session.expiresAt).toISOString(),
    });
  });

  app.post('/api/authority/login', (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (isLoginRateLimited(clientIp)) {
      res.status(429).json({
        error: 'Too many failed login attempts. Try again in 15 minutes.',
      });
      return;
    }

    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (!passcode) {
      res.status(400).json({ error: 'Passcode is required.' });
      return;
    }
    if (!isPasscodeInitialized()) {
      res.status(400).json({ error: 'Authority passcode has not been initialized yet.' });
      return;
    }

    const role = authenticatePasscode(passcode);
    if (!role) {
      recordFailedLogin(clientIp);
      res.status(401).json({ error: 'Invalid authority passcode.' });
      return;
    }

    clearFailedLogins(clientIp);
    const { token, session } = issueAuthoritySession(role);
    res.json({
      token,
      role: session.role,
      permissions: session.permissions,
      expiresAt: new Date(session.expiresAt).toISOString(),
    });
  });

  app.get('/api/authority/session', requireAuthorityAuth, (req: AuthenticatedRequest, res) => {
    const session = req.authSession!;
    res.json({
      authenticated: true,
      role: session.role,
      permissions: session.permissions,
      expiresAt: new Date(session.expiresAt).toISOString(),
    });
  });

  app.post('/api/authority/logout', (req, res) => {
    const token = extractBearerToken(req);
    if (token) {
      revokeAuthorityToken(token);
    }
    res.json({ loggedOut: true });
  });

  // 3. Server-side Gemini AI translation & categorization (API key stays strictly on server)
  app.post('/api/ai/translate-complaint', async (req, res) => {
    const transcript = typeof req.body?.transcript === 'string' ? req.body.transcript : '';
    const languageHint =
      typeof req.body?.languageHint === 'string' ? req.body.languageHint : undefined;

    if (!transcript.trim()) {
      res.status(400).json({ error: 'Provide spoken or typed Hindi/Hinglish text to translate.' });
      return;
    }

    try {
      const result = await translateAndClassifyComplaint(transcript, languageHint);
      res.json(result);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Gemini translation failed.',
      });
    }
  });

  app.post('/api/ai/transcribe-complaint', async (req, res) => {
    const audioBase64 = typeof req.body?.audioBase64 === 'string' ? req.body.audioBase64 : '';
    const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType : 'audio/webm';

    if (!audioBase64) {
      res.status(400).json({ error: 'Audio recording payload is required.' });
      return;
    }

    try {
      const result = await transcribeAudioComplaint(audioBase64, mimeType);
      res.json(result);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Gemini audio transcription failed.',
      });
    }
  });

  // 4. OpenStreetMap Nominatim Geocoding Proxy (fixed upstream origin; zero SSRF)
  app.get('/api/geocode/reverse', async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (
      Number.isNaN(lat) ||
      Number.isNaN(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      res.status(400).json({ error: 'Valid lat and lng coordinates are required.' });
      return;
    }

    try {
      const url = new URL('https://nominatim.openstreetmap.org/reverse');
      url.searchParams.set('format', 'jsonv2');
      url.searchParams.set('lat', String(lat));
      url.searchParams.set('lon', String(lng));

      const response = await fetch(url.toString(), {
        headers: {
          'User-Agent': 'GovernmentWaterPortal/1.0',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(5000),
      });

      if (!response.ok) {
        res.json({
          address: `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
          villageHint: '',
        });
        return;
      }

      const data = (await response.json()) as {
        display_name?: string;
        address?: {
          village?: string;
          town?: string;
          suburb?: string;
          city?: string;
          county?: string;
        };
      };

      const villageHint =
        data.address?.village ||
        data.address?.town ||
        data.address?.suburb ||
        data.address?.city ||
        '';

      res.json({
        address: data.display_name || `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
        villageHint,
      });
    } catch {
      res.json({
        address: `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
        villageHint: '',
      });
    }
  });

  app.get('/api/geocode/search', async (req, res) => {
    const query = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (query.length < 2 || query.length > 120) {
      res.status(400).json({ error: 'Search query must be 2 to 120 characters.' });
      return;
    }

    try {
      const url = new URL('https://nominatim.openstreetmap.org/search');
      url.searchParams.set('format', 'jsonv2');
      url.searchParams.set('q', query);
      url.searchParams.set('limit', '5');

      const response = await fetch(url.toString(), {
        headers: {
          'User-Agent': 'GovernmentWaterPortal/1.0',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(5000),
      });

      if (!response.ok) {
        res.json({ results: [] });
        return;
      }

      const raw = (await response.json()) as Array<{
        display_name?: string;
        lat?: string;
        lon?: string;
      }>;

      res.json({
        results: (raw || []).map((item) => ({
          label: item.display_name || query,
          lat: Number(item.lat),
          lng: Number(item.lon),
        })),
      });
    } catch {
      res.json({ results: [] });
    }
  });

  // 5. Public complaint submission
  app.post('/api/complaints', async (req, res) => {
    const body = req.body || {};
    const latitude =
      typeof body.latitude === 'number' && Number.isFinite(body.latitude)
        ? body.latitude
        : null;
    const longitude =
      typeof body.longitude === 'number' && Number.isFinite(body.longitude)
        ? body.longitude
        : null;

    const input = {
      resident_name: typeof body.resident_name === 'string' ? body.resident_name : '',
      phone: typeof body.phone === 'string' ? body.phone : '',
      village: typeof body.village === 'string' ? body.village : '',
      complaint_type: typeof body.complaint_type === 'string' ? body.complaint_type : '',
      description: typeof body.description === 'string' ? body.description : '',
      latitude,
      longitude,
      address: typeof body.address === 'string' ? body.address : null,
      voice_transcript:
        typeof body.voice_transcript === 'string' ? body.voice_transcript : null,
      translated_description:
        typeof body.translated_description === 'string'
          ? body.translated_description
          : null,
      original_language:
        typeof body.original_language === 'string' ? body.original_language : null,
      input_method: (body.input_method === 'voice' ? 'voice' : 'text') as 'voice' | 'text',
      translation_confirmed: Boolean(body.translation_confirmed),
    };

    const validation = validateComplaintInput(input);
    if (!validation.valid) {
      res.status(400).json({
        error: 'Validation failed. Please check all required fields.',
        fields: validation.errors,
      });
      return;
    }

    try {
      const result = await createComplaint(input);
      res.status(201).json(result);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to submit complaint.',
      });
    }
  });

  // 6. Public PII-free complaint map coordinates
  app.get('/api/complaints/map', async (_req, res) => {
    try {
      const result = await listPublicMapComplaints();
      res.json(result);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to load map complaints.',
      });
    }
  });

  // 7. Public complaint tracking (masked PII)
  app.get('/api/complaints/track', async (req, res) => {
    const number = typeof req.query.number === 'string' ? req.query.number.trim() : '';
    if (!number || number.length < 4) {
      res.status(400).json({ error: 'Provide a valid complaint number to track.' });
      return;
    }

    try {
      const result = await trackComplaintByNumber(number);
      if (!result.complaint) {
        res.status(404).json({
          error: `No complaint found matching "${number}".`,
          mode: result.mode,
        });
        return;
      }
      res.json(result);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to track complaint.',
      });
    }
  });

  // 8. Protected Authority & Role-Based Admin endpoints
  app.get(
    '/api/complaints',
    requireAuthorityAuth,
    requirePermission('complaints:read'),
    async (_req, res) => {
      try {
        const result = await listAllComplaints();
        res.json(result);
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Failed to load complaints.',
        });
      }
    },
  );

  app.patch(
    '/api/complaints/:id',
    requireAuthorityAuth,
    requirePermission('complaints:update'),
    async (req, res) => {
      const id = typeof req.params.id === 'string' ? req.params.id.trim() : '';
      if (!id) {
        res.status(400).json({ error: 'Complaint ID is required.' });
        return;
      }

      const status = typeof req.body?.status === 'string' ? req.body.status.trim() : undefined;
      const assignedAuthority =
        typeof req.body?.assigned_authority === 'string'
          ? req.body.assigned_authority.trim()
          : undefined;

      if (status !== undefined && !isValidComplaintStatus(status)) {
        res.status(400).json({ error: 'Invalid complaint status value.' });
        return;
      }

      if (status === undefined && assignedAuthority === undefined) {
        res.status(400).json({ error: 'Provide status or assigned_authority to update.' });
        return;
      }

      try {
        const result = await updateComplaintById(id, {
          status,
          assigned_authority: assignedAuthority,
        });
        res.json(result);
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Failed to update complaint.',
        });
      }
    },
  );

  app.post(
    '/api/complaints/bulk-update',
    requireAuthorityAuth,
    requirePermission('complaints:bulk_update'),
    async (req, res) => {
    const rawIds = Array.isArray(req.body?.ids) ? req.body.ids : [];
    const ids = rawIds
      .filter((item: unknown): item is string => typeof item === 'string')
      .map((id: string) => id.trim())
      .filter(Boolean);

    if (ids.length === 0 || ids.length > 100) {
      res.status(400).json({ error: 'Select between 1 and 100 complaints to update.' });
      return;
    }

    const status = typeof req.body?.status === 'string' ? req.body.status.trim() : undefined;
    const assignedAuthority =
      typeof req.body?.assigned_authority === 'string'
        ? req.body.assigned_authority.trim()
        : undefined;

    if (status !== undefined && !isValidComplaintStatus(status)) {
      res.status(400).json({ error: 'Invalid complaint status value.' });
      return;
    }

    if (assignedAuthority !== undefined && (!assignedAuthority || assignedAuthority.length > 120)) {
      res.status(400).json({ error: 'Invalid assigned authority unit.' });
      return;
    }

    if (status === undefined && assignedAuthority === undefined) {
      res.status(400).json({ error: 'Select a status or authority unit to apply.' });
      return;
    }

    try {
      const result = await bulkUpdateComplaints(ids, {
        status,
        assigned_authority: assignedAuthority,
      });
      res.json(result);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to apply bulk update.',
      });
    }
  });

  // Vite dev middleware or static dist serving
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`GovernmentWater server listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start GovernmentWater server:', err);
  process.exit(1);
});
