import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';

export type AuthRole = 'admin' | 'operator';

export type AdminPermission =
  | 'complaints:read'
  | 'complaints:update'
  | 'complaints:bulk_update'
  | 'complaints:export';

export interface AuthSession {
  jti: string;
  role: AuthRole;
  permissions: AdminPermission[];
  issuedAt: number;
  expiresAt: number;
}

export interface AuthenticatedRequest extends Request {
  authSession?: AuthSession;
}

const ROLE_PERMISSIONS: Record<AuthRole, AdminPermission[]> = {
  admin: [
    'complaints:read',
    'complaints:update',
    'complaints:bulk_update',
    'complaints:export',
  ],
  operator: ['complaints:read', 'complaints:update'],
};

const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const SESSION_SECRET =
  (process.env.SESSION_SECRET || '').trim() || crypto.randomBytes(32).toString('hex');

interface ClaimedCredential {
  salt: string;
  hash: string;
}

// In-memory claimed admin passcode fallback when AUTHORITY_PASSCODE env var is not yet set
let claimedPasscode: ClaimedCredential | null = null;

// Server-side revocable session store (keyed by token jti)
const activeSessions = new Map<string, AuthSession>();

// Sliding-window failed-login rate limiter per IP
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILED_LOGINS = 10;
const failedLoginAttempts = new Map<string, { count: number; windowStart: number }>();

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function constantTimeStringEqual(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const digestB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

function pruneExpiredSessions(now = Date.now()): void {
  for (const [jti, session] of activeSessions.entries()) {
    if (session.expiresAt <= now) {
      activeSessions.delete(jti);
    }
  }
}

export function getPermissionsForRole(role: AuthRole): AdminPermission[] {
  return [...ROLE_PERMISSIONS[role]];
}

export function isEnvPasscodeConfigured(): boolean {
  return (process.env.AUTHORITY_PASSCODE || '').trim().length > 0;
}

export function isPasscodeInitialized(): boolean {
  return isEnvPasscodeConfigured() || claimedPasscode !== null;
}

export function claimInitialPasscode(passcode: string): boolean {
  if (isEnvPasscodeConfigured() || claimedPasscode !== null) {
    return false;
  }
  const salt = crypto.randomBytes(16).toString('hex');
  claimedPasscode = {
    salt,
    hash: hashPassword(passcode, salt),
  };
  return true;
}

export function authenticatePasscode(passcode: string): AuthRole | null {
  const envAdminPasscode = (process.env.AUTHORITY_PASSCODE || '').trim();
  const envOperatorPasscode = (process.env.OPERATOR_PASSCODE || '').trim();

  if (envAdminPasscode.length > 0 && constantTimeStringEqual(passcode, envAdminPasscode)) {
    return 'admin';
  }

  if (envOperatorPasscode.length > 0 && constantTimeStringEqual(passcode, envOperatorPasscode)) {
    return 'operator';
  }

  // Fallback claimed admin passcode only active when AUTHORITY_PASSCODE env var is unset
  if (!envAdminPasscode && claimedPasscode) {
    const candidate = Buffer.from(hashPassword(passcode, claimedPasscode.salt), 'hex');
    const stored = Buffer.from(claimedPasscode.hash, 'hex');
    if (candidate.length === stored.length && crypto.timingSafeEqual(candidate, stored)) {
      return 'admin';
    }
  }

  return null;
}

export function verifyAuthorityPasscode(passcode: string): boolean {
  return authenticatePasscode(passcode) !== null;
}

export function issueAuthoritySession(role: AuthRole = 'admin'): {
  token: string;
  session: AuthSession;
} {
  const now = Date.now();
  pruneExpiredSessions(now);

  const jti = crypto.randomBytes(16).toString('hex');
  const session: AuthSession = {
    jti,
    role,
    permissions: getPermissionsForRole(role),
    issuedAt: now,
    expiresAt: now + SESSION_TTL_MS,
  };
  activeSessions.set(jti, session);

  const payload = JSON.stringify({
    jti: session.jti,
    role: session.role,
    iat: session.issuedAt,
    exp: session.expiresAt,
  });
  const encoded = Buffer.from(payload, 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');

  return { token: `${encoded}.${sig}`, session };
}

export function issueAuthorityToken(role: AuthRole = 'admin'): string {
  return issueAuthoritySession(role).token;
}

export function getVerifiedSession(token: string): AuthSession | null {
  const parts = token.split('.');
  if (parts.length !== 2) {
    return null;
  }
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const decoded = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      jti?: string;
      role?: string;
      exp?: number;
    };
    if (
      !decoded.jti ||
      (decoded.role !== 'admin' && decoded.role !== 'operator') ||
      typeof decoded.exp !== 'number' ||
      decoded.exp <= Date.now()
    ) {
      return null;
    }

    const stored = activeSessions.get(decoded.jti);
    if (!stored || stored.expiresAt <= Date.now() || stored.role !== decoded.role) {
      return null;
    }

    return stored;
  } catch {
    return null;
  }
}

export function verifyAuthorityToken(token: string): boolean {
  return getVerifiedSession(token) !== null;
}

export function revokeAuthorityToken(token: string): boolean {
  const session = getVerifiedSession(token);
  if (!session) {
    return false;
  }
  return activeSessions.delete(session.jti);
}

export function isLoginRateLimited(clientKey: string, now = Date.now()): boolean {
  const entry = failedLoginAttempts.get(clientKey);
  if (!entry) return false;
  if (now - entry.windowStart > LOGIN_WINDOW_MS) {
    failedLoginAttempts.delete(clientKey);
    return false;
  }
  return entry.count >= MAX_FAILED_LOGINS;
}

export function recordFailedLogin(clientKey: string, now = Date.now()): void {
  const entry = failedLoginAttempts.get(clientKey);
  if (!entry || now - entry.windowStart > LOGIN_WINDOW_MS) {
    failedLoginAttempts.set(clientKey, { count: 1, windowStart: now });
    return;
  }
  entry.count += 1;
}

export function clearFailedLogins(clientKey: string): void {
  failedLoginAttempts.delete(clientKey);
}

export function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  return token || null;
}

export function requireAuthorityAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Admin or operator sign-in required.' });
    return;
  }
  const session = getVerifiedSession(token);
  if (!session) {
    res.status(401).json({ error: 'Session expired, revoked, or invalid.' });
    return;
  }
  req.authSession = session;
  next();
}

export function requirePermission(permission: AdminPermission) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const session = req.authSession;
    if (!session) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!session.permissions.includes(permission)) {
      res.status(403).json({
        error: `Forbidden: "${session.role}" role lacks "${permission}" permission.`,
      });
      return;
    }
    next();
  };
}
