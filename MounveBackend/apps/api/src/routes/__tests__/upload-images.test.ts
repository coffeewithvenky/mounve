import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import fs from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { prisma } from '@mounve/db';
import { app } from '../../app';
import { resetDb } from '../../__tests__/helpers/db';
import { createUser, createProductWithVariant } from '../../__tests__/helpers/fixtures';
import { json, buildMultipartRequest } from '../../__tests__/helpers/http';
import { UPLOAD_DIR } from '../../lib/uploads';

beforeEach(async () => {
  await resetDb();
  await fs.rm(UPLOAD_DIR, { recursive: true, force: true });
});

afterAll(async () => {
  await prisma.$disconnect();
  await fs.rm(UPLOAD_DIR, { recursive: true, force: true });
});

function randomPixels(width: number, height: number): Buffer {
  const buf = Buffer.alloc(width * height * 3);
  for (let i = 0; i < buf.length; i++) buf[i] = Math.floor(Math.random() * 256);
  return buf;
}

// A real JPEG with a custom EXIF tag baked in, standing in for a photo
// straight off a phone (which would carry GPS coordinates, device info,
// etc.) — used to prove the upload handler strips that metadata rather than
// serving it back verbatim from our own domain. The quota check happens
// against the size AFTER stripping/re-encoding, so — unlike a flat-color
// image, which JPEG compresses to almost nothing regardless of dimensions —
// this uses random noise pixels so the encoded output is actually large
// enough (~14KB at 150x150) to matter for the quota-race test below.
async function jpegWithExif(size = 4): Promise<Buffer> {
  return sharp(randomPixels(size, size), { raw: { width: size, height: size, channels: 3 } })
    .jpeg({ quality: 90 })
    .withMetadata({ exif: { IFD0: { Copyright: 'test-exif-marker', Make: 'TestCam' } } })
    .toBuffer();
}

function uploadRequest(productId: string, token: string, imageBuffer: Buffer, alt = 'A test image') {
  const { body, headers } = buildMultipartRequest(
    { alt },
    { fieldName: 'file', filename: 'photo.jpg', contentType: 'image/jpeg', data: imageBuffer }
  );
  return app.request(`/api/admin/products/${productId}/images/upload`, {
    method: 'POST',
    headers: { ...headers, Authorization: `Bearer ${token}` },
    body,
  });
}

describe('POST /api/admin/products/:id/images/upload', () => {
  it('strips EXIF metadata from the uploaded image before saving it to disk', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    const { product } = await createProductWithVariant();
    const imageWithExif = await jpegWithExif();

    const beforeMeta = await sharp(imageWithExif).metadata();
    expect(beforeMeta.exif).toBeDefined();

    const res = await uploadRequest(product.id, accessToken, imageWithExif);
    expect(res.status).toBe(201);

    const body = await json(res);
    const filename = body.data.url.split('/').pop();
    const savedBuffer = await fs.readFile(`${UPLOAD_DIR}/${filename}`);
    const savedMeta = await sharp(savedBuffer).metadata();

    expect(savedMeta.exif).toBeUndefined();
    // Still a valid, readable image of the same dimensions — not corrupted by stripping.
    expect(savedMeta.width).toBe(4);
    expect(savedMeta.height).toBe(4);
  });

  it('cleans up the file from disk when the DB insert fails instead of leaving an orphan', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    const nonExistentProductId = randomUUID();
    const imageWithExif = await jpegWithExif();

    const res = await uploadRequest(nonExistentProductId, accessToken, imageWithExif);
    expect(res.status).toBe(404);

    const filesLeftBehind = await fs.readdir(UPLOAD_DIR).catch(() => []);
    expect(filesLeftBehind).toEqual([]);
  });

  // Regression test: without the advisory-lock transaction, two concurrent
  // uploads can each read a disk-usage total that's still under the cap and
  // both write, pushing total usage past it — check-then-act on a shared
  // resource with no serialization between the check and the write.
  it('never lets two concurrent uploads push total usage past the storage quota', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    const { product } = await createProductWithVariant();
    // 150x150 noise, once stripped and re-encoded, lands ~14KB each —
    // comfortably under the 20KB test quota (MAX_TOTAL_UPLOAD_BYTES in
    // vitest.setup.ts) alone, but two together comfortably exceed it.
    const [imageA, imageB] = await Promise.all([jpegWithExif(150), jpegWithExif(150)]);

    const [first, second] = await Promise.all([
      uploadRequest(product.id, accessToken, imageA),
      uploadRequest(product.id, accessToken, imageB),
    ]);

    const statuses = [first.status, second.status].sort();
    expect(statuses).toEqual([201, 507]);

    const filesOnDisk = await fs.readdir(UPLOAD_DIR);
    expect(filesOnDisk).toHaveLength(1);

    const imagesInDb = await prisma.productImage.count({ where: { productId: product.id } });
    // createProductWithVariant seeds one image already, plus the one that succeeded here.
    expect(imagesInDb).toBe(2);
  });
});
