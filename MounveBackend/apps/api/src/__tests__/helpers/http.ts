// Node's fetch typings resolve Response#json() to `unknown`, not `any` (unlike
// the DOM lib). Test assertions read arbitrary fields off API responses, so
// this is the one deliberate `any` escape hatch, kept in one place.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function json(res: Response): Promise<any> {
  return res.json();
}

// A real network request always carries Content-Length (browsers and Node's
// fetch both add it, including "0" for a bodyless POST) — middleware/
// request-validator.ts requires it on every POST/PUT/PATCH. Hono's in-process
// app.request() skips real request serialization, so it never gets added
// automatically the way it would for a request that actually went over the
// wire; tests have to set it explicitly to exercise the app the way a real
// client would.
export function jsonHeaders(body: string, extra: Record<string, string> = {}): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    'Content-Length': String(Buffer.byteLength(body)),
    ...extra,
  };
}

export function noBodyHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return { 'Content-Length': '0', ...extra };
}

// Hand-serializes a multipart/form-data body (rather than relying on the
// platform FormData + fetch, which doesn't let us also set Content-Length
// explicitly — see jsonHeaders above for why every POST needs it).
export function buildMultipartRequest(
  fields: Record<string, string>,
  file: { fieldName: string; filename: string; contentType: string; data: Buffer }
): { body: Buffer; headers: Record<string, string> } {
  const boundary = `----test-boundary-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const parts: Buffer[] = [];

  for (const [key, value] of Object.entries(fields)) {
    parts.push(
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${key}"\r\n\r\n${value}\r\n`)
    );
  }
  parts.push(
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="${file.fieldName}"; filename="${file.filename}"\r\nContent-Type: ${file.contentType}\r\n\r\n`
    )
  );
  parts.push(file.data);
  parts.push(Buffer.from(`\r\n--${boundary}--\r\n`));

  const body = Buffer.concat(parts);
  return {
    body,
    headers: {
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
      'Content-Length': String(body.length),
    },
  };
}
