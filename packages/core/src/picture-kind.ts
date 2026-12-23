// What a picture is, and how much of them a message and an application may hold. It reads no file
// and no store, so the app's page asks it before it sends a picture and the store asks it again
// before it keeps one (PROGRESS, Questions 68).
import { Schema } from "effect";

export const PictureKind = Schema.Literals(["gif", "jpeg", "png", "webp"]);
export type PictureKind = typeof PictureKind.Type;

/** The most bytes of one picture, which is T3 Code's limit for an image. */
export const PICTURE_BYTES_MAX = 10 * 1024 * 1024;
/** The most characters of a picture's name, as of a file's the CV import takes. */
export const PICTURE_NAME_MAX = 255;
// Each turn is a new thread, so it is sent every picture of its application again. These two keep
// that small, and are ApplyCalm's own.
export const PICTURES_BYTES_MAX = 20 * 1024 * 1024;
export const PICTURES_MAX = 20;
// Later turns read every document again. One file can use the application's entire allowance.
export const DOCUMENT_TEXT_MAX = 20_000;

const starts = (bytes: Uint8Array, head: readonly number[], at = 0) =>
  head.every((byte, index) => bytes[at + index] === byte);
const GIF = [0x47, 0x49, 0x46, 0x38];
const RIFF = [0x52, 0x49, 0x46, 0x46];
const WEBP = [0x57, 0x45, 0x42, 0x50];

const has = (bytes: Uint8Array, marker: readonly number[]) => {
  const first = marker[0];
  if (first === undefined) return false;
  for (let at = bytes.indexOf(first); at >= 0; at = bytes.indexOf(first, at + 1)) {
    if (starts(bytes, marker, at)) return true;
  }
  return false;
};

const WORD_BODY = [...new TextEncoder().encode("word/document.xml")];
const WORD_FOLDER = [...new TextEncoder().encode("word/")];
const RELATIONSHIPS = [...new TextEncoder().encode("_rels/.rels")];
const CONTENT_TYPES = [...new TextEncoder().encode("[Content_Types].xml")];
// An encrypted Office package has a UTF-16 stream name in a compound file.
const ENCRYPTED = [...new TextEncoder().encode("EncryptedPackage")].flatMap((byte) => [byte, 0]);
const PDF_ENCRYPTION = [...new TextEncoder().encode("/Encrypt")];
const PDF_OBJECT = [...new TextEncoder().encode("obj")];

// PDF.js can recover objects even when the file has lost its final marker. A bare header
// has no objects to recover.
export function documentKind(bytes: Uint8Array): "pdf" | "docx" | "locked" | null {
  if (starts(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d]) && has(bytes, PDF_OBJECT)) return "pdf";
  if (starts(bytes, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]) && has(bytes, ENCRYPTED))
    return "locked";
  if (!starts(bytes, [0x50, 0x4b, 0x03, 0x04])) return null;
  if (has(bytes, WORD_BODY)) return "docx";
  // Mammoth follows the package relationship when Word chose another document part.
  if (has(bytes, WORD_FOLDER) && has(bytes, RELATIONSHIPS) && has(bytes, CONTENT_TYPES))
    return "docx";
  return null;
}

/**
 * Whether a PDF says it is encrypted. Its trailer names that in the clear, and most PDFs do not, so
 * the page opens only these to see whether they ask for a password.
 */
export const namesEncryption = (bytes: Uint8Array): boolean => has(bytes, PDF_ENCRYPTION);

/** The kind of picture `bytes` start as, or null for anything else. Only its first bytes are read. */
export function pictureKind(bytes: Uint8Array): PictureKind | null {
  if (starts(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  if (starts(bytes, [0xff, 0xd8, 0xff])) return "jpeg";
  if (starts(bytes, GIF) && (bytes[4] === 0x37 || bytes[4] === 0x39) && bytes[5] === 0x61)
    return "gif";
  if (starts(bytes, RIFF) && starts(bytes, WEBP, 8)) return "webp";
  return null;
}
