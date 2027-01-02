import { Worker } from "node:worker_threads";
import { DOCUMENT_TEXT_MAX } from "@applycalm/core/picture-kind";
import { Schema } from "effect";
import { Refused } from "./asker.ts";
import { oneAtATime } from "./one-at-a-time.ts";

const READER = new URL(
  import.meta.url.endsWith(".ts") ? "./document-read.ts" : "./document-read.js",
  import.meta.url,
);
const NotRead = Schema.Struct({
  reason: Schema.Literals(["unreadable", "expanded", "noText", "longText"]),
});
const Whole = Schema.Union([Schema.Struct({ text: Schema.String }), NotRead]);
const Attached = Schema.Union([
  Schema.Struct({ text: Schema.String.check(Schema.isMaxLength(DOCUMENT_TEXT_MAX)) }),
  NotRead,
]);
const reads = oneAtATime();

// One parse at a time across applications. A stalled parser must also release the queue.
const READ_MS = 15_000;
const HEAP_MB = 256;

type Kind = "pdf" | "docx";

async function read(kind: Kind, bytes: Uint8Array, whole: boolean): Promise<typeof Whole.Type> {
  const worker = new Worker(READER, {
    workerData: { kind, bytes, whole },
    resourceLimits: { maxOldGenerationSizeMb: HEAP_MB },
  });
  const answer = Promise.withResolvers<unknown>();
  const unreadable = () => answer.resolve({ reason: "unreadable" });
  const slow = () => answer.reject(new Refused("The file took too long to be read."));
  const timer = setTimeout(whole ? slow : unreadable, READ_MS);
  worker.once("message", answer.resolve);
  worker.once("error", (error: unknown) => {
    if (error instanceof Error && "code" in error && error.code === "ERR_WORKER_OUT_OF_MEMORY")
      unreadable();
    else answer.reject(error);
  });
  worker.once("exit", (code) =>
    answer.reject(new Error(`Document reader exited without an answer (${code})`)),
  );
  try {
    return Schema.decodeUnknownSync(whole ? Whole : Attached)(await answer.promise);
  } finally {
    clearTimeout(timer);
    await worker.terminate();
  }
}

const readInTurn = (whole: boolean) => (kind: Kind, bytes: Uint8Array, over?: AbortSignal) =>
  reads.inTurn(async () => {
    over?.throwIfAborted();
    return read(kind, bytes, whole);
  });

/** Reads the document once those before it were read. One whose `over` ended by then is not read. */
export const readAttachment = readInTurn(false);

/** As `readAttachment`, with all of its text, for the import of a CV. It refuses one that takes too
 * long, as such a file can be sent again. */
export const readCvText = readInTurn(true);
