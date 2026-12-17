// The same limits as T3 Code's imageCompression.ts keep a small file from asking
// the decoder for an enormous bitmap.
const METADATA = 1024 * 1024;
const PIXELS = 64_000_000;
interface Box {
  readonly start: number;
  readonly end: number;
}

function find(view: DataView, region: Box, type: string, limit = region.end): Box | undefined {
  const { end } = region;
  let at = region.start;
  for (let index = 0; index < limit && at + 8 <= end; index += 1) {
    const length = view.getUint32(at);
    const header = length === 1 ? 16 : 8;
    if (at + header > end) return undefined;
    const size = length === 1 ? Number(view.getBigUint64(at + 8)) : length || end - at;
    if (size < header || size > end - at) return undefined;
    if (view.getUint32(at + 4) === code(type)) return { start: at + header, end: at + size };
    at += size;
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

function properties(view: DataView) {
  const meta = find(view, { start: 0, end: view.byteLength }, "meta", 64);
  if (!meta || meta.end - meta.start > METADATA) return undefined;
  const group = find(view, { start: meta.start + 4, end: meta.end }, "iprp");
  return group && find(view, group, "ipco");
}

function dimensionsFit(view: DataView, region: Box) {
  let size = find(view, region, "ispe");
  if (!size) return false;
  while (size) {
    if (size.start + 12 > size.end) return false;
    const width = view.getUint32(size.start + 4);
    const height = view.getUint32(size.start + 8);
    if (!width || !height || width * height > PIXELS) return false;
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

export function heicProfile(bytes: Uint8Array): PredefinedColorSpace | undefined {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const region = properties(view);
  if (!region || !dimensionsFit(view, region)) return undefined;
  let color = find(view, region, "colr");
  while (color) {
    if (wide(view, color)) return "display-p3";
    color = find(view, { start: color.end, end: region.end }, "colr");
  }
  return "srgb";
}
