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
});
export type FakeAsk = typeof FakeAskSchema.Type;

/** What was answered, under the request's method. */
type Hears = (reply: { readonly tool: string; readonly reply: McpReply }) => Promise<void>;

/** Makes `asks` in order, each once the one before is answered, until `signal` aborts. */
export async function makeAsks(
  asks: readonly FakeAsk[],
  person: AskPerson | undefined,
  signal: AbortSignal,
  heard: Hears | undefined,
): Promise<void> {
  const codex = ownSetupAnswers(person);
  for (const [id, { method, params, starts }] of asks.entries()) {
    if (starts !== undefined)
      await Effect.runPromise(codex.heard({ method: "item/started", params: { item: starts } }));
    const reply = await Effect.runPromise(
      Effect.match(codex.answer(method, params, id), {
        onSuccess: (result) => ({ result }),
        // JSON-RPC's own code for a request the client does not take.
        onFailure: ({ message }) => ({ error: { code: -32601, message } }),
      }),
      { signal },
    );
    await heard?.({ tool: method, reply });
  }
}
