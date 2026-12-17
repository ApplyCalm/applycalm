// The compressed file can be small even when its full bitmap would exhaust memory.
export const PHOTO_PIXELS = 64_000_000;

function jpegPixels(view: DataView) {
  let at = 2;
  while (at < view.byteLength && view.getUint8(at) === 0xff) {
    while (at < view.byteLength && view.getUint8(at) === 0xff) at++;
    if (at + 3 > view.byteLength) break;
    const marker = view.getUint8(at++);
    if (marker === 0xda || marker === 0xd9) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    const length = view.getUint16(at);
    if (length < 2 || at + length > view.byteLength) break;
    // Start of frame carries height and width after the sample precision. Other
    // segments, including EXIF with a thumbnail of its own, have to be skipped.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      if (length < 8) break;
      return view.getUint16(at + 3) * view.getUint16(at + 5);
    }
    at += length;
  }
  return 0;
}

export function photoPixels(bytes: Uint8Array, kind: "jpeg" | "png") {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (kind === "jpeg") return jpegPixels(view);
  if (view.byteLength < 24 || view.getUint32(8) !== 13 || view.getUint32(12) !== 0x49484452)
    return 0;
  return view.getUint32(16) * view.getUint32(20);
}
