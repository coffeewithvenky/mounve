import { SignJWT, jwtVerify, type JWTPayload } from 'jose';
import { randomUUID } from 'crypto';

if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET must be set in production');
}
if (process.env.NODE_ENV === 'production' && !process.env.JWT_REFRESH_SECRET) {
  throw new Error('JWT_REFRESH_SECRET must be set in production');
}

const accessSecret = new TextEncoder().encode(process.env.JWT_SECRET || 'dev-secret-change-me');
const refreshSecret = new TextEncoder().encode(process.env.JWT_REFRESH_SECRET || 'dev-refresh-secret-change-me');

export async function signAccessToken(payload: { sid: string; sub: string; email: string; role: string }): Promise<string> {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('15m')
    .sign(accessSecret);
}

export async function signRefreshToken(payload: { sub: string }): Promise<string> {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('7d')
    // Without a per-token nonce, two refresh tokens signed for the same
    // user within the same wall-clock second (iat has second resolution)
    // are byte-for-byte identical — signature included, since nothing else
    // in the payload varies. That collides on RefreshToken.token's unique
    // constraint in the DB (login immediately followed by a refresh is a
    // realistic way to hit this, not just a testing artifact) and 500s
    // instead of succeeding. setJti guarantees uniqueness regardless of timing.
    .setJti(randomUUID())
    .sign(refreshSecret);
}

export async function verifyAccessToken(token: string): Promise<JWTPayload | null> {
  try {
    const { payload } = await jwtVerify(token, accessSecret, { algorithms: ['HS256'], requiredClaims: ['sub', 'exp', 'sid'] });
    return payload;
  } catch {
    return null;
  }
}

export async function verifyRefreshToken(token: string): Promise<JWTPayload | null> {
  try {
    const { payload } = await jwtVerify(token, refreshSecret, { algorithms: ['HS256'], requiredClaims: ['sub', 'exp', 'jti'] });
    return payload;
  } catch {
    return null;
  }
}
