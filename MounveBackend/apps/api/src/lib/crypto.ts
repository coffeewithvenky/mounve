import crypto from 'crypto';

// Plain `===`/`!==` on two HMAC digests leaks how many leading bytes matched
// through response-time differences, letting a remote attacker forge a valid
// signature byte-by-byte over enough requests. crypto.timingSafeEqual doesn't
// short-circuit, but it throws on mismatched lengths, so unequal-length
// inputs (which can only ever be forged/invalid) are rejected before it's
// called rather than being treated as constant-time-safe automatically.
export function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}
