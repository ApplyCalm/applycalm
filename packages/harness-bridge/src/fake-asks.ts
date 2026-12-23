// The requests a scripted turn makes before its calls, in Codex's own shapes, answered as a real
// Codex's are: by the person in a run with their own setup, and by the lockdown in any other.
import { Effect, Schema } from "effect";
import type { AskPerson } from "./asks.ts";
import { ownSetupAnswers } from "./codex/approvals.ts";
import type { McpReply } from "./mcp-client.ts";

/** One request, and the item Codex says it `starts` before it asks, as a change of files. */
export const FakeAskSchema = Schema.Struct({
  method: Schema.String,
  params: Schema.Unknown,
  starts: Schema.optionalKey(Schema.Unknown),
  /** Made while the one before still waits, as Codex can ask for two things at once. */
  atOnce: Schema.optionalKey(Schema.Literal(true)),
  /** Made once the file it names exists, so the person can do something before it. */
  when: Schema.optionalKey(Schema.String),
  /** Made once the turn's calls are answered, in place of before them. */
  afterCalls: Schema.optionalKey(Schema.Literal(true)),
});
export type FakeAsk = typeof FakeAskSchema.Type;

/** Who hears what was answered, under the request's method, and what waits for a file to exist. */
interface Around {
  readonly heard?: ((reply: { tool: string; reply: McpReply }) => Promise<void>) | undefined;
  readonly cued?: ((file: string, signal: AbortSignal) => Promise<void>) | undefined;
}

/** The requests of `asks` a turn makes before its calls, and those it makes after them. */
export const byTime = (asks: readonly FakeAsk[] = []) => ({
  first: asks.filter(({ afterCalls }) => afterCalls === undefined),
  last: asks.filter(({ afterCalls }) => afterCalls === true),
});

/**
 * Makes `asks` in order until `signal` aborts, each once those before are answered, or `atOnce`
 * with the one before.
 */
export async function makeAsks(
  asks: readonly FakeAsk[],
  person: AskPerson | undefined,
  signal: AbortSignal,
  { heard, cued }: Around = {},
): Promise<void> {
  const codex = ownSetupAnswers(person);
  const make = async (id: number, { method, params }: FakeAsk) => {
    const reply = await Effect.runPromise(
      Effect.match(codex.answer(method, params, id), {
        onSuccess: (result) => ({ result }),
        // JSON-RPC's own code for a request the client does not take.
        onFailure: ({ message }) => ({ error: { code: -32601, message } }),
      }),
      { signal },
    );
    await heard?.({ tool: method, reply });
  };
  let waiting: Promise<void>[] = [];
  for (const [id, ask] of asks.entries()) {
    if (ask.atOnce === undefined) {
      await Promise.all(waiting);
      waiting = [];
    }
    if (ask.when !== undefined) await cued?.(ask.when, signal);
    if (ask.starts !== undefined)
      Effect.runSync(codex.heard({ method: "item/started", params: { item: ask.starts } }));
    waiting.push(make(id, ask));
  }
  await Promise.all(waiting);
}
