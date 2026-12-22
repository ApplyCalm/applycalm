// Downloads the source of the photo decoder's libraries, which each release carries beside its
// installers (LGPL). bun apps/desktop/scripts/decoder-sources.ts <folder>
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

const LIBHEIF = "https://github.com/strukturag/libheif/releases/download";
const LIBDE265 = "https://github.com/strukturag/libde265/releases/download";

/** Each archive, at the version the app bundles, with the sha256 it had when it was reviewed. */
export const DECODER_SOURCES = [
  {
    url: "https://registry.npmjs.org/heic-to/-/heic-to-1.6.7.tgz",
    sha256: "ed832bff73338b418ea9ea7882787798cd4df15429a649603c4b950e7ba06f11",
  },
  {
    url: `${LIBHEIF}/v1.23.7/libheif-1.23.7.tar.gz`,
    sha256: "f7483e818503ea6224c8863e4a56ac02c7089021a98472c811c12aa19faf2475",
  },
  {
    url: `${LIBDE265}/v1.0.16/libde265-1.0.16.tar.gz`,
    sha256: "b92beb6b53c346db9a8fae968d686ab706240099cdd5aff87777362d668b0de7",
  },
] as const;

/** Fails unless `bytes` are the ones that were reviewed. */
export function checkSource(name: string, bytes: Uint8Array, sha256: string): void {
  const actual = createHash("sha256").update(bytes).digest("hex");
  if (actual !== sha256) throw new Error(`${name} has sha256 ${actual}, not ${sha256}.`);
}

async function download(folder: string): Promise<void> {
  mkdirSync(folder, { recursive: true });
  for (const { url, sha256 } of DECODER_SOURCES) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url} answered ${response.status}.`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    checkSource(url, bytes, sha256);
    writeFileSync(join(folder, basename(url)), bytes);
  }
}

if (import.meta.main) {
  const [folder] = process.argv.slice(2);
  if (folder === undefined) throw new Error("Name the folder the archives go in.");
  await download(folder);
}
