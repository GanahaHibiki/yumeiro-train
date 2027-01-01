import { randomUUID } from 'node:crypto';
import { mkdir, open, writeFile, unlink } from 'node:fs/promises';
import { constants } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { db, transaction } from './db';
import { destination } from './service';
import { AppError, text } from './domain';
import {
  isAllowedImageType,
  MAX_IMAGES_PER_DESTINATION,
  MAX_SERVER_INPUT_BYTES,
} from './image-utils';
import { normalizeAndCompressImage } from './image-processing';

function imagePath(key: string) {
  if (!/^[a-f0-9-]{36}\.webp$/.test(key)) throw new AppError('图片不存在', 404);
  return resolve(process.env.IMAGE_DIR ?? './data/images', key);
}

export async function upload(owner: string, id: string, form: FormData) {
  const file = form.get('file');
  if (!(file instanceof File) || !isAllowedImageType(file.type) || file.size < 1 || file.size > MAX_SERVER_INPUT_BYTES) {
    throw new AppError('图片仅支持 JPEG/PNG/WebP，单张原始上传最多 30 MiB');
  }
  const caption = text(form.get('caption') ?? '', 500);
  const input = Buffer.from(await file.arrayBuffer());
  const { buffer } = await normalizeAndCompressImage(input);

  const imageId = randomUUID();
  const key = `${imageId}.webp`;
  const path = imagePath(key);
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  let written = false;

  try {
    return await transaction(async c => {
      await destination(owner, id, c, true);
      const count = Number((await c.query('SELECT count(*) AS n FROM images WHERE destination_id=$1', [id])).rows[0].n);
      if (count >= MAX_IMAGES_PER_DESTINATION) throw new AppError(`每个目的地最多 ${MAX_IMAGES_PER_DESTINATION} 张图片`);
      await writeFile(path, buffer, { flag: 'wx', mode: 0o600 });
      written = true;
      await c.query(
        'INSERT INTO images(id,destination_id,storage_key,caption,mime_type,size_bytes) VALUES($1,$2,$3,$4,$5,$6)',
        [imageId, id, key, caption, 'image/webp', buffer.length]
      );
      await c.query('UPDATE destinations SET version=version+1,updated_at=now() WHERE id=$1 AND owner_id=$2', [id, owner]);
      return { id: imageId, caption };
    });
  } catch (error) {
    if (written) await unlink(path).catch(() => {});
    throw error;
  }
}

export async function readImage(owner: string, id: string, imageId: string) {
  const rows = (
    await db().query(
      'SELECT i.storage_key FROM images i JOIN destinations d ON i.destination_id=d.id WHERE i.id::text=$1 AND d.id::text=$2 AND d.owner_id=$3',
      [imageId, id, owner]
    )
  ).rows;
  if (!rows[0]) throw new AppError('图片不存在', 404, 'NOT_FOUND');
  try {
    const handle = await open(imagePath(rows[0].storage_key), constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
      return await handle.readFile();
    } finally {
      await handle.close();
    }
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError('图片文件暂不可用，请检查持久化目录或恢复备份', 503, 'IMAGE_STORAGE');
  }
}
