import type { Context } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';

// Scoped to /api/auth (rather than site-wide "/") so it isn't attached to
// every single API request — only the couple of endpoints that actually
// need to read it.
const REFRESH_TOKEN_COOKIE = 'refresh_token';
const REFRESH_TOKEN_COOKIE_PATH = '/api/auth';
const REFRESH_TOKEN_MAX_AGE_SEC = 7 * 24 * 60 * 60; // matches signRefreshToken's 7d expiry

export function getRefreshTokenCookie(c: Context): string | undefined {
  return getCookie(c, REFRESH_TOKEN_COOKIE);
}

export function setRefreshTokenCookie(c: Context, token: string): void {
  setCookie(c, REFRESH_TOKEN_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    // The admin and API hostnames share a registrable domain, so
    // they're "same-site" for cookie purposes even though CORS treats them
    // as different origins — Lax is sent on this same-site fetch traffic
    // but withheld from genuine cross-site requests, which is what makes
    // this a real CSRF defense on its own (no separate CSRF token needed).
    sameSite: 'Lax',
    path: REFRESH_TOKEN_COOKIE_PATH,
    maxAge: REFRESH_TOKEN_MAX_AGE_SEC,
  });
}

export function clearRefreshTokenCookie(c: Context): void {
  deleteCookie(c, REFRESH_TOKEN_COOKIE, { path: REFRESH_TOKEN_COOKIE_PATH });
}
