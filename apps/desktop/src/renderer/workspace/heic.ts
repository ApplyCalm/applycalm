import { PHOTO_PIXELS } from "./photo-size.ts";

// The same limits as T3 Code's imageCompression.ts keep a small file from asking
// the decoder for an enormous bitmap.
const METADATA = 1024 * 1024;
interface Box {
  readonly start: number;
  readonly end: number;
}

function* boxes(view: DataView, region: Box, limit = region.end) {
  const { end } = region;
  let at = region.start;
  for (let index = 0; index < limit && at + 8 <= end; index += 1) {
    const length = view.getUint32(at);
    const header = length === 1 ? 16 : 8;
    if (at + header > end) return;
    const size = length === 1 ? Number(view.getBigUint64(at + 8)) : length || end - at;
    if (size < header || size > end - at) return;
    yield { start: at + header, end: at + size, type: view.getUint32(at + 4), index: index + 1 };
    at += size;
  }
}

function find(view: DataView, region: Box, type: string, limit = region.end): Box | undefined {
  for (const box of boxes(view, region, limit)) {
    if (box.type === code(type)) return box;
  }
  return undefined;
}

function code(name: string) {
  return (
    name.charCodeAt(0) * 0x1000000 +
    name.charCodeAt(1) * 0x10000 +
    name.charCodeAt(2) * 0x100 +
    name.charCodeAt(3)
  );
}

const photoBrands = new Set(
  ["heic", "heix", "hevc", "hevx", "heim", "heis", "hevm", "hevs", "mif1", "msf1"].map(code),
);

// AVIF files can also list the generic HEIF brand mif1. Check all the brands
// in the file type box before asking Chromium to decode the image.
export function heifHeader(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const type = find(view, { start: 0, end: view.byteLength }, "ftyp", 1);
  if (!type || type.end - type.start < 8 || (type.end - type.start) % 4 !== 0) return false;
  let photo = false;
  for (let at = type.start; at < type.end; at += 4) {
    if (at === type.start + 4) continue;
    const brand = view.getUint32(at);
    if (brand === code("avif") || brand === code("avis")) return false;
    if (photoBrands.has(brand)) photo = true;
  }
  return photo;
}

function primaryId(view: DataView, region: Box) {
  const item = find(view, region, "pitm");
  if (!item || item.start + 6 > item.end) return undefined;
  if (view.getUint8(item.start) === 0) return view.getUint16(item.start + 4);
  return item.start + 8 <= item.end ? view.getUint32(item.start + 4) : undefined;
}

// HEIF numbers properties from one. The high bit records whether the property
// is essential and is not part of its index.
function associated(view: DataView, box: Box, primary: number) {
  const { start, end } = box;
  if (start + 8 > end) return undefined;
  const idBytes = view.getUint8(start) === 0 ? 2 : 4;
  const step = (view.getUint8(start + 3) & 1) === 0 ? 1 : 2;
  const count = view.getUint32(start + 4);
  let at = start + 8;
  for (let item = 0; item < count; item += 1) {
    if (at + idBytes + 1 > end) return undefined;
    const id = idBytes === 2 ? view.getUint16(at) : view.getUint32(at);
    at += idBytes;
    const many = view.getUint8(at);
    at += 1;
    const next = at + many * step;
    if (next > end) return undefined;
    if (id === primary) {
      const indexes = new Set<number>();
      for (let entry = at; entry < next; entry += step) {
        indexes.add(step === 1 ? view.getUint8(entry) & 0x7f : view.getUint16(entry) & 0x7fff);
      }
      return indexes;
    }
    at = next;
  }
  return undefined;
}

function dimensionsFit(view: DataView, region: Box): boolean | "pixels" {
  let size = find(view, region, "ispe");
  if (!size) return false;
  while (size) {
    if (size.start + 12 > size.end) return false;
    const width = view.getUint32(size.start + 4);
    const height = view.getUint32(size.start + 8);
    if (!width || !height) return false;
    if (width * height > PHOTO_PIXELS) return "pixels";
    size = find(view, { start: size.end, end: region.end }, "ispe");
  }
  return true;
}

// Display P3 primaries in an ICC profile, adapted to D50.
const primaries = new Map([
  [code("rXYZ"), [0.5151, 0.2412, -0.0011]],
  [code("gXYZ"), [0.292, 0.6922, 0.0419]],
  [code("bXYZ"), [0.1571, 0.0666, 0.7841]],
]);

function wideProfile(view: DataView, start: number, end: number) {
  if (start + 132 > end) return false;
  const count = view.getUint32(start + 128);
  if (start + 132 + 12 * count > end) return false;
  const seen = new Set<number>();
  for (let index = 0; index < count; index += 1) {
    const entry = start + 132 + 12 * index;
    const key = view.getUint32(entry);
    const expected = primaries.get(key);
    if (expected === undefined) continue;
    const tag = start + view.getUint32(entry + 4);
    if (tag + 20 > end || view.getUint32(tag) !== code("XYZ ")) return false;
    const value = (axis: number) => view.getInt32(tag + 8 + axis * 4) / 65536;
    if (expected.some((target, axis) => Math.abs(value(axis) - target) > 0.005)) return false;
    seen.add(key);
  }
  return seen.size === primaries.size;
}

function wide(view: DataView, { start, end }: Box) {
  if (start + 6 > end) return false;
  const type = view.getUint32(start);
  if (type === code("nclx")) return view.getUint16(start + 4) === 12;
  return (type === code("prof") || type === code("rICC")) && wideProfile(view, start + 4, end);
}

export function heicProfile(bytes: Uint8Array): PredefinedColorSpace | "pixels" | undefined {
  if (!heifHeader(bytes)) return undefined;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const meta = find(view, { start: 0, end: view.byteLength }, "meta", 64);
  if (!meta || meta.end - meta.start > METADATA) return undefined;
  const children = { start: meta.start + 4, end: meta.end };
  const group = find(view, children, "iprp");
  if (!group) return undefined;
  const region = find(view, group, "ipco");
  if (!region) return undefined;
  const fits = dimensionsFit(view, region);
  if (fits === "pixels") return fits;
  if (!fits) return undefined;
  const primary = primaryId(view, children);
  if (primary === undefined) return "srgb";
  const indexes = new Set<number>();
  for (const box of boxes(view, group)) {
    if (box.type !== code("ipma")) continue;
    for (const index of associated(view, box, primary) ?? []) indexes.add(index);
  }
  for (const box of boxes(view, region)) {
    if (indexes.has(box.index) && box.type === code("colr") && wide(view, box)) return "display-p3";
  }
  return "srgb";
}
