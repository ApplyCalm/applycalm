// Takes out of a picture what a camera or an editor wrote beside it, such as the place, the device
// and the time, before a provider can get it. The picture's own data stays as it was, and so does
// the way up, which a camera keeps only in those notes.
import { crc32 } from "node:zlib";
import type { PictureKind } from "./picture-kind.ts";

const LATIN = new TextDecoder("latin1");
const textAt = (bytes: Uint8Array, from: number, to: number) =>
  LATIN.decode(bytes.subarray(from, to));
const viewOf = (bytes: Uint8Array) =>
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

const ORIENTATION = 0x0112;
const SHORT = 3;
const ENTRY = 12;
// The notes' first words, their one entry, and the four bytes that say whether more notes follow.
const NOTES = 26;
const NOTES_ALONE = NOTES - 4;

/** The way up the camera's notes in `body` give, from 2 to 8, or 1 when they give none. */
function orientationOf(body: Uint8Array): number {
  if (body.length < 8) return 1;
  const order = textAt(body, 0, 2);
  if (order !== "II" && order !== "MM") return 1;
  const little = order === "II";
  const view = viewOf(body);
  const first = view.getUint32(4, little);
  if (first < 8 || first + 2 > body.length) return 1;
  const count = view.getUint16(first, little);
  for (
    let at = first + 2;
    at < first + 2 + count * ENTRY && at + ENTRY <= body.length;
    at += ENTRY
  ) {
    if (view.getUint16(at, little) !== ORIENTATION) continue;
    const value = view.getUint16(at + 8, little);
    return view.getUint16(at + 2, little) === SHORT && value >= 2 && value <= 8 ? value : 1;
  }
  return 1;
}

/**
 * Notes that hold the way up and nothing else, or none for a picture that stands as it is. They
 * are never longer than `exif`, so a picture within the size limit stays within it.
 */
function wayUp(exif: Uint8Array): Uint8Array | null {
  const body = textAt(exif, 0, 6) === "Exif\0\0" ? exif.subarray(6) : exif;
  const orientation = orientationOf(body);
  if (orientation === 1) return null;
  const notes = new Uint8Array(body.length < NOTES ? NOTES_ALONE : NOTES);
  const view = viewOf(notes);
  notes.set([0x4d, 0x4d, 0x00, 0x2a]);
  view.setUint32(4, 8);
  view.setUint16(8, 1);
  view.setUint16(10, ORIENTATION);
  view.setUint16(12, SHORT);
  view.setUint32(14, 1);
  view.setUint16(18, orientation);
  return notes;
}

function joined(parts: readonly Uint8Array[]): Uint8Array {
  const whole = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    whole.set(part, at);
    at += part.length;
  }
  return whole;
}

// Each reader below keeps the kinds of part a picture is drawn from and drops every other kind, so
// a kind of note nobody listed goes too. Where the file stops making sense, the rest stays as it
// was: the kind of the file and its limits were checked before.

const SOI = 0xd8;
const EOI = 0xd9;
const SOS = 0xda;
const APP0 = 0xe0;
const APP1 = 0xe1;
const APP2 = 0xe2;
const APP14 = 0xee;
const COMMENT = 0xfe;
const aloneInJpeg = (marker: number) =>
  marker === SOI || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7);

/** Whether a decoder draws the picture with this part: its frame, its tables or its colours. */
function drawsJpeg(marker: number, body: Uint8Array): boolean {
  if (marker === APP0) return textAt(body, 0, 5) === "JFIF\0";
  if (marker === APP2) return textAt(body, 0, 12) === "ICC_PROFILE\0";
  if (marker === APP14) return textAt(body, 0, 5) === "Adobe";
  return !(marker >= APP0 && marker <= 0xef) && marker !== COMMENT;
}

function jpegNotes(orientation: Uint8Array): Uint8Array {
  const head = Uint8Array.from([0xff, APP1, 0, 0, 0x45, 0x78, 0x69, 0x66, 0, 0]);
  viewOf(head).setUint16(2, head.length - 2 + orientation.length);
  return joined([head, orientation]);
}

/** Where the marker after `from` starts, past the picture's coded data, or the end. */
function nextMarker(bytes: Uint8Array, from: number): number {
  for (let at = bytes.indexOf(0xff, from); at >= 0; at = bytes.indexOf(0xff, at + 1)) {
    const next = bytes[at + 1];
    if (next === undefined) return bytes.length;
    if (next !== 0 && next !== 0xff && !(next >= 0xd0 && next <= 0xd7)) return at;
  }
  return bytes.length;
}

function cleanJpeg(bytes: Uint8Array): Uint8Array {
  const view = viewOf(bytes);
  const parts: Uint8Array[] = [bytes.subarray(0, 2)];
  let turned = false;
  let at = nextMarker(bytes, 2);
  while (at < bytes.length) {
    const marker = view.getUint8(at + 1);
    // A phone writes a film or a second picture, with notes of its own, after the end.
    if (marker === EOI) return joined([...parts, bytes.subarray(at, at + 2)]);
    if (aloneInJpeg(marker)) {
      at = nextMarker(bytes, at + 2);
      continue;
    }
    const length = at + 4 <= bytes.length ? view.getUint16(at + 2) : 0;
    const end = at + 2 + length;
    const body = bytes.subarray(at + 4, end);
    const draws = drawsJpeg(marker, body);
    if (length < 2 || end > bytes.length) {
      if (draws || length < 2) parts.push(bytes.subarray(at));
      break;
    }
    const next = nextMarker(bytes, end);
    if (draws) parts.push(bytes.subarray(at, marker === SOS ? next : end));
    else if (marker === APP1 && !turned && textAt(body, 0, 6) === "Exif\0\0") {
      const up = wayUp(body);
      if (up !== null) parts.push(jpegNotes(up));
      turned = true;
    }
    at = next;
  }
  return joined(parts);
}

