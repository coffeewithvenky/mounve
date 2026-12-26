import { Hono, type Context } from 'hono';
import { compare, hash } from 'bcryptjs';
import { prisma } from '@mounve/db';
import {
  loginSchema,
  forgotPasswordSchema, resetPasswordSchema,
  changePasswordSchema, updateProfileSchema,
} from '@mounve/shared';
import { signAccessToken, signRefreshToken, verifyRefreshToken } from '../lib/jwt';
import { requireAuth } from '../middleware/auth';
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

authRoutes.post('/login', async (c) => {
  const body = await c.req.json();
  const data = loginSchema.parse(body);

  const user = await prisma.user.findUnique({
    where: { email: data.email },
    select: {
      id: true, email: true, name: true, role: true,
      passwordHash: true, isActive: true, failedLogins: true, lockedUntil: true,
    },
  });

  // Constant-time response to prevent timing attacks
  if (!user) {
    await compare(data.password, '$2a$12$LJ3m4ys3Lg3Wc18e7BQhxOWSOAYRK5FPmxr.vC2YQ5LJCZaJ.r8Mu');
    return c.json({ success: false, error: 'That email and password don\'t match an account.' }, 401);
  }

  if (!user.isActive) {
    return c.json({ success: false, error: 'That email and password don\'t match an account.' }, 401);
  }

  // Check account lock
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    const minutesLeft = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000);
    return c.json({
      success: false,
      error: `Account locked. Try again in ${minutesLeft} minutes.`,
    }, 423);
  }

  const valid = await compare(data.password, user.passwordHash);

  if (!valid) {
    // A lock that has run out starts the count again.
    const failedLogins = (user.lockedUntil ? 0 : user.failedLogins) + 1;
    const updateData: Record<string, unknown> = { failedLogins, lockedUntil: null };

    if (failedLogins >= MAX_FAILED_LOGINS) {
      updateData.lockedUntil = new Date(Date.now() + LOCK_DURATION_MS);
      log.warn({ userId: user.id, failedLogins }, 'Account locked due to failed logins');
    }

    await prisma.user.update({ where: { id: user.id }, data: updateData });
    return c.json({ success: false, error: 'That email and password don\'t match an account.' }, 401);
  }

  // Reset failed logins on success
  await prisma.user.update({
    where: { id: user.id },
    data: { failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() },
  });

  const [accessToken, refreshToken] = await Promise.all([
    signAccessToken({ sub: user.id, email: user.email, role: user.role }),
    signRefreshToken({ sub: user.id }),
  ]);

  await prisma.refreshToken.create({
    data: {
      token: crypto.createHash('sha256').update(refreshToken).digest('hex'),
      userId: user.id,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    },
  });

  await createAuditLog({
    userId: user.id,
    action: 'LOGIN',
    entity: 'user',
    entityId: user.id,
    ipAddress: getClientIp(c),
    userAgent: c.req.header('user-agent') || 'unknown',
  });

  return c.json({
    success: true,
    data: issueTokens(c, { accessToken, refreshToken }, {
      user: { id: user.id, email: user.email, name: user.name, role: user.role },
    }),
  });
});

const ROTATION_GRACE_MS = 30_000;

/** Signs someone out everywhere, including tokens still inside the rotation grace period. */
const endSessions = (userId: string) =>
  prisma.refreshToken.updateMany({ where: { userId }, data: { isRevoked: true, rotatedAt: null } });

