// What an agent of the Agent Client Protocol says a turn used: tokens as it answers a prompt, the
// session's cost as it works, and Kiro's credits as it ends a reply.
import type { SessionUpdate } from "@agentclientprotocol/sdk";
import { Option, Schema } from "effect";
import {
  addTokens,
  Amount,
  Counted,
  type HearsUsage,
  MaybeCounted,
  type ModelUse,
  sum,
  type Tokens,
  tokensOf,
} from "../token-usage.ts";

/** How an agent counts, where the protocol leaves it open. */
export interface Counts {
  readonly ownKey?: true;
  /** Its output leaves out the thinking, which it tells of apart. */
  readonly thoughtsApart?: true;
  /** What its answer to a prompt counts, for an agent that tells it model by model. */
  readonly byModel?: (answer: unknown) => readonly ModelUse[];
}

const answers = Schema.decodeUnknownOption(
  Schema.Struct({
    usage: Schema.Struct({
      inputTokens: Counted,
      outputTokens: Counted,
      thoughtTokens: MaybeCounted,
      cachedReadTokens: MaybeCounted,
      cachedWriteTokens: MaybeCounted,
    }),
  }),
);
const costs = Schema.decodeUnknownOption(
  Schema.Struct({
    sessionUpdate: Schema.Literal("usage_update"),
    cost: Schema.Struct({ amount: Amount, currency: Schema.Literal("USD") }),
  }),
);
const summary = Schema.Struct({ unit: Schema.String, usage: Amount });
const credited = Schema.decodeUnknownOption(
  Schema.Struct({
    sessionUpdate: Schema.Literal("session_info_update"),
    _meta: Schema.Struct({
      kiro: Schema.Struct({
        kind: Schema.Literal("turn_completion"),
        promptTurnSummaries: Schema.Array(summary),
      }),
    }),
  }),
);

/** The credits a reply of Kiro used, or none when the update tells of none. */
function creditsIn(update: SessionUpdate): number {
  const told = Option.getOrUndefined(credited(update));
  if (told === undefined) return 0;
  const { _meta: meta } = told;
  const spent = meta.kiro.promptTurnSummaries.filter(({ unit }) => unit === "credit");
  return spent.reduce((total, { usage }) => total + usage, 0);
}

/** What the models of `now` used, added to what each had used `before`. */
function together(before: readonly ModelUse[], now: readonly ModelUse[]): readonly ModelUse[] {
  const all = new Map(before.map((one) => [one.model, one]));
  for (const one of now) {
    const had = all.get(one.model);
    const costUsd = sum(had?.costUsd, one.costUsd);
    all.set(one.model, {
      ...one,
      ...(one.tokens ? { tokens: addTokens(had?.tokens, one.tokens) } : {}),
      ...(costUsd === undefined ? {} : { costUsd }),
    });
  }
  return [...all.values()];
}

/** Counts one turn, in which the agent can answer several prompts. */
export function acpUsage(
  hears: HearsUsage | undefined,
  model: string,
  { ownKey, thoughtsApart, byModel }: Counts,
) {
  let models: readonly ModelUse[] = [];
  let tokens: Tokens | undefined;
  let costUsd = 0;
  let credits = 0;
  const tell = () => {
    const used: ModelUse = {
      model,
      ...(ownKey ? { ownKey } : {}),
      ...(tokens ? { tokens } : {}),
      // The agent tells 0 for a model it has no price of.
      ...(costUsd > 0 ? { costUsd } : {}),
      ...(credits > 0 ? { credits } : {}),
    };
    if (tokens || costUsd > 0 || credits > 0) hears?.([used]);
  };
  return {
    answered(response: unknown) {
      if (byModel) {
        models = together(models, byModel(response));
        if (models.length > 0) hears?.(models);
        return;
      }
      const usage = Option.getOrUndefined(answers(response))?.usage;
      if (usage === undefined) return;
      const { thoughtTokens: reasoning } = usage;
      const answer = tokensOf({
        input: usage.inputTokens,
        cacheRead: usage.cachedReadTokens,
        cacheWrite: usage.cachedWriteTokens,
        output: usage.outputTokens + (thoughtsApart ? (reasoning ?? 0) : 0),
        reasoning,
      });
      // Each answer counts its own prompt alone, as T3 Code found, whatever the protocol's words.
      tokens = addTokens(tokens, answer);
      tell();
    },
    hear(update: SessionUpdate) {
      const cost = Option.getOrUndefined(costs(update))?.cost.amount;
      const spent = creditsIn(update);
      if (cost === undefined && spent === 0) return;
      // The cost is the session's so far, and the credits are those of one reply.
      costUsd = cost ?? costUsd;
      credits += spent;
      tell();
    },
  };
}
