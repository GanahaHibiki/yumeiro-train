"use client";

import { useRef, useState, type FormEvent } from "react";
import type { Destination } from "../lib/types";
import {
  CLIENT_QUALITY_STEPS,
  computeCompressedDimensions,
  formatBytes,
  isAllowedImageType,
  MAX_CLIENT_SELECT_BYTES,
  MAX_IMAGE_EDGE,
  MAX_IMAGES_PER_DESTINATION,
  MAX_SERVER_INPUT_BYTES,
  MAX_STORED_IMAGE_BYTES,
  shouldPrecompressImage,
} from "../lib/image-utils";
import { api, Field, FormFeedback, useSubmission } from "./ui";

interface PreparedImage {
  file: File;
  info: string | null;
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob | null> {
  return new Promise(resolve => {
    canvas.toBlob(blob => resolve(blob), mime, quality);
  });
}

async function decodeImageSource(file: File): Promise<{
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === "function") {
    const bitmap = await createImageBitmap(file);
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      cleanup: () => bitmap.close(),
    };
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("Image decode failed"));
      element.src = objectUrl;
    });
    return {
      source: img,
      width: img.naturalWidth,
      height: img.naturalHeight,
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

async function precompressIfNeeded(file: File): Promise<PreparedImage> {
  let decoded: Awaited<ReturnType<typeof decodeImageSource>> | null = null;
  try {
    decoded = await decodeImageSource(file);
    const { source, width, height } = decoded;
    if (!shouldPrecompressImage(file.size, width, height)) {
      return { file, info: null };
    }

    const target = computeCompressedDimensions(width, height, MAX_IMAGE_EDGE);
    const canvas = document.createElement("canvas");
    canvas.width = target.width;
    canvas.height = target.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D unavailable");

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source, 0, 0, target.width, target.height);

    let outputType: "image/webp" | "image/jpeg" = "image/webp";
    let bestBlob: Blob | null = null;

    for (const quality of CLIENT_QUALITY_STEPS) {
      let blob = await canvasToBlob(canvas, outputType, quality);
      if (outputType === "image/webp" && (!blob || blob.type !== "image/webp")) {
        outputType = "image/jpeg";
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, target.width, target.height);
        ctx.drawImage(source, 0, 0, target.width, target.height);
        blob = await canvasToBlob(canvas, outputType, quality);
      }
      if (!blob) continue;
      bestBlob = blob;
      if (blob.size <= MAX_STORED_IMAGE_BYTES) break;
    }

    if (!bestBlob) {
      throw new Error("Canvas export failed");
    }
    if (bestBlob.size > MAX_STORED_IMAGE_BYTES) {
      throw new Error("压缩后的图片仍超过 10 MiB，请更换分辨率更低的图片。");
    }

    const ext = outputType === "image/webp" ? "webp" : "jpg";
    const baseName = file.name.replace(/\.[^.]+$/, "") || "photo";
    const compressedFile = new File([bestBlob], `${baseName}.${ext}`, { type: outputType });

    return {
      file: compressedFile,
      info: `已将高像素图片（${width}×${height}，${formatBytes(file.size)}）自动等比压缩为 ${target.width}×${target.height}（${formatBytes(compressedFile.size)}）并上传。`,
    };
  } catch (err) {
    if (err instanceof Error && err.message.includes("10 MiB")) {
      throw err;
    }
    if (file.size <= MAX_SERVER_INPUT_BYTES) {
      return {
        file,
        info: "当前浏览器预压缩不可用，已交由服务端自动等比压缩上传。",
      };
    }
    throw new Error("当前浏览器无法解码该超大图片，且原图超过服务端 30 MiB 上限，请先缩小后再上传。");
  } finally {
    decoded?.cleanup();
  }
}

export function ImageUpload({ destination, saved }: { destination: Destination; saved: (destinations: Destination[]) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [caption, setCaption] = useState("");
  const [uploaded, setUploaded] = useState(false);
  const [statusInfo, setStatusInfo] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const { busy, error, setError, submit } = useSubmission();

  function upload(event: FormEvent) {
    event.preventDefault();
    if (!uploaded) {
      if (!file) {
        setError("请选择图片。");
        return;
      }
      if (!isAllowedImageType(file.type)) {
        setError("仅支持 JPG、PNG、WebP 静态图片。");
        return;
      }
      if (file.size < 1 || file.size > MAX_CLIENT_SELECT_BYTES) {
        setError("单张原图最大允许 50 MiB。");
        return;
      }
      if (destination.images.length >= MAX_IMAGES_PER_DESTINATION) {
        setError(`每个目的地最多保存 ${MAX_IMAGES_PER_DESTINATION} 张图片。`);
        return;
      }
    }
    void submit(async () => {
      if (!uploaded && file) {
        setStatusInfo("正在检查图片尺寸，必要时将自动等比压缩…");
        const prepared = await precompressIfNeeded(file);
        setStatusInfo(prepared.info || "正在上传图片…");
        const form = new FormData();
        form.set("file", prepared.file);
        form.set("caption", caption);
        await api(`/destinations/${destination.id}/images`, "POST", form);
        setUploaded(true);
        if (prepared.info) setStatusInfo(prepared.info);
      }
      saved(await api<Destination[]>("/destinations"));
      setUploaded(false);
      setFile(null);
      setCaption("");
      if (input.current) input.current.value = "";
    });
  }

  return (
    <form className="form-stack upload" onSubmit={upload}>
      <h3>
        添加图片 <span className="muted">{destination.images.length} / {MAX_IMAGES_PER_DESTINATION}</span>
      </h3>
      <Field
        label="图片文件"
        hint="支持 JPG / PNG / WebP（原图最多 50 MiB）；超过 2400px 或 10 MiB 的手机高像素照片会自动等比压缩（不裁剪），仅当前账号可读取。"
      >
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={e => {
            setFile(e.target.files?.[0] || null);
            setUploaded(false);
            setStatusInfo("");
          }}
          required
          disabled={busy || destination.images.length >= MAX_IMAGES_PER_DESTINATION}
        />
      </Field>
      <Field label="图片说明（可选）">
        <input value={caption} onChange={e => setCaption(e.target.value)} disabled={busy || uploaded} />
      </Field>
      {statusInfo && <p className="notice">{statusInfo}</p>}
      {uploaded && <p className="notice">图片已上传。若列表刷新失败，再次保存只刷新图片列表，不会重复上传。</p>}
      <FormFeedback busy={busy || destination.images.length >= MAX_IMAGES_PER_DESTINATION} error={error} />
    </form>
  );
}
