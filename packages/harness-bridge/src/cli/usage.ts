// What the last line of Claude Code and of Grok Build says the turn used, model by model.
import { Option, Schema } from "effect";
import { Amount, Counted, MaybeCounted, type ModelUse } from "../token-usage.ts";

const OfModel = Schema.Struct({
  inputTokens: Counted,
  outputTokens: Counted,
  cacheReadInputTokens: MaybeCounted,
  cacheCreationInputTokens: MaybeCounted,
  costUSD: Schema.optionalKey(Schema.NullOr(Amount)),
});
const byModel = Schema.decodeUnknownOption(Schema.Record(Schema.String, OfModel));

function modelsOf(told: unknown) {
  return Object.entries(Option.getOrElse(byModel(told), () => ({}))).map(([name, used]) => ({
    // Claude Code marks a model it runs with a longer memory, which is the same model.
    model: name.replace(/\[[^\]]*\]$/u, ""),
    tokens: {
      input: used.inputTokens,
      cacheRead: used.cacheReadInputTokens ?? 0,
      cacheWrite: used.cacheCreationInputTokens ?? 0,
      output: used.outputTokens,
    },
    ...(used.costUSD ? { costUsd: used.costUSD } : {}),
  }));
}

const usage = (used: readonly ModelUse[]) =>
  used.length > 0 ? [{ kind: "usage" as const, used }] : [];

const keyOf = Schema.decodeUnknownOption(Schema.Struct({ apiKeySource: Schema.String }));
const ofClaude = Schema.decodeUnknownOption(
  Schema.Struct({ type: Schema.Literal("result"), modelUsage: Schema.Unknown }),
);

/** Reads each line of one Claude Code turn, whose last line counts the whole of it. */
export function claudeUsage() {
  let ownKey = false;
  return (line: unknown) => {
    const source = Option.getOrUndefined(keyOf(line))?.apiKeySource;
    if (source !== undefined) ownKey = source !== "" && source !== "none" && source !== "oauth";
    const models = modelsOf(Option.getOrUndefined(ofClaude(line))?.modelUsage);
    return usage(models.map((one) => ({ ...one, ...(ownKey ? { ownKey } : {}) })));
  };
}

const ofGrok = Schema.decodeUnknownOption(
  Schema.Struct({
    type: Schema.Literal("result"),
    modelUsage: Schema.optionalKey(Schema.Unknown),
    usage: Schema.Struct({
      input_tokens: Counted,
      output_tokens: Counted,
      cache_read_input_tokens: MaybeCounted,
      cache_creation_input_tokens: MaybeCounted,
      reasoning_tokens: MaybeCounted,
    }),
    total_cost_usd: Schema.optionalKey(Schema.Unknown),
    cost_is_partial: Schema.optionalKey(Schema.Unknown),
  }),
);

/** What Grok's last line counts. It names no cost where the turn's is unknown or not whole. */
export function grokUsage(line: unknown) {
  const read = Option.getOrUndefined(ofGrok(line));
  if (read === undefined) return [];
  const priced = typeof read.total_cost_usd === "number" && read.cost_is_partial !== true;
  const models = modelsOf(read.modelUsage).map(({ costUsd, ...one }) => ({
    ...one,
    ...(priced && costUsd !== undefined ? { costUsd } : {}),
  }));
  const { usage: whole } = read;
  const tokens = {
    input: whole.input_tokens,
    cacheRead: whole.cache_read_input_tokens ?? 0,
    cacheWrite: whole.cache_creation_input_tokens ?? 0,
    output: whole.output_tokens,
    ...(whole.reasoning_tokens == null ? {} : { reasoning: whole.reasoning_tokens }),
  };
  const [only, another] = models;
  if (only === undefined) return usage([{ tokens }]);
  // Only the turn as a whole says what was thinking, which is the model's where one did it all.
  return usage(another === undefined ? [{ ...only, tokens }] : models);
}
