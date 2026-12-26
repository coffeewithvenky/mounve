import { Hono, type Context } from 'hono';
import { compare, hash } from 'bcryptjs';
import { prisma, type Prisma } from '@mounve/db';
import {
  loginSchema,
  forgotPasswordSchema, resetPasswordSchema,
  changePasswordSchema, updateProfileSchema,
} from '@mounve/shared';
import { signAccessToken, signRefreshToken, verifyRefreshToken } from '../lib/jwt';
import { requireAuth, requireAdmin, isStaff } from '../middleware/auth';
import { createAuditLog } from '../lib/audit';
import { log } from '../lib/logger';
import { getClientIp } from '../lib/request-ip';
import { sendEmail } from '../lib/email';
import { passwordResetEmail } from '../lib/email-templates';
import { getRefreshTokenCookie, setRefreshTokenCookie, clearRefreshTokenCookie } from '../lib/cookies';
import crypto from 'crypto';

export const authRoutes = new Hono();

const MAX_FAILED_LOGINS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000; // 15 minutes

// The refresh token is only ever set as an httpOnly cookie. Returning it in the
// JSON body would let any XSS on the admin site read it.
type AuthTokens = { accessToken: string; refreshToken: string };
function issueTokens(
  c: Context,
  tokens: AuthTokens,
  extra: Record<string, unknown> = {}
): Record<string, unknown> {
  setRefreshTokenCookie(c, tokens.refreshToken);
  return { ...extra, accessToken: tokens.accessToken };
}

type Tx = Prisma.TransactionClient;