authRoutes.post('/refresh', async (c) => {
  const refreshToken = getRefreshTokenCookie(c);
  if (!refreshToken) {
    return c.json({ success: false, error: 'Refresh token required' }, 400);
  }

  const payload = await verifyRefreshToken(refreshToken);
  if (!payload?.sub) {
    return c.json({ success: false, error: 'Invalid refresh token' }, 401);
  }

  const tokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
  const storedToken = await prisma.refreshToken.findUnique({ where: { token: tokenHash } });

  // Reloading twice quickly can lose the reply carrying the new cookie, so the browser honestly
  // sends the old one again. Later than that, reuse means the token was copied.
  const justRotated =
    storedToken?.rotatedAt != null && Date.now() - storedToken.rotatedAt.getTime() < ROTATION_GRACE_MS;

  if (!storedToken || (storedToken.isRevoked && !justRotated) || storedToken.expiresAt < new Date()) {
    // Token reuse detected — revoke all tokens for this user
    if (storedToken?.isRevoked) {
      await endSessions(storedToken.userId);
      log.warn({ userId: storedToken.userId }, 'Refresh token reuse detected — all tokens revoked');
    }
    return c.json({ success: false, error: 'Invalid refresh token' }, 401);
  }

  // Revoke old token (rotation)
  if (!storedToken.isRevoked) {
    await prisma.refreshToken.update({
      where: { id: storedToken.id },
      data: { isRevoked: true, rotatedAt: new Date() },
    });
  }

  const user = await prisma.user.findUnique({
    where: { id: payload.sub as string },
    select: { id: true, email: true, name: true, role: true, isActive: true },
  });

  if (!user || !user.isActive) {
    return c.json({ success: false, error: 'Account not found' }, 401);
  }

  const [newAccessToken, newRefreshToken] = await Promise.all([
    signAccessToken({ sub: user.id, email: user.email, role: user.role }),
    signRefreshToken({ sub: user.id }),
  ]);

  await prisma.refreshToken.create({
    data: {
      token: crypto.createHash('sha256').update(newRefreshToken).digest('hex'),
      userId: user.id,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    },
  });

  return c.json({
    success: true,
    data: issueTokens(c, { accessToken: newAccessToken, refreshToken: newRefreshToken }),
  });
});

authRoutes.post('/logout', requireAuth(), async (c) => {
  const user = c.get('user');
  clearRefreshTokenCookie(c);
  await endSessions(user.id);

  return c.json({ success: true, message: 'Logged out successfully' });
});

authRoutes.get('/me', requireAuth(), async (c) => {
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

authRoutes.patch('/me', requireAuth(), async (c) => {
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

authRoutes.post('/change-password', requireAuth(), async (c) => {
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
  // Signs out every other session and gives this one a new token.
  const refreshToken = await signRefreshToken({ sub: user.id });
  await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { passwordHash } }),
    endSessions(user.id),
    prisma.refreshToken.create({
      data: {
        token: crypto.createHash('sha256').update(refreshToken).digest('hex'),
        userId: user.id,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    }),
  ]);
  setRefreshTokenCookie(c, refreshToken);

  log.info({ userId: user.id }, 'Password changed');

  return c.json({ success: true, message: 'Password changed successfully' });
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
    select: { id: true, name: true, email: true, isActive: true },
  });

  if (!user || !user.isActive) {
    return c.json(successResponse);
  }

  // Invalidate any existing unused reset tokens for this user
  await prisma.passwordReset.updateMany({
    where: { userId: user.id, used: false },
    data: { used: true },
  });

  // Generate reset token
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');

  await prisma.passwordReset.create({
    data: {
      userId: user.id,
      token: tokenHash,
      expiresAt: new Date(Date.now() + RESET_TOKEN_EXPIRY_MS),
    },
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

  // Update password and invalidate token in a transaction
  await prisma.$transaction([
    prisma.user.update({
      where: { id: resetRecord.userId },
      data: { passwordHash, failedLogins: 0, lockedUntil: null },
    }),
    prisma.passwordReset.update({
      where: { id: resetRecord.id },
      data: { used: true },
    }),
    // Revoke all refresh tokens for security
    endSessions(resetRecord.userId),
  ]);

  log.info({ userId: resetRecord.userId }, 'Password reset completed');

  return c.json({ success: true, message: 'Password has been reset successfully' });
});
