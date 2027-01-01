import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { AppError } from '../src/lib/domain.ts';
import {
  computeCompressedDimensions,
  formatBytes,
  MAX_STORED_IMAGE_BYTES,
  shouldPrecompressImage,
} from '../src/lib/image-utils.ts';
import { normalizeAndCompressImage } from '../src/lib/image-processing.ts';

test('computeCompressedDimensions scales proportionally without cropping and never enlarges', () => {
  assert.deepEqual(computeCompressedDimensions(8064, 6048), { width: 2400, height: 1800, resized: true });
  assert.deepEqual(computeCompressedDimensions(3000, 6000), { width: 1200, height: 2400, resized: true });
  assert.deepEqual(computeCompressedDimensions(1200, 800), { width: 1200, height: 800, resized: false });
  assert.deepEqual(computeCompressedDimensions(2400, 2400), { width: 2400, height: 2400, resized: false });
  assert.throws(() => computeCompressedDimensions(0, 100));
  assert.throws(() => computeCompressedDimensions(-10, 100));
});

test('shouldPrecompressImage triggers only when size, edge, or pixel thresholds are exceeded', () => {
  assert.equal(shouldPrecompressImage(1_500_000, 1920, 1080), false);
  assert.equal(shouldPrecompressImage(MAX_STORED_IMAGE_BYTES, 2400, 2400), false);
  assert.equal(shouldPrecompressImage(MAX_STORED_IMAGE_BYTES + 1, 1200, 900), true);
  assert.equal(shouldPrecompressImage(2_000_000, 4032, 3024), true);
  assert.equal(shouldPrecompressImage(3_000_000, 8064, 6048), true);
  assert.equal(formatBytes(512 * 1024), '512 KiB');
  assert.equal(formatBytes(14.5 * 1024 * 1024), '14.5 MiB');
});

test('normalizeAndCompressImage proportionally scales high-pixel images to <=2400px WebP and preserves small images', async () => {
  const highResLandscape = await sharp({
    create: { width: 4800, height: 3600, channels: 3, background: { r: 220, g: 130, b: 155 } },
  })
    .jpeg({ quality: 80 })
    .toBuffer();

  const resLandscape = await normalizeAndCompressImage(highResLandscape);
  assert.equal(resLandscape.originalWidth, 4800);
  assert.equal(resLandscape.originalHeight, 3600);
  assert.equal(resLandscape.width, 2400);
  assert.equal(resLandscape.height, 1800);
  assert.equal(resLandscape.quality, 88);
  const outMeta = await sharp(resLandscape.buffer).metadata();
  assert.equal(outMeta.format, 'webp');

  const highResPortrait = await sharp({
    create: { width: 1500, height: 3000, channels: 4, background: { r: 255, g: 245, b: 250, alpha: 1 } },
  })
    .png()
    .toBuffer();
  const resPortrait = await normalizeAndCompressImage(highResPortrait);
  assert.equal(resPortrait.width, 1200);
  assert.equal(resPortrait.height, 2400);

  const smallPng = await sharp({
    create: { width: 800, height: 600, channels: 3, background: { r: 255, g: 255, b: 255 } },
  })
    .png()
    .toBuffer();
  const resSmall = await normalizeAndCompressImage(smallPng);
  assert.equal(resSmall.width, 800);
  assert.equal(resSmall.height, 600);
});

test('normalizeAndCompressImage steps down quality adaptively and rejects invalid or oversized inputs', async () => {
  // Generate a noisy image so quality stepping actually reduces size
  const width = 400;
  const height = 400;
  const raw = Buffer.alloc(width * height * 3);
  for (let i = 0; i < raw.length; i++) raw[i] = (i * 73 + (i >> 3) * 19) & 255;
  const noisyPng = await sharp(raw, { raw: { width, height, channels: 3 } }).png().toBuffer();

  const atQ88 = await normalizeAndCompressImage(noisyPng);
  const atQ60 = await sharp(noisyPng).webp({ quality: 60 }).toBuffer();
  // Set maxOutputBytes strictly below q88 size but above q60 size to force adaptive step-down
  if (atQ88.buffer.length > atQ60.length) {
    const tightLimit = atQ88.buffer.length - 1;
    const stepped = await normalizeAndCompressImage(noisyPng, { maxOutputBytes: tightLimit });
    assert.ok(stepped.quality < 88, 'should adaptively lower quality');
    assert.ok(stepped.buffer.length <= tightLimit, 'compressed output should fit target limit');
  }

  // Impossible output size limit throws clean AppError
  await assert.rejects(
    () => normalizeAndCompressImage(noisyPng, { maxOutputBytes: 10 }),
    (err: unknown) => err instanceof AppError && err.status === 422
  );

  // Corrupted or empty buffer rejected
  await assert.rejects(
    () => normalizeAndCompressImage(Buffer.alloc(0)),
    (err: unknown) => err instanceof AppError && err.status === 422
  );
  await assert.rejects(
    () => normalizeAndCompressImage(Buffer.from('not-an-image')),
    (err: unknown) => err instanceof AppError && err.status === 422
  );

  // Pixel limit exceeded rejected (anti-decompression-bomb)
  await assert.rejects(
    () => normalizeAndCompressImage(noisyPng, { maxInputPixels: 10000 }),
    (err: unknown) => err instanceof AppError && err.status === 422
  );

  // Input byte limit exceeded rejected
  await assert.rejects(
    () => normalizeAndCompressImage(noisyPng, { maxInputBytes: 100 }),
    (err: unknown) => err instanceof AppError && err.status === 422
  );
});
