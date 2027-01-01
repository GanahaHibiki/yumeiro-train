import sharp from 'sharp';
import { AppError } from './domain.ts';
import {
  MAX_IMAGE_EDGE,
  MAX_SERVER_INPUT_BYTES,
  MAX_SERVER_INPUT_PIXELS,
  MAX_STORED_IMAGE_BYTES,
  SERVER_QUALITY_STEPS,
} from './image-utils.ts';

export interface ProcessedImageResult {
  buffer: Buffer;
  width: number;
  height: number;
  quality: number;
  originalWidth: number;
  originalHeight: number;
}

export async function normalizeAndCompressImage(
  input: Buffer,
  options?: {
    maxInputBytes?: number;
    maxOutputBytes?: number;
    maxEdge?: number;
    maxInputPixels?: number;
  }
): Promise<ProcessedImageResult> {
  const maxInputBytes = options?.maxInputBytes ?? MAX_SERVER_INPUT_BYTES;
  const maxOutputBytes = options?.maxOutputBytes ?? MAX_STORED_IMAGE_BYTES;
  const maxEdge = options?.maxEdge ?? MAX_IMAGE_EDGE;
  const maxInputPixels = options?.maxInputPixels ?? MAX_SERVER_INPUT_PIXELS;

  if (input.length < 1 || input.length > maxInputBytes) {
    throw new AppError('图片仅支持 JPEG/PNG/WebP，单张原始上传最多 30 MiB');
  }

  let originalWidth = 0;
  let originalHeight = 0;
  try {
    const metadata = await sharp(input, { limitInputPixels: maxInputPixels }).metadata();
    if (!['jpeg', 'png', 'webp'].includes(metadata.format ?? '') || (metadata.pages ?? 1) > 1) {
      throw new Error('format');
    }
    originalWidth = metadata.width ?? 0;
    originalHeight = metadata.height ?? 0;
    if (originalWidth < 1 || originalHeight < 1) {
      throw new Error('dimensions');
    }
  } catch {
    throw new AppError('图片文件损坏、格式不匹配或像素超限（最多 1.2 亿像素，不支持动图）');
  }

  let lastBuffer: Buffer | null = null;
  let lastInfo: { width: number; height: number } | null = null;
  let usedQuality: number = SERVER_QUALITY_STEPS[0];

  for (const quality of SERVER_QUALITY_STEPS) {
    try {
      const { data, info } = await sharp(input, { limitInputPixels: maxInputPixels })
        .rotate()
        .resize(maxEdge, maxEdge, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality })
        .toBuffer({ resolveWithObject: true });
      lastBuffer = data;
      lastInfo = { width: info.width, height: info.height };
      usedQuality = quality;
      if (data.length <= maxOutputBytes) {
        return {
          buffer: data,
          width: info.width,
          height: info.height,
          quality,
          originalWidth,
          originalHeight,
        };
      }
    } catch {
      throw new AppError('图片处理失败，请检查文件是否损坏或重试');
    }
  }

  if (!lastBuffer || !lastInfo || lastBuffer.length > maxOutputBytes) {
    throw new AppError('压缩后的图片仍超过 10 MiB，请更换分辨率更低的图片');
  }

  return {
    buffer: lastBuffer,
    width: lastInfo.width,
    height: lastInfo.height,
    quality: usedQuality,
    originalWidth,
    originalHeight,
  };
}
