import { Worker } from "node:worker_threads";
import { DOCUMENT_TEXT_MAX } from "@applycalm/core/picture-kind";
import { Schema } from "effect";
import { oneAtATime } from "./one-at-a-time.ts";

const READER = new URL(
  import.meta.url.endsWith(".ts") ? "./document-read.ts" : "./document-read.js",
  import.meta.url,
);
const Reply = Schema.Union([
  Schema.Struct({ text: Schema.String.check(Schema.isMaxLength(DOCUMENT_TEXT_MAX)) }),
  Schema.Struct({ reason: Schema.Literals(["unreadable", "expanded", "noText", "longText"]) }),
]);
const decode = Schema.decodeUnknownSync(Reply);
const reads = oneAtATime();

// One parse at a time across applications. A stalled parser must also release the queue.
const READ_MS = 15_000;
const HEAP_MB = 256;

async function read(kind: "pdf" | "docx", bytes: Uint8Array): Promise<typeof Reply.Type> {
  const worker = new Worker(READER, {
    workerData: { kind, bytes },
    resourceLimits: { maxOldGenerationSizeMb: HEAP_MB },
  });
  const answer = Promise.withResolvers<unknown>();
  const unreadable = () => answer.resolve({ reason: "unreadable" });
  const timer = setTimeout(unreadable, READ_MS);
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
    return decode(await answer.promise);
  } finally {
    clearTimeout(timer);
    await worker.terminate();
  }
}

/** Reads the document once those before it were read. One whose `over` ended by then is not read. */
export const readAttachment = (kind: "pdf" | "docx", bytes: Uint8Array, over?: AbortSignal) =>
  reads.inTurn(async () => {
    over?.throwIfAborted();
    return read(kind, bytes);
  });
