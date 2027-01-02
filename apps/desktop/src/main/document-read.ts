// Each attachment gets a fresh worker so a failed read leaves no parser state for the next file.
import { parentPort, workerData } from "node:worker_threads";
import { DOCUMENT_TEXT_MAX, PICTURE_BYTES_MAX } from "@applycalm/core/picture-kind";
import { docxSize } from "@applycalm/resume-engine/extract";
import { Schema } from "effect";
import { readDocument } from "./cv-files.ts";

const Input = Schema.Struct({
  kind: Schema.Literals(["pdf", "docx"]),
  bytes: Schema.Uint8Array.check(
    Schema.makeFilter((bytes) => bytes.byteLength <= PICTURE_BYTES_MAX),
  ),
  /** The text may be as long as it is, as that of a CV for an import. */
  whole: Schema.Boolean,
});

async function extract({ kind, bytes, whole }: typeof Input.Type) {
  if (kind === "docx") {
    const size = await docxSize(bytes, PICTURE_BYTES_MAX);
    if (size !== "fits") return { reason: size };
  }
  const read = await readDocument(kind, bytes);
  if (read.text === undefined)
    return { reason: read.state === "pictures" ? "noText" : "unreadable" };
  if (!whole && read.text.length > DOCUMENT_TEXT_MAX) return { reason: "longText" };
  return { text: read.text };
}

if (parentPort === null) throw new Error("No parent for the document reader");
parentPort.postMessage(await extract(Schema.decodeUnknownSync(Input)(workerData)), []);
