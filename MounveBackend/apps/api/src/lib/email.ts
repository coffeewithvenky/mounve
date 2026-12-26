import { log } from './logger';

/** Customer text goes into HTML emails, including ones staff read, so it must be escaped. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const ATTEMPTS = 3;

export interface EmailOptions {
  to: string;
  subject: string;
  html: string;
}

export async function sendEmail(options: EmailOptions): Promise<boolean> {
  if (!process.env.RESEND_API_KEY) {
    log.info({ subject: options.subject }, 'Email not configured, skipping');
    return false;
  }
  // The same key on every try, so a retry after a lost answer can't send twice.
  const idempotencyKey = crypto.randomUUID();
  for (let attempt = 1; ; attempt++) {
    const last = attempt === ATTEMPTS;
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({ from: process.env.FROM_EMAIL, ...options }),
        signal: AbortSignal.timeout(10_000),
      });
      if (res.ok) return true;
      if (last || (res.status < 500 && res.status !== 429)) {
        log.error({ status: res.status, body: await res.text().catch(() => '') }, 'Email was not accepted');
        return false;
      }
    } catch (err) {
      if (last) throw err;
    }
    await new Promise((resolve) => setTimeout(resolve, attempt * 1000));
  }
}
