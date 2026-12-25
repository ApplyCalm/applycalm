// The tokens of a turn as Codex's app server tells of them after each reply of the model.
import { Option, Schema } from "effect";
import { addTokens, Counted, type HearsUsage, type ModelUse, type Tokens } from "../token-usage.ts";
import type { CodexEvent } from "./client.ts";

const MaybeCounted = Schema.optionalKey(Counted);
const isTold = Schema.decodeUnknownOption(
  Schema.Struct({
    threadId: Schema.String,
    tokenUsage: Schema.Struct({
      total: Schema.Struct({
        inputTokens: Counted,
        cachedInputTokens: MaybeCounted,
        cacheWriteInputTokens: MaybeCounted,
        outputTokens: Counted,
        reasoningOutputTokens: MaybeCounted,
      }),
    }),
  }),
);

/** Reads Codex's events of one turn, which has a thread of its own, so its totals are the turn's. */
export function codexUsage(hears: HearsUsage | undefined, run: Pick<ModelUse, "model" | "ownKey">) {
  const threads = new Map<string, Tokens>();
  return ({ method, params }: Pick<CodexEvent, "method" | "params">) => {
    if (method !== "thread/tokenUsage/updated") return;
    const told = Option.getOrUndefined(isTold(params));
    if (told === undefined) return;
    const { total } = told.tokenUsage;
    const { cachedInputTokens: cacheRead = 0, cacheWriteInputTokens: cacheWrite = 0 } = total;
    const { reasoningOutputTokens: reasoning } = total;
    threads.set(told.threadId, {
      // Codex counts what it read from its cache and wrote to it as input too.
      input: Math.max(0, total.inputTokens - cacheRead - cacheWrite),
      cacheRead,
      cacheWrite,
      output: total.outputTokens,
      ...(reasoning === undefined ? {} : { reasoning }),
    });
    let tokens: Tokens | undefined;
    for (const thread of threads.values()) tokens = addTokens(tokens, thread);
    if (tokens) hears?.([{ ...run, tokens }]);
  };
}
