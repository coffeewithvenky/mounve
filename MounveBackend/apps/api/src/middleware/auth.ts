import type { MiddlewareHandler } from 'hono';
import { verifyAccessToken } from '../lib/jwt';
import { prisma } from '@mounve/db';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: string;
}

declare module 'hono' {
  interface ContextVariableMap {
    user: AuthUser;
  }
}

export function requireAuth(): MiddlewareHandler {
  return async (c, next) => {
    const authHeader = c.req.header('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return c.json({ success: false, error: 'Authentication required' }, 401);
    }

    const token = authHeader.slice(7);
    const payload = await verifyAccessToken(token);

    if (!payload?.sub || typeof payload.sub !== 'string' || typeof payload.sid !== 'string') {
      return c.json({ success: false, error: 'Invalid or expired token' }, 401);
    }

    const user = await prisma.user.findUnique({
      where: {
        id: payload.sub,
        // Ordinary cookie rotation keeps open tabs working. Explicit revocation clears rotatedAt.
        refreshTokens: { some: {
          id: payload.sid, expiresAt: { gt: new Date() },
          OR: [{ isRevoked: false }, { rotatedAt: { not: null } }],
        } },
      },
      select: { id: true, email: true, name: true, role: true, isActive: true },
    });

    if (!user || !user.isActive) {
      return c.json({ success: false, error: 'Account not found or deactivated' }, 401);
    }

    // A lock stops new sign-ins only. Ending live sessions too would let anyone who knows a
    // staff email shut that person out.
    c.set('user', { id: user.id, email: user.email, name: user.name, role: user.role });
    await next();
  };
}

export const isStaff = (role: string) => role === 'ADMIN' || role === 'SUPER_ADMIN';

export function requireAdmin(): MiddlewareHandler {
  return async (c, next) => {
    const user = c.get('user');
    if (!user || !isStaff(user.role)) {
      return c.json({ success: false, error: 'Admin access required' }, 403);
    }
    await next();
  };
}
