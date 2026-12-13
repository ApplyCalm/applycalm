// Reads the questions of ac_ask_user and the saved questions handed to the agent in a worker thread,
// so a read of up to 10 s holds no other tool and no window. A change here is the owner's to read
// line by line (AGENTS.md, rule 28).
import { Worker } from "node:worker_threads";
import { QuestionAsk } from "@applycalm/core/questions";
import { Option, Schema } from "effect";
import type { Refusal } from "./person-only.ts";

export const ReadRequest = Schema.Union([
  Schema.Struct({
    id: Schema.Int,
    kind: Schema.Literal("ask"),
    ask: QuestionAsk,
  }),
  Schema.Struct({
    id: Schema.Int,
    kind: Schema.Literal("saved"),
    saved: Schema.Array(Schema.String),
  }),
]);

const ReadReply = Schema.Union([
  Schema.Struct({
    id: Schema.Int,
    kind: Schema.Literal("ask"),
    refusal: Schema.NullOr(Schema.Literals(["question", "draft", "long"])),
  }),
  Schema.Struct({
    id: Schema.Int,
    kind: Schema.Literal("saved"),
    handed: Schema.Array(Schema.String),
  }),
]);
type Reply = typeof ReadReply.Type;
const decodeReply = Schema.decodeUnknownOption(ReadReply);

type Request =
  | { readonly kind: "ask"; readonly ask: QuestionAsk }
  | { readonly kind: "saved"; readonly saved: readonly string[] };

interface Waiting {
  readonly settle: (reply: Reply) => void;
  readonly fail: (error: Error) => void;
}

interface Reader {
  readonly worker: Worker;
  readonly waiting: Map<number, Waiting>;
}

// The worker's file sits beside this one: as source in the tests, and as a bundle beside main.js.
const READER_FILE = new URL(
  import.meta.url.endsWith(".ts") ? "./person-read.ts" : "./person-read.js",
  import.meta.url,
);
let reader: Reader | undefined;
let sent = 0;

/** Fails every read `stopping` still owes, so no question goes unread to the agent or the person. */
function stopped(stopping: Reader, error: Error): void {
  if (reader === stopping) reader = undefined;
  for (const { fail } of stopping.waiting.values()) fail(error);
  stopping.waiting.clear();
}

function replied(from: Reader, message: unknown): void {
  const reply = decodeReply(message);
  const waiting = Option.isSome(reply) ? from.waiting.get(reply.value.id) : undefined;
  if (Option.isNone(reply) || waiting === undefined) {
    stopped(from, new Error("The question reader sent a reply to no read"));
    void from.worker.terminate();
    return;
  }
  from.waiting.delete(reply.value.id);
  if (from.waiting.size === 0) from.worker.unref();
  waiting.settle(reply.value);
}

/** The one worker that reads, started at the first read and kept, idle, for the next. */
function started(): Reader {
  if (reader !== undefined) return reader;
  const begun: Reader = { worker: new Worker(READER_FILE), waiting: new Map() };
  begun.worker.unref();
  begun.worker.on("message", (message: unknown) => replied(begun, message));
  // A worker's thrown value can come back as an object String() cannot read, so it is the cause.
  begun.worker.on("error", (error) =>
    stopped(begun, new Error("The question reader failed", { cause: error })),
  );
  begun.worker.on("exit", (code) =>
    stopped(begun, new Error(`The question reader stopped with code ${code}`)),
  );
  reader = begun;
  return begun;
}

async function read(request: Request): Promise<Reply> {
  const { worker, waiting } = started();
  sent += 1;
  const id = sent;
  return new Promise<Reply>((settle, fail) => {
    waiting.set(id, { settle, fail });
    worker.ref();
    // The empty transfer list marks this a worker's postMessage, which takes no origin, to the linter.
    worker.postMessage({ id, ...request }, []);
  });
}

/** Why `ask` is refused, or nothing when the person may be asked it. */
export async function refusalOf(ask: QuestionAsk): Promise<Refusal | undefined> {
  const reply = await read({ kind: "ask", ask });
  if (reply.kind !== "ask") throw new Error("The question reader answered another read");
  return reply.refusal ?? undefined;
}

/** `saved` without each answer whose question the agent may not be handed. */
export async function savedForAgent<Saved extends { readonly question: string }>(
  saved: readonly Saved[],
): Promise<Saved[]> {
  const reply = await read({
    kind: "saved",
    saved: [...new Set(saved.map(({ question }) => question))],
  });
  if (reply.kind !== "saved") throw new Error("The question reader answered another read");
  const handed = new Set(reply.handed);
  return saved.filter(({ question }) => handed.has(question));
}
