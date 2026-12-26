import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { hash } from 'bcryptjs';
import { prisma } from '@mounve/db';
import { app } from '../../app';
import { resetDb } from '../../__tests__/helpers/db';
import { createUser } from '../../__tests__/helpers/fixtures';
import { jsonHeaders, noBodyHeaders, json } from '../../__tests__/helpers/http';

beforeEach(resetDb);
afterAll(async () => {
  await prisma.$disconnect();
});

const CREDENTIALS = { email: 'cookie-test@example.com', password: 'fixture-password-123' };

async function seedUser() {
  return prisma.user.create({
    data: {
      email: CREDENTIALS.email,
      name: 'Cookie Test', role: 'ADMIN',
      passwordHash: await hash(CREDENTIALS.password, 4),
    },
  });
}

// Pulls just the cookie's name=value pair out of one Set-Cookie header
// string (e.g. "refresh_token=abc; Path=/api/auth; HttpOnly; SameSite=Lax"),
// discarding the attributes — enough to replay it as a request Cookie header.
function cookiePair(setCookieHeader: string): string {
  return setCookieHeader.split(';')[0]!;
}

describe('Refresh token cookie', () => {
  it('login as a browser returns the access token in the body but the refresh token ONLY as an httpOnly cookie', async () => {
    await seedUser();

    const res = await app.request('/api/auth/login', {
      method: 'POST',
      headers: jsonHeaders(JSON.stringify(CREDENTIALS)),
      body: JSON.stringify(CREDENTIALS),
    });
    expect(res.status).toBe(200);

    const body = await json(res);
    expect(body.data.accessToken).toBeTypeOf('string');
    // The whole point: an XSS payload reading this response body must not
    // be able to get at the refresh token the way it could before this
    // migration — it must never appear here at all.
    expect(body.data.refreshToken).toBeUndefined();

    const setCookie = res.headers.getSetCookie().find((c) => c.startsWith('refresh_token='));
    expect(setCookie).toBeDefined();
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/SameSite=Lax/i);
    expect(setCookie).toMatch(/Path=\/api\/auth/i);
  });

  it('refreshes using only the httpOnly cookie, with no body at all, and rotates it', async () => {
    await seedUser();

    const loginRes = await app.request('/api/auth/login', {
      method: 'POST',
      headers: jsonHeaders(JSON.stringify(CREDENTIALS)),
      body: JSON.stringify(CREDENTIALS),
    });
    const setCookie = loginRes.headers.getSetCookie().find((c) => c.startsWith('refresh_token='))!;
    const originalCookie = cookiePair(setCookie);

    const refreshRes = await app.request('/api/auth/refresh', {
      method: 'POST',
      headers: { ...noBodyHeaders(), Cookie: originalCookie },
    });
    expect(refreshRes.status).toBe(200);

    const refreshBody = await json(refreshRes);
    expect(refreshBody.data.accessToken).toBeTypeOf('string');
    expect(refreshBody.data.refreshToken).toBeUndefined();

    const rotatedSetCookie = refreshRes.headers.getSetCookie().find((c) => c.startsWith('refresh_token='));
    expect(rotatedSetCookie).toBeDefined();
    expect(cookiePair(rotatedSetCookie!)).not.toBe(originalCookie);

    const renewWith = (cookie: string) =>
      app.request('/api/auth/refresh', { method: 'POST', headers: { ...noBodyHeaders(), Cookie: cookie } });

    // A reload can lose the reply, so the old cookie still works for a moment.
    const again = await renewWith(originalCookie);
    expect(again.status).toBe(200);
    const latest = cookiePair(again.headers.getSetCookie().find((c) => c.startsWith('refresh_token='))!);

    // After that, reuse means it was copied: refuse it and end every session.
    await prisma.refreshToken.updateMany({
      where: { rotatedAt: { not: null } },
      data: { rotatedAt: new Date(Date.now() - 31_000) },
    });
    expect((await renewWith(originalCookie)).status).toBe(401);
    expect((await renewWith(latest)).status).toBe(401);
  });

  it('signing out also ends a token that was only just replaced', async () => {
    await seedUser();
    const body = JSON.stringify(CREDENTIALS);
    const login = await app.request('/api/auth/login', { method: 'POST', headers: jsonHeaders(body), body });
    const cookie = cookiePair(login.headers.getSetCookie().find((c) => c.startsWith('refresh_token='))!);
    const renew = () => app.request('/api/auth/refresh', { method: 'POST', headers: { ...noBodyHeaders(), Cookie: cookie } });
    const { accessToken } = (await json(await renew())).data;
    await app.request('/api/auth/logout', { method: 'POST', headers: noBodyHeaders({ Authorization: `Bearer ${accessToken}` }) });
    expect((await renew()).status).toBe(401);
  });

  it('logout clears the refresh cookie', async () => {
    await seedUser();
    const loginRes = await app.request('/api/auth/login', {
      method: 'POST',
      headers: jsonHeaders(JSON.stringify(CREDENTIALS)),
      body: JSON.stringify(CREDENTIALS),
    });
    const { accessToken } = (await json(loginRes)).data;

    const logoutRes = await app.request('/api/auth/logout', {
      method: 'POST',
      headers: noBodyHeaders({ Authorization: `Bearer ${accessToken}` }),
    });
    expect(logoutRes.status).toBe(200);

    const cleared = logoutRes.headers.getSetCookie().find((c) => c.startsWith('refresh_token='));
    expect(cleared).toBeDefined();
    // deleteCookie expires it immediately rather than sending a live value.
    expect(cleared).toMatch(/Max-Age=0|Expires=Thu, 01 Jan 1970/i);
  });
});

describe('staff sign-in', () => {
  const post = (path: string, data: object, headers: Record<string, string> = {}) => {
    const body = JSON.stringify(data);
    return app.request(`/api/auth/${path}`, { method: 'POST', headers: jsonHeaders(body, headers), body });
  };

  it('ignores capital letters in the email', async () => {
    await createUser({ email: 'staff@example.com', role: 'ADMIN' });
    expect((await post('login', { email: ' Staff@Example.com ', password: 'fixture-password' })).status).toBe(200);
  });

  it('locks new sign-ins after five wrong passwords without ending a live session', async () => {
    const { user, accessToken } = await createUser({ role: 'ADMIN' });
    for (let i = 0; i < 5; i++) await post('login', { email: user.email, password: 'wrong' });
    expect((await post('login', { email: user.email, password: 'fixture-password' })).status).toBe(423);
    expect((await app.request('/api/auth/me', { headers: { Authorization: `Bearer ${accessToken}` } })).status).toBe(200);

    await prisma.user.update({ where: { id: user.id }, data: { lockedUntil: new Date(Date.now() - 1000) } });
    await post('login', { email: user.email, password: 'wrong' });
    expect((await post('login', { email: user.email, password: 'fixture-password' })).status).toBe(200);
  });

  it('signs out other sessions when the password changes', async () => {
    const { user, accessToken } = await createUser({ role: 'ADMIN' });
    const login = await post('login', { email: user.email, password: 'fixture-password' });
    const cookie = login.headers.get('set-cookie')!.split(';')[0]!;
    const changed = await post('change-password', { currentPassword: 'fixture-password', newPassword: 'New-passw0rd!' }, { Authorization: `Bearer ${accessToken}` });
    expect(changed.status).toBe(200);
    expect((await post('refresh', {}, { Cookie: cookie })).status).toBe(401);
  });
});
