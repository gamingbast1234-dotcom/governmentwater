import test from 'node:test';
import assert from 'node:assert/strict';
import {
  authenticatePasscode,
  clearFailedLogins,
  getVerifiedSession,
  isLoginRateLimited,
  issueAuthoritySession,
  recordFailedLogin,
  requireAuthorityAuth,
  requirePermission,
  revokeAuthorityToken,
  type AuthenticatedRequest,
} from './auth.ts';

function createMockRes() {
  const res: {
    statusCode: number;
    body: unknown;
    status: (code: number) => typeof res;
    json: (payload: unknown) => typeof res;
  } = {
    statusCode: 200,
    body: null,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

test('authenticatePasscode resolves admin via AUTHORITY_PASSCODE and operator via OPERATOR_PASSCODE', () => {
  const prevAdmin = process.env.AUTHORITY_PASSCODE;
  const prevOp = process.env.OPERATOR_PASSCODE;

  try {
    process.env.AUTHORITY_PASSCODE = 'WaterAdmin#2026';
    process.env.OPERATOR_PASSCODE = 'FieldCrew#2026';

    assert.equal(authenticatePasscode('WaterAdmin#2026'), 'admin');
    assert.equal(authenticatePasscode('FieldCrew#2026'), 'operator');
    assert.equal(authenticatePasscode('WrongPasscode'), null);
    assert.equal(authenticatePasscode('WaterAdmin#202'), null);
  } finally {
    if (prevAdmin === undefined) delete process.env.AUTHORITY_PASSCODE;
    else process.env.AUTHORITY_PASSCODE = prevAdmin;
    if (prevOp === undefined) delete process.env.OPERATOR_PASSCODE;
    else process.env.OPERATOR_PASSCODE = prevOp;
  }
});

test('session lifecycle validates HMAC signature, role permissions, and server-side logout revocation', () => {
  const { token, session } = issueAuthoritySession('admin');
  assert.equal(session.role, 'admin');
  assert.ok(session.permissions.includes('complaints:bulk_update'));

  const verified = getVerifiedSession(token);
  assert.ok(verified);
  assert.equal(verified?.jti, session.jti);

  // Tampering with signature invalidates token
  const tampered = `${token.slice(0, -4)}xxxx`;
  assert.equal(getVerifiedSession(tampered), null);

  // Server-side revocation invalidates token immediately
  assert.equal(revokeAuthorityToken(token), true);
  assert.equal(getVerifiedSession(token), null);
});

test('RBAC middleware enforces 401 on missing session and 403 when operator accesses admin-only permission', () => {
  const { token: opToken } = issueAuthoritySession('operator');

  // Unauthenticated request -> 401
  const unauthReq = { headers: {} } as AuthenticatedRequest;
  const unauthRes = createMockRes();
  let nextCalled = false;
  requireAuthorityAuth(unauthReq, unauthRes as never, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, false);
  assert.equal(unauthRes.statusCode, 401);

  // Authenticated operator -> passes requireAuthorityAuth & complaints:read
  const opReq = { headers: { authorization: `Bearer ${opToken}` } } as AuthenticatedRequest;
  const opRes = createMockRes();
  nextCalled = false;
  requireAuthorityAuth(opReq, opRes as never, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, true);

  nextCalled = false;
  requirePermission('complaints:read')(opReq, opRes as never, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, true);

  // Operator attempting admin bulk update -> 403 Forbidden
  nextCalled = false;
  const forbiddenRes = createMockRes();
  requirePermission('complaints:bulk_update')(opReq, forbiddenRes as never, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, false);
  assert.equal(forbiddenRes.statusCode, 403);

  revokeAuthorityToken(opToken);
});

test('login rate limiter blocks after 10 failed attempts and resets on clearFailedLogins', () => {
  const key = '198.51.100.42';
  clearFailedLogins(key);
  assert.equal(isLoginRateLimited(key), false);
  for (let i = 0; i < 10; i += 1) {
    recordFailedLogin(key);
  }
  assert.equal(isLoginRateLimited(key), true);
  clearFailedLogins(key);
  assert.equal(isLoginRateLimited(key), false);
});
