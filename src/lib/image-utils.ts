export const IMAGE_ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const MAX_IMAGE_EDGE = 2400;
export const MAX_CLIENT_SELECT_BYTES = 50 * 1024 * 1024;
export const MAX_SERVER_INPUT_BYTES = 30 * 1024 * 1024;
export const MAX_STORED_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_MULTIPART_BYTES = 32 * 1024 * 1024;
export const PRECOMPRESS_TRIGGER_PIXELS = 40_000_000;
export const MAX_SERVER_INPUT_PIXELS = 120_000_000;
export const MAX_IMAGES_PER_DESTINATION = 20;
export const CLIENT_QUALITY_STEPS = [0.88, 0.82, 0.75, 0.68] as const;
export const SERVER_QUALITY_STEPS = [88, 80, 72, 60] as const;

export function isAllowedImageType(mime: string): boolean {
  return (IMAGE_ALLOWED_TYPES as readonly string[]).includes(mime);
}

export function shouldPrecompressImage(sizeBytes: number, width: number, height: number): boolean {
  if (sizeBytes > MAX_STORED_IMAGE_BYTES) return true;
  if (width > MAX_IMAGE_EDGE || height > MAX_IMAGE_EDGE) return true;
  if (width * height > PRECOMPRESS_TRIGGER_PIXELS) return true;
  return false;
}

export function computeCompressedDimensions(
  width: number,
  height: number,
  maxEdge = MAX_IMAGE_EDGE
): { width: number; height: number; resized: boolean } {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1) {
    throw new Error('Invalid image dimensions');
  }
  const longest = Math.max(width, height);
  if (longest <= maxEdge) {
    return { width: Math.round(width), height: Math.round(height), resized: false };
  }
  const scale = maxEdge / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
    resized: true,
  };
}

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KiB`;
}