// All credential changes and session issuance serialize on the same account.
async function lockUser(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${id} FOR UPDATE`;
  return tx.user.findUnique({ where: { id } });
}

async function newSession(tx: Tx, user: { id: string; email: string; role: string }) {
  const refreshToken = await signRefreshToken({ sub: user.id });
  const session = await tx.refreshToken.create({
    data: {
      token: crypto.createHash('sha256').update(refreshToken).digest('hex'),
      userId: user.id,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    },
  });
  const accessToken = await signAccessToken({ sid: session.id, sub: user.id, email: user.email, role: user.role });
  return { accessToken, refreshToken };
}

function audit(c: Context, userId: string, action: string) {
  return createAuditLog({
    userId, action, entity: 'user', entityId: userId,
    ipAddress: getClientIp(c), userAgent: c.req.header('user-agent') || 'unknown',
  });
}

authRoutes.post('/login', async (c) => {
  const data = loginSchema.parse(await c.req.json());
  const account = await prisma.user.findUnique({ where: { email: data.email } });
  const denied = () => c.json({ success: false, error: "That email and password don't match an account." }, 401);
  if (!account?.isActive || !isStaff(account.role)) {
    await compare(data.password, '$2a$12$LJ3m4ys3Lg3Wc18e7BQhxOWSOAYRK5FPmxr.vC2YQ5LJCZaJ.r8Mu');
    return denied();
  }
  // Keep bcrypt outside the transaction and verify the hash hasn't changed under us.
  const valid = await compare(data.password, account.passwordHash);
  const result = await prisma.$transaction(async (tx) => {
    const user = await lockUser(tx, account.id);
    if (!user?.isActive || !isStaff(user.role) || user.passwordHash !== account.passwordHash) return null;
    if (user.lockedUntil && user.lockedUntil > new Date()) return { locked: true } as const;
    if (!valid) {
      const failedLogins = (user.lockedUntil ? 0 : user.failedLogins) + 1;
      const lockedUntil = failedLogins >= MAX_FAILED_LOGINS ? new Date(Date.now() + LOCK_DURATION_MS) : null;
      await tx.user.update({ where: { id: user.id }, data: { failedLogins, lockedUntil } });
      return { failed: true, lockedUntil } as const;
    }
    await tx.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() } });
    return { user, tokens: await newSession(tx, user) };
  });
  if (!result) return denied();
  if ('locked' in result) return c.json({ success: false, error: 'Account locked. Try again later.' }, 423);
  if ('failed' in result) {
    if (result.lockedUntil) await audit(c, account.id, 'ACCOUNT_LOCKED');
    return denied();
  }
  const { user, tokens } = result;
  await audit(c, user.id, 'LOGIN');
  return c.json({
    success: true,
    data: issueTokens(c, tokens, {
      user: { id: user.id, email: user.email, name: user.name, role: user.role },
    }),
  });
});

const ROTATION_GRACE_MS = 30_000;

/** Signs someone out everywhere, including tokens still inside the rotation grace period. */
const endSessions = (tx: Tx, userId: string) =>
  tx.refreshToken.updateMany({ where: { userId }, data: { isRevoked: true, rotatedAt: null } });

authRoutes.post('/refresh', async (c) => {
  const refreshToken = getRefreshTokenCookie(c);
  if (!refreshToken) {
    return c.json({ success: false, error: 'Refresh token required' }, 400);
  }

  const payload = await verifyRefreshToken(refreshToken);
  if (!payload?.sub || typeof payload.sub !== 'string') {
    return c.json({ success: false, error: 'Invalid refresh token' }, 401);
  }

  const tokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
  const userId = payload.sub;
  const tokens = await prisma.$transaction(async (tx) => {
    const user = await lockUser(tx, userId);
    if (!user?.isActive || !isStaff(user.role)) return null;
    const stored = await tx.refreshToken.findUnique({ where: { token: tokenHash } });
    if (!stored || stored.userId !== userId || stored.expiresAt <= new Date()) return null;
    if (stored.isRevoked) {
      // Only ordinary rotation allows a lost response to be retried.
      if (!stored.rotatedAt) return null;
      if (Date.now() - stored.rotatedAt.getTime() >= ROTATION_GRACE_MS) {
        await endSessions(tx, userId);
        log.warn({ userId }, 'Refresh token reuse detected — all tokens revoked');
        return null;
      }
    } else {
      await tx.refreshToken.update({ where: { id: stored.id }, data: { isRevoked: true, rotatedAt: new Date() } });
    }
    return newSession(tx, user);
  });
  if (!tokens) return c.json({ success: false, error: 'Invalid refresh token' }, 401);
  return c.json({ success: true, data: issueTokens(c, tokens) });
});

authRoutes.post('/logout', requireAuth(), async (c) => {
  const user = c.get('user');
  await prisma.$transaction(async (tx) => {
    await lockUser(tx, user.id);
    await endSessions(tx, user.id);
  });
  clearRefreshTokenCookie(c);
  await audit(c, user.id, 'LOGOUT');
  return c.json({ success: true, message: 'Logged out successfully' });
});

authRoutes.get('/me', requireAuth(), requireAdmin(), async (c) => {
  const user = c.get('user');
  const fullUser = await prisma.user.findUnique({
    where: { id: user.id },
    select: {
      id: true, email: true, name: true, role: true, avatar: true,
      createdAt: true,
    },
  });

  return c.json({ success: true, data: fullUser });
});

authRoutes.patch('/me', requireAuth(), requireAdmin(), async (c) => {
  const user = c.get('user');
  const body = await c.req.json();
  const data = updateProfileSchema.parse(body);

  // Ensure at least one field is provided
  if (!data.name && !data.avatar) {
    return c.json({ success: false, error: 'No fields to update' }, 400);
  }

  const updateData: Record<string, unknown> = {};
  if (data.name !== undefined) updateData.name = data.name;
  if (data.avatar !== undefined) updateData.avatar = data.avatar;

  const updatedUser = await prisma.user.update({
    where: { id: user.id },
    data: updateData,
    select: { id: true, email: true, name: true, role: true, avatar: true, createdAt: true },
  });

  log.info({ userId: user.id }, 'Profile updated');

  return c.json({ success: true, data: updatedUser });
});

authRoutes.post('/change-password', requireAuth(), requireAdmin(), async (c) => {
  const user = c.get('user');
  const body = await c.req.json();
  const data = changePasswordSchema.parse(body);

  const dbUser = await prisma.user.findUnique({
    where: { id: user.id },
    select: { passwordHash: true },
  });

  if (!dbUser) {
    return c.json({ success: false, error: 'User not found' }, 404);
  }

  const valid = await compare(data.currentPassword, dbUser.passwordHash);
  if (!valid) {
    return c.json({ success: false, error: 'Current password is incorrect' }, 400);
  }

  const passwordHash = await hash(data.newPassword, 12);
  const tokens = await prisma.$transaction(async (tx) => {
    const current = await lockUser(tx, user.id);
    if (!current?.isActive || !isStaff(current.role) || current.passwordHash !== dbUser.passwordHash) return null;
    await tx.user.update({ where: { id: user.id }, data: { passwordHash, failedLogins: 0, lockedUntil: null } });
    await tx.passwordReset.updateMany({ where: { userId: user.id, used: false }, data: { used: true } });
    await endSessions(tx, user.id);
    return newSession(tx, current);
  });
  if (!tokens) return c.json({ success: false, error: 'Please sign in again' }, 401);
  setRefreshTokenCookie(c, tokens.refreshToken);
  await audit(c, user.id, 'PASSWORD_CHANGED');
  log.info({ userId: user.id }, 'Password changed');

  return c.json({ success: true, message: 'Password changed successfully', data: { accessToken: tokens.accessToken } });
});

const ADMIN_URL = process.env.ADMIN_URL || 'http://localhost:3001';
const RESET_TOKEN_EXPIRY_MS = 60 * 60 * 1000; // 1 hour

authRoutes.post('/forgot-password', async (c) => {
  const body = await c.req.json();
  const data = forgotPasswordSchema.parse(body);

  // Always return success to prevent email enumeration
  const successResponse = { success: true, message: 'If an account exists with this email, a reset link has been sent.' };

  const user = await prisma.user.findUnique({
    where: { email: data.email },
    select: { id: true, name: true, email: true, role: true, isActive: true },
  });

  if (!user || !user.isActive || !isStaff(user.role)) {
    return c.json(successResponse);
  }

  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  await prisma.$transaction(async (tx) => {
    await lockUser(tx, user.id);
    await tx.passwordReset.updateMany({ where: { userId: user.id, used: false }, data: { used: true } });
    await tx.passwordReset.create({
      data: { userId: user.id, token: tokenHash, expiresAt: new Date(Date.now() + RESET_TOKEN_EXPIRY_MS) },
    });
  });

  const resetUrl = `${ADMIN_URL}/reset-password?token=${token}`;

  // Send reset email (non-blocking)
  sendEmail({
    to: user.email,
    subject: 'Reset your Mounve admin password',
    html: passwordResetEmail({ customerName: user.name || 'there', resetUrl }),
  }).catch((err) => log.error('Failed to send password reset email', err));

  log.info({ userId: user.id }, 'Password reset requested');

  return c.json(successResponse);
});

authRoutes.post('/reset-password', async (c) => {
  const body = await c.req.json();
  const data = resetPasswordSchema.parse(body);

  const tokenHash = crypto.createHash('sha256').update(data.token).digest('hex');

  const resetRecord = await prisma.passwordReset.findUnique({
    where: { token: tokenHash },
    include: { user: { select: { id: true, isActive: true } } },
  });

  if (!resetRecord || resetRecord.used || resetRecord.expiresAt < new Date()) {
    return c.json({ success: false, error: 'Invalid or expired reset token' }, 400);
  }

  if (!resetRecord.user.isActive) {
    return c.json({ success: false, error: 'Account is deactivated' }, 400);
  }

  const passwordHash = await hash(data.newPassword, 12);

  const changed = await prisma.$transaction(async (tx) => {
    const user = await lockUser(tx, resetRecord.userId);
    if (!user?.isActive || !isStaff(user.role)) return false;
    const claimed = await tx.passwordReset.updateMany({
      where: { id: resetRecord.id, used: false, expiresAt: { gt: new Date() } },
      data: { used: true },
    });
    if (!claimed.count) return false;
    await tx.passwordReset.updateMany({ where: { userId: user.id, used: false }, data: { used: true } });
    await tx.user.update({ where: { id: user.id }, data: { passwordHash, failedLogins: 0, lockedUntil: null } });
    await endSessions(tx, user.id);
    return true;
  });
  if (!changed) return c.json({ success: false, error: 'Invalid or expired reset token' }, 400);
  await audit(c, resetRecord.userId, 'PASSWORD_RESET');
  log.info({ userId: resetRecord.userId }, 'Password reset completed');

  return c.json({ success: true, message: 'Password has been reset successfully' });
});
