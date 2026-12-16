// The ZIP container a DOCX is (APPNOTE 6.3.10, sections 4.3.7, 4.3.12 and 4.3.16), written with
// Node's own zlib, as the owner chose on 2026-12-02 over adding a package. No ZIP64: a CV is small.

import { promisify } from "node:util";
import { crc32, deflateRawSync, inflateRaw } from "node:zlib";

export interface ZipFile {
  readonly name: string;
  readonly data: Uint8Array;
}

const DEFLATE = 8;
const inflate = promisify(inflateRaw);
// Bit 11: the names are UTF-8.
const UTF8_NAMES = 0x0800;
// 1980-01-01 00:00 in MS-DOS form, so the same CV always makes the same bytes.
const DOS_DATE = (0 << 9) | (1 << 5) | 1;

type Size = "fits" | "expanded" | "unreadable";

// Word can put sizes after the data. Read them from the directory, as Mammoth does,
// then bound the actual output too before letting Mammoth open the file.
async function checkPart(
  view: Buffer,
  at: number,
  directory: number,
  remaining: number,
): Promise<Size> {
  const method = view.readUInt16LE(at + 10);
  const packed = view.readUInt32LE(at + 20);
  const size = view.readUInt32LE(at + 24);
  const local = view.readUInt32LE(at + 42);
  if (local + 30 > directory || view.readUInt32LE(local) !== 0x04034b50) return "unreadable";
  const start = local + 30 + view.readUInt16LE(local + 26) + view.readUInt16LE(local + 28);
  if (start + packed > directory || (method !== 0 && method !== DEFLATE)) return "unreadable";
  if (size > remaining) return "expanded";
  if (method === 0) return packed === size ? "fits" : "unreadable";
  try {
    const part = await inflate(view.subarray(start, start + packed), {
      maxOutputLength: Math.max(1, size),
    });
    return part.length === size ? "fits" : "unreadable";
  } catch (error) {
    if (
      error instanceof Error &&
      "code" in error &&
      (error.code === "Z_DATA_ERROR" ||
        error.code === "Z_BUF_ERROR" ||
        error.code === "ERR_BUFFER_TOO_LARGE")
    )
      return "unreadable";
    throw error;
  }
}

/** The limit covers the whole DOCX, including styles and embedded pictures. */
export async function docxSize(bytes: Uint8Array, limit: number): Promise<Size> {
  const view = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = view.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (end < 0 || end + 22 > view.length || end + 22 + view.readUInt16LE(end + 20) !== view.length)
    return "unreadable";
  const directory = view.readUInt32LE(end + 16);
  const count = view.readUInt16LE(end + 10);
  if (
    directory + view.readUInt32LE(end + 12) !== end ||
    view.readUInt32LE(end + 4) !== 0 ||
    count === 0xffff ||
    view.readUInt16LE(end + 8) !== count
  )
    return "unreadable";
  let at = directory;
  let remaining = limit;
  for (let index = 0; index < count; index += 1) {
    if (at + 46 > end || view.readUInt32LE(at) !== 0x02014b50) return "unreadable";
    const result = await checkPart(view, at, directory, remaining);
    if (result !== "fits") return result;
    remaining -= view.readUInt32LE(at + 24);
    at += 46 + view.readUInt16LE(at + 28) + view.readUInt16LE(at + 30) + view.readUInt16LE(at + 32);
  }
  return at === end && count > 0 ? "fits" : "unreadable";
}

interface Packed {
  readonly name: Buffer;
  readonly crc: number;
  readonly size: number;
  readonly packed: Buffer;
  readonly offset: number;
}

function localHeader(file: Packed): Buffer {
  const header = Buffer.alloc(30);
  header.writeUInt32LE(0x04034b50, 0);
  header.writeUInt16LE(20, 4);
  header.writeUInt16LE(UTF8_NAMES, 6);
  header.writeUInt16LE(DEFLATE, 8);
  header.writeUInt16LE(0, 10);
  header.writeUInt16LE(DOS_DATE, 12);
  header.writeUInt32LE(file.crc, 14);
  header.writeUInt32LE(file.packed.length, 18);
  header.writeUInt32LE(file.size, 22);
  header.writeUInt16LE(file.name.length, 26);
  header.writeUInt16LE(0, 28);
  return Buffer.concat([header, file.name]);
}

function directoryEntry(file: Packed): Buffer {
  const entry = Buffer.alloc(46);
  entry.writeUInt32LE(0x02014b50, 0);
  entry.writeUInt16LE(20, 4);
  entry.writeUInt16LE(20, 6);
  entry.writeUInt16LE(UTF8_NAMES, 8);
  entry.writeUInt16LE(DEFLATE, 10);
  entry.writeUInt16LE(0, 12);
  entry.writeUInt16LE(DOS_DATE, 14);
  entry.writeUInt32LE(file.crc, 16);
  entry.writeUInt32LE(file.packed.length, 20);
  entry.writeUInt32LE(file.size, 24);
  entry.writeUInt16LE(file.name.length, 28);
  // Extra field, comment, disk number, attributes: all zero.
  entry.writeUInt32LE(file.offset, 42);
  return Buffer.concat([entry, file.name]);
}

function endRecord(count: number, directorySize: number, directoryOffset: number): Buffer {
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(count, 8);
  end.writeUInt16LE(count, 10);
  end.writeUInt32LE(directorySize, 12);
  end.writeUInt32LE(directoryOffset, 16);
  return end;
}

/** The files, each deflated, in one ZIP archive, in the order given. */
export function zip(files: readonly ZipFile[]): Uint8Array {
  const locals: Buffer[] = [];
  const packed: Packed[] = [];
  let offset = 0;
  for (const file of files) {
    const entry: Packed = {
      name: Buffer.from(file.name, "utf8"),
      crc: crc32(file.data),
      size: file.data.length,
      packed: deflateRawSync(file.data),
      offset,
    };
    const local = Buffer.concat([localHeader(entry), entry.packed]);
    locals.push(local);
    packed.push(entry);
    offset += local.length;
  }
  const directory = Buffer.concat(packed.map(directoryEntry));
  return new Uint8Array(
    Buffer.concat([...locals, directory, endRecord(files.length, directory.length, offset)]),
  );
}
