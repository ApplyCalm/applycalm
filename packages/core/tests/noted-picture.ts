// The notes a camera writes in a picture, made up for the tests: no real place or device.
import { Buffer } from "node:buffer";
import { crc32 } from "node:zlib";

export const ascii = (text: string) => Buffer.from(text, "latin1");
export const PLACE = "PLACE 12.3456 N 65.4321 E";
export const DEVICE = "Alder Phone 9";

const number16 = (value: number, little: boolean) => {
  const bytes = Buffer.alloc(2);
  if (little) bytes.writeUInt16LE(value);
  else bytes.writeUInt16BE(value);
  return bytes;
};
export const number32 = (value: number, little: boolean) => {
  const bytes = Buffer.alloc(4);
  if (little) bytes.writeUInt32LE(value);
  else bytes.writeUInt32BE(value);
  return bytes;
};

/** A camera's notes: the device, the way up when given, and the place after them. */
export function notes(orientation: number | undefined, little = true) {
  const n16 = (value: number) => number16(value, little);
  const n32 = (value: number) => number32(value, little);
  const value = ascii(`${DEVICE}\0`);
  const up =
    orientation === undefined ? [] : [n16(0x0112), n16(3), n32(1), n16(orientation), n16(0)];
  const count = orientation === undefined ? 1 : 2;
  const model = [n16(0x0110), n16(2), n32(value.length), n32(8 + 2 + count * 12 + 4)];
  const head = [ascii(little ? "II" : "MM"), n16(42), n32(8), n16(count), ...model, ...up, n32(0)];
  return Buffer.concat([...head, value, ascii(PLACE)]);
}

export const segment = (marker: number, body: Uint8Array) =>
  Buffer.concat([Buffer.from([0xff, marker]), number16(body.length + 2, false), body]);
export const exifSegment = (exif: Uint8Array) =>
  segment(0xe1, Buffer.concat([ascii("Exif\0\0"), exif]));
export const chunk = (type: string, body: Uint8Array) => {
  const named = Buffer.concat([ascii(type), body]);
  return Buffer.concat([number32(body.length, false), named, number32(crc32(named), false)]);
};
export const part = (type: string, body: Uint8Array) =>
  Buffer.concat([ascii(type), number32(body.length, true), body, Buffer.alloc(body.length % 2)]);
