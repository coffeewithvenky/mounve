import { createHash, randomUUID } from 'node:crypto';
import { afterAll, beforeEach, expect, it } from 'vitest';
import { prisma } from '@mounve/db';
import { app } from '../../app';
import { resetDb } from '../../__tests__/helpers/db';
import { createUser } from '../../__tests__/helpers/fixtures';
import { json, jsonHeaders } from '../../__tests__/helpers/http';

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

const bearer = (token: string) => ({ Authorization: 'Bearer ' + token });
const me = (token: string) => app.request('/api/auth/me', { headers: bearer(token) });
function post(path: string, data: object, headers: Record<string, string> = {}) {
  const body = JSON.stringify(data);
  return app.request('/api/auth/' + path, { method: 'POST', headers: jsonHeaders(body, headers), body });
}
const login = (email: string) => post('login', { email, password: 'fixture-password' });

async function resetLink(userId: string) {
  const token = randomUUID();
  await prisma.passwordReset.create({
    data: { userId, token: createHash('sha256').update(token).digest('hex'), expiresAt: new Date(Date.now() + 60000) },
  });
  return { token, newPassword: 'Replacement-123!' };
}

it('does not issue staff cookies or recovery links to customer accounts', async () => {
  const { user } = await createUser();
  const res = await login(user.email);
  expect(res.status).toBe(401);
  expect(res.headers.get('set-cookie')).toBeNull();
  expect((await post('forgot-password', { email: user.email })).status).toBe(200);
  expect(await prisma.passwordReset.count()).toBe(0);
});

it.each(['ADMIN', 'SUPER_ADMIN'] as const)('checks the live role and active status for %s', async (role) => {
  const { user } = await createUser({ role });
  const res = await login(user.email);
  const token = (await json(res)).data.accessToken;
  const Cookie = res.headers.get('set-cookie')!.split(';')[0]!;
  const settings = () => app.request('/api/admin/settings', { headers: bearer(token) });
  expect((await settings()).status).toBe(200);
  await prisma.user.update({ where: { id: user.id }, data: { role: 'CUSTOMER' } });
  expect((await settings()).status).toBe(403);
  expect((await me(token)).status).toBe(403);
  expect((await post('refresh', {}, { Cookie })).status).toBe(401);
  await prisma.user.update({ where: { id: user.id }, data: { role, isActive: false } });
  expect((await settings()).status).toBe(401);
  expect((await post('refresh', {}, { Cookie })).status).toBe(401);
});

it('revokes bearer access immediately at logout and records the event', async () => {
  const { user, accessToken } = await createUser({ role: 'ADMIN' });
  const res = await login(user.email);
  const token = (await json(res)).data.accessToken;
  expect((await post('logout', {}, bearer(token))).status).toBe(200);
  expect((await me(accessToken)).status).toBe(401);
  expect((await me(token)).status).toBe(401);
  expect(await prisma.auditLog.count({ where: { userId: user.id, action: 'LOGOUT' } })).toBe(1);
});

it('accepts a reset link once and ends existing sessions', async () => {
  const { user, accessToken } = await createUser({ role: 'ADMIN' });
  const data = await resetLink(user.id);
  const results = await Promise.all([post('reset-password', data), post('reset-password', data)]);
  expect(results.map(r => r.status).sort()).toEqual([200, 400]);
  expect((await me(accessToken)).status).toBe(401);
  expect(await prisma.auditLog.count({ where: { action: 'PASSWORD_RESET' } })).toBe(1);
});

it('replaces access after password change and retires pending reset links', async () => {
  const { user, accessToken } = await createUser({ role: 'ADMIN' });
  const data = await resetLink(user.id);
  const changed = await post('change-password', {
    currentPassword: 'fixture-password', newPassword: 'Changed-123!',
  }, bearer(accessToken));
  expect(changed.status).toBe(200);
  expect((await me(accessToken)).status).toBe(401);
  expect((await me((await json(changed)).data.accessToken)).status).toBe(200);
  expect((await post('reset-password', data)).status).toBe(400);
});

it('counts concurrent failed sign-ins once each and audits the lock', async () => {
  const { user } = await createUser({ role: 'ADMIN' });
  const attempts = await Promise.all(Array.from({ length: 5 }, () =>
    post('login', { email: user.email, password: 'incorrect' })));
  expect(attempts.every(r => r.status === 401)).toBe(true);
  expect((await login(user.email)).status).toBe(423);
  expect(await prisma.auditLog.count({ where: { action: 'ACCOUNT_LOCKED' } })).toBe(1);
});

it('refuses expired sessions and expired recovery links', async () => {
  const { user, accessToken } = await createUser({ role: 'ADMIN' });
  const data = await resetLink(user.id);
  const expiresAt = new Date(Date.now() - 1000);
  await prisma.refreshToken.updateMany({ where: { userId: user.id }, data: { expiresAt } });
  await prisma.passwordReset.updateMany({ where: { userId: user.id }, data: { expiresAt } });
  expect((await me(accessToken)).status).toBe(401);
  expect((await post('reset-password', data)).status).toBe(400);
});