const PNG_DRAWN = new Set(
  ["tRNS", "gAMA", "cHRM", "sRGB", "iCCP", "sBIT", "bKGD", "hIST", "pHYs", "sPLT"].concat([
    "cICP",
    "mDCV",
    "cLLI",
    "acTL",
    "fcTL",
    "fdAT",
  ]),
);
const drawsPng = (type: string) => /^[A-Z]/.test(type) || PNG_DRAWN.has(type);

function pngNotes(orientation: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(orientation.length + 12);
  const view = viewOf(chunk);
  view.setUint32(0, orientation.length);
  chunk.set([0x65, 0x58, 0x49, 0x66], 4);
  chunk.set(orientation, 8);
  view.setUint32(chunk.length - 4, crc32(chunk.subarray(4, chunk.length - 4)));
  return chunk;
}

function cleanPng(bytes: Uint8Array): Uint8Array {
  const view = viewOf(bytes);
  const parts: Uint8Array[] = [bytes.subarray(0, 8)];
  let at = 8;
  while (at + 8 <= bytes.length) {
    const type = textAt(bytes, at + 4, at + 8);
    const length = view.getUint32(at);
    const end = at + length + 12;
    const known = /^[A-Za-z]{4}$/.test(type);
    if (!known || end > bytes.length) {
      if (!known || drawsPng(type)) parts.push(bytes.subarray(at));
      break;
    }
    if (drawsPng(type)) parts.push(bytes.subarray(at, end));
    else if (type === "eXIf") {
      const up = wayUp(bytes.subarray(at + 8, at + 8 + length));
      if (up !== null) parts.push(pngNotes(up));
    }
    if (type === "IEND") break;
    at = end;
  }
  // Too few bytes are left to name a part, so none of them is a note.
  if (at + 8 > bytes.length) parts.push(bytes.subarray(at));
  return joined(parts);
}

const WEBP_DRAWN = new Set(["VP8X", "ICCP", "ANIM", "ANMF", "ALPH", "VP8 ", "VP8L"]);
const EXIF_FLAG = 0x08;
const XMP_FLAG = 0x04;

function webpNotes(orientation: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(orientation.length + 8);
  chunk.set([0x45, 0x58, 0x49, 0x46]);
  viewOf(chunk).setUint32(4, orientation.length, true);
  chunk.set(orientation, 8);
  return chunk;
}

/** The header of a picture with extras, without the claims to hold notes that went. */
function webpHeader(chunk: Uint8Array, notes: boolean): Uint8Array {
  const header = Uint8Array.from(chunk);
  const flags = header[8] ?? 0;
  header[8] = (flags & ~(EXIF_FLAG | XMP_FLAG)) | (notes ? EXIF_FLAG : 0);
  return header;
}

function cleanWebp(bytes: Uint8Array): Uint8Array {
  const view = viewOf(bytes);
  const parts: { readonly type: string; readonly bytes: Uint8Array }[] = [];
  // What follows the size the file gives itself is no part of the picture.
  const whole = Math.min(bytes.length, view.getUint32(4, true) + 8);
  let at = 12;
  while (at + 8 <= whole) {
    const type = textAt(bytes, at, at + 4);
    const length = view.getUint32(at + 4, true);
    const end = at + 8 + length + (length % 2);
    const known = /^[A-Z0-9 ]{4}$/.test(type);
    if (!known || at + 8 + length > whole) {
      if (!known || WEBP_DRAWN.has(type))
        parts.push({ type: "", bytes: bytes.subarray(at, whole) });
      break;
    }
    if (WEBP_DRAWN.has(type)) parts.push({ type, bytes: bytes.subarray(at, end) });
    else if (type === "EXIF") {
      const up = wayUp(bytes.subarray(at + 8, at + 8 + length));
      if (up !== null) parts.push({ type, bytes: webpNotes(up) });
    }
    at = end;
  }
  if (at + 8 > whole) parts.push({ type: "", bytes: bytes.subarray(at, whole) });
  const notes = parts.some(({ type }) => type === "EXIF");
  const kept = parts.map((part) =>
    part.type === "VP8X" ? webpHeader(part.bytes, notes) : part.bytes,
  );
  const clean = joined([bytes.subarray(0, 12), ...kept]);
  viewOf(clean).setUint32(4, clean.length - 8, true);
  return clean;
}

/** `bytes`, a picture of `kind`, with nothing a camera wrote in it but the way up. */
export function withoutCameraNotes(bytes: Uint8Array, kind: PictureKind): Uint8Array {
  if (kind === "jpeg") return cleanJpeg(bytes);
  if (kind === "png") return cleanPng(bytes);
  // A GIF comes from no camera.
  return kind === "webp" && bytes.length >= 12 ? cleanWebp(bytes) : bytes;
}
