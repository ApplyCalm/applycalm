import { PICTURE_BYTES_MAX, PICTURE_NAME_MAX, pictureKind } from "@applycalm/core/picture-kind";
import { heicProfile } from "./heic.ts";

const SOURCE_BYTES = 50 * 1024 * 1024;
const EDGE = 2000;
interface Source {
  readonly name: string;
  readonly type?: string;
}

function heic({ name, type }: Source) {
  return (
    /^image\/hei[cf]$/iu.test(type ?? "") ||
    ((type === "" || type?.toLowerCase() === "application/octet-stream") &&
      /\.hei[cf]$/iu.test(name))
  );
}

export function canShrink(file: Source & { readonly size: number }) {
  if (file.size > SOURCE_BYTES) return false;
  if (heic(file) || /^image\/(?:jpe?g|png)$/iu.test(file.type ?? "")) return true;
  return (
    (file.type === "" || file.type?.toLowerCase() === "application/octet-stream") &&
    /\.(?:jpe?g|png)$/iu.test(file.name)
  );
}

function jpegName(name: string) {
  const dot = name.lastIndexOf(".");
  const base = dot > 0 ? name.slice(0, dot) : name;
  return base.slice(0, PICTURE_NAME_MAX - 4).toWellFormed() + ".jpg";
}

async function decode(blob: Blob, profile: PredefinedColorSpace | undefined) {
  try {
    return { bitmap: await createImageBitmap(blob), rawP3: false };
  } catch (error) {
    if (profile === undefined) throw error;
    const { heicTo } = await import("heic-to/csp");
    const bitmap = await heicTo({ blob, type: "bitmap" });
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

async function fit(file: Source, bytes: Uint8Array<ArrayBuffer>) {
  const kind = pictureKind(bytes);
  const original = { name: file.name, bytes };
  const converting = kind === null && heic(file);
  if (!converting && kind !== "jpeg" && kind !== "png") return original;
  const profile = converting ? heicProfile(bytes) : undefined;
  if (converting && profile === undefined) return undefined;
  const type = kind === "png" ? "image/png" : "image/jpeg";
  const blob = new Blob([bytes], { type: converting ? "image/heic" : type });
  const { bitmap, rawP3 } = await decode(blob, profile);
  try {
    const edge = Math.max(bitmap.width, bitmap.height);
    if (!converting && edge <= EDGE && bytes.length <= PICTURE_BYTES_MAX) return original;
    const scale = Math.min(1, EDGE / edge);
    const canvas = draw(bitmap, scale, profile ?? "srgb", rawP3);
    let result = await canvas.convertToBlob({ type, quality: 0.92 });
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

// A drop and a paste can overlap. Only one full-size bitmap should be alive at once.
let ready = Promise.resolve();
export function preparePhoto(file: Source, bytes: Uint8Array<ArrayBuffer>) {
  const next = ready.then(() => fit(file, bytes)).catch(() => undefined);
  ready = next.then(() => undefined);
  return next;
}
