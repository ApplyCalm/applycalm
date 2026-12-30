// The requests a scripted turn makes before its calls, in Codex's or Claude Code's own shapes,
// answered as theirs are: by the person in a run with their own setup, and by a no in any other.
import { Effect, Schema } from "effect";
import type { AskPerson } from "./asks.ts";
import { answerClaude } from "./cli/claude-asks.ts";
import { ownSetupAnswers } from "./codex/approvals.ts";
import type { McpReply } from "./mcp-client.ts";

/** The kinds of request Claude Code makes. Their `params` are the whole request it sends. */
const CLAUDES = ["can_use_tool", "elicitation"];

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
  /** The folder of the turn, where Claude Code runs its commands. */
  readonly cwd: string;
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
  { cwd, heard, cued }: Around,
): Promise<void> {
  const codex = ownSetupAnswers(person);
  const codexHears = (id: number, { method, params }: FakeAsk) =>
    Effect.runPromise(
      Effect.match(codex.answer(method, params, id), {
        onSuccess: (result) => ({ result }),
        // JSON-RPC's own code for a request the client does not take.
        onFailure: ({ message }) => ({ error: { code: -32601, message } }),
      }),
      { signal },
    );
  const make = async (id: number, ask: FakeAsk) => {
    const { method, params } = ask;
    const reply = CLAUDES.includes(method)
      ? { result: await answerClaude(params, { cwd, person }, signal) }
      : await codexHears(id, ask);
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
