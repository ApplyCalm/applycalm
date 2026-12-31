// What the last line of Claude Code and of Grok Build says the turn used, model by model.
import { Option, Schema } from "effect";
import { Amount, Counted, MaybeCounted, type ModelUse, tokensOf } from "../token-usage.ts";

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
    tokens: tokensOf({
      input: used.inputTokens,
      cacheRead: used.cacheReadInputTokens,
      cacheWrite: used.cacheCreationInputTokens,
      output: used.outputTokens,
    }),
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
  const { total_cost_usd: cost } = read;
  const total = typeof cost === "number" && read.cost_is_partial !== true ? cost : 0;
  const models = modelsOf(read.modelUsage).map(({ costUsd, ...one }) => ({
    ...one,
    ...(total > 0 && costUsd !== undefined ? { costUsd } : {}),
  }));
  // A total no model has a share of is the whole turn's.
  const unshared = models.every((one) => !("costUsd" in one));
  const whole = total > 0 && unshared ? { costUsd: total } : {};
  const { usage: counts } = read;
  const tokens = tokensOf({
    input: counts.input_tokens,
    cacheRead: counts.cache_read_input_tokens,
    cacheWrite: counts.cache_creation_input_tokens,
    output: counts.output_tokens,
    reasoning: counts.reasoning_tokens,
  });
  const [only, another] = models;
  // Only the turn as a whole says what was thinking, which is the model's where one did it all.
  if (another === undefined) return usage([{ ...only, tokens, ...whole }]);
  return usage("costUsd" in whole ? [...models, { model: "", ...whole }] : models);
}

const OfPrompt = Schema.Struct({
  inputTokens: Counted,
  outputTokens: Counted,
  cachedReadTokens: MaybeCounted,
  cacheCreationTokens: MaybeCounted,
  reasoningTokens: MaybeCounted,
  costUsdTicks: Schema.optionalKey(Schema.NullOr(Amount)),
});
const ofGrokPrompt = Schema.decodeUnknownOption(
  Schema.Struct({
    _meta: Schema.Struct({
      usage: Schema.Struct({
        modelUsage: Schema.Record(Schema.String, OfPrompt),
        costIsPartial: Schema.optionalKey(Schema.Unknown),
      }),
    }),
  }),
);
// Grok's unit for a cost, by its own manual.
const TICKS = 1e10;

/** What Grok counts, model by model, as its agent answers a prompt. The input holds the cache. */
export function grokAnswered(answer: unknown): readonly ModelUse[] {
  const read = Option.getOrUndefined(ofGrokPrompt(answer));
  if (read === undefined) return [];
  const { _meta: meta } = read;
  const { modelUsage, costIsPartial } = meta.usage;
  return Object.entries(modelUsage).map(([model, used]) => {
    const { cachedReadTokens: cacheRead, cacheCreationTokens: cacheWrite, costUsdTicks } = used;
    const cached = (cacheRead ?? 0) + (cacheWrite ?? 0);
    const tokens = tokensOf({
      input: Math.max(0, used.inputTokens - cached),
      cacheRead,
      cacheWrite,
      output: used.outputTokens,
      reasoning: used.reasoningTokens,
    });
    const priced = costUsdTicks && costIsPartial !== true;
    return { model, tokens, ...(priced ? { costUsd: costUsdTicks / TICKS } : {}) };
  });
}
