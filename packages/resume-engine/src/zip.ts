// The ZIP container a DOCX is (APPNOTE 6.3.10, sections 4.3.7, 4.3.12 and 4.3.16), written with
// Node's own zlib, as the owner chose on 2026-12-02 over adding a package. No ZIP64: a CV is small.

import { crc32, deflateRawSync } from "node:zlib";

export interface ZipFile {
  readonly name: string;
  readonly data: Uint8Array;
}

const DEFLATE = 8;
// Bit 11: the names are UTF-8.
const UTF8_NAMES = 0x0800;
// 1980-01-01 00:00 in MS-DOS form, so the same CV always makes the same bytes.
const DOS_DATE = (0 << 9) | (1 << 5) | 1;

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
