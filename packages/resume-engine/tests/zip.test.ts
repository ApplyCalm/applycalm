import assert from "node:assert/strict";
import { test } from "node:test";
import { crc32, inflateRawSync } from "node:zlib";
import { docxSize, zip } from "../src/zip.ts";

void test("the unpacked size includes every Word part and accepts the exact limit", async () => {
  const body = Buffer.from("<w:t>Portfolio</w:t>".repeat(20));
  const styles = Buffer.from("<w:styles/>");
  const archive = zip([
    { name: "word/document.xml", data: body },
    { name: "word/styles.xml", data: styles },
  ]);
  const limit = body.length + styles.length;
  assert.ok(archive.length < limit);
  assert.equal(await docxSize(archive, limit), "fits");
  assert.equal(await docxSize(archive, limit - 1), "expanded");
  assert.equal(await docxSize(archive, body.length - 1), "expanded");
  assert.equal(await docxSize(archive.slice(0, -8), limit), "unreadable");
});

/** Each file of a zip, read by the local headers the ZIP spec lays down, checked by its CRC. */
function entriesOf(archive: Uint8Array): Map<string, string> {
  const view = Buffer.from(archive);
  const files = new Map<string, string>();
  let at = 0;
  while (view.readUInt32LE(at) === 0x04034b50) {
    const method = view.readUInt16LE(at + 8);
    const crc = view.readUInt32LE(at + 14);
    const size = view.readUInt32LE(at + 18);
    const nameLength = view.readUInt16LE(at + 26);
    const extraLength = view.readUInt16LE(at + 28);
    const name = view.toString("utf8", at + 30, at + 30 + nameLength);
    const start = at + 30 + nameLength + extraLength;
    const packed = view.subarray(start, start + size);
    const data = method === 8 ? inflateRawSync(packed) : packed;
    assert.equal(crc32(data), crc, `${name} fails its CRC`);
    files.set(name, data.toString("utf8"));
    at = start + size;
  }
  assert.equal(view.readUInt32LE(at), 0x02014b50, "the central directory follows the files");
  return files;
}

void test("each file comes back from the zip with its name and its bytes", () => {
  const files = [
    { name: "[Content_Types].xml", text: "<Types/>" },
    { name: "word/document.xml", text: "<w:t>مايا حداد</w:t>".repeat(50) },
  ];
  const archive = zip(files.map((file) => ({ name: file.name, data: Buffer.from(file.text) })));
  assert.deepEqual(
    [...entriesOf(archive)],
    files.map((file) => [file.name, file.text]),
  );
});

void test("the zip ends with the record that counts its files and finds its directory", () => {
  const archive = Buffer.from(zip([{ name: "a.xml", data: Buffer.from("<a/>") }]));
  const end = archive.length - 22;
  assert.equal(archive.readUInt32LE(end), 0x06054b50);
  assert.equal(archive.readUInt16LE(end + 10), 1);
  const directory = archive.readUInt32LE(end + 16);
  assert.equal(archive.readUInt32LE(directory), 0x02014b50);
});

void test("the same files make the same bytes, so a saved CV does not change by itself", () => {
  const files = [{ name: "a.xml", data: Buffer.from("<a/>") }];
  assert.deepEqual(zip(files), zip(files));
});
