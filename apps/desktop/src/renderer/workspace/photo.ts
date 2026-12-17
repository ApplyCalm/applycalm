/// <reference types="vite/client" />
import { PICTURE_BYTES_MAX, PICTURE_NAME_MAX, pictureKind } from "@applycalm/core/picture-kind";
import { Schema } from "effect";
import { heicProfile, heifHeader } from "./heic.ts";
import { PHOTO_PIXELS, photoPixels } from "./photo-size.ts";

export const SOURCE_BYTES = 50 * 1024 * 1024;
const EDGE = 2000;
interface Source {
  readonly name: string;
  readonly type?: string;
}

export async function canShrink(file: Source & { readonly size: number }) {
  if (file.size > SOURCE_BYTES) return false;
  if (/^image\/(?:jpe?g|png|hei[cf])$/iu.test(file.type ?? "")) return true;
  if (
    (file.type === "" || file.type?.toLowerCase() === "application/octet-stream") &&
    /\.(?:jpe?g|png|hei[cf])$/iu.test(file.name)
  )
    return true;
  if (!(file instanceof Blob)) return false;
  const bytes = await file
    .slice(0, 4096)
    .arrayBuffer()
    .catch(() => "unreadable" as const);
  if (bytes === "unreadable") return bytes;
  const head = new Uint8Array(bytes);
  const kind = pictureKind(head);
  return kind === "png" || kind === "jpeg" || heifHeader(head);
}

function jpegName(name: string) {
  const dot = name.lastIndexOf(".");
  const base = dot > 0 ? name.slice(0, dot) : name;
  return base.slice(0, PICTURE_NAME_MAX - 4).toWellFormed() + ".jpg";
}

// A failed worker can no longer answer messages. Give each conversion its own
// worker and release its decoder memory when the image is ready.
async function heicBitmap(blob: Blob, signal?: AbortSignal) {
  signal?.throwIfAborted();
  let worker: Worker | undefined;
  const reply = Schema.is(Schema.Struct({ imageData: Schema.instanceOf(ImageData) }));
  const { promise, resolve } = Promise.withResolvers<ImageData>();
  const { promise: stopped, reject } = Promise.withResolvers<never>();
  const failed = () => reject(new Error("HEIC decoding failed"));
  const deadline = window.setTimeout(failed, 60_000);
  try {
    signal?.addEventListener("abort", failed);
    // Remove must release the draft even if the worker module never loads.
    const { default: PhotoWorker } = await Promise.race([import("heic-to/csp?worker"), stopped]);
    const buffer = await Promise.race([blob.arrayBuffer(), stopped]);
    worker = new PhotoWorker();
    worker.addEventListener("error", failed);
    worker.addEventListener("messageerror", failed);
    worker.addEventListener("message", (event: MessageEvent<unknown>) => {
      if (reply(event.data)) resolve(event.data.imageData);
      else failed();
    });
    worker.postMessage({ id: 1, buffer }, [buffer]);
    return await createImageBitmap(await Promise.race([promise, stopped]));
  } finally {
    signal?.removeEventListener("abort", failed);
    window.clearTimeout(deadline);
    worker?.terminate();
  }
}

async function decode(blob: Blob, profile: PredefinedColorSpace | undefined, signal?: AbortSignal) {
  try {
    return { bitmap: await createImageBitmap(blob), rawP3: false };
  } catch (error) {
    if (profile === undefined) throw error;
    signal?.throwIfAborted();
    const bitmap = await heicBitmap(blob, signal);
    return { bitmap, rawP3: profile === "display-p3" };
  }
}

function draw(
  bitmap: ImageBitmap,
  scale: number,
  colorSpace: PredefinedColorSpace,
  rawP3: boolean,
) {
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d", { colorSpace });
  if (!context) throw new Error("No photo canvas");
  context.imageSmoothingQuality = "high";
  if (!rawP3) context.drawImage(bitmap, 0, 0, width, height);
  else {
    // heic-to supplies Display P3 pixels labelled as sRGB.
    const surface = new OffscreenCanvas(width, height).getContext("2d");
    if (!surface) throw new Error("No colour conversion canvas");
    surface.imageSmoothingQuality = "high";
    surface.drawImage(bitmap, 0, 0, width, height);
    const pixels = surface.getImageData(0, 0, width, height);
    context.putImageData(new ImageData(pixels.data, width, height, { colorSpace }), 0, 0);
  }
  return canvas;
}

// APNG declares its animation before the first image data chunk. A canvas would
// keep just the first frame.
function animated(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let at = 8; at + 12 <= view.byteLength; at += view.getUint32(at) + 12) {
    const type = view.getUint32(at + 4);
    if (type === 0x6163544c) return true;
    if (type === 0x49444154) return false;
  }
  return false;
}

async function fit(file: Source, bytes: Uint8Array<ArrayBuffer>, signal?: AbortSignal) {
  const kind = pictureKind(bytes);
  const original = { name: file.name, bytes };
  if (kind === "png" || kind === "jpeg") {
    const pixels = photoPixels(bytes, kind);
    if (!pixels) throw new Error("Unreadable photo dimensions");
    if (pixels > PHOTO_PIXELS) return { reason: "pixels" as const, picture: file.name };
  }
  if (kind === "png" && animated(bytes)) return original;
  const converting = kind === null;
  if (!converting && kind !== "jpeg" && kind !== "png") return original;
  const profile = converting ? heicProfile(bytes) : undefined;
  if (profile === "pixels") return { reason: "pixels" as const, picture: file.name };
  if (converting && profile === undefined) return undefined;
  const type = kind === "png" ? "image/png" : "image/jpeg";
  const blob = new Blob([bytes], { type: converting ? "image/heic" : type });
  const { bitmap, rawP3 } = await decode(blob, profile, signal);
  try {
    signal?.throwIfAborted();
    const edge = Math.max(bitmap.width, bitmap.height);
    if (!converting && edge <= EDGE && bytes.length <= PICTURE_BYTES_MAX) return original;
    const scale = Math.min(1, EDGE / edge);
    const canvas = draw(bitmap, scale, profile ?? "srgb", rawP3);
    let result = await canvas.convertToBlob({ type, quality: 0.92 });
    signal?.throwIfAborted();
    // A noisy PNG may still be over the limit. Keep its transparency as it shrinks.
    if (result.size > PICTURE_BYTES_MAX) {
      result = await draw(bitmap, scale * 0.75, profile ?? "srgb", rawP3).convertToBlob({
        type,
        quality: 0.85,
      });
    }
    return {
      name: converting ? jpegName(file.name) : file.name,
      bytes: new Uint8Array(await result.arrayBuffer()),
    };
  } finally {
    bitmap.close();
  }
}

export function preparePhoto(file: Source, bytes: Uint8Array<ArrayBuffer>, signal?: AbortSignal) {
  return fit(file, bytes, signal).catch(() => ({
    reason: "conversion" as const,
    picture: file.name,
  }));
}
