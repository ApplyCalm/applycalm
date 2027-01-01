// The name a person's own CV file has on the disk and in an employer's form (ARCHITECTURE §6.1).
import { basename } from "node:path";

export type CvFileKind = "pdf" | "docx";

// Windows takes none of these in a name. A mark that sets a direction, or that no one sees, could
// make a name read as another.
const REFUSED = /[<>:"/\\|?*]|\p{C}/gu;
// Windows keeps these names for its devices, whatever follows the dot.
const DEVICE = /^(?:con|prn|aux|nul|(?:com|lpt)[\d¹²³]) *(?:\.|$)/iu;
// A name may take 255 bytes, and a file being replaced adds about 55 to its own (cv-approval.ts).
const STEM_BYTES = 180;

/** `text` up to `most` bytes of UTF-8, with no letter cut in two. */
export function within(text: string, most: number): string {
  let used = 0;
  let kept = "";
  for (const { segment } of new Intl.Segmenter().segment(text)) {
    used += Buffer.byteLength(segment);
    if (used > most) break;
    kept += segment;
  }
  return kept;
}

/**
 * The person's own `name` for a file of `kind`, as every system takes it: its last part, with one
 * plain space for any run of spaces, so the agent can write the name it read. The end says what the
 * file is, since a form may judge it by that.
 */
export function cvFileName(name: string, kind: CvFileKind): string {
  const last = basename(name.replaceAll("\\", "/"));
  const [end = ""] = /\.(?:pdf|docx?)$/iu.exec(last) ?? [];
  const plain = last
    .slice(0, last.length - end.length)
    .replaceAll(/\s+/gu, " ")
    .replaceAll(REFUSED, "")
    .replaceAll(/ +/gu, " ")
    // Last, since a letter and its accent may meet only once a hidden mark between them is gone.
    .normalize("NFC");
  const stem = within(plain, STEM_BYTES).replaceAll(/^[ .]+|[ .]+$/gu, "");
  return `${stem === "" || DEVICE.test(stem) ? "CV" : stem}.${kind}`;
}
