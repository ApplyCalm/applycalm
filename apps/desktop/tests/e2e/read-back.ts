// How the end-to-end tests read a saved CV back, as an application system reads it.
import assert from "node:assert/strict";
import { closeSync, fstatSync, openSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { textOf } from "@applycalm/resume-engine/extract";
import { keptMode } from "../../../../packages/core/tests/kept-mode.ts";

/** Every line in the text, in this order, however the reader broke or spaced them. */
export function assertInOrder(text: string, lines: readonly string[]): void {
  const flat = text.replace(/\s+/g, " ");
  let from = 0;
  for (const line of lines) {
    const at = flat.indexOf(line, from);
    assert.ok(at >= from, `"${line}" is missing or out of order`);
    from = at + line.length;
  }
}

/** The folder of the one application the app holds. */
export function applicationFolder(userData: string): string {
  const root = join(userData, "workspace", "applications");
  const [dir] = readdirSync(root);
  if (dir === undefined) throw new Error("The workspace holds no application folder");
  return join(root, dir);
}

/** Opens `file` once, asserts mode 0600 on its descriptor, and returns its bytes. */
function readPrivateBytes(file: string): Uint8Array {
  const fd = openSync(file, "r");
  try {
    assert.equal(fstatSync(fd).mode & 0o777, keptMode(0o600));
    return new Uint8Array(readFileSync(fd));
  } finally {
    closeSync(fd);
  }
}

/** What the saved CV reads as: the PDF's text, or for an Arabic CV the DOCX's, which reads whole. */
export async function readBack(folder: string, language: "en" | "ar"): Promise<string> {
  const pdf = readPrivateBytes(join(folder, "resume.pdf"));
  readPrivateBytes(join(folder, "resume.json"));
  assert.equal(Buffer.from(pdf.subarray(0, 5)).toString("latin1"), "%PDF-");
  if (language === "en") return textOf({ kind: "pdf", bytes: pdf });
  return textOf({ kind: "docx", bytes: readPrivateBytes(join(folder, "resume.docx")) });
}
