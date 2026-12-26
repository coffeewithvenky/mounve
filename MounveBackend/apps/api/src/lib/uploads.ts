import path from 'node:path';
import fs from 'node:fs/promises';
import sharp from 'sharp';

// Resolved once at boot. UPLOAD_DIR is relative-to-cwd in dev (apps/api/) and
// an absolute Docker-volume mount (/app/uploads) in prod — path.resolve()
// handles both so the same code works in either environment.
export const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || './uploads');
export const API_PUBLIC_URL = process.env.API_PUBLIC_URL || 'http://localhost:4000';

export const ALLOWED_IMAGE_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

const MIME_BY_EXT: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
};

export function mimeForFilename(filename: string): string {
  const ext = path.extname(filename).slice(1).toLowerCase();
  return MIME_BY_EXT[ext] || 'application/octet-stream';
}

export async function ensureUploadDir(): Promise<void> {
  await fs.mkdir(UPLOAD_DIR, { recursive: true });
}

// 8MB-per-file cap already existed, but nothing stopped the volume filling
// up disk over many uploads. Admin-only threat model, so this is a coarse
// safety net rather than a precisely-tuned limit. Configurable so tests can
// exercise the cap without writing gigabytes to disk, and so ops can tune it
// without a redeploy.
export const MAX_TOTAL_UPLOAD_BYTES = process.env.MAX_TOTAL_UPLOAD_BYTES
  ? Number(process.env.MAX_TOTAL_UPLOAD_BYTES)
  : 2 * 1024 * 1024 * 1024; // 2GB

export async function getUploadDirSize(): Promise<number> {
  await ensureUploadDir();
  const files = await fs.readdir(UPLOAD_DIR);
  const sizes = await Promise.all(
    files.map(async (f) => {
      try {
        return (await fs.stat(path.join(UPLOAD_DIR, f))).size;
      } catch {
        return 0;
      }
    })
  );
  return sizes.reduce((sum, s) => sum + s, 0);
}

// Client-declared Content-Type on a multipart upload is just a string the
// uploader typed — trusting it alone means an admin session could upload
// arbitrary content labeled as an image. This checks the file's actual
// leading bytes against the four formats we accept.
export function detectImageMimeType(buffer: Buffer): string | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47 &&
    buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    buffer.length >= 6 &&
    buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x38 &&
    (buffer[4] === 0x37 || buffer[4] === 0x39) && buffer[5] === 0x61
  ) {
    return 'image/gif';
  }
  if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

export const UPLOADS_URL_PREFIX = `${API_PUBLIC_URL}/uploads/`;

// Re-encoding through sharp strips EXIF/ICC/XMP metadata (which can include
// GPS coordinates and camera/device info from a phone photo) as a side
// effect — sharp only carries metadata over if .withMetadata() is called,
// which this deliberately doesn't do. These are product photos served
// publicly from our own domain, so nothing about the original file (uploader
// location, device) should survive into what gets served back.
export async function stripImageMetadata(buffer: Buffer, mimeType: string): Promise<Buffer> {
  return sharp(buffer, { animated: mimeType === 'image/gif' }).toBuffer();
}
